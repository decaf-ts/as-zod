import {
  MaxLengthValidatorOptions,
  MaxValidatorOptions,
  MinLengthValidatorOptions,
  MinValidatorOptions,
  PatternValidatorOptions,
  StepValidatorOptions,
  ValidationKeys,
  ValidatorOptions,
} from "@decaf-ts/decorator-validation";
import { z } from "zod";

/**
 * @description Matches slash-delimited regular expression pattern strings.
 * @summary Captures the source between leading and trailing slashes and any
 * trailing regex flags, so `/pattern/flags` strings can be parsed like literals.
 * @const REGEXP_PATTERN
 * @private
 * @memberOf module:as-zod
 */
const REGEXP_PATTERN = /^\/(.+)\/([dgimsuvy]*)$/;

/**
 * @description Matches stateful regular expression flags.
 * @summary Global (`g`) and sticky (`y`) flags mutate `lastIndex` across calls
 * and are stripped so compiled validation patterns stay stateless.
 * @const STATEFUL_REGEXP_FLAGS
 * @private
 * @memberOf module:as-zod
 */
const STATEFUL_REGEXP_FLAGS = /[gy]/g;

/**
 * @description Compiles a validations pattern option into a stateless RegExp.
 * @summary Clones RegExp inputs, parses `/pattern/flags` strings, and treats
 * other strings as a bare regex source. Stateful `g` and `y` flags are stripped
 * and `lastIndex` is reset to `0` so repeated validation calls are deterministic.
 * @param {RegExp | string} pattern - Pattern option from decorator-validation metadata.
 * @returns {RegExp} A fresh regular expression safe for repeated `.test()` calls.
 * @function patternToRegExp
 * @private
 * @memberOf module:as-zod
 */
function patternToRegExp(pattern: RegExp | string): RegExp {
  if (pattern instanceof RegExp) {
    const flags = pattern.flags.replace(STATEFUL_REGEXP_FLAGS, "");
    const regex = new RegExp(pattern.source, flags);
    regex.lastIndex = 0;
    return regex;
  }

  const source = String(pattern);
  const match = REGEXP_PATTERN.exec(source);
  const regex = match
    ? new RegExp(match[1], match[2].replace(STATEFUL_REGEXP_FLAGS, ""))
    : new RegExp(source);
  regex.lastIndex = 0;
  return regex;
}

/**
 * @description Applies one decorator-validation descriptor to a Zod schema.
 * @summary Maps `min`/`max`/`minlength`/`maxlength`/`step` constraints to Zod
 * refinements, translates enum descriptors into `z.enum`, `z.literal`, or a
 * union of literals, and compiles `pattern`/`url`/`email`/`password` patterns
 * through the stateless {@link patternToRegExp} helper. The `date` decorator is
 * rejected because dates are handled through `@type(Date)`, and unknown
 * descriptors return the original schema unchanged.
 * @param {*} zod - Base Zod schema receiving the refinement.
 * @param {string} type - Decorator-validation key describing the constraint.
 * @param {ValidatorOptions} values - Decorator options carrying the constraint value.
 * @returns {*} The refined Zod schema, or the original schema when the
 * descriptor is unknown or carries no enum entries.
 * @throws {TypeError} When `type` is the `date` validator key.
 * @function zodifyValidation
 * @mermaid
 * %%{init: {"theme":"base","themeVariables":{"actorBkg":"#eef4ff","actorBorder":"#a9c4f5","actorTextColor":"#1f2937","activationBkgColor":"#eef4ff","activationBorderColor":"#a9c4f5","signalColor":"#1f2937","signalTextColor":"#1f2937"}}}%%
 * sequenceDiagram
 *   autonumber
 *   participant Caller
 *   participant ZV as zodifyValidation
 *   participant Regex as patternToRegExp
 *   participant Zod as Zod schema
 *   Caller->>ZV: schema, type, values
 *   activate ZV
 *   alt length, range, or step
 *     ZV->>Zod: min / max / multipleOf(value)
 *     activate Zod
 *     Zod-->>ZV: refined schema
 *     deactivate Zod
 *   else enum
 *     ZV->>Zod: enum / literal / union of literals
 *     activate Zod
 *     Zod-->>ZV: refined schema
 *     deactivate Zod
 *   else pattern, url, email, or password
 *     ZV->>Regex: compile PATTERN option
 *     activate Regex
 *     Regex-->>ZV: stateless RegExp
 *     deactivate Regex
 *     ZV->>Zod: regex(pattern)
 *     activate Zod
 *     Zod-->>ZV: refined schema
 *     deactivate Zod
 *   else date
 *     ZV-->>Caller: throw TypeError
 *   else unsupported descriptor
 *     ZV-->>Caller: original schema
 *   end
 *   ZV-->>Caller: refined schema
 *   deactivate ZV
 * @memberOf module:as-zod
 */
export function zodifyValidation(
  zod: any,
  type: string,
  values: ValidatorOptions
) {
  switch (type) {
    case ValidationKeys.MIN:
      return zod.min((values as MinValidatorOptions)[ValidationKeys.MIN]);
    case ValidationKeys.MIN_LENGTH:
      return zod.min(
        (values as MinLengthValidatorOptions)[ValidationKeys.MIN_LENGTH]
      );
    case ValidationKeys.MAX:
      return zod.max((values as MaxValidatorOptions)[ValidationKeys.MAX]);
    case ValidationKeys.MAX_LENGTH:
      return zod.max(
        (values as MaxLengthValidatorOptions)[ValidationKeys.MAX_LENGTH]
      );
    case ValidationKeys.STEP:
      return zod.multipleOf(
        (values as StepValidatorOptions)[ValidationKeys.STEP]
      );
    case ValidationKeys.ENUM: {
      const raw = (values as Record<string, any>)[ValidationKeys.ENUM];
      const entries = Array.isArray(raw) ? raw : Object.values(raw ?? {});
      if (!entries.length) return zod;
      if (entries.every((entry) => typeof entry === "string")) {
        return z.enum(entries as [string, ...string[]]);
      }
      if (entries.length === 1) {
        return z.literal(entries[0]);
      }
      return z.union(entries.map((entry) => z.literal(entry)) as any);
    }
    case ValidationKeys.PATTERN:
    case ValidationKeys.URL:
    case ValidationKeys.EMAIL:
    case ValidationKeys.PASSWORD: {
      const pattern = (values as PatternValidatorOptions)[
        ValidationKeys.PATTERN
      ] as RegExp | string;
      return zod.regex(patternToRegExp(pattern));
    }
    case ValidationKeys.DATE:
      // DATE decorator is handled via @type(Date) and parsing; do not re-wrap here
      throw new TypeError("DATE validator cannot be applied as a refinement");
    default:
      return zod;
  }
}
