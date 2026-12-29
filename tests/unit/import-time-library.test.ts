import { execFileSync } from "node:child_process";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { Metadata } from "@decaf-ts/decoration";
import * as entry from "../../src";

const PACKAGE_ROOT = resolve(__dirname, "../..");
const PACKAGE_NAME = "@decaf-ts/as-zod";

const ROOT_EXPORTS = [
  "COMMIT",
  "FULL_VERSION",
  "VERSION",
  "modelToZod",
  "z",
  "zFrom",
  "zToModel",
  "zodToModel",
  "zodify",
  "zodifyValidation",
];

const CACHE_INTERNALS = ["getOrBuildModelSchema", "schemaCache", "cache"];

type ModuleKind = "esm" | "cjs";

function probeScript(moduleKind: ModuleKind, body: string): string {
  const importMetadata =
    moduleKind === "esm"
      ? 'import { Metadata } from "@decaf-ts/decoration";'
      : 'const { Metadata } = require("@decaf-ts/decoration");';
  const importEntry =
    moduleKind === "esm"
      ? `import * as mod from ${JSON.stringify(
          pathToFileURL(resolve(PACKAGE_ROOT, "lib/esm/index.js")).href
        )};`
      : `const mod = require(${JSON.stringify(
          resolve(PACKAGE_ROOT, "lib/cjs/index.cjs")
        )});`;
  return [importMetadata, importEntry, body].join("\n");
}

function runFreshProcess(moduleKind: ModuleKind, body: string): any {
  const args =
    moduleKind === "esm"
      ? ["--input-type=module", "-e", probeScript(moduleKind, body)]
      : ["-e", probeScript(moduleKind, body)];
  const output = execFileSync(process.execPath, args, {
    cwd: PACKAGE_ROOT,
    encoding: "utf8",
  });
  return JSON.parse(output.trim());
}

function freshImportProbe(moduleKind: ModuleKind) {
  return runFreshProcess(
    moduleKind,
    `
console.log(JSON.stringify({
  library: Metadata.libraries()[${JSON.stringify(PACKAGE_NAME)}] ?? null,
  version: mod.VERSION,
  exportKeys: Object.keys(mod).sort(),
  cacheInternals: Object.fromEntries(${JSON.stringify(CACHE_INTERNALS)}.map((name) => [name, typeof mod[name]])),
}));
`
  );
}

describe("as-zod import-time library registration", () => {
  it("registers the package library on source import", () => {
    expect(Metadata.libraries()[PACKAGE_NAME]).toBe(entry.VERSION);
  });

  for (const moduleKind of ["esm", "cjs"] as const) {
    it(`registers the library on a fresh ${moduleKind} import`, () => {
      const result = freshImportProbe(moduleKind);

      expect(result.library).toBe(result.version);
      expect(result.exportKeys).toEqual(ROOT_EXPORTS);
      expect(result.cacheInternals).toEqual(
        Object.fromEntries(CACHE_INTERNALS.map((name) => [name, "undefined"]))
      );
    });
  }
});
