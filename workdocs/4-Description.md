### Description

`@decaf-ts/as-zod` provides two-way conversion between Decaf `Model` classes and
Zod schemas.

- `z.from(ModelClass)` / `modelToZod(model)` build a Zod object schema from a
  decorated model, translating `@required`, descriptions, nested models,
  collections, unions, and the supported decorator-validation rules.
- `z.toModel(schema, name?)` / `zodToModel(schema, name?)` build a Decaf model
  class from a Zod object schema, preserving descriptions, requiredness, and
  supported validation refinements.
- `zodify(...)` and `zodifyValidation(...)` are the lower-level helpers used to
  map a type name or a single validation descriptor to Zod.
- `@decaf-ts/as-zod` exports its own `z` namespace that re-exports all of Zod
  plus the `from`/`toModel` helpers. Since Zod 4.6 the upstream `z` object is
  frozen, so helpers cannot be attached to `import { z } from "zod"`; import
  `z` from `@decaf-ts/as-zod` instead.

Zod version support: `^0.0.1` targets Zod 3.x; `^1.0.0` (current major) targets
Zod 4.x. The package depends on `zod` `^4.6.7`.

The package is side-effect free on import (`sideEffects: false`) and no longer
registers its library version with `Metadata.registerLibrary` on import. There
is no explicit install facade; the cross-package migration notes live at
`workdocs/migrations/SAA-5410-explicit-install-facades.md` in the workspace root.
