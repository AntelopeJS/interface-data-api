import path from "node:path";
import { expect } from "chai";
import { z } from "zod";
import { Controller, HTTPResult } from "@antelopejs/interface-api";
import { ValueProxy } from "@antelopejs/interface-database";
import {
  BasicDataModel,
  Field,
  Model,
  RegisterSchema,
  RegisterTable,
  Table,
} from "@antelopejs/interface-database-decorators";
import { Query } from "../../components";
import {
  DataController,
  DefaultRoutes,
  GetDataControllerMeta,
  RegisterDataController,
} from "../../index";
import {
  Access,
  AccessMode,
  Computed,
  Filter,
  Joined,
  Listable,
  ModelReference,
} from "../../metadata";

import {
  createRequestContext,
  listResponseSchema,
  readJson,
} from "../internal/http";
import { getSchemaInstance, listRequest } from "../utils";

const currentTestName = path
  .basename(__filename)
  .replace(/\.test\.(ts|js)$/, "");
const userTableName = `users-${currentTestName}`;
const orderTableName = `orders-${currentTestName}`;
const schemaName = "default";

@RegisterTable(userTableName, schemaName)
class User extends Table {
  declare _id: string;

  @Field("string")
  declare name: string;
}
class UserModel extends BasicDataModel(User, userTableName) {}

@RegisterTable(orderTableName, schemaName)
class Order extends Table {
  declare _id: string;

  @Field("string")
  declare userId: string;

  @Field("string")
  declare kind: string;

  @Field("string")
  declare note: string;

  @Field("number")
  declare price: number;
}
class OrderModel extends BasicDataModel(Order, orderTableName) {}

/** Filters on stored fields beside filters on a joined and a computed one. */
@RegisterDataController()
class OrderAPI extends DataController(
  Order,
  { list: DefaultRoutes.List },
  Controller(`/${currentTestName}`),
) {
  @ModelReference()
  @Model(OrderModel)
  declare orderModel: OrderModel;

  @Listable()
  @Access(AccessMode.ReadOnly)
  declare _id: string;

  @Listable()
  @Joined({ table: User, localKey: "userId", remoteField: "name" })
  @Filter((context, proxy, _key, value, mode) => {
    if (mode === "refuse") throw new HTTPResult(400, "joined refused");
    context.routeParameters.joined = "seen";
    return proxy.eq(value);
  })
  declare userName: string;

  @Listable()
  @Computed((row) => row.key("price").mul(2))
  @Filter((_context, proxy, _key, value) => proxy.eq(Number(value)))
  declare doublePrice: number;

  @Listable()
  @Access(AccessMode.ReadOnly)
  @Filter((_context, proxy, _key, value, mode) => {
    if (mode === "refuse") throw new HTTPResult(400, "stored refused");
    return proxy.eq(value);
  }, false)
  declare kind: string;

  @Access(AccessMode.ReadOnly)
  @Filter((context, proxy, _key, ...[, mode, row]) => {
    if (mode === "context") {
      return proxy.eq(context.routeParameters.joined ?? "unseen");
    }
    if (mode === "nested") {
      return ValueProxy.constant({})
        .merge({ name: row.key("userName") })
        .key("name")
        .eq("Ann");
    }
    return ValueProxy.constant({}).merge(row).key("userName").eq("Ann");
  }, false)
  declare note: string;
}

const orderListSchema = listResponseSchema(z.looseObject({ _id: z.string() }));

async function listedIds(params: Record<string, string>) {
  const response = await listRequest(currentTestName, params);
  expect(response.status, await response.clone().text()).to.equal(200);
  const { results, total } = await readJson(orderListSchema, response);
  expect(total).to.equal(results.length);
  return results.map(({ _id }) => _id).sort();
}

describe("List route - filters on stored and merged fields", () => {
  let orderModel: OrderModel;

  before(async () => {
    await RegisterSchema(schemaName);
    const schemaInstance = getSchemaInstance(schemaName);
    for (const table of [orderTableName, userTableName]) {
      await schemaInstance.table(table).delete().run();
    }
    await new UserModel(schemaInstance).insert([
      { _id: "ann", name: "Ann" },
      { _id: "bob", name: "Bob" },
    ]);
    orderModel = new OrderModel(schemaInstance);
    await orderModel.insert([
      { _id: "1", userId: "ann", kind: "a", note: "seen", price: 1 },
      { _id: "2", userId: "ann", kind: "b", note: "unseen", price: 1 },
      { _id: "3", userId: "bob", kind: "a", note: "seen", price: 1 },
      { _id: "4", userId: "bob", kind: "b", note: "seen", price: 2 },
    ]);
  });

  function firstPageAndCountStages(filters: Parameters<typeof Query.List>[5]) {
    const controller = new OrderAPI();
    const [query, total] = Query.List(
      controller,
      GetDataControllerMeta(controller),
      orderModel.table,
      createRequestContext(),
      undefined,
      filters,
      orderModel.database,
    );
    const start = orderModel.table.build().length;
    return [query, total].map((staged) => staged.build()[start].stage);
  }

  it("filters stored fields before it looks up or computes the others", () => {
    expect(
      firstPageAndCountStages({ userName: ["Ann", "eq"], kind: ["a", "eq"] }),
    ).to.deep.equal(["filter", "filter"]);
    expect(
      firstPageAndCountStages({ doublePrice: ["2", "eq"], kind: ["a", "eq"] }),
    ).to.deep.equal(["filter", "filter"]);
  });

  it("answers the rows that pass every filter", async () => {
    expect(
      await listedIds({ filter_userName: "Ann", filter_kind: "a" }),
    ).to.deep.equal(["1"]);
    expect(
      await listedIds({ filter_doublePrice: "2", filter_kind: "a" }),
    ).to.deep.equal(["1", "3"]);
  });

  it("gives the joined fields to a filter that reads the whole row", async () => {
    for (const mode of ["nested", "merged"]) {
      expect(
        await listedIds({ filter_userName: "Ann", filter_note: `${mode}:x` }),
        mode,
      ).to.deep.equal(["1", "2"]);
    }
  });

  it("calls the filters in their declared order", async () => {
    expect(
      await listedIds({ filter_note: "context:x", filter_userName: "Ann" }),
    ).to.deep.equal(["1"]);
    const refused = await listRequest(currentTestName, {
      filter_kind: "refuse:x",
      filter_userName: "refuse:x",
    });
    expect(refused.status).to.equal(400);
    expect(await refused.text()).to.equal("joined refused");
  });
});
