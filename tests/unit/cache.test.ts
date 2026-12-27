import { it } from "@decaf-ts/for-testing";
import {
  ExtendedMetadata,
  Model,
  ModelArg,
  model,
  required,
  type,
  minlength,
  ValidationKeys,
} from "@decaf-ts/decorator-validation";
import { description, Metadata } from "@decaf-ts/decoration";
import { modelToZod, z } from "../../src";

describe("schema cache", () => {
  it("returns the same schema instance for unchanged metadata", () => {
    @model()
    class StableSchemaModel extends Model {
      @required()
      @type(String)
      @minlength(2)
      name!: string;

      constructor(arg?: ModelArg<StableSchemaModel>) {
        super(arg);
      }
    }

    const first = modelToZod(StableSchemaModel);
    const second = modelToZod(StableSchemaModel);
    const viaZ = z.from(StableSchemaModel);

    expect(second).toBe(first);
    expect(viaZ).toBe(first);
    expect(first.safeParse({ name: "ab" }).success).toBe(true);
  });

  it("rebuilds when own validation metadata changes", () => {
    @model()
    class ValidationMutationModel extends Model {
      @required()
      @type(String)
      @minlength(2)
      name!: string;

      constructor(arg?: ModelArg<ValidationMutationModel>) {
        super(arg);
      }
    }

    const before = modelToZod(ValidationMutationModel);
    expect(before.safeParse({ name: "ab" }).success).toBe(true);

    const meta = Metadata.get(
      ValidationMutationModel
    ) as ExtendedMetadata<ValidationMutationModel>;
    Metadata.set(ValidationMutationModel, "validation.name.minlength", {
      ...((meta.validation.name as Record<string, any>).minlength ?? {}),
      [ValidationKeys.MIN_LENGTH]: 6,
    });

    const after = modelToZod(ValidationMutationModel);
    expect(after).not.toBe(before);
    expect(after.safeParse({ name: "ab" }).success).toBe(false);
    expect(after.safeParse({ name: "abcdef" }).success).toBe(true);
  });

  it("rebuilds when own properties metadata changes", () => {
    @model()
    class PropertyMutationModel extends Model {
      @required()
      value!: string;

      constructor(arg?: ModelArg<PropertyMutationModel>) {
        super(arg);
      }
    }

    const before = modelToZod(PropertyMutationModel);
    expect(before.shape.value).toBeInstanceOf(z.ZodString);
    expect(before.safeParse({ value: "text" }).success).toBe(true);

    Metadata.set(PropertyMutationModel, "properties.value", Number);

    const after = modelToZod(PropertyMutationModel);
    expect(after).not.toBe(before);
    expect(after.shape.value).toBeInstanceOf(z.ZodNumber);
    expect(after.safeParse({ value: "text" }).success).toBe(false);
    expect(after.safeParse({ value: 42 }).success).toBe(true);
  });

  it("rebuilds when own description metadata changes", () => {
    @model()
    @description("First model description")
    class DescriptionMutationModel extends Model {
      @description("First property description")
      @required()
      @type(String)
      name!: string;

      constructor(arg?: ModelArg<DescriptionMutationModel>) {
        super(arg);
      }
    }

    const before = modelToZod(DescriptionMutationModel);
    expect(before.description).toBe("First model description");
    expect(before.shape.name.description).toBe("First property description");

    Metadata.set(
      DescriptionMutationModel,
      "description.class",
      "Second model description"
    );
    const afterClass = modelToZod(DescriptionMutationModel);
    expect(afterClass).not.toBe(before);
    expect(afterClass.description).toBe("Second model description");

    Metadata.set(
      DescriptionMutationModel,
      "description.name",
      "Second property description"
    );
    const afterProperty = modelToZod(DescriptionMutationModel);
    expect(afterProperty).not.toBe(afterClass);
    expect(afterProperty.shape.name.description).toBe(
      "Second property description"
    );
  });

  it("rebuilds when inherited base or child metadata changes", () => {
    @model()
    class CacheBaseModel extends Model {
      @required()
      @type(String)
      baseValue!: string;

      constructor(arg?: ModelArg<CacheBaseModel>) {
        super(arg);
      }
    }

    @model()
    class CacheChildModel extends CacheBaseModel {
      @required()
      @type(String)
      childValue!: string;

      constructor(arg?: ModelArg<CacheChildModel>) {
        super(arg);
      }
    }

    const before = modelToZod(CacheChildModel);
    expect(Object.keys(before.shape).sort()).toEqual([
      "baseValue",
      "childValue",
    ]);

    Metadata.set(CacheBaseModel, "description.class", "Updated from base");
    const afterBaseDescription = modelToZod(CacheChildModel);
    expect(afterBaseDescription).not.toBe(before);
    expect(afterBaseDescription.description).toBe("Updated from base");

    Metadata.set(CacheBaseModel, "validation.baseValue.minlength", {
      [ValidationKeys.MIN_LENGTH]: 3,
    });
    const afterBaseValidation = modelToZod(CacheChildModel);
    expect(afterBaseValidation).not.toBe(afterBaseDescription);
    expect(
      afterBaseValidation.safeParse({
        baseValue: "ab",
        childValue: "abcd",
      }).success
    ).toBe(false);
    expect(
      afterBaseValidation.safeParse({
        baseValue: "abc",
        childValue: "abcd",
      }).success
    ).toBe(true);

    Metadata.set(CacheChildModel, "validation.childValue.minlength", {
      [ValidationKeys.MIN_LENGTH]: 4,
    });
    const afterChildValidation = modelToZod(CacheChildModel);
    expect(afterChildValidation).not.toBe(afterBaseValidation);
    expect(
      afterChildValidation.safeParse({
        baseValue: "abc",
        childValue: "abc",
      }).success
    ).toBe(false);
    expect(
      afterChildValidation.safeParse({
        baseValue: "abc",
        childValue: "abcd",
      }).success
    ).toBe(true);
  });

  it("rebuilds when the constructor is renamed", () => {
    @model()
    class RenameCacheModel extends Model {
      @required()
      @type(String)
      value!: string;

      constructor(arg?: ModelArg<RenameCacheModel>) {
        super(arg);
      }
    }

    const before = modelToZod(RenameCacheModel);
    expect(before.shape).toHaveProperty("value");

    Object.defineProperty(RenameCacheModel, "name", {
      value: "RenamedCacheModel",
      configurable: true,
    });

    const after = modelToZod(RenameCacheModel);
    expect(after).not.toBe(before);
    expect(z.toModel(after).name).toBe("RenamedCacheModel");
  });

  it("rebuilds when the constructor prototype changes", () => {
    @model()
    class PrototypeBaseAModel extends Model {
      @required()
      @type(String)
      alpha!: string;

      constructor(arg?: ModelArg<PrototypeBaseAModel>) {
        super(arg);
      }
    }

    @model()
    class PrototypeBaseBModel extends Model {
      @required()
      @type(Number)
      beta!: number;

      constructor(arg?: ModelArg<PrototypeBaseBModel>) {
        super(arg);
      }
    }

    @model()
    class PrototypeChildModel extends PrototypeBaseAModel {
      constructor(arg?: ModelArg<PrototypeChildModel>) {
        super(arg);
      }
    }

    const before = modelToZod(PrototypeChildModel);
    expect(before.shape).toHaveProperty("alpha");
    expect(before.shape).not.toHaveProperty("beta");

    const childConstructor = Metadata.constr(PrototypeChildModel);
    const originalParent = Object.getPrototypeOf(childConstructor);
    const alternateParent = Metadata.constr(PrototypeBaseBModel);

    try {
      Object.setPrototypeOf(childConstructor, alternateParent);
      const after = modelToZod(PrototypeChildModel);
      expect(after).not.toBe(before);
      expect(after.shape).toHaveProperty("beta");
      expect(after.shape).not.toHaveProperty("alpha");
    } finally {
      Object.setPrototypeOf(childConstructor, originalParent);
    }
  });

  it("rebuilds when a nested model dependency metadata changes", () => {
    @model()
    class NestedDependencyModel extends Model {
      @required()
      @type(String)
      label!: string;

      constructor(arg?: ModelArg<NestedDependencyModel>) {
        super(arg);
      }
    }

    @model()
    class NestedContainerModel extends Model {
      @required()
      @type(NestedDependencyModel)
      dependency!: NestedDependencyModel;

      constructor(arg?: ModelArg<NestedContainerModel>) {
        super(arg);
      }
    }

    const before = modelToZod(NestedContainerModel);
    const beforeNested = before.shape.dependency as z.ZodObject<any>;
    expect(Object.keys(beforeNested.shape)).toEqual(["label"]);

    Metadata.set(
      NestedDependencyModel,
      "description.class",
      "Updated dependency model"
    );
    const afterModelDescription = modelToZod(NestedContainerModel);
    expect(afterModelDescription).not.toBe(before);
    const nestedAfterModelDescription = afterModelDescription.shape
      .dependency as z.ZodObject<any>;
    expect(nestedAfterModelDescription).not.toBe(beforeNested);
    expect(nestedAfterModelDescription.description).toBe(
      "Updated dependency model"
    );

    Metadata.set(
      NestedDependencyModel,
      "description.label",
      "Updated dependency label"
    );
    const afterPropertyDescription = modelToZod(NestedContainerModel);
    expect(afterPropertyDescription).not.toBe(afterModelDescription);
    const nestedAfterPropertyDescription = afterPropertyDescription.shape
      .dependency as z.ZodObject<any>;
    expect(nestedAfterPropertyDescription.shape.label.description).toBe(
      "Updated dependency label"
    );
  });

  it("does not cache a failed build and succeeds once metadata is fixed", () => {
    @model()
    class FailedBuildModel extends Model {
      @required()
      field!: string;

      constructor(arg?: ModelArg<FailedBuildModel>) {
        super(arg);
      }
    }

    Metadata.set(FailedBuildModel, "properties.field", undefined);

    expect(() => modelToZod(FailedBuildModel)).toThrow(
      /Missing type information/
    );
    expect(() => modelToZod(FailedBuildModel)).toThrow(
      /Missing type information/
    );

    Metadata.set(FailedBuildModel, "properties.field", String);

    const schema = modelToZod(FailedBuildModel);
    expect(schema.shape).toHaveProperty("field");
    expect(schema.safeParse({ field: "ok" }).success).toBe(true);
    expect(modelToZod(FailedBuildModel)).toBe(schema);
  });

  it("invalidates in parity with the resolved metadata cache via public Metadata APIs", () => {
    @model()
    class ParityDependencyModel extends Model {
      @required()
      @type(String)
      value!: string;

      constructor(arg?: ModelArg<ParityDependencyModel>) {
        super(arg);
      }
    }

    @model()
    class ParityBaseModel extends Model {
      @required()
      @type(String)
      baseValue!: string;

      constructor(arg?: ModelArg<ParityBaseModel>) {
        super(arg);
      }
    }

    @model()
    class ParityChildModel extends ParityBaseModel {
      @required()
      @type(ParityDependencyModel)
      dependency!: ParityDependencyModel;

      constructor(arg?: ModelArg<ParityChildModel>) {
        super(arg);
      }
    }

    const initialSchema = modelToZod(ParityChildModel);
    expect(Metadata.get(ParityChildModel, "description.class")).toBeUndefined();

    Metadata.set(ParityBaseModel, "description.class", "Resolved base value");
    const resolvedInherited = Metadata.get(
      ParityChildModel,
      "description.class"
    );
    const schemaAfterInherited = modelToZod(ParityChildModel);
    expect(resolvedInherited).toBe("Resolved base value");
    expect(schemaAfterInherited).not.toBe(initialSchema);
    expect(schemaAfterInherited.description).toBe(resolvedInherited);

    Metadata.set(ParityChildModel, "description.class", "Resolved own value");
    const resolvedOwn = Metadata.get(ParityChildModel, "description.class");
    const schemaAfterOwn = modelToZod(ParityChildModel);
    expect(resolvedOwn).toBe("Resolved own value");
    expect(schemaAfterOwn).not.toBe(schemaAfterInherited);
    expect(schemaAfterOwn.description).toBe(resolvedOwn);

    Metadata.set(
      ParityDependencyModel,
      "description.class",
      "Resolved dependency value"
    );
    const resolvedDependency = Metadata.get(
      ParityDependencyModel,
      "description.class"
    );
    const schemaAfterDependency = modelToZod(ParityChildModel);
    expect(resolvedDependency).toBe("Resolved dependency value");
    expect(schemaAfterDependency).not.toBe(schemaAfterOwn);
    expect(
      (schemaAfterDependency.shape.dependency as z.ZodObject<any>).description
    ).toBe(resolvedDependency);
  });
});
