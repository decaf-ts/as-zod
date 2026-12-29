![Banner](./workdocs/assets/decaf-logo.svg)

## Decaf-ts as Zod module

Small addon to enable two-way conversion between Models and Zod

> Release docs refreshed on 2025-11-26. See [workdocs/reports/RELEASE_NOTES.md](./workdocs/reports/RELEASE_NOTES.md) for ticket summaries.

![Licence](https://img.shields.io/github/license/decaf-ts/as-zod.svg?style=plastic)
![GitHub language count](https://img.shields.io/github/languages/count/decaf-ts/as-zod?style=plastic)
![GitHub top language](https://img.shields.io/github/languages/top/decaf-ts/as-zod?style=plastic)

[![Build & Test](https://github.com/decaf-ts/as-zod/actions/workflows/jest-coverage.yaml/badge.svg?event=pull_request)](https://github.com/decaf-ts/as-zod/actions/workflows/jest-coverage.yaml)
[![CodeQL](https://github.com/decaf-ts/as-zod/actions/workflows/codeql-analysis.yml/badge.svg)](https://github.com/decaf-ts/as-zod/actions/workflows/codeql-analysis.yml)[![Snyk Analysis](https://github.com/decaf-ts/as-zod/actions/workflows/snyk-analysis.yaml/badge.svg)](https://github.com/decaf-ts/as-zod/actions/workflows/snyk-analysis.yaml)
[![Release](https://github.com/decaf-ts/as-zod/actions/workflows/release-on-merge-pr.yml/badge.svg?event=pull_request)](https://github.com/decaf-ts/as-zod/actions/workflows/release-on-merge-pr.yml)

![Open Issues](https://img.shields.io/github/issues/decaf-ts/as-zod.svg)
![Closed Issues](https://img.shields.io/github/issues-closed/decaf-ts/as-zod.svg)
![Pull Requests](https://img.shields.io/github/issues-pr-closed/decaf-ts/as-zod.svg)
![Maintained](https://img.shields.io/badge/Maintained%3F-yes-green.svg)

![Forks](https://img.shields.io/github/forks/decaf-ts/as-zod.svg)
![Stars](https://img.shields.io/github/stars/decaf-ts/as-zod.svg)
![Watchers](https://img.shields.io/github/watchers/decaf-ts/as-zod.svg)

![Node Version](https://img.shields.io/badge/dynamic/json.svg?url=https%3A%2F%2Fraw.githubusercontent.com%2Fdecaf-ts%2Fas-zod%2Fmaster%2Fpackage.json&label=Node&query=$.engines.node&colorB=blue)
![NPM Version](https://img.shields.io/badge/dynamic/json.svg?url=https%3A%2F%2Fraw.githubusercontent.com%2Fdecaf-ts%2Fas-zod%2Fmaster%2Fpackage.json&label=NPM&query=$.engines.npm&colorB=purple)

Documentation available [here](https://decaf-ts.github.io/as-zod/)

Minimal size: 47.1 KB kb gzipped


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

Schema generation is cached per model constructor: repeated `modelToZod` /
`z.from` calls return the same Zod schema instance while the model's public
metadata and nested model dependencies are unchanged, and rebuild when that
metadata changes. Regex-backed validators (`@pattern`, `@url`, `@email`,
`@password`) accept a `RegExp`, a raw source string, or a `/pattern/flags`
string, and always compile stateless regexes (stateful `g`/`y` flags are
stripped and `lastIndex` reset), so repeated validations are deterministic.

Zod version support: `^0.0.1` targets Zod 3.x; `^1.0.0` (current major) targets
Zod 4.x. The package depends on `zod` `^4.6.7`.

Importing the package entry point registers its library version with
`Metadata.registerLibrary("@decaf-ts/as-zod", VERSION)` in `src/index.ts`.
`package.json#sideEffects` truthfully lists the root entry modules so bundlers
preserve that registration. The SAA-5410 explicit-install facade architecture
(including removal of import-time version registration) was rejected and
reverted; the package has no `installX()` facade and its helpers remain
available directly from the package root. The SAA-5423 to-zod/from-zod module
split, per-constructor schema cache, and stateless regex handling are retained.


### How to Use

- [Initial Setup](./workdocs/tutorials/For%20Developers.md#_initial-setup_)
- [Installation](./workdocs/tutorials/For%20Developers.md#installation)

## Install

```bash
npm install @decaf-ts/as-zod @decaf-ts/decorator-validation @decaf-ts/decoration zod
```

`zod` is a runtime dependency of `@decaf-ts/as-zod`, and the decorators come
from `@decaf-ts/decorator-validation` / `@decaf-ts/decoration`. Importing the
package registers `@decaf-ts/as-zod` with `Metadata.registerLibrary` (the root
entry is listed in `package.json#sideEffects`). There is no `installX()` facade;
all helpers are available directly from the package root (`modelToZod`,
`zodToModel`, `zodify`, `zodifyValidation`, `zFrom`, `zToModel`, and the `z`
namespace). The SAA-5410 explicit-install architecture was rejected and
reverted.

## Model to Zod

Import `z` from `@decaf-ts/as-zod` (not from `zod`) to get Zod's API plus the
`from` and `toModel` helpers:

```ts
import { z } from "@decaf-ts/as-zod";
import {
  Model,
  ModelArg,
  minlength,
  model,
  required,
  type,
} from "@decaf-ts/decorator-validation";

@model()
class Person extends Model {
  @required()
  @type(String)
  @minlength(2)
  name!: string;

  @type(Number)
  age?: number;

  constructor(arg?: ModelArg<Person>) {
    super(arg);
  }
}

const schema = z.from(Person);

schema.parse({ name: "Ada" });          // ok; age is optional
schema.safeParse({ name: "A" }).success; // false (minlength 2)
```

`modelToZod` is the direct helper and accepts either a model class or an
instance:

```ts
import { modelToZod } from "@decaf-ts/as-zod";

const fromClass = modelToZod(Person);
const fromInstance = modelToZod(new Person({ name: "Ada" }));
```

### Schema caching

`modelToZod` and `z.from` cache the generated schema per model constructor
using a fingerprint of the model's public metadata and its referenced nested
models:

- unchanged metadata returns the same schema instance on repeated calls;
- mutating metadata, changing inheritance/prototypes, or changing a nested
  model dependency rebuilds the schema;
- a failed build is not cached, so the model can be converted after the
  metadata is corrected.

```ts
const first = modelToZod(Person);
const second = modelToZod(Person);
second === first; // true while Person's metadata is unchanged
```

### What is mapped from decorators

- `@required()` makes the field required; otherwise the Zod schema is optional.
- `@description(...)` on the class becomes `schema.description`; on a field it
  becomes the field schema description.
- `@type(...)`, `@list(...)`, and `@set(...)` map to primitives, nested models,
  arrays, and sets; multiple types (`@type([String, Number])`) map to a union.
- `@min`, `@max`, `@step` map to Zod number/date bounds and `multipleOf`.
- `@minlength`, `@maxlength` map to string/array/set min/max checks.
- `@enum` maps to `z.enum` (string values), `z.literal`, or a literal union.
- `@pattern`, `@url`, `@email`, `@password` map to regex checks using the
  registered pattern in the decorator metadata. Patterns may be a `RegExp`, a
  raw source string, or a `/pattern/flags` string; stateful `g`/`y` flags are
  stripped and `lastIndex` is reset so repeated parses are deterministic.
- `@date(...)` is treated as a type (`z.date()`), not as a refinement; calling
  `zodifyValidation` with the date validator throws a `TypeError`.

### Nested models and collections

```ts
import { z } from "@decaf-ts/as-zod";
import {
  list,
  Model,
  ModelArg,
  model,
  required,
  set,
  type,
} from "@decaf-ts/decorator-validation";

@model()
class Address extends Model {
  @required()
  @type(String)
  street!: string;

  constructor(arg?: ModelArg<Address>) {
    super(arg);
  }
}

@model()
class Customer extends Model {
  @required()
  @type(String)
  name!: string;

  @type(Address)
  primaryAddress?: Address;

  @type(Array)
  @list(Address)
  addresses?: Address[];

  @type(Set)
  @set(String)
  tags?: Set<string>;

  constructor(arg?: ModelArg<Customer>) {
    super(arg);
  }
}

const customerSchema = z.from(Customer);
```

## Zod to Model

Use `z.toModel(schema, name?)` to generate a Decaf model class from a Zod object
schema. The class name comes from the explicit `name`, then the schema
description, then the generated fallback name:

```ts
import { z } from "@decaf-ts/as-zod";

const userSchema = z
  .object({
    name: z.string().min(2).max(40),
    role: z.enum(["admin", "user"]),
    age: z.number().min(0).optional(),
  })
  .describe("User");

const User = z.toModel(userSchema, "User");
const user = new User({ name: "Ada", role: "admin" });

const roundTrip = z.from(User); // ZodObject with the same constraints
```

Zod support on the inverse path is intentionally bounded:

- The root schema must be a `ZodObject`; anything else throws.
- Supported shapes include strings, numbers, booleans, bigints, dates, objects,
  enums, literals, unions, arrays, sets, and `optional`/`nullable` wrappers.
- Recursive object schemas are supported and produce self-referencing models.
- `ZodDefault`, `ZodCatch`, `ZodReadonly`, and `ZodBranded` wrappers are rejected
  with an error instead of being silently dropped.
- A union that mixes enum/literal values with type refs is rejected.

## Lower-level helpers

```ts
import { z } from "@decaf-ts/as-zod";
import { zodify, zodifyValidation } from "@decaf-ts/as-zod";
import {
  MinValidatorOptions,
  PatternValidatorOptions,
  ValidationKeys,
} from "@decaf-ts/decorator-validation";

zodify("string");                    // ZodString
zodify("date");                      // ZodDate
zodify(["string", "number"]);        // ZodUnion
zodify("array", z.string());         // ZodArray
zodify("set", z.number());           // ZodSet
zodify("Person");                    // resolves a registered @model by name

const minSchema = zodifyValidation(z.number(), ValidationKeys.MIN, {
  [ValidationKeys.MIN]: 3,
} as MinValidatorOptions);

const patternSchema = zodifyValidation(z.string(), ValidationKeys.PATTERN, {
  [ValidationKeys.PATTERN]: "^test$",
} as PatternValidatorOptions);

const flaggedPatternSchema = zodifyValidation(
  z.string(),
  ValidationKeys.PATTERN,
  { [ValidationKeys.PATTERN]: "/^test$/gi" } as PatternValidatorOptions
); // parses /pattern/flags; `g`/`y` are stripped so lastIndex stays 0
```

`zodify` throws `Unzodifiable type: <name>` when a type name is not a primitive,
container, or registered model.

## Type helpers

The package exports compile-time helpers:

- `ZodFrom<M>` — inferred `ZodObject` type for a model constructor.
- `ModelFromZod<S, M>` — constructor type returned by `zodToModel`.
- `ListOf<T>` and `SetOf<T>` — helpers when an explicit collection type is
  needed in model declarations.

```ts
import type { ModelFromZod, ZodFrom } from "@decaf-ts/as-zod";

type PersonSchema = ZodFrom<Person>;
type PersonCtor = ModelFromZod<PersonSchema>;
```

## FAQ and known issues

- **Why does `import { z } from "zod"; z.from(Person)` fail?** `from` and
  `toModel` live on the `z` namespace exported by `@decaf-ts/as-zod`; import `z`
  from this package instead. The upstream Zod 4.6 namespace is frozen and cannot
  be extended.
- **Why is a field optional even though it has `@type(...)`?** Add `@required()`;
  only required fields are non-optional in the generated schema.
- **Why does `zodify("MyModel")` throw "Unzodifiable type"?** The model must be
  decorated with `@model()` and imported before calling `zodify` so it is
  registered.
- **Can I convert a non-object Zod schema to a model?** No. `zodToModel`
  requires a root `ZodObject`.
- **Are `@default`/transforms supported?** No; `ZodDefault`, `ZodCatch`,
  `ZodReadonly`, and `ZodBranded` wrappers are explicitly rejected.
- **Why do repeated `modelToZod` calls return the same schema?** Schemas are
  cached per model constructor and keyed by a fingerprint of the model's public
  metadata and nested dependencies; the cache rebuilds when that metadata
  changes and does not retain failed builds.
- **Why does a `/g` or `/y` pattern not skip matches on repeated validation?**
  Regex-backed validators compile to stateless regexes: `g`/`y` flags are
  stripped and `lastIndex` is reset on the compiled regex.
- **Does the package register itself with Decaf metadata on import?** Yes.
  Importing `@decaf-ts/as-zod` calls
  `Metadata.registerLibrary("@decaf-ts/as-zod", VERSION)` in `src/index.ts`; the
  root entry is declared in `package.json#sideEffects` so bundlers keep that
  call. There is no `installX()` facade — the SAA-5410 explicit-install
  architecture was rejected and reverted (`VERSION`/`COMMIT`/`FULL_VERSION` are
  replaced at build time).

## Coding Principles

- group similar functionality in folders (analog to namespaces but without any namespace declaration)
- one class per file;
- one interface per file (unless interface is just used as a type);
- group types as other interfaces in a types.ts file per folder;
- group constants or enums in a constants.ts file per folder;
- group decorators in a decorators.ts file per folder;
- always import from the specific file, never from a folder or index file (exceptions for dependencies on other packages);
- prefer the usage of established design patters where applicable:
  - Singleton (can be an anti-pattern. use with care);
  - factory;
  - observer;
  - strategy;
  - builder;
  - etc;

## Release Documentation Hooks
Stay aligned with the automated release pipeline by reviewing [Release Notes](./workdocs/reports/RELEASE_NOTES.md) and [Dependencies](./workdocs/reports/DEPENDENCIES.md) after trying these recipes (updated on 2025-11-26).


### Related

[![Decorator Validation Readme Card](https://github-readme-stats.vercel.app/api/pin/?username=decaf-ts&repo=decorator-validation)](https://github.com/decaf-ts/decorator-validation)

[![Decaf Readme Card](https://github-readme-stats.vercel.app/api/pin/?username=decaf-ts&repo=decaf-ts)](https://github.com/decaf-ts/decaf-ts)


### Social

[![LinkedIn](https://img.shields.io/badge/LinkedIn-0077B5?style=for-the-badge&logo=linkedin&logoColor=white)](https://www.linkedin.com/in/decaf-ts/)




#### Languages

![TypeScript](https://img.shields.io/badge/TypeScript-007ACC?style=for-the-badge&logo=typescript&logoColor=white)
![JavaScript](https://img.shields.io/badge/JavaScript-F7DF1E?style=for-the-badge&logo=javascript&logoColor=black)
![NodeJS](https://img.shields.io/badge/Node.js-43853D?style=for-the-badge&logo=node.js&logoColor=white)
![ShellScript](https://img.shields.io/badge/Shell_Script-121011?style=for-the-badge&logo=gnu-bash&logoColor=white)

## Getting help

If you have bug reports, questions or suggestions please [create a new issue](https://github.com/decaf-ts/ts-workspace/issues/new/choose).

## Contributing

I am grateful for any contributions made to this project. Please read [this](./workdocs/tutorials/Contributing.md) to get started.

## Supporting

The first and easiest way you can support it is by [Contributing](./workdocs/tutorials/Contributing.md). Even just finding a typo in the documentation is important.

Financial support is always welcome and helps keep both me and the project alive and healthy.

So if you can, if this project in any way. either by learning something or simply by helping you save precious time, please consider donating.

## License

This project is released under the [Mozilla Public License 2.0](./LICENSE.md).

By developers, for developers...
