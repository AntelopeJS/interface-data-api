import { expect } from "chai";
import { z } from "zod";
import { Controller } from "@antelopejs/interface-api";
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
  Sortable,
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
import { getSchemaInstance, request } from "../utils";

const TABLE = "write-only-query-cards";
const SCHEMA = "default";
const LOCATION = "write-only-query";

@RegisterTable(TABLE, SCHEMA)
class Card extends Table {
  @Field("string")
  declare name: string;
  @Field("string")
  declare pin: string;
  @Field("string")
  declare limit: string;
  @Field("string")
  declare owner: string;
}
class CardModel extends BasicDataModel(Card, TABLE) {}

@RegisterDataController()
class _CardAPI extends DataController(
  Card,
  {
    list: DefaultRoutes.List,
    routed: DefaultRoutes.WithOptions(DefaultRoutes.List, {
      filters: { pin: ["1111", "ne"] },
      sortKey: "pin",
    }),
  },
  Controller(`/${LOCATION}`),
) {
  @ModelReference()
  @Model(CardModel)
  declare model: CardModel;

  @Listable()
  @Access(AccessMode.ReadOnly)
  declare name: string;

  @Filter()
  @Sortable()
  @Access(AccessMode.WriteOnly)
  declare pin: string;

  @Filter()
  @Sortable()
  @Access(AccessMode.ReadWrite, { list: AccessMode.WriteOnly })
  declare limit: string;

  @Filter()
  @Sortable()
  declare owner: string;
}

const listSchema = listResponseSchema(z.object({ name: z.string() }));

async function listNames(endpoint: string, query: Record<string, string>) {
  const response = await request(LOCATION, endpoint, "GET", undefined, query);
  const { results } = await readJson(listSchema, response);
  return results.map(({ name }) => name);
}

describe("List requests on a write-only field", () => {
  before(async () => {
    await RegisterSchema(SCHEMA);
    await getSchemaInstance(SCHEMA).table(TABLE).delete().run();
    await new CardModel(getSchemaInstance(SCHEMA)).insert([
      { name: "one", pin: "3333", limit: "20", owner: "b" },
      { name: "two", pin: "1111", limit: "10", owner: "a" },
      { name: "three", pin: "2222", limit: "30", owner: "c" },
    ]);
  });

  it("answers 400 to a filter or a sort that would reveal its value", async () => {
    for (const [parameter, value] of [
      ["filter_pin", "1111"],
      ["filter_pin", "ge:2"],
      ["sortKey", "pin"],
      ["filter_limit", "10"],
      ["sortKey", "limit"],
    ]) {
      const response = await request(LOCATION, "list", "GET", undefined, {
        [parameter]: value,
      });
      const body = await response.text();
      expect(response.status, `${parameter}=${value}`).to.equal(400);
      expect(body).not.to.contain("total");
    }
  });

  it("keeps the filter and the sort a route sets on it", async () => {
    expect(await listNames("routed", {})).to.deep.equal(["three", "one"]);
    expect(
      await listNames("routed", { filter_pin: "1111", sortKey: "pin" }),
    ).to.deep.equal(["three", "one"]);
  });

  it("filters and sorts on a field that declares no access", async () => {
    expect(await listNames("list", { filter_owner: "a" })).to.deep.equal([
      "two",
    ]);
    expect(await listNames("list", { sortKey: "owner" })).to.deep.equal([
      "two",
      "one",
      "three",
    ]);
  });
});
