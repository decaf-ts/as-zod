import { Metadata, Constructor } from "@decaf-ts/decoration";
import {
  ExtendedMetadata,
  ListMetadata,
  Model,
  TypeMetadata,
  ValidationKeys,
} from "@decaf-ts/decorator-validation";
import type { ZodObject } from "zod";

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
 * @description Cached Zod schema entry for one model constructor.
 * @summary Pairs the content fingerprint the schema was built from with the
 * resulting Zod object schema so stale entries can be detected without
 * recomputing metadata.
 * @property {string} key - Content fingerprint of the constructor and metadata used to build the schema.
 * @property {ZodObject} schema - Zod object schema built from that fingerprint.
 * @interface SchemaCacheEntry
 * @private
 * @memberOf module:as-zod
 */
interface SchemaCacheEntry {
  key: string;
  schema: ZodObject<any>;
}

/**
 * @description Per-constructor schema cache.
 * @summary Weakly maps each model constructor to its last built schema and
 * fingerprint so unchanged models reuse the same Zod object.
 * @const schemaCache
 * @private
 * @memberOf module:as-zod
 */
const schemaCache = new WeakMap<Constructor<any>, SchemaCacheEntry>();

/**
 * @description Stable object identity registry for content fingerprints.
 * @summary Weakly assigns an incrementing numeric id to each object encountered
 * while serializing metadata so repeated references serialize identically.
 * @const objectIds
 * @private
 * @memberOf module:as-zod
 */
const objectIds = new WeakMap<object, number>();

/**
 * @description Next numeric id to assign in {@link objectIds}.
 * @summary Monotonic counter incremented by {@link identityOf}.
 * @private
 * @memberOf module:as-zod
 */
let nextObjectId = 0;

/**
 * @description Built-in constructors excluded from model dependency traversal.
 * @summary JavaScript built-ins are not Decaf models and must not recurse into
 * schema cache fingerprinting.
 * @const BUILTIN_CONSTRUCTORS
 * @private
 * @memberOf module:as-zod
 */
const BUILTIN_CONSTRUCTORS = new Set<unknown>([
  String,
  Number,
  Boolean,
  BigInt,
  Array,
  Set,
  Object,
  Date,
  Function,
  Symbol,
  RegExp,
]);

/**
 * @description Returns the stable numeric identity of an object.
 * @summary Looks up or lazily assigns an id in {@link objectIds} so content
 * fingerprints distinguish distinct object instances while reusing the same id
 * for repeated references.
 * @param {object} value - Object whose identity is requested.
 * @returns {number} Stable positive identity number for the object.
 * @function identityOf
 * @private
 * @memberOf module:as-zod
 */
function identityOf(value: object): number {
  let id = objectIds.get(value);
  if (id === undefined) {
    id = ++nextObjectId;
    objectIds.set(value, id);
  }
  return id;
}

/**
 * @description Deterministically serializes a metadata value into a fingerprint fragment.
 * @summary Encodes primitives by type and value, functions by identity and name,
 * Dates by epoch time, RegExps by source/flags, arrays element-wise, and plain
 * objects by key/value pairs. Tracks visited objects to emit `cycle:<id>` for
 * cycles and falls back to `object:<id>` for non-plain instances.
 * @param {*} value - Metadata value to serialize.
 * @param {Set<object>} seen - Objects currently on the recursion path for cycle detection.
 * @returns {string} Deterministic fingerprint fragment for the value.
 * @function serializeValue
 * @private
 * @memberOf module:as-zod
 */
function serializeValue(value: unknown, seen: Set<object>): string {
  if (value === null) return "null";
  const type = typeof value;
  if (type === "undefined") return "undefined";
  if (type === "string") return `string:${JSON.stringify(value)}`;
  if (type === "number") return `number:${String(value)}`;
  if (type === "boolean") return `boolean:${String(value)}`;
  if (type === "bigint") return `bigint:${String(value)}`;
  if (type === "symbol") return `symbol:${String(value)}`;
  if (type === "function") {
    const fn = value as { name?: string };
    return `function:${identityOf(value as object)}:${fn.name || "anonymous"}`;
  }
  if (value instanceof Date) return `date:${value.getTime()}`;
  if (value instanceof RegExp) return `regexp:${value.source}/${value.flags}`;

  const object = value as object;
  if (seen.has(object)) return `cycle:${identityOf(object)}`;
  seen.add(object);
  try {
    if (Array.isArray(value)) {
      return `[${value.map((entry) => serializeValue(entry, seen)).join(",")}]`;
    }
    const proto = Object.getPrototypeOf(object);
    if (proto === Object.prototype || proto === null) {
      return `{${Object.keys(object as Record<string, unknown>)
        .map(
          (key) =>
            `${JSON.stringify(key)}:${serializeValue(
              (object as Record<string, unknown>)[key],
              seen
            )}`
        )
        .join(",")}}`;
    }
    return `object:${identityOf(object)}`;
  } finally {
    seen.delete(object);
  }
}

/**
 * @description Resolves a possibly lazy type reference.
 * @summary Returns non-functions and constructors unchanged; invokes
 * prototype-less functions as zero-argument factories, returning the original
 * value when invocation throws.
 * @param {*} value - Candidate type, lazy getter, or constructor.
 * @returns {*} Resolved value or the original input.
 * @function safeInvoke
 * @private
 * @memberOf module:as-zod
 */
function safeInvoke(value: unknown) {
  if (typeof value !== "function") return value;
  if ((value as { prototype?: unknown }).prototype) return value;
  try {
    return (value as () => unknown)();
  } catch {
    return value;
  }
}

/**
 * @description Adds a model dependency discovered in decorator metadata.
 * @summary Resolves string model names through {@link Model.get} and invokes
 * lazy references with {@link safeInvoke}; adds resolved non-builtin
 * constructors to the dependency set and ignores unresolved names (reported
 * later when the schema is built).
 * @param {*} candidate - String model name, constructor, or lazy getter.
 * @param {Set<Constructor>} deps - Dependency set collecting resolved model constructors.
 * @returns {void}
 * @function addDependency
 * @private
 * @memberOf module:as-zod
 */
function addDependency(candidate: unknown, deps: Set<Constructor>) {
  if (typeof candidate === "string") {
    try {
      const resolved = Model.get(candidate);
      if (typeof resolved === "function" && !BUILTIN_CONSTRUCTORS.has(resolved))
        deps.add(resolved as Constructor);
    } catch {
      // Unregistered model names are reported when the schema is built.
    }
    return;
  }
  const resolved = safeInvoke(candidate);
  if (typeof resolved === "function" && !BUILTIN_CONSTRUCTORS.has(resolved))
    deps.add(resolved as Constructor);
}

/**
 * @description Collects model constructors referenced by a model's metadata.
 * @summary Scans property design types plus `@type` custom types and `@list`
 * element classes from validation metadata, deduplicating resolved
 * constructors.
 * @param {ExtendedMetadata} metadata - Extended model metadata to inspect.
 * @returns {Constructor[]} Deduplicated dependency model constructors.
 * @function collectDependencies
 * @private
 * @memberOf module:as-zod
 */
function collectDependencies(metadata: ExtendedMetadata<any>): Constructor[] {
  const deps = new Set<Constructor>();
  const properties = metadata.properties as
    | Record<string, unknown>
    | undefined;
  for (const designType of Object.values(properties ?? {})) {
    addDependency(designType, deps);
  }
  const validation = metadata.validation as
    | Record<string, DecoratorData>
    | undefined;
  for (const prop of Object.keys(validation ?? {})) {
    const decoratorData = validation?.[prop] ?? {};
    const typeData = decoratorData[ValidationKeys.TYPE] as
      | TypeMetadata
      | undefined;
    if (typeData) {
      const types = Array.isArray(typeData.customTypes)
        ? typeData.customTypes
        : [typeData.customTypes];
      for (const entry of types) addDependency(entry, deps);
    }
    const listData = decoratorData[ValidationKeys.LIST] as
      | ListMetadata
      | undefined;
    if (listData) {
      const clazz = Array.isArray(listData.clazz)
        ? listData.clazz
        : [listData.clazz];
      for (const entry of clazz) addDependency(entry, deps);
    }
  }
  return [...deps];
}

/**
 * @description Computes a recursive content fingerprint for a model constructor.
 * @summary Identifies the constructor and its name, serializes its metadata, and
 * appends sorted fingerprints of each recursively resolved model dependency.
 * Cycles are replaced with `cycle:<id>` and memoized results are reused within
 * one fingerprint computation.
 * @param {Constructor} ctor - Model constructor being fingerprinted.
 * @param {ExtendedMetadata} metadata - Metadata associated with the constructor.
 * @param {Set<Constructor>} visiting - Constructors currently on the recursion path.
 * @param {Map<Constructor, string>} memo - Fingerprints computed during this pass.
 * @returns {string} Content fingerprint for the constructor and its dependencies.
 * @function metadataKey
 * @private
 * @memberOf module:as-zod
 */
function metadataKey(
  ctor: Constructor<any>,
  metadata: ExtendedMetadata<any>,
  visiting: Set<Constructor<any>>,
  memo: Map<Constructor<any>, string>
): string {
  const memoized = memo.get(ctor);
  if (memoized !== undefined) return memoized;
  if (visiting.has(ctor)) return `cycle:${identityOf(ctor)}`;

  visiting.add(ctor);
  try {
    const dependencies = collectDependencies(metadata)
      .map((dependency) => {
        const dependencyKey = metadataKeyFor(
          dependency,
          visiting,
          memo
        );
        return `dependency:${identityOf(dependency)}:${dependency.name}:${dependencyKey}`;
      })
      .sort();
    const key = `ctor:${identityOf(ctor)}:${ctor.name};metadata:${serializeValue(
      metadata,
      new Set()
    )};dependencies:{${dependencies.join("|")}}`;
    memo.set(ctor, key);
    return key;
  } finally {
    visiting.delete(ctor);
  }
}

/**
 * @description Resolves and fingerprints the metadata of a dependency constructor.
 * @summary Reads metadata through the public {@link Metadata.get} API and
 * delegates to {@link metadataKey}; undeclared models get an
 * `undeclared:<id>:<name>` marker so identity changes still invalidate the
 * parent fingerprint.
 * @param {Constructor} ctor - Dependency model constructor.
 * @param {Set<Constructor>} visiting - Constructors currently on the recursion path.
 * @param {Map<Constructor, string>} memo - Fingerprints computed during this pass.
 * @returns {string} Fingerprint for the dependency metadata.
 * @function metadataKeyFor
 * @private
 * @memberOf module:as-zod
 */
function metadataKeyFor(
  ctor: Constructor<any>,
  visiting: Set<Constructor<any>>,
  memo: Map<Constructor<any>, string>
): string {
  const dependencyMetadata = Metadata.get(ctor as any) as
    | ExtendedMetadata<any>
    | undefined;
  if (!dependencyMetadata)
    return `undeclared:${identityOf(ctor)}:${ctor.name}`;
  return metadataKey(ctor, dependencyMetadata, visiting, memo);
}

/**
 * @description Computes the cache key for a model schema build.
 * @summary Starts a fresh fingerprint pass over the constructor metadata through
 * {@link metadataKey}.
 * @param {Constructor} ctor - Model constructor being cached.
 * @param {ExtendedMetadata} metadata - Current model metadata.
 * @returns {string} Cache fingerprint for the model.
 * @function schemaCacheKey
 * @private
 * @memberOf module:as-zod
 */
function schemaCacheKey(
  ctor: Constructor<any>,
  metadata: ExtendedMetadata<any>
): string {
  return metadataKey(ctor, metadata, new Set(), new Map());
}

/**
 * @description Returns the cached Zod schema for a model, rebuilding it when metadata changes.
 * @summary Computes a content fingerprint from the constructor identity/name and
 * the model metadata, including recursively resolved model dependencies read
 * through the public Metadata API. Returns the cached schema when the
 * fingerprint matches; otherwise invokes `build`, stores the result, and
 * returns the new schema. Failed builds throw before anything is cached, so a
 * later call retries after metadata is fixed.
 * @template M - The Decaf model type described by the constructor and metadata.
 * @param {Constructor<M>} ctor - Model constructor used as the cache key.
 * @param {ExtendedMetadata<M>} metadata - Current extended model metadata.
 * @param {function(): ZodObject} build - Zero-argument factory that constructs a fresh schema.
 * @returns {ZodObject} The cached or newly built Zod object schema.
 * @throws {Error} Propagates any error thrown by `build`; failed builds are not cached.
 * @function getOrBuildModelSchema
 * @mermaid
 * %%{init: {"theme":"base","themeVariables":{"actorBkg":"#eef4ff","actorBorder":"#a9c4f5","actorTextColor":"#1f2937","activationBkgColor":"#eef4ff","activationBorderColor":"#a9c4f5","signalColor":"#1f2937","signalTextColor":"#1f2937"}}}%%
 * sequenceDiagram
 *   autonumber
 *   participant Caller
 *   participant Cache as getOrBuildModelSchema
 *   participant Key as schemaCacheKey
 *   participant Build as build callback
 *   Caller->>Cache: ctor, metadata, build
 *   activate Cache
 *   Cache->>Key: schemaCacheKey(ctor, metadata)
 *   activate Key
 *   Key-->>Cache: content fingerprint
 *   deactivate Key
 *   alt cached fingerprint matches
 *     Cache-->>Caller: cached ZodObject
 *   else cache miss or stale
 *     Cache->>Build: build()
 *     activate Build
 *     Build-->>Cache: ZodObject
 *     deactivate Build
 *     Cache->>Cache: schemaCache.set(ctor, { key, schema })
 *     Cache-->>Caller: new ZodObject
 *   end
 *   deactivate Cache
 * @memberOf module:as-zod
 */
export function getOrBuildModelSchema<M extends Model>(
  ctor: Constructor<M>,
  metadata: ExtendedMetadata<M>,
  build: () => ZodObject<any>
): ZodObject<any> {
  const key = schemaCacheKey(ctor, metadata);
  const cached = schemaCache.get(ctor);
  if (cached && cached.key === key) return cached.schema;

  const schema = build();
  schemaCache.set(ctor, { key, schema });
  return schema;
}
