import path from "node:path";
import { expect } from "chai";
import { z } from "zod";
import { Controller } from "@antelopejs/interface-api";
import { Schema } from "@antelopejs/interface-database";
import {
  DataController,
  DefaultRoutes,
  RegisterDataController,
} from "../../index";
import {
  Access,
  AccessMode,
  Filter,
  Listable,
  ModelReference,
} from "../../metadata";
import {
  BasicDataModel,
  Field,
  Model,
  RegisterSchema,
  RegisterTable,
  Table,
} from "@antelopejs/interface-database-decorators";

import { listResponseSchema, readJson } from "../internal/http";
import { getSchemaInstance, listRequest, request } from "../utils";

const currentTestName = path
  .basename(__filename)
  .replace(/\.test\.(ts|js)$/, "");
const pageTableName = `pages-${currentTestName}`;
const schemaName = "default";

@RegisterTable(pageTableName, schemaName)
class Page extends Table {
  declare _id: string;

  @Field("string")
  declare title: string;

  @Field("string")
  declare url: string;
}
class PageModel extends BasicDataModel(Page, pageTableName) {}

const listSchema = listResponseSchema(
  z.looseObject({ title: z.string(), url: z.string() }),
);

async function seedPages() {
  await RegisterSchema(schemaName);
  const schema = Schema.get(schemaName);
  if (schema) {
    await schema.instance().table(pageTableName).delete().run();
  }
  await new PageModel(getSchemaInstance(schemaName)).insert([
    { title: "alpha", url: "http://example.com" },
    { title: "beta", url: "http://example.org" },
  ]);
}

async function createController(testName: string) {
  @RegisterDataController()
  class _FilterListAPI extends DataController(
    Page,
    { list: DefaultRoutes.List },
    Controller(`/${testName}`),
  ) {
    @ModelReference()
    @Model(PageModel)
    declare pageModel: PageModel;

    @Listable()
    @Access(AccessMode.ReadOnly)
    @Filter(undefined, false)
    declare title: string;

    @Listable()
    @Access(AccessMode.ReadOnly)
    @Filter(undefined, false)
    declare url: string;
  }

  await seedPages();
}

async function createCustomFilterController(testName: string) {
  @RegisterDataController()
  class _CustomFilterListAPI extends DataController(
    Page,
    { list: DefaultRoutes.List },
    Controller(`/${testName}`),
  ) {
    @ModelReference()
    @Model(PageModel)
    declare pageModel: PageModel;

    @Listable()
    @Access(AccessMode.ReadOnly)
    @Filter(
      (_context, proxy, _key, value, mode) =>
        `${mode}` === "is" ? proxy.eq(value) : proxy.ne(value),
      false,
    )
    declare title: string;

    @Listable()
    @Access(AccessMode.ReadOnly)
    @Filter(
      (_context, proxy, _key, value, mode) =>
        `${mode}` === "http" ? proxy.eq(`http:${value}`) : proxy.eq(value),
      false,
    )
    declare url: string;
  }

  await seedPages();
}

describe("List route - filter comparisons", () => {
  it("answers 400 for an unknown comparison", async () => {
    await createController("unknown-comparison");

    const response = await listRequest("unknown-comparison", {
      filter_title: "like:alp",
    });

    expect(response.status, await response.clone().text()).to.equal(400);
  });

  it("answers 400 for a comparison named like an Object.prototype member", async () => {
    await createController("prototype-comparison");

    for (const comparison of [
      "constructor",
      "toString",
      "hasOwnProperty",
      "valueOf",
      "__proto__",
    ]) {
      const response = await listRequest("prototype-comparison", {
        filter_title: `${comparison}:alpha`,
      });

      expect(response.status, comparison).to.equal(400);
    }
  });

  it("answers 400 when one of several filters of a field is unknown", async () => {
    await createController("several-comparisons");

    const response = await request(
      "several-comparisons",
      "list",
      "GET",
      undefined,
      [
        ["filter_title", "ne:alpha"],
        ["filter_title", "like:b"],
      ],
    );

    expect(response.status, await response.clone().text()).to.equal(400);
  });

  it("answers 400 for an unnamed value that contains a colon", async () => {
    await createController("colon-value");

    const response = await listRequest("colon-value", {
      filter_url: "http://example.com",
    });

    expect(response.status, await response.clone().text()).to.equal(400);
  });

  it("filters a value that contains a colon after an explicit eq", async () => {
    await createController("explicit-eq");

    const response = await listRequest("explicit-eq", {
      filter_url: "eq:http://example.com",
    });

    expect(response.status, await response.clone().text()).to.equal(200);
    const data = await readJson(listSchema, response);
    expect(data.results.map(({ title }) => title)).to.eql(["alpha"]);
  });

  it("compares the whole value when it holds a line break", async () => {
    await createController("line-break-value");
    await new PageModel(getSchemaInstance(schemaName)).insert([
      { title: "alpha\nbeta", url: "http://example.net" },
    ]);

    const response = await listRequest("line-break-value", {
      filter_title: "eq:alpha\nbeta",
    });

    expect(response.status, await response.clone().text()).to.equal(200);
    const data = await readJson(listSchema, response);
    expect(data.results.map(({ title }) => title)).to.eql(["alpha\nbeta"]);
  });

  it("filters with a known comparison", async () => {
    await createController("known-comparison");

    const response = await listRequest("known-comparison", {
      filter_title: "ne:alpha",
    });

    expect(response.status, await response.clone().text()).to.equal(200);
    const data = await readJson(listSchema, response);
    expect(data.results.map(({ title }) => title)).to.eql(["beta"]);
  });

  it("hands the comparison of a custom filter to its callback", async () => {
    await createCustomFilterController("custom-comparison");

    const response = await listRequest("custom-comparison", {
      filter_title: "is:alpha",
    });

    expect(response.status, await response.clone().text()).to.equal(200);
    const data = await readJson(listSchema, response);
    expect(data.results.map(({ title }) => title)).to.eql(["alpha"]);
  });

  it("hands an unnamed value that contains a colon to a custom filter", async () => {
    await createCustomFilterController("custom-colon-value");

    const response = await listRequest("custom-colon-value", {
      filter_url: "http://example.com",
    });

    expect(response.status, await response.clone().text()).to.equal(200);
    const data = await readJson(listSchema, response);
    expect(data.results.map(({ title }) => title)).to.eql(["alpha"]);
  });
});
