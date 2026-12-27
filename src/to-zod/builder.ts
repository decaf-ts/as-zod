import {
  Model,
  ModelBuilder,
  AttributeBuilder,
  ModelKeys,
  TypeMetadata,
  Primitives,
  DEFAULT_ERROR_MESSAGES,
  ListMetadata,
  ExtendedMetadata,
  ValidationKeys,
} from "@decaf-ts/decorator-validation";
import { Metadata, Constructor } from "@decaf-ts/decoration";
import { z, ZodAny, ZodTypeAny } from "zod";
import { getOrBuildModelSchema } from "../cache";
import { zodifyValidation } from "./checks";

/**
 * @description Decorator keys handled while building the base attribute schema.
 * @summary Requiredness, type, and date keys configure the base schema itself
 * and are excluded from the validation refinement loop.
 * @const ReservedKeys
 * @private
 * @memberOf module:as-zod
 */
const ReservedKeys = [
  ValidationKeys.REQUIRED,
  ValidationKeys.TYPE,
  ValidationKeys.DATE,
  ModelKeys.TYPE,
] as const;

/**
 * @description Checks whether a decorator key is handled as base attribute configuration.
 * @summary Members of {@link ReservedKeys} are applied while creating the base
 * schema and must not be passed to {@link zodifyValidation}.
 * @param {string} el - Decorator metadata key to test.
 * @returns {boolean} True when the key is reserved.
 * @function isReservedKey
 * @private
 * @memberOf module:as-zod
 */
function isReservedKey(el: string) {
  return ReservedKeys.includes(el as any);
}

/**
 * @description Bag of decorator metadata values keyed by validation key.
 * @summary Untyped record used to read decorator-validation metadata attached
 * to a model property.
 * @typedef {Record<string, any>} DecoratorData
 * @private
 * @memberOf module:as-zod
 */
type DecoratorData = Record<string, any>;

/**
 * @description Non-enumerable property key storing the source model class name.
 * @summary Generated Zod object schemas keep the original model class name under
 * this symbol-like string so a round trip through {@link zodToModel} can
 * restore the class name without exposing it in the schema definition.
 * @const AS_ZOD_MODEL_NAME
 * @memberOf module:as-zod
 */
export const AS_ZOD_MODEL_NAME = "__decafModelName";

/**
 * @description Reads the model class name attached to a Zod schema.
 * @summary Returns the value stored under {@link AS_ZOD_MODEL_NAME}, or
 * `undefined` when the schema was not produced from a Decaf model.
 * @param {ZodTypeAny} schema - Zod schema to inspect.
 * @returns {string | undefined} Attached model class name, when present.
 * @function schemaModelName
 * @memberOf module:as-zod
 */
export function schemaModelName(schema: ZodTypeAny) {
  return (schema as any)[AS_ZOD_MODEL_NAME] as string | undefined;
}

/**
 * @description Attaches a model class name to a Zod schema.
 * @summary Defines a non-enumerable, configurable, writable property keyed by
 * {@link AS_ZOD_MODEL_NAME} so the schema closes over its source model name
 * without affecting enumeration or Zod parsing.
 * @param {ZodTypeAny} schema - Zod schema receiving the model name.
 * @param {string} name - Model class name to remember.
 * @returns {void}
 * @function attachSchemaModelName
 * @memberOf module:as-zod
 */
export function attachSchemaModelName(schema: ZodTypeAny, name: string) {
  Object.defineProperty(schema, AS_ZOD_MODEL_NAME, {
    value: name,
    enumerable: false,
    configurable: true,
    writable: true,
  });
}

/**
 * @description Builds the Zod schema for one decorator-configured model attribute.
 * @summary Extends decorator-validation's AttributeBuilder for the model-to-Zod
 * direction. Resolves the attribute's declared custom types (including lazy type
 * getters) and optional list element type, composes them through {@link zodify},
 * applies each non-reserved validation refinement through
 * {@link zodifyValidation}, marks unrequired attributes optional, and attaches
 * the property description when present.
 * @template M - The Decaf model type owning the attribute.
 * @template N - The attribute key type.
 * @param {ModelBuilder<M>} parent - Parent model builder that owns this attribute.
 * @param {N} attr - Attribute key being built.
 * @param {Constructor} [declaredType] - Declared property constructor, when known.
 * @param {Record<string, any>} decoratorData - Decorator metadata for the attribute.
 * @param {string} [description] - Optional attribute description applied to the schema.
 * @class ZodAttributeBuilder
 * @extends {AttributeBuilder<M, N, Constructor | undefined>}
 */
class ZodAttributeBuilder<
  M extends Model,
  N extends keyof M,
> extends AttributeBuilder<M, N, Constructor | undefined> {
  /**
   * @description Decorator metadata copied for this attribute.
   * @private
   */
  private readonly decoratorData: DecoratorData;

  /**
   * @description Optional attribute description applied to the built schema.
   * @private
   */
  private readonly attributeDescription?: string;

  constructor(
    parent: ModelBuilder<M>,
    attr: N,
    declaredType: Constructor | undefined,
    decoratorData: DecoratorData,
    description?: string
  ) {
    super(parent, attr, declaredType as Constructor | undefined);
    this.decoratorData = decoratorData;
    this.attributeDescription = description;
  }

  /**
   * @description Resolves a possibly lazy type reference.
   * @summary Returns non-functions and constructors unchanged, invokes
   * prototype-less functions as zero-argument factories, and falls back to the
   * original value when invocation throws.
   * @param {*} value - Candidate type, lazy getter, or constructor.
   * @returns {*} Resolved value or the original input.
   * @private
   */
  private safeInvoke(value: unknown) {
    if (typeof value !== "function") {
      return value;
    }
    if ((value as { prototype?: unknown }).prototype) {
      return value;
    }
    try {
      return (value as () => unknown)();
    } catch {
      return value;
    }
  }

  /**
   * @description Derives a type name from a metadata type reference.
   * @summary Uses strings directly, function names (falling back to source
   * text), an object's `name` property when present, and finally `String(value)`.
   * @param {*} value - Type reference to name.
   * @returns {string} Display name passed to {@link zodify}.
   * @private
   */
  private typeName(value: unknown): string {
    if (typeof value === "string") {
      return value;
    }
    if (typeof value === "function") {
      return value.name || value.toString();
    }
    if (value && typeof value === "object" && "name" in (value as any)) {
      const name = (value as { name?: string }).name;
      if (name) return name;
    }
    return String(value);
  }

  /**
   * @description Normalizes custom type metadata into resolved type names.
   * @summary Accepts a single or array `customTypes` value, resolves lazy
   * entries with {@link safeInvoke}, and maps each through {@link typeName}.
   * @param {*} input - Custom type metadata from the `@type` decorator.
   * @returns {string[]} Resolved type names in metadata order.
   * @private
   */
  private normalizeTypes(input: TypeMetadata["customTypes"]): string[] {
    const asArray = Array.isArray(input) ? input : [input];
    return asArray.map((entry) => {
      const resolved = this.safeInvoke(entry);
      return this.typeName(resolved);
    });
  }

  /**
   * @description Resolves list element class metadata into type names.
   * @summary Accepts a single or array `clazz` value from `@list`, resolves
   * lazy entries with {@link safeInvoke}, and maps each through {@link typeName}.
   * @param {ListMetadata} listMeta - List decorator metadata.
   * @returns {string[]} Resolved element type names.
   * @private
   */
  private resolveListTypes(listMeta: ListMetadata) {
    const classes = Array.isArray(listMeta.clazz)
      ? listMeta.clazz
      : [listMeta.clazz];
    return classes.map((clazz) => {
      const resolved = this.safeInvoke(clazz);
      return this.typeName(resolved);
    });
  }

  /**
   * @description Builds the Zod schema for this attribute.
   * @summary Returns `undefined` when the attribute has no decorator metadata and
   * throws when required type metadata is missing. The base schema combines the
   * normalized custom types with the optional list element schema, then applies
   * every non-reserved validation refinement, wraps the result as optional when
   * the attribute is not required, and attaches the description when present.
   * @returns {ZodTypeAny | undefined} The built attribute schema, or `undefined` for undecorated attributes.
   * @throws {Error} When decorator metadata exists without type information.
   */
  buildSchema() {
    if (!Object.keys(this.decoratorData).length) {
      return undefined;
    }

    const typeData = this.decoratorData[ValidationKeys.TYPE] as
      | TypeMetadata
      | undefined;

    if (!typeData) {
      throw new Error(`Missing type information`);
    }

    let zodSchema = zodify(
      this.normalizeTypes(typeData.customTypes),
      this.decoratorData[ValidationKeys.LIST]
        ? zodify(
            this.resolveListTypes(
              this.decoratorData[ValidationKeys.LIST] as ListMetadata
            )
          )
        : ZodAny
    );

    for (const [key, props] of Object.entries(this.decoratorData).filter(
      ([k]) => !isReservedKey(k)
    )) {
      zodSchema = zodifyValidation(zodSchema, key, props);
    }

    if (!this.decoratorData[ValidationKeys.REQUIRED]) {
      zodSchema = zodSchema.optional();
    }

    if (this.attributeDescription) {
      zodSchema = zodSchema.describe(this.attributeDescription);
    }

    return zodSchema;
  }
}

/**
 * @description Builds a Zod object schema from a Decaf model's metadata.
 * @summary Extends decorator-validation's ModelBuilder for the model-to-Zod
 * direction. Walks the model's exported attributes, synthesizes missing type
 * metadata from design types, delegates each attribute schema build to
 * {@link ZodAttributeBuilder}, and assembles a `z.object` with the model class
 * description attached when present.
 * @template M - The Decaf model type being converted.
 * @template META - The extended metadata type for the model.
 * @param {Constructor<M>} target - Model constructor whose attributes are converted.
 * @param {META} metadata - Extended metadata for the model.
 * @class ZodModelBuilder
 * @extends {ModelBuilder<M>}
 * @example
 * const builder = new ZodModelBuilder(Person, Metadata.get(Person) as any);
 * const schema = builder.toZodObject();
 */
class ZodModelBuilder<
  M extends Model,
  META extends ExtendedMetadata<M>,
> extends ModelBuilder<M> {
  constructor(
    private readonly target: Constructor<M>,
    private readonly metadata: META
  ) {
    super();
  }

  /**
   * @description Returns the decorator metadata used to build one property schema.
   * @summary Shallow-copies the property's validation metadata and synthesizes a
   * `type` descriptor from the design-type property metadata when no explicit
   * `@type` metadata is present, allowing undecorated but typed properties to
   * still receive a Zod schema.
   * @param {string} prop - Property key being inspected.
   * @returns {Record<string, any>} Decorator metadata copy for the property.
   * @private
   */
  private decoratorDataFor(prop: keyof M) {
    const validations =
      ((this.metadata.validation as Record<keyof M, DecoratorData>) ??
        ({} as Record<keyof M, DecoratorData>))[prop] ?? {};
    const decoratorData: DecoratorData = { ...validations };

    if (!decoratorData[ValidationKeys.TYPE]) {
      const designType = (
        this.metadata.properties as
          | Record<string, Constructor | { name?: string }>
          | undefined
      )?.[prop as string];
      const typeName =
        typeof designType === "function"
          ? designType.name
          : typeof designType?.name === "string"
            ? designType.name
            : undefined;
      if (typeName) {
        decoratorData[ValidationKeys.TYPE] = {
          customTypes: [typeName],
          message: DEFAULT_ERROR_MESSAGES.TYPE,
          description: "defines the accepted types for the attribute",
        } as unknown as TypeMetadata;
      }
    }

    return decoratorData;
  }

  /**
   * @description Converts the model's attributes into a Zod object schema.
   * @summary Iterates the model's registered attributes, skipping non-string
   * keys, `constructor`, underscore-prefixed internals, methods, and properties
   * with no decorator metadata. Each remaining property is built with
   * {@link ZodAttributeBuilder}; the resulting shape is wrapped in `z.object`
   * and described with the model-level description when available.
   * @returns {ZodObject} Zod object schema describing the model attributes.
   */
  toZodObject() {
    const result: Record<string, any> = {};
    const properties = Model.getAttributes(this.target);
    if (Array.isArray(properties) && properties.length) {
      for (const prop of properties) {
        if (
          typeof prop !== "string" ||
          prop === "constructor" ||
          prop.startsWith("_")
        ) {
          continue;
        }

        if (typeof (this.target as any)[prop] === "function") {
          continue;
        }

        const decoratorData = this.decoratorDataFor(prop as keyof M);
        if (!Object.keys(decoratorData).length) continue;

        const attributeBuilder = new ZodAttributeBuilder(
          this as ModelBuilder<M>,
          prop as keyof M,
          (this.metadata.properties as Record<string, Constructor>)?.[
            prop as string
          ],
          decoratorData,
          (this.metadata.description as Record<string, string> | undefined)?.[
            prop as string
          ]
        );
        const schema = attributeBuilder.buildSchema();
        if (schema) {
          result[prop] = schema;
        }
      }
    }

    const description = (
      this.metadata.description as Record<string, string> | undefined
    )?.class;
    const objectSchema = z.object(result);
    return description ? objectSchema.describe(description) : objectSchema;
  }
}

/**
 * @description Converts one or more Decaf type names into a Zod schema.
 * @summary Maps Decaf primitives (`string`, `number`, `bigint`, `boolean`),
 * dates, `object`/`any`/`unknown`, `array` and `set` containers using the
 * supplied element schema, and registered model names resolved through
 * {@link Model.get} and converted with {@link modelToZod}. Multiple type names
 * are combined with `.or()` as a union; `set` schemas expose a non-enumerable
 * `valueSchema` getter for compatibility.
 * @param {string | string[]} type - One or more Decaf type names to convert.
 * @param {*} [zz=ZodAny] - Element schema used for `array` and `set` container types.
 * @returns {*} The resulting Zod schema; multiple type names produce a union.
 * @throws {Error} When a type name is not a built-in or registered model, or when
 * a nested model conversion fails (with the original error as `cause`).
 * @function zodify
 * @mermaid
 * %%{init: {"theme":"base","themeVariables":{"actorBkg":"#eef4ff","actorBorder":"#a9c4f5","actorTextColor":"#1f2937","activationBkgColor":"#eef4ff","activationBorderColor":"#a9c4f5","signalColor":"#1f2937","signalTextColor":"#1f2937"}}}%%
 * sequenceDiagram
 *   autonumber
 *   participant Caller
 *   participant Zodify as zodify
 *   participant Registry as Model registry
 *   participant ToZod as modelToZod
 *   participant Zod as zod
 *   Caller->>Zodify: type, elementSchema
 *   activate Zodify
 *   loop each type name
 *     alt primitive, date, container, object, any, or unknown
 *       Zodify->>Zod: build matching schema
 *       activate Zod
 *       Zod-->>Zodify: schema
 *       deactivate Zod
 *     else registered model name
 *       Zodify->>Registry: Model.get(type)
 *       activate Registry
 *       Registry-->>Zodify: model constructor or undefined
 *       deactivate Registry
 *       alt model registered
 *         Zodify->>ToZod: modelToZod(model)
 *         activate ToZod
 *         ToZod-->>Zodify: ZodObject
 *         deactivate ToZod
 *       else not registered
 *         Zodify-->>Caller: throw Error("Unzodifiable type: ...")
 *       end
 *     end
 *   end
 *   Zodify-->>Caller: schema (union when multiple names)
 *   deactivate Zodify
 * @memberOf module:as-zod
 */
export function zodify(type: string | string[], zz: any = ZodAny) {
  type = typeof type === "string" ? [type] : type;

  function innerZodify(type: string) {
    switch (type.toLowerCase()) {
      case Primitives.STRING:
        return z.string();
      case Primitives.NUMBER:
        return z.number();
      case Primitives.BIGINT:
        return z.bigint();
      case Primitives.BOOLEAN:
        return z.boolean();
      case ValidationKeys.DATE:
        return z.date();
      case "object":
        return z.any();
      case "any":
        return z.any();
      case "unknown":
        return z.unknown();
      case Array.name.toLowerCase():
        return z.array(zz);
      case Set.name.toLowerCase(): {
        const setSchema = z.set(zz);
        if (typeof (setSchema as any).valueSchema === "undefined") {
          Object.defineProperty(setSchema, "valueSchema", {
            get: () => (setSchema as any)._def?.valueType,
            enumerable: false,
            configurable: true,
          });
        }
        return setSchema;
      }
      default: {
        const m = Model.get(type);
        if (!m) {
          throw new Error(`Unzodifiable type: ${type}`);
        }
        try {
          const zz = modelToZod(m);
          return zz;
        } catch (e: unknown) {
          throw new Error(`Failed to zodify model ${type}: ${e}`, { cause: e });
        }
      }
    }
  }

  let zod: any;
  for (const t of type) {
    zod = zod ? zod.or(innerZodify(t)) : innerZodify(t);
  }

  return zod;
}

/**
 * @description Converts a Decaf model class or instance into a Zod object schema.
 * @summary Resolves the model constructor and its metadata (defaulting to empty
 * metadata when the model is not registered), then delegates to
 * {@link getOrBuildModelSchema} so unchanged metadata reuses the cached schema
 * while metadata, constructor name, prototype, or nested dependency changes
 * rebuild it. New schemas are produced by {@link ZodModelBuilder} and carry the
 * source model name via {@link attachSchemaModelName}.
 * @template M - The Decaf model type being converted.
 * @template META - The extended metadata type for the model.
 * @param {M | Constructor<M>} model - Model instance or constructor to convert.
 * @returns {ZodObject} The cached or newly built Zod object schema.
 * @throws {Error} When a decorated property lacks resolvable type metadata or
 * uses an unsupported type.
 * @function modelToZod
 * @mermaid
 * %%{init: {"theme":"base","themeVariables":{"actorBkg":"#eef4ff","actorBorder":"#a9c4f5","actorTextColor":"#1f2937","activationBkgColor":"#eef4ff","activationBorderColor":"#a9c4f5","signalColor":"#1f2937","signalTextColor":"#1f2937"}}}%%
 * sequenceDiagram
 *   autonumber
 *   participant Caller
 *   participant ModelToZod as modelToZod
 *   participant Cache as getOrBuildModelSchema
 *   participant Builder as ZodModelBuilder
 *   Caller->>ModelToZod: model (instance or constructor)
 *   activate ModelToZod
 *   ModelToZod->>ModelToZod: resolve constructor and metadata
 *   ModelToZod->>Cache: getOrBuildModelSchema(ctor, metadata, build)
 *   activate Cache
 *   alt cached fingerprint matches
 *     Cache-->>ModelToZod: cached ZodObject
 *   else cache miss or metadata changed
 *     Cache->>Builder: toZodObject()
 *     activate Builder
 *     Builder-->>Cache: ZodObject
 *     deactivate Builder
 *     Cache->>Cache: attachSchemaModelName and store schema
 *     Cache-->>ModelToZod: new ZodObject
 *   end
 *   deactivate Cache
 *   ModelToZod-->>Caller: ZodObject
 *   deactivate ModelToZod
 * @memberOf module:as-zod
 */
export function modelToZod<M extends Model, META extends ExtendedMetadata<M>>(
  model: M | Constructor<M>
) {
  const ctor =
    model instanceof Model ? (model.constructor as Constructor<M>) : model;
  const fullMeta: META = ((Metadata.get(ctor as any) as META | undefined) ?? {
    validation: {},
    properties: {},
    description: {},
  }) as META;
  return getOrBuildModelSchema(ctor, fullMeta, () => {
    const builder = new ZodModelBuilder(ctor as Constructor<M>, fullMeta);
    const schema = builder.toZodObject();
    attachSchemaModelName(schema, ctor.name);
    return schema;
  });
}

/**
 * @description Convenience wrapper converting a Decaf model constructor to a Zod schema.
 * @summary Delegates to {@link modelToZod}; also exposed as `z.from` through the
 * package's {@link module:as-zod.z|z} namespace. The loose `any` return keeps
 * the wrapper usable from generic model registries.
 * @template M - The Decaf model type being converted.
 * @param {Constructor<M>} model - Decorated model constructor to convert.
 * @returns {*} The Zod object schema for the model.
 * @throws {Error} When a decorated property lacks resolvable type metadata or
 * uses an unsupported type.
 * @function zFrom
 * @example
 * import { zFrom } from "@decaf-ts/as-zod";
 * const PersonSchema = zFrom(Person);
 * @memberOf module:as-zod
 */
// Convenience wrapper, also exposed as `z.from` via the package's `z` namespace
export function zFrom<M extends Model>(model: Constructor<M>) {
  return modelToZod(model) as any;
}
