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
});
