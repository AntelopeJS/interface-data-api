import { expect } from "chai";
import { Access, AccessMode } from "../../metadata";

const REFUSAL = "A field decorator applies to a class.";

describe("field decorators - target", () => {
  it("refuses a target whose constructor is an arrow function", () => {
    const target = { constructor: () => undefined };

    expect(() => Access(AccessMode.ReadOnly)(target, "title")).to.throw(
      TypeError,
      REFUSAL,
    );
  });
});
