/**
 * @description Decaf-ts' Zod compatibility module.
 * @summary Enables two-way conversion between decorated Decaf models and Zod
 * schemas. The package root exposes {@link modelToZod} and {@link zodify} /
 * {@link zodifyValidation} for model-to-Zod translation, {@link zodToModel} for
 * Zod-to-model generation, the {@link zFrom} and {@link zToModel} convenience
 * wrappers, the {@link z} namespace (all of Zod plus `from`/`toModel`), the
 * {@link ZodFrom}, {@link ModelFromZod}, {@link ZodSchemaFor}, {@link ZodShapeFor},
 * {@link ListOf}, and {@link SetOf} type helpers, and the build metadata
 * constants {@link VERSION}, {@link COMMIT}, and {@link FULL_VERSION}.
 * Importing this module deliberately registers the package in Decaf metadata
 * via `Metadata.registerLibrary("@decaf-ts/as-zod", VERSION)`; the root entry
 * is declared in `package.json#sideEffects`. The SAA-5410 explicit-install
 * facade architecture was rejected and reverted, so no `installX()` helper is
 * exposed.
 * @module as-zod
 */
import { Metadata } from "@decaf-ts/decoration";

export * from "./zod";
export { modelToZod, zFrom } from "./to-zod/builder";
export { zodifyValidation } from "./to-zod/checks";
export { zodify } from "./to-zod/builder";
export { zodToModel, zToModel } from "./from-zod/builder";
export * as z from "./z";

/**
 * @description Current version of the as-zod package
 * @summary Stores the semantic version number of the package
 * @const VERSION
 * @memberOf module:as-zod
 */
export const VERSION = "##VERSION##";

/**
 * @description Represents the current commit hash of the module build.
 * @summary Stores the current git commit hash for the package. The build replaces
 * the placeholder with the actual commit hash at publish time.
 * @const COMMIT
 * @memberOf module:as-zod
 */
export const COMMIT = "##COMMIT##";

/**
 * @description Represents the full version string of the module.
 * @summary Stores the semver version and commit hash for the package.
 * The build replaces the placeholder with the actual `<version>-<commit>` value at publish time.
 * @const FULL_VERSION
 * @memberOf module:as-zod
 */
export const FULL_VERSION = "##FULL_VERSION##";

Metadata.registerLibrary("@decaf-ts/as-zod", VERSION);
