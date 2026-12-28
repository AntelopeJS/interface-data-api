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
import { getSchemaInstance, listRequest } from "../utils";

const TABLE = "undeclared-filter-orders";
const SCHEMA = "default";
const ROUTE_LOCATION = "undeclared-filter-route";
const WRAPPED_LOCATION = "undeclared-filter-wrapped";

@RegisterTable(TABLE, SCHEMA)
class Order extends Table {
  @Field("string")
  declare name: string;
  @Field("string")
  declare tenant: string;
}
class OrderModel extends BasicDataModel(Order, TABLE) {}

const tenantRoute = DefaultRoutes.WithOptions(DefaultRoutes.List, {
  filters: { tenant: ["a", "eq"] },
});

@RegisterDataController()
class _TenantOrderAPI extends DataController(
  Order,
  { list: tenantRoute },
  Controller(`/${ROUTE_LOCATION}`),
) {
  @ModelReference()
  @Model(OrderModel)
  declare model: OrderModel;

  @Listable()
  @Access(AccessMode.ReadOnly)
  declare name: string;

  @Filter()
  declare tenant: string;
}

const wrappedList: typeof DefaultRoutes.List = {
  ...DefaultRoutes.List,
  func(ctx, params) {
    return DefaultRoutes.List.func.call(this, ctx, {
      ...params,
      filters: { ...params.filters, tenant: ["a", "eq"] },
    });
  },
};

@RegisterDataController()
class _WrappedOrderAPI extends DataController(
  Order,
  { list: wrappedList },
  Controller(`/${WRAPPED_LOCATION}`),
) {
  @ModelReference()
  @Model(OrderModel)
  declare model: OrderModel;

  @Listable()
  @Access(AccessMode.ReadOnly)
  declare name: string;
}

const listSchema = listResponseSchema(z.object({ name: z.string() }));

describe("Route filters on a field without @Filter", () => {
  before(async () => {
    await RegisterSchema(SCHEMA);
    await getSchemaInstance(SCHEMA).table(TABLE).delete().run();
    await new OrderModel(getSchemaInstance(SCHEMA)).insert([
      { name: "one", tenant: "a" },
      { name: "two", tenant: "b" },
    ]);
  });

  it("refuses to register a route whose filter no field declares", () => {
    class UnfilteredOrderAPI extends DataController(
      Order,
      { orders: tenantRoute },
      Controller("/undeclared-filter-refused"),
    ) {
      @Listable()
      @Access(AccessMode.ReadOnly)
      declare tenant: string;
    }

    expect(() => {
      RegisterDataController()(UnfilteredOrderAPI);
    }).to.throw(
      TypeError,
      /\/undeclared-filter-refused\/orders.*'tenant'.*@Filter/,
    );
  });

  it("keeps a route filter on a field with @Filter and no @Access", async () => {
    const page = await readJson(listSchema, await listRequest(ROUTE_LOCATION));
    expect(page.results).to.deep.equal([{ name: "one" }]);
    expect(page.total).to.equal(1);
  });

  it("answers no row when a wrapping route filters on an undeclared field", async () => {
    const response = await listRequest(WRAPPED_LOCATION);
    expect(response.status).to.equal(500);
    expect(await response.text()).not.to.contain("two");
  });
});
