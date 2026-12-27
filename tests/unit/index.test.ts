import { it } from "@decaf-ts/for-testing";
import { Metadata } from "@decaf-ts/decoration";
import * as entry from "../../src";

describe("package entrypoint", () => {
  it("re-exports symbols without registering the library on import", () => {
    expect(entry.VERSION).toBe("##VERSION##");
    expect(typeof entry.zodify).toBe("function");
    expect(typeof entry.zodToModel).toBe("function");
    expect(Metadata.libraries()["@decaf-ts/as-zod"]).toBeUndefined();

    expect(() =>
      Metadata.registerLibrary("@decaf-ts/as-zod", "0.0.0-test")
    ).not.toThrow();
    expect(Metadata.libraries()["@decaf-ts/as-zod"]).toBe("0.0.0-test");
    expect(() =>
      Metadata.registerLibrary("@decaf-ts/as-zod", "0.0.0-test")
    ).toThrow(/Library already @decaf-ts\/as-zod registered with version 0.0.0-test/);
  });

  it("preserves root exports without leaking cache internals", () => {
    expect(Object.keys(entry).sort()).toEqual([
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
    ]);
    expect(entry).not.toHaveProperty("getOrBuildModelSchema");
    expect(entry).not.toHaveProperty("schemaCache");
    expect(entry).not.toHaveProperty("cache");

    for (const name of [
      "zodify",
      "zodifyValidation",
      "modelToZod",
      "zodToModel",
      "zFrom",
      "zToModel",
    ] as const) {
      expect(typeof entry[name]).toBe("function");
    }

    expect(entry.COMMIT).toBe("##COMMIT##");
    expect(entry.FULL_VERSION).toBe("##FULL_VERSION##");
    expect(entry.z).toBeDefined();
    expect(typeof entry.z.from).toBe("function");
    expect(typeof entry.z.toModel).toBe("function");
    expect(typeof entry.z.ZodObject).toBe("function");
    expect(typeof entry.z.string).toBe("function");
  });
});
