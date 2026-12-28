import { expect } from "chai";

import { DataAPIMeta } from "../../metadata";

describe("DataAPIMeta - target", () => {
  it("refuses to answer a target for a prototype above the controller classes", () => {
    expect(() => new DataAPIMeta(Object.prototype).target).to.throw(
      TypeError,
      "No controller class.",
    );
  });
});
