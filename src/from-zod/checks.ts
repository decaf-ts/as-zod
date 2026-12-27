import {
  AttributeBuilder,
  Model,
  ModelBuilder,
} from "@decaf-ts/decorator-validation";
import { Constructor } from "@decaf-ts/decoration";
import {
  z,
  ZodAny,
  ZodArray,
  ZodBigInt,
  ZodBoolean,
  ZodCatch,
  ZodDate,
  ZodDefault,
  ZodEnum,
  ZodLazy,
  ZodLiteral,
  ZodNullable,
  ZodNull,
  ZodNumber,
  ZodObject,
  ZodOptional,
  ZodSet,
  ZodString,
  ZodTypeAny,
  ZodUnion,
  ZodUnknown,
} from "zod";
import {
  attachSchemaModelName,
  schemaModelName,
} from "../to-zod/builder";

/**
 * @description Loose model shape used while building generated model classes.
 * @summary Intersects {@link Model} with an untyped property bag so
 * dynamically assigned attributes can be written through the decorator
 * validation builder.
 * @typedef {Model} BuildableModel
 * @memberOf module:as-zod
 */
export type BuildableModel = Model & Record<PropertyKey, any>;

export type TypeRef =
  | Constructor
  | (() => Constructor)
  | (Constructor | (() => Constructor))[];

/**
 * @description Mutable build state for one Zod schema.
 * @summary Holds the generated constructor once built and exposes a lazy
 * reference used by recursive schemas before that constructor exists.
 * @template T - The generated Decaf model type; defaults to {@link Model}.
 * @property {Constructor<T>} [ctor] - Generated constructor once the model class has been built.
 * @property {function(): Constructor<T>} ref - Returns the generated constructor or throws when accessed too early.
 * @interface BuildState
 * @memberOf module:as-zod
 */
export interface BuildState<T extends Model = Model> {
  ctor?: Constructor<T>;
  ref: () => Constructor<T>;
}

/**
 * @description Shared state for a single Zod-to-model conversion.
 * @summary Tracks each schema's build state, the schemas currently being built
 * for recursion detection, and a sequence counter used to generate fallback
 * class names for anonymous nested models.
 * @property {WeakMap<ZodTypeAny, BuildState>} states - Build state indexed by Zod schema.
 * @property {WeakSet<ZodTypeAny>} inProgress - Schemas whose model class is currently being built.
 * @property {number} sequence - Monotonic counter for fallback generated model names.
 * @interface ZodToModelContext
 * @memberOf module:as-zod
 */
export interface ZodToModelContext {
  states: WeakMap<ZodTypeAny, BuildState<any>>;
  inProgress: WeakSet<ZodTypeAny>;
  sequence: number;
}

/**
 * @description Resolves a nested Zod object schema to a model constructor.
 * @summary Callback supplied by the Zod-to-model builder so nested and
 * recursive object schemas can be converted to Decaf model classes or returned
 * as lazy references while still being built.
 * @typedef {function(ZodObject, ZodToModelContext, string): (Constructor|function(): Constructor)} ResolveObject
 * @memberOf module:as-zod
 */
export type ResolveObject = (
  schema: ZodObject<any>,
  ctx: ZodToModelContext,
  nameHint: string
) => Constructor | (() => Constructor);

/**
 * @description Sanitizes a candidate name into a valid PascalCase class name.
 * @summary Replaces non-alphanumeric runs with spaces, trims, PascalCases each
 * remaining part, returns `fallback` when nothing remains, and prefixes
 * `fallback` when the result would start with a digit.
 * @param {string} name - Raw candidate class name.
 * @param {string} [fallback="GeneratedModel"] - Fallback name and numeric prefix.
 * @returns {string} A sanitized class name.
 * @function sanitizeClassName
 * @example
 * const name = sanitizeClassName("my nested model"); // "MyNestedModel"
 * @memberOf module:as-zod
 */
export function sanitizeClassName(name: string, fallback = "GeneratedModel") {
  const normalized = name
    .replace(/[^a-zA-Z0-9]+/g, " ")
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join("");

  if (!normalized) return fallback;
  if (/^[0-9]/.test(normalized)) return `${fallback}${normalized}`;
  return normalized;
}

/**
 * @description Reads the optional description attached to a Zod schema.
 * @summary Returns `schema.description` when non-empty, otherwise `undefined`.
 * @param {ZodTypeAny} schema - Zod schema to inspect.
 * @returns {string | undefined} Schema description, when present.
 * @function schemaDescription
 * @memberOf module:as-zod
 */
export function schemaDescription(schema: ZodTypeAny) {
  return schema.description || undefined;
}

/**
 * @description Chooses and sanitizes the class name for a generated model.
 * @summary Uses the explicit name when provided, then the attached model name
 * from {@link schemaModelName}, then the schema description, then the supplied
 * fallback; the selected value is sanitized with {@link sanitizeClassName}.
 * @param {ZodTypeAny} schema - Zod schema whose model class name is being derived.
 * @param {string} fallback - Name used when no explicit, attached, or described name exists.
 * @param {string} [explicit] - Explicit class name override.
 * @returns {string} Sanitized class name for the generated model.
 * @function ensureCtorName
 * @memberOf module:as-zod
 */
export function ensureCtorName(
  schema: ZodTypeAny,
  fallback: string,
  explicit?: string
) {
  return sanitizeClassName(
    explicit ??
      schemaModelName(schema) ??
      schemaDescription(schema) ??
      fallback,
    fallback
  );
}

/**
 * @description Derives a fallback model class name from a property path.
 * @summary Returns the fallback unchanged for the root path; otherwise
 * sanitizes and PascalCases the property segments.
 * @param {string[]} path - Property path leading to a nested schema.
 * @param {string} fallback - Name used when the path is empty.
 * @returns {string} Sanitized class name derived from the path or fallback.
 * @function modelNameForPath
 * @example
 * const name = modelNameForPath(["child", "id"], "NestedModel"); // "ChildId"
 * @memberOf module:as-zod
 */
export function modelNameForPath(path: string[], fallback: string) {
  if (!path.length) return fallback;
  return sanitizeClassName(
    path.map((part) => part.replace(/[^a-zA-Z0-9]/g, " ")).join(" ")
  );
}

/**
 * @description Tests whether a schema is a Zod null schema.
 * @param {ZodTypeAny} schema - Schema to test.
 * @returns {boolean} True when the schema is a `ZodNull`.
 * @function isNullSchema
 * @memberOf module:as-zod
 */
export function isNullSchema(schema: ZodTypeAny) {
  return schema instanceof ZodNull;
}

/**
 * @description Tests whether a schema is a Zod undefined schema.
 * @summary Checks the constructor name because Zod's undefined schema class is
 * not available as a stable runtime import in every Zod build.
 * @param {ZodTypeAny} schema - Schema to test.
 * @returns {boolean} True when the schema represents `undefined`.
 * @function isUndefinedSchema
 * @memberOf module:as-zod
 */
export function isUndefinedSchema(schema: ZodTypeAny) {
  return schema.constructor.name === "ZodUndefined";
}

/**
 * @description Tests whether a schema accepts any value.
 * @param {ZodTypeAny} schema - Schema to test.
 * @returns {boolean} True for `ZodAny` and `ZodUnknown`.
 * @function isAnyLike
 * @memberOf module:as-zod
 */
export function isAnyLike(schema: ZodTypeAny) {
  return schema instanceof ZodAny || schema instanceof ZodUnknown;
}

/**
 * @description Unwraps optional, nullable, lazy, and union wrappers around a schema.
 * @summary Repeatedly unwraps `ZodOptional`, `ZodNullable`, and `ZodLazy`,
 * records whether optionality or nullability was seen, and simplifies
 * `ZodUnion` options by removing null/undefined members and rebuilding the
 * union when members were stripped. Throws when a union contains only
 * null/undefined members.
 * @param {ZodTypeAny} schema - Schema to unwrap.
 * @returns {Object} Unwrapped state with a `schema` (ZodTypeAny) core plus
 * `optional` (boolean) and `nullable` (boolean) flags.
 * @throws {Error} When a union contains only null and/or undefined options.
 * @function unwrapSchema
 * @memberOf module:as-zod
 */
export function unwrapSchema(schema: ZodTypeAny) {
  let optional = false;
  let nullable = false;
  let current: any = schema;

  for (;;) {
    if (current instanceof ZodOptional) {
      optional = true;
      current = current._def.innerType;
      continue;
    }
    if (current instanceof ZodNullable) {
      nullable = true;
      current = current._def.innerType;
      continue;
    }
    if (current instanceof ZodLazy) {
      current = current._def.getter();
      continue;
    }
    if (current instanceof ZodUnion) {
      const options = current._def.options as ZodTypeAny[];
      let remaining = options;

      if (remaining.some(isNullSchema)) {
        nullable = true;
        remaining = remaining.filter((option) => !isNullSchema(option));
      }

      if (remaining.some(isUndefinedSchema)) {
        optional = true;
        remaining = remaining.filter((option) => !isUndefinedSchema(option));
      }

      if (!remaining.length) {
        throw new Error(
          "Unsupported schema: union only contains null/undefined"
        );
      }

      if (remaining.length === 1) {
        current = remaining[0];
        continue;
      }

      if (remaining.length !== options.length) {
        current = z.union(remaining as [ZodTypeAny, ZodTypeAny]);
        continue;
      }
    }
    break;
  }

  return { schema: current, optional, nullable };
}

/**
 * @description Extracts the literal value or values of a Zod literal schema.
 * @summary Returns the single value for one-value literals and the array of
 * values otherwise.
 * @param {ZodLiteral} schema - Literal schema to read.
 * @returns {*} The literal value, or an array of values when multiple are stored.
 * @function literalToValue
 * @memberOf module:as-zod
 */
export function literalToValue(schema: ZodLiteral<any>) {
  const values = schema._def.values as any[];
  return values.length === 1 ? values[0] : values;
}

/**
 * @description Normalizes a Zod check descriptor across Zod runtime versions.
 * @summary Returns the Zod v4 `_zod.def`, the legacy `def`, or the raw check
 * object, so callers can inspect the normalized `check` discriminator.
 * @param {*} check - Check descriptor from a Zod schema definition.
 * @returns {*} Normalized definition object.
 * @function checkDef
 * @memberOf module:as-zod
 */
export function checkDef(check: any) {
  return check?._zod?.def ?? check?.def ?? check;
}

/**
 * @description Translates Zod string checks into decorator-validation attributes.
 * @summary Maps `min_length` and `max_length` to minlength/maxlength decorators,
 * and `string_format` to email, url, or pattern decorators. Unsupported formats
 * or string checks throw.
 * @param {AttributeBuilder<BuildableModel, any, any>} attribute - Attribute builder receiving the decorators.
 * @param {ZodString} schema - Zod string schema whose checks are translated.
 * @returns {void}
 * @throws {Error} When a string format or validation check is unsupported.
 * @function applyStringChecks
 * @memberOf module:as-zod
 */
export function applyStringChecks(
  attribute: AttributeBuilder<BuildableModel, any, any>,
  schema: ZodString
) {
  for (const check of schema._def.checks || []) {
    const def = checkDef(check);
    switch (def.check) {
      case "min_length":
        attribute.minlength(def.minimum);
        break;
      case "max_length":
        attribute.maxlength(def.maximum);
        break;
      case "string_format":
        if (def.format === "email") {
          attribute.email();
          break;
        }
        if (def.format === "url") {
          attribute.url();
          break;
        }
        if (def.pattern) {
          attribute.pattern(def.pattern);
          break;
        }
        throw new Error(`Unsupported string format "${def.format}"`);
      default:
        throw new Error(`Unsupported string validation "${def.check}"`);
    }
  }
}

/**
 * @description Translates Zod number checks into decorator-validation attributes.
 * @summary Maps `greater_than` and `less_than` to min/max, `multiple_of` to
 * step, and ignores `number_format`; other number checks throw.
 * @param {AttributeBuilder<BuildableModel, any, any>} attribute - Attribute builder receiving the decorators.
 * @param {ZodNumber} schema - Zod number schema whose checks are translated.
 * @returns {void}
 * @throws {Error} When a number validation check is unsupported.
 * @function applyNumberChecks
 * @memberOf module:as-zod
 */
export function applyNumberChecks(
  attribute: AttributeBuilder<BuildableModel, any, any>,
  schema: ZodNumber
) {
  for (const check of schema._def.checks || []) {
    const def = checkDef(check);
    switch (def.check) {
      case "greater_than":
        attribute.min(def.value);
        break;
      case "less_than":
        attribute.max(def.value);
        break;
      case "multiple_of":
        attribute.step(def.value);
        break;
      case "number_format":
        break;
      default:
        throw new Error(`Unsupported number validation "${def.check}"`);
    }
  }
}

/**
 * @description Translates Zod date checks into decorator-validation attributes.
 * @summary Maps `greater_than` and `less_than` to min/max decorators; other
 * date checks throw.
 * @param {AttributeBuilder<BuildableModel, any, any>} attribute - Attribute builder receiving the decorators.
 * @param {ZodDate} schema - Zod date schema whose checks are translated.
 * @returns {void}
 * @throws {Error} When a date validation check is unsupported.
 * @function applyDateChecks
 * @memberOf module:as-zod
 */
export function applyDateChecks(
  attribute: AttributeBuilder<BuildableModel, any, any>,
  schema: ZodDate
) {
  for (const check of schema._def.checks || []) {
    const def = checkDef(check);
    switch (def.check) {
      case "greater_than":
        attribute.min(def.value);
        break;
      case "less_than":
        attribute.max(def.value);
        break;
      default:
        throw new Error(`Unsupported date validation "${def.check}"`);
    }
  }
}

/**
 * @description Translates Zod array checks into decorator-validation attributes.
 * @summary Maps `min_length` and `max_length` to minlength/maxlength
 * decorators; other array checks throw.
 * @param {AttributeBuilder<BuildableModel, any, any>} attribute - Attribute builder receiving the decorators.
 * @param {ZodArray} schema - Zod array schema whose checks are translated.
 * @returns {void}
 * @throws {Error} When an array validation check is unsupported.
 * @function applyArrayChecks
 * @memberOf module:as-zod
 */
export function applyArrayChecks(
  attribute: AttributeBuilder<BuildableModel, any, any>,
  schema: ZodArray<any>
) {
  for (const check of schema._def.checks || []) {
    const def = checkDef(check);
    switch (def.check) {
      case "min_length":
        attribute.minlength(def.minimum);
        break;
      case "max_length":
        attribute.maxlength(def.maximum);
        break;
      default:
        throw new Error(`Unsupported array validation "${def.check}"`);
    }
  }
}

/**
 * @description Translates Zod set checks into decorator-validation attributes.
 * @summary Maps `min_size` and `max_size` to minlength/maxlength decorators;
 * other set checks throw.
 * @param {AttributeBuilder<BuildableModel, any, any>} attribute - Attribute builder receiving the decorators.
 * @param {ZodSet} schema - Zod set schema whose checks are translated.
 * @returns {void}
 * @throws {Error} When a set validation check is unsupported.
 * @function applySetChecks
 * @memberOf module:as-zod
 */
export function applySetChecks(
  attribute: AttributeBuilder<BuildableModel, any, any>,
  schema: ZodSet<any>
) {
  for (const check of schema._def.checks || []) {
    const def = checkDef(check);
    switch (def.check) {
      case "min_size":
        attribute.minlength(def.minimum);
        break;
      case "max_size":
        attribute.maxlength(def.maximum);
        break;
      default:
        throw new Error(`Unsupported set validation "${def.check}"`);
    }
  }
}

/**
 * @description Resolves a Zod schema into model type references or enum values.
 * @summary Unwraps the schema and maps primitives, dates, any-like schemas,
 * enums, literals, unions, nested objects, and collections to the Decaf model
 * type references expected by decorator-validation builders. Enum and literal
 * schemas yield `enumValues`; unions flatten option results, collapse to
 * `[Object]` when any branch is any-like, reject mixed enum/type unions, and
 * reject empty unions. Unsupported wrappers and schemas throw with the property
 * path in the message.
 * @param {ZodTypeAny} schema - Zod schema to resolve.
 * @param {ZodToModelContext} ctx - Conversion context shared across the build.
 * @param {string[]} path - Property path used for nested naming and error messages.
 * @param {ResolveObject} resolveObject - Callback resolving nested object schemas to constructors.
 * @returns {Object} Resolved result with a `refs` array (TypeRef[]) and optional
 * `enumValues` array (any[]).
 * @throws {Error} When the schema, wrapper, union, or collection element is unsupported.
 * @function resolveTypeRefs
 * @memberOf module:as-zod
 */
export function resolveTypeRefs(
  schema: ZodTypeAny,
  ctx: ZodToModelContext,
  path: string[],
  resolveObject: ResolveObject
): { refs: TypeRef[]; enumValues?: any[] } {
  const { schema: core } = unwrapSchema(schema);

  if (isAnyLike(core)) {
    return { refs: [Object] };
  }

  if (core instanceof ZodString) {
    return { refs: [String] };
  }
  if (core instanceof ZodNumber) {
    return { refs: [Number] };
  }
  if (core instanceof ZodBoolean) {
    return { refs: [Boolean] };
  }
  if (core instanceof ZodBigInt) {
    return { refs: [BigInt as any] };
  }
  if (core instanceof ZodDate) {
    return { refs: [Date] };
  }
  if (core instanceof ZodObject) {
    const hint = ensureCtorName(core, modelNameForPath(path, "NestedModel"));
    const ctor = resolveObject(core, ctx, hint);
    return { refs: [ctor] };
  }
  if (core instanceof ZodEnum) {
    return { refs: [], enumValues: Object.values(core._def.entries) };
  }
  if (core instanceof ZodLiteral) {
    return { refs: [], enumValues: [literalToValue(core)] };
  }
  if (core instanceof ZodUnion) {
    const flattenedRefs: TypeRef[] = [];
    const flattenedEnumValues: any[] = [];

    for (const option of core._def.options as ZodTypeAny[]) {
      const resolved = resolveTypeRefs(option, ctx, path, resolveObject);
      if (resolved.enumValues) {
        flattenedEnumValues.push(...resolved.enumValues);
      } else {
        flattenedRefs.push(...resolved.refs);
      }
    }

    if (flattenedRefs.some((ref) => ref === Object)) {
      return { refs: [Object] };
    }

    if (flattenedEnumValues.length && flattenedRefs.length) {
      throw new Error(
        `Unsupported union at ${path.join(".") || "<root>"}: mixes enums/literals with types`
      );
    }

    if (flattenedEnumValues.length) {
      return { refs: [], enumValues: flattenedEnumValues };
    }

    const uniqueRefs = [...new Set(flattenedRefs)];
    if (!uniqueRefs.length) {
      throw new Error(
        `Unsupported empty union at ${path.join(".") || "<root>"}`
      );
    }
    return { refs: uniqueRefs };
  }

  if (
    core instanceof ZodDefault ||
    core instanceof ZodCatch ||
    core.constructor.name === "ZodReadonly" ||
    core.constructor.name === "ZodBranded"
  ) {
    throw new Error(
      `Unsupported Zod wrapper "${core.constructor.name}" at ${path.join(".") || "<root>"}`
    );
  }

  if (core instanceof ZodArray || core instanceof ZodSet) {
    const elementSchema = (
      core instanceof ZodArray ? core._def.element : core._def.valueType
    ) as ZodTypeAny;
    const element = resolveTypeRefs(elementSchema, ctx, path, resolveObject);
    if (element.enumValues) {
      throw new Error(
        `Unsupported collection element enum at ${path.join(".") || "<root>"}`
      );
    }
    return { refs: element.refs };
  }

  throw new Error(
    `Unsupported Zod schema "${core.constructor.name}" at ${path.join(".") || "<root>"}`
  );
}

/**
 * @description Applies one Zod shape property to a model builder as a decorated attribute.
 * @summary Unwraps the property schema, resolves its type references and enum
 * values, creates the appropriate attribute builder (enum instance, array, set,
 * string, number, boolean, bigint, date, typed instance, or untyped object), and
 * translates supported Zod checks into decorator-validation decorators. Applies
 * the property description when present and marks the attribute required unless
 * the schema was optional.
 * @param {ModelBuilder<BuildableModel>} builder - Model builder receiving the attribute.
 * @param {string} prop - Property name being added.
 * @param {ZodTypeAny} schema - Zod schema for the property.
 * @param {ZodToModelContext} ctx - Conversion context shared across the build.
 * @param {string[]} path - Property path used for nested naming and error messages.
 * @param {ResolveObject} resolveObject - Callback resolving nested object schemas to constructors.
 * @returns {void}
 * @throws {Error} When type resolution or check translation encounters an unsupported schema.
 * @function applySchemaToAttribute
 * @memberOf module:as-zod
 */
export function applySchemaToAttribute(
  builder: ModelBuilder<BuildableModel>,
  prop: string,
  schema: ZodTypeAny,
  ctx: ZodToModelContext,
  path: string[],
  resolveObject: ResolveObject
) {
  const { schema: core, optional } = unwrapSchema(schema);
  const description = schemaDescription(schema);
  const resolved = resolveTypeRefs(core, ctx, path, resolveObject);

  let attribute: AttributeBuilder<BuildableModel, any, any>;
  if (resolved.enumValues) {
    attribute = builder.instance(Object as any, prop as any);
    attribute.enum(resolved.enumValues);
  } else if (core instanceof ZodArray) {
    attribute = builder.instance(Array as any, prop as any);
    attribute.list(resolved.refs as any, "Array");
    applyArrayChecks(attribute, core);
  } else if (core instanceof ZodSet) {
    attribute = builder.instance(Set as any, prop as any);
    attribute.list(resolved.refs as any, "Set");
    applySetChecks(attribute, core);
  } else if (core instanceof ZodString) {
    attribute = builder.string(prop as any);
    attribute.type(String);
    applyStringChecks(attribute, core);
  } else if (core instanceof ZodNumber) {
    attribute = builder.number(prop as any);
    attribute.type(Number);
    applyNumberChecks(attribute, core);
  } else if (core instanceof ZodBoolean) {
    attribute = builder.instance(Boolean as any, prop as any);
    attribute.type(Boolean as any);
  } else if (core instanceof ZodBigInt) {
    attribute = builder.bigint(prop as any);
    attribute.type(BigInt as any);
  } else if (core instanceof ZodDate) {
    attribute = builder.date(prop as any);
    attribute.type(Date);
    applyDateChecks(attribute, core);
  } else if (resolved.refs.length) {
    attribute = builder.instance(Object as any, prop as any);
    attribute.type(
      (resolved.refs.length === 1 ? resolved.refs[0] : resolved.refs) as any
    );
  } else {
    attribute = builder.instance(Object as any, prop as any);
  }

  if (description) attribute.description(description);
  if (!optional) attribute.required();
}

export { attachSchemaModelName };

/**
 * @description Accepted references to a Decaf model constructor.
 * @summary A constructor, a lazy zero-argument getter returning the constructor,
 * or an array combining both forms, used when applying model type metadata to
 * generated attributes.
 * @typedef {Constructor|function(): Constructor|Array} TypeRef
 * @memberOf module:as-zod
 */
