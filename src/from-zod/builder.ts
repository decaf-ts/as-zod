import { Model, ModelBuilder } from "@decaf-ts/decorator-validation";
import { Constructor } from "@decaf-ts/decoration";
import { ZodObject, ZodTypeAny } from "zod";
import {
  attachSchemaModelName,
  BuildableModel,
  BuildState,
  ensureCtorName,
  applySchemaToAttribute,
  modelNameForPath,
  schemaDescription,
  ZodToModelContext,
} from "./checks";

/**
 * @description Creates the shared state for one Zod-to-model conversion.
 * @summary Allocates the schema-state map, recursion guard set, and fallback
 * class-name sequence counter used across nested and recursive object schemas.
 * @returns {ZodToModelContext} A fresh conversion context.
 * @function createContext
 * @private
 * @memberOf module:as-zod
 */
function createContext(): ZodToModelContext {
  return {
    states: new WeakMap(),
    inProgress: new WeakSet(),
    sequence: 0,
  };
}

/**
 * @description Returns or initializes the build state for a Zod schema.
 * @summary Maintains a mutable holder per schema so recursive references can
 * resolve to the generated constructor once it exists. The holder exposes a
 * lazy {@link BuildState.ref} getter that throws when accessed before the
 * constructor has been built.
 * @param {ZodTypeAny} schema - Schema whose build state is requested.
 * @param {ZodToModelContext} ctx - Conversion context holding the state map.
 * @returns {BuildState} The existing or newly created build state.
 * @function getBuildState
 * @private
 * @memberOf module:as-zod
 */
function getBuildState(
  schema: ZodTypeAny,
  ctx: ZodToModelContext
): BuildState<any> {
  const existing = ctx.states.get(schema);
  if (existing) return existing;

  let ctor: Constructor<any> | undefined;
  const state: BuildState<any> = {
    get ctor() {
      return ctor;
    },
    set ctor(value: Constructor<any> | undefined) {
      ctor = value;
    },
    ref: () => {
      if (!ctor) {
        throw new Error("Recursive Zod schema referenced before model build");
      }
      return ctor;
    },
  };
  ctx.states.set(schema, state);
  return state;
}

/**
 * @description Resolves a nested object schema to its model constructor.
 * @summary Reuses an existing constructor, returns the lazy reference while the
 * same schema is still being built to support recursion, and otherwise starts a
 * nested model build with the provided name hint. Passed to
 * {@link applySchemaToAttribute} as the {@link ResolveObject} callback.
 * @param {ZodObject} schema - Nested Zod object schema to resolve.
 * @param {ZodToModelContext} ctx - Conversion context shared across the build.
 * @param {string} nameHint - Fallback class name hint derived from the property path.
 * @returns {Constructor | function(): Constructor} Resolved constructor or lazy reference.
 * @function resolveObjectConstructor
 * @private
 * @memberOf module:as-zod
 */
function resolveObjectConstructor(
  schema: ZodObject<any>,
  ctx: ZodToModelContext,
  nameHint: string
) {
  const state = getBuildState(schema, ctx);
  if (state.ctor) return state.ctor;
  if (ctx.inProgress.has(schema)) return state.ref;
  return buildModelFromSchema(schema, ctx, nameHint);
}

/**
 * @description Builds a Decaf model class from a Zod object schema.
 * @summary Reuses an already built constructor or creates a
 * {@link ModelBuilder}, names it from the explicit name, attached model name,
 * schema description, or generated path fallback, attaches schema descriptions
 * and attributes through {@link applySchemaToAttribute}, builds the class, and
 * records the constructor in the context so recursive references resolve.
 * @param {ZodObject} schema - Zod object schema to convert.
 * @param {ZodToModelContext} ctx - Conversion context shared across the build.
 * @param {string} [explicitName] - Explicit class name override for the root schema.
 * @param {string[]} [path=[]] - Property path used to derive fallback names for nested models.
 * @returns {Constructor} The generated Decaf model constructor.
 * @throws {Error} When a nested recursive schema is referenced before its constructor exists.
 * @function buildModelFromSchema
 * @private
 * @memberOf module:as-zod
 */
function buildModelFromSchema(
  schema: ZodObject<any>,
  ctx: ZodToModelContext,
  explicitName?: string,
  path: string[] = []
) {
  const state = getBuildState(schema, ctx);
  if (state.ctor) return state.ctor;

  ctx.inProgress.add(schema);
  const builder = ModelBuilder.builder<BuildableModel>();
  const name = ensureCtorName(
    schema,
    modelNameForPath(path, `GeneratedModel${++ctx.sequence}`),
    explicitName
  );
  builder.setName(name);

  const description = schemaDescription(schema);
  if (description) {
    builder.description(description);
  }

  for (const [prop, propSchema] of Object.entries(schema.shape)) {
    applySchemaToAttribute(
      builder,
      prop,
      propSchema as ZodTypeAny,
      ctx,
      [...path, prop],
      resolveObjectConstructor
    );
  }

  const ctor = builder.build();
  state.ctor = ctor;

  ctx.inProgress.delete(schema);
  attachSchemaModelName(schema, ctor.name);
  return ctor;
}

/**
 * @description Converts a Zod object schema into a Decaf model class.
 * @summary Requires a `ZodObject` at the root, derives the model class name
 * from the explicit name, attached model name, schema description, or a
 * generated fallback, and recursively converts each shape property into a
 * decorator-configured model attribute. Supported string, number, boolean,
 * bigint, date, array, set, enum, literal, union, object, optional, nullable,
 * and lazy schemas map to equivalent Decaf decorators and requiredness; nested
 * objects become generated model classes and recursive references resolve
 * lazily. Unsupported wrappers, mixed enum/type unions, and unsupported
 * validations throw.
 * @template M - The Decaf model base type of the generated constructor.
 * @param {ZodTypeAny} schema - Root Zod schema to convert; must be a Zod object.
 * @param {string} [name] - Optional class name override for the generated model.
 * @returns {Constructor<M>} The generated Decaf model constructor.
 * @throws {Error} When the root schema is not a `ZodObject`, a schema or
 * wrapper is unsupported, a union mixes enums/literals with types or is empty,
 * or a recursive schema references a constructor before it is built.
 * @function zodToModel
 * @mermaid
 * %%{init: {"theme":"base","themeVariables":{"actorBkg":"#eef4ff","actorBorder":"#a9c4f5","actorTextColor":"#1f2937","activationBkgColor":"#eef4ff","activationBorderColor":"#a9c4f5","signalColor":"#1f2937","signalTextColor":"#1f2937"}}}%%
 * sequenceDiagram
 *   autonumber
 *   participant Caller
 *   participant ZodToModel as zodToModel
 *   participant Builder as buildModelFromSchema
 *   participant Checks as applySchemaToAttribute
 *   participant ModelBuilder as ModelBuilder
 *   Caller->>ZodToModel: schema, name
 *   activate ZodToModel
 *   ZodToModel->>ZodToModel: validate root ZodObject and resolve name
 *   ZodToModel->>Builder: buildModelFromSchema(schema, ctx, explicitName)
 *   activate Builder
 *   loop each schema.shape property
 *     Builder->>Checks: applySchemaToAttribute(builder, prop, propSchema, ctx, path, resolveObjectConstructor)
 *     activate Checks
 *     Checks->>Checks: unwrapSchema and resolveTypeRefs
 *     opt nested ZodObject
 *       Checks->>Builder: resolveObjectConstructor(nestedSchema, ctx, hint)
 *       Builder-->>Checks: nested constructor or lazy reference
 *     end
 *     Checks->>ModelBuilder: configure attribute type and decorators
 *     activate ModelBuilder
 *     ModelBuilder-->>Checks: attribute configured
 *     deactivate ModelBuilder
 *     Checks-->>Builder: attribute applied
 *     deactivate Checks
 *   end
 *   Builder->>ModelBuilder: build()
 *   activate ModelBuilder
 *   ModelBuilder-->>Builder: generated constructor
 *   deactivate ModelBuilder
 *   Builder-->>ZodToModel: generated constructor
 *   deactivate Builder
 *   ZodToModel-->>Caller: Constructor<M>
 *   deactivate ZodToModel
 * @memberOf module:as-zod
 */
export function zodToModel<M extends Model>(
  schema: ZodTypeAny,
  name?: string
): Constructor<M> {
  if (!(schema instanceof ZodObject)) {
    throw new Error(
      `Zod-to-Model conversion requires a ZodObject at the root, received ${schema.constructor.name}`
    );
  }
  const ctx = createContext();
  const explicitName = ensureCtorName(
    schema,
    modelNameForPath([], `GeneratedModel${++ctx.sequence}`),
    name
  );
  return buildModelFromSchema(schema, ctx, explicitName);
}

/**
 * @description Convenience wrapper converting a Zod object schema into a Decaf model class.
 * @summary Delegates to {@link zodToModel}; also exposed as `z.toModel` through
 * the package's {@link module:as-zod.z|z} namespace. The loose `any` return keeps
 * the wrapper usable from generic schema registries.
 * @template M - The Decaf model base type of the generated constructor.
 * @param {ZodTypeAny} schema - Root Zod schema to convert; must be a Zod object.
 * @param {string} [name] - Optional class name override for the generated model.
 * @returns {*} The generated Decaf model constructor.
 * @throws {Error} When the root schema is not a `ZodObject` or contains an
 * unsupported schema, wrapper, or union.
 * @function zToModel
 * @example
 * import { zToModel } from "@decaf-ts/as-zod";
 * const Person = zToModel(z.object({ name: z.string() }), "Person");
 * @memberOf module:as-zod
 */
// Convenience wrapper, also exposed as `z.toModel` via the package's `z` namespace
export function zToModel<M extends Model>(schema: ZodTypeAny, name?: string) {
  return zodToModel<M>(schema, name) as any;
}
