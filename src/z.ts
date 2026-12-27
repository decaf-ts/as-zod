import type { Model } from "@decaf-ts/decorator-validation";
import type { Constructor } from "@decaf-ts/decoration";
import type { ZodTypeAny } from "zod";
import { modelToZod } from "./to-zod/builder";
import { zodToModel } from "./from-zod/builder";
import type { ModelFromZod, ZodFrom } from "./zod";

/**
 * @description Zod's full API extended with decaf-ts model conversions.
 * @summary Since zod 4.6 the `z` export is frozen, so `from`/`toModel` can no
 * longer be attached to it. This namespace re-exports everything zod exposes
 * and adds {@link from} and {@link toModel}; the package entrypoint exposes it
 * as the `z` namespace. Import `z` from `@decaf-ts/as-zod` to get Zod together
 * with the Decaf model conversion helpers.
 * @namespace z
 * @memberOf module:as-zod
 */
export * from "zod";

/**
 * @description Builds a Zod object schema from a decorated Decaf model.
 * @summary Converts the model's decorated properties into Zod attributes with
 * the supported validation refinements, producing a cached {@link ZodFrom}
 * schema. Equivalent to calling {@link modelToZod} on the constructor.
 * @template M - The Decaf model type to convert.
 * @param {Constructor<M>} model - The decorated model constructor to convert.
 * @returns {ZodFrom<M>} The Zod object schema describing the model.
 * @throws {Error} When a model property lacks resolvable type metadata or uses
 * an unsupported type.
 * @function from
 * @example
 * const PersonSchema = z.from(Person);
 * const person = PersonSchema.parse({ name: "Ada" });
 * @memberOf module:as-zod.z
 */
export function from<M extends Model>(model: Constructor<M>): ZodFrom<M> {
  return modelToZod(model) as unknown as ZodFrom<M>;
}

/**
 * @description Builds a Decaf model class from a Zod object schema.
 * @summary Converts the root Zod object and its supported attribute checks
 * into a generated Decaf model constructor, preserving descriptions,
 * requiredness, and validation decorators. Equivalent to calling
 * {@link zodToModel} with an explicit generic model type.
 * @template S - The Zod schema type being converted.
 * @template M - The Decaf model base type returned; defaults to {@link Model}.
 * @param {S} schema - The root Zod schema to convert; must be a Zod object.
 * @param {string} [name] - Optional class name override for the generated model.
 * @returns {ModelFromZod<S, M>} The generated Decaf model constructor.
 * @throws {Error} When the root schema is not a Zod object or contains an
 * unsupported schema, wrapper, or union.
 * @function toModel
 * @example
 * const Person = z.toModel(z.object({ name: z.string() }), "Person");
 * @memberOf module:as-zod.z
 */
export function toModel<S extends ZodTypeAny, M extends Model = Model>(
  schema: S,
  name?: string
): ModelFromZod<S, M> {
  return zodToModel<M>(schema, name);
}
