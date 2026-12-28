import { expect } from "chai";
import type { RequestContext } from "@antelopejs/interface-api";
import { Parameters } from "../../components";
import { DataAPIMeta } from "../../metadata";

import { createRequestContext } from "../internal/http";

const meta = new DataAPIMeta(Object).setFilter("title", () => true);

function context(query: string): RequestContext {
  return Object.assign(createRequestContext(`http://localhost/?${query}`), {
    dataAPIEntry: { options: undefined },
  });
}

describe("Parameters.ExtractFilters - comparisons", () => {
  it("splits the comparison from a value that contains a colon", () => {
    expect(
      Parameters.ExtractFilters(context("filter_title=ne:a:b"), meta),
    ).to.eql({ title: ["a:b", "ne"] });
  });

  it("reads the comparison after the colons a value opens with", () => {
    expect(
      Parameters.ExtractFilters(context("filter_title=::is:abc"), meta),
    ).to.eql({ title: ["abc", "is"] });
  });

  it("reads a long value without a colon in linear time", () => {
    const value = "a".repeat(64_000);
    const start = performance.now();
    const filters = Parameters.ExtractFilters(
      context(`filter_title=${value}`),
      meta,
    );
    expect(performance.now() - start).to.be.below(250);
    expect(filters).to.eql({ title: [value, "eq"] });
  });
});
