import { it } from "@decaf-ts/for-testing";
import {
  DEFAULT_PATTERNS,
  Model,
  ModelArg,
  model,
  pattern,
  PatternValidatorOptions,
  required,
  type,
  ValidationKeys,
} from "@decaf-ts/decorator-validation";
import { modelToZod, z, zodifyValidation } from "../../src";

function regexPatternOf(schema: z.ZodString): RegExp {
  const checks = ((schema as any)._def.checks ?? []) as any[];
  const def = checks
    .map((entry) => entry?._zod?.def ?? entry?.def ?? entry)
    .find(
      (entry) =>
        entry?.check === "string_format" &&
        entry?.format === "regex" &&
        entry?.pattern instanceof RegExp
    );
  expect(def).toBeDefined();
  return def.pattern as RegExp;
}

describe("zod regex checks", () => {
  it("parses /pattern/flags strings and strips stateful flags", () => {
    const globalSchema = zodifyValidation(z.string(), ValidationKeys.PATTERN, {
      [ValidationKeys.PATTERN]: "/^hello$/g",
    } as PatternValidatorOptions);
    const globalPattern = regexPatternOf(globalSchema);
    expect(globalPattern.global).toBe(false);
    expect(globalPattern.sticky).toBe(false);
    expect(globalPattern.lastIndex).toBe(0);
    expect(globalSchema.safeParse("hello").success).toBe(true);
    expect(globalSchema.safeParse("hello").success).toBe(true);
    expect(globalSchema.safeParse("world").success).toBe(false);
    expect(globalPattern.lastIndex).toBe(0);

    const ignoreCaseSchema = zodifyValidation(
      z.string(),
      ValidationKeys.PATTERN,
      {
        [ValidationKeys.PATTERN]: "/^hello$/i",
      } as PatternValidatorOptions
    );
    const ignoreCasePattern = regexPatternOf(ignoreCaseSchema);
    expect(ignoreCasePattern.flags).toBe("i");
    expect(ignoreCaseSchema.safeParse("HELLO").success).toBe(true);
    expect(ignoreCaseSchema.safeParse("hello").success).toBe(true);
    expect(ignoreCaseSchema.safeParse("world").success).toBe(false);
    expect(ignoreCasePattern.lastIndex).toBe(0);

    const stickySchema = zodifyValidation(z.string(), ValidationKeys.PATTERN, {
      [ValidationKeys.PATTERN]: "/^hello$/y",
    } as PatternValidatorOptions);
    const stickyPattern = regexPatternOf(stickySchema);
    expect(stickyPattern.global).toBe(false);
    expect(stickyPattern.sticky).toBe(false);
    expect(stickySchema.safeParse("hello").success).toBe(true);

    const combinedSchema = zodifyValidation(z.string(), ValidationKeys.PATTERN, {
      [ValidationKeys.PATTERN]: "/^hello$/gi",
    } as PatternValidatorOptions);
    const combinedPattern = regexPatternOf(combinedSchema);
    expect(combinedPattern.global).toBe(false);
    expect(combinedPattern.sticky).toBe(false);
    expect(combinedPattern.ignoreCase).toBe(true);
    expect(combinedSchema.safeParse("HeLLo").success).toBe(true);
    expect(combinedSchema.safeParse("HeLLo").success).toBe(true);
    expect(combinedSchema.safeParse("HeLLo").success).toBe(true);
    expect(combinedPattern.lastIndex).toBe(0);
  });

  it("leaves lastIndex unchanged across repeated safeParse calls", () => {
    const schema = zodifyValidation(z.string(), ValidationKeys.PATTERN, {
      [ValidationKeys.PATTERN]: "/^abc$/g",
    } as PatternValidatorOptions);
    const compiled = regexPatternOf(schema);

    for (let i = 0; i < 3; i++) {
      expect(schema.safeParse("abc").success).toBe(true);
      expect(compiled.lastIndex).toBe(0);
    }
    expect(schema.safeParse("abcd").success).toBe(false);
    expect(compiled.lastIndex).toBe(0);
  });

  it("handles direct RegExp inputs without sharing state", () => {
    const source = /^abc$/g;
    expect(source.test("abc")).toBe(true);
    expect(source.lastIndex).toBe(3);

    const schema = zodifyValidation(z.string(), ValidationKeys.PATTERN, {
      [ValidationKeys.PATTERN]: source,
    } as PatternValidatorOptions);
    const compiled = regexPatternOf(schema);
    expect(compiled).not.toBe(source);
    expect(compiled.global).toBe(false);
    expect(compiled.lastIndex).toBe(0);
    expect(schema.safeParse("abc").success).toBe(true);
    expect(schema.safeParse("abc").success).toBe(true);
    expect(schema.safeParse("abcd").success).toBe(false);
    expect(compiled.lastIndex).toBe(0);

    const caseInsensitive = zodifyValidation(
      z.string(),
      ValidationKeys.PATTERN,
      {
        [ValidationKeys.PATTERN]: /^abc$/i,
      } as PatternValidatorOptions
    );
    const compiledInsensitive = regexPatternOf(caseInsensitive);
    expect(compiledInsensitive.flags).toBe("i");
    expect(caseInsensitive.safeParse("ABC").success).toBe(true);
    expect(caseInsensitive.safeParse("ABC").success).toBe(true);
    expect(compiledInsensitive.lastIndex).toBe(0);

    const sticky = zodifyValidation(z.string(), ValidationKeys.PASSWORD, {
      [ValidationKeys.PATTERN]: /^Abc123$/y,
    } as PatternValidatorOptions);
    const compiledSticky = regexPatternOf(sticky);
    expect(compiledSticky.sticky).toBe(false);
    expect(sticky.safeParse("Abc123").success).toBe(true);
  });

  it("validates emails, URLs, and passwords using non-global defaults", () => {
    const emailSchema = zodifyValidation(z.string(), ValidationKeys.EMAIL, {
      [ValidationKeys.PATTERN]: DEFAULT_PATTERNS.EMAIL.toString(),
    } as PatternValidatorOptions);
    expect(regexPatternOf(emailSchema).global).toBe(false);
    for (let i = 0; i < 3; i++) {
      expect(emailSchema.safeParse("user@example.com").success).toBe(true);
      expect(emailSchema.safeParse("not-an-email").success).toBe(false);
    }
    expect(regexPatternOf(emailSchema).lastIndex).toBe(0);

    const urlSchema = zodifyValidation(z.string(), ValidationKeys.URL, {
      [ValidationKeys.PATTERN]: DEFAULT_PATTERNS.URL.toString(),
    } as PatternValidatorOptions);
    const urlPattern = regexPatternOf(urlSchema);
    expect(urlPattern.global).toBe(false);
    expect(urlPattern.ignoreCase).toBe(true);
    for (let i = 0; i < 3; i++) {
      expect(
        urlSchema.safeParse("https://example.com/path?q=1").success
      ).toBe(true);
      expect(urlSchema.safeParse("not a url").success).toBe(false);
    }
    expect(urlPattern.lastIndex).toBe(0);

    const passwordSchema = zodifyValidation(
      z.string(),
      ValidationKeys.PASSWORD,
      {
        [ValidationKeys.PATTERN]:
          DEFAULT_PATTERNS.PASSWORD.CHAR8_ONE_OF_EACH.toString(),
      } as PatternValidatorOptions
    );
    const passwordPattern = regexPatternOf(passwordSchema);
    expect(passwordPattern.global).toBe(false);
    for (let i = 0; i < 3; i++) {
      expect(passwordSchema.safeParse("Abcd1234!").success).toBe(true);
      expect(passwordSchema.safeParse("weak").success).toBe(false);
      expect(passwordSchema.safeParse("Abcd1234").success).toBe(false);
    }
    expect(passwordPattern.lastIndex).toBe(0);
  });

  it("strips stateful flags for decorated model patterns", () => {
    @model()
    class StatefulPatternModel extends Model {
      @required()
      @type(String)
      @pattern(/^[A-Z]{3}$/g)
      code!: string;

      constructor(arg?: ModelArg<StatefulPatternModel>) {
        super(arg);
      }
    }

    const schema = modelToZod(StatefulPatternModel);
    const field = schema.shape.code as z.ZodString;
    const compiled = regexPatternOf(field);
    expect(compiled.global).toBe(false);
    expect(compiled.sticky).toBe(false);

    for (let i = 0; i < 3; i++) {
      expect(schema.safeParse({ code: "ABC" }).success).toBe(true);
      expect(compiled.lastIndex).toBe(0);
    }
    expect(schema.safeParse({ code: "abc" }).success).toBe(false);
    expect(compiled.lastIndex).toBe(0);
  });
});
