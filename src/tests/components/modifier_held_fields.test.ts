import path from "node:path";
import { expect } from "chai";
import { z } from "zod";
import { Controller, Parameter } from "@antelopejs/interface-api";
import {
  BasicDataModel,
  Encrypted,
  EncryptionModifier,
  Field,
  Hashed,
  HashModifier,
  LocalizationModifier,
  Localized,
  Model,
  RegisterSchema,
  RegisterTable,
  Table,
} from "@antelopejs/interface-database-decorators";
import {
  DataController,
  DefaultRoutes,
  RegisterDataController,
} from "../../index";
import {
  Access,
  AccessMode,
  Filter,
  Foreign,
  GetDataControllerMeta,
  Joined,
  Listable,
  ModelReference,
  ModifierKey,
  Sortable,
} from "../../metadata";

import { listResponseSchema, readJson } from "../internal/http";
import { getRequest, getSchemaInstance, listRequest } from "../utils";

const LOCATION = path.basename(__filename).replace(/\.test\.(ts|js)$/, "");
const SCHEMA = "default";
const SUPPLIERS = `suppliers-${LOCATION}`;
const PARTS = `parts-${LOCATION}`;
const ORDERS = `orders-${LOCATION}`;
const secretKey = "k".repeat(32);

@RegisterTable(SUPPLIERS, SCHEMA)
class Supplier extends Table.with(
  LocalizationModifier,
  EncryptionModifier,
  HashModifier,
) {
  declare _id: string;

  @Field("string")
  declare city: string;

  @Localized({ fallbackLocale: "en" })
  declare name: string;

  @Encrypted({ secretKey })
  declare iban: string;

  @Hashed()
  declare pin: string;
}
class SupplierModel extends BasicDataModel(Supplier, SUPPLIERS) {}

@RegisterTable(PARTS, SCHEMA)
class Part extends Table.with(EncryptionModifier, LocalizationModifier) {
  declare _id: string;

  @Field("string")
  declare supplierId: string;

  @Encrypted({ secretKey })
  declare code: string;

  @Localized()
  declare label: string;
}
class PartModel extends BasicDataModel(Part, PARTS) {}

@RegisterTable(ORDERS, SCHEMA)
class Order extends Table {
  declare _id: string;

  @Field("string")
  declare partId: string;
}
class OrderModel extends BasicDataModel(Order, ORDERS) {}

/** Filters on modified fields, and holds no key for their modifiers. */
@RegisterDataController()
class _UnkeyedAPI extends DataController(
  Part,
  { list: DefaultRoutes.List },
  Controller(`/${LOCATION}-unkeyed`),
) {
  @ModelReference()
  @Model(PartModel)
  declare model: PartModel;

  @Listable()
  @Access(AccessMode.ReadOnly)
  declare _id: string;

  @Listable()
  @Access(AccessMode.ReadOnly)
  @Filter((_context, _proxy, _key, ...[value, , row]) =>
    row.key("supplierId").eq(value),
  )
  declare code: string;

  @Access(AccessMode.ReadOnly)
  @Filter()
  declare label: string;
}

/** Joins the modified fields of a supplier. */
@RegisterDataController()
class PartAPI extends DataController(
  Part,
  { list: DefaultRoutes.List, get: DefaultRoutes.Get },
  Controller(`/${LOCATION}`),
) {
  @ModelReference()
  @Model(PartModel)
  declare model: PartModel;

  @Parameter("locale", "query")
  @ModifierKey(LocalizationModifier)
  declare locale: string | true | undefined;

  @Listable()
  @Access(AccessMode.ReadOnly)
  declare _id: string;

  @Listable()
  @Joined({ table: Supplier, localKey: "supplierId", remoteField: "city" })
  declare supplierCity: string;

  @Listable()
  @Sortable()
  @Filter()
  @Joined({ table: Supplier, localKey: "supplierId", remoteField: "name" })
  declare supplierName: string;

  @Listable()
  @Joined({ table: Supplier, localKey: "supplierId", remoteField: "iban" })
  declare supplierIban: string;

  @Listable()
  @Joined({ table: Supplier, localKey: "supplierId", remoteField: "pin" })
  declare supplierPin: string;
}

/** Reaches the same joined fields through a relation. */
@RegisterDataController()
class _OrderAPI extends DataController(
  Order,
  { list: DefaultRoutes.List, get: DefaultRoutes.Get },
  Controller(`/${LOCATION}-orders`),
) {
  @ModelReference()
  @Model(OrderModel)
  declare model: OrderModel;

  @Parameter("locale", "query")
  @ModifierKey(LocalizationModifier)
  declare locale: string | true | undefined;

  @Listable()
  @Access(AccessMode.ReadOnly)
  declare _id: string;

  @Listable()
  @Access(AccessMode.ReadOnly)
  @Foreign(
    Part,
    undefined,
    undefined,
    ["_id", "supplierCity", "supplierName", "supplierIban", "supplierPin"],
    undefined,
    GetDataControllerMeta(new PartAPI()),
  )
  declare partId: string;
}

const rowsSchema = listResponseSchema(z.looseObject({ _id: z.string() }));

async function listed(location: string, params: Record<string, string> = {}) {
  const response = await listRequest(location, params);
  expect(response.status, await response.clone().text()).to.equal(200);
  const { results, total } = await readJson(rowsSchema, response);
  expect(total).to.equal(results.length);
  return results;
}

async function read(location: string, params: Record<string, string>) {
  const response = await getRequest(location, params);
  expect(response.status, await response.clone().text()).to.equal(200);
  const row: unknown = await response.json();
  return row;
}

const lyon = {
  supplierCity: "Lyon",
  supplierName: "Zinc",
  supplierIban: "FR76",
  supplierPin: null,
};
const lyonInFrench = { ...lyon, supplierName: "Acier" };
const orphan = {
  supplierCity: null,
  supplierName: null,
  supplierIban: null,
  supplierPin: null,
};

describe("Fields held by a modifier", () => {
  before(async () => {
    await RegisterSchema(SCHEMA);
    const db = getSchemaInstance(SCHEMA);
    for (const table of [SUPPLIERS, PARTS, ORDERS]) {
      await db.table(table).delete().run();
    }
    await new SupplierModel(db).insert([
      SupplierModel.fromPlainData({
        _id: "lyon",
        city: "Lyon",
        name: { en: "Zinc", fr: "Acier" },
        iban: "FR76",
        pin: "1234",
      }),
      SupplierModel.fromPlainData({
        _id: "gent",
        city: "Gent",
        name: { en: "Mill" },
        iban: "BE68",
        pin: "9876",
      }),
    ]);
    await new PartModel(db).insert([
      PartModel.fromPlainData({
        _id: "bolt",
        supplierId: "lyon",
        code: "B-1",
        label: { en: "Bolt" },
      }),
      PartModel.fromPlainData({
        _id: "nut",
        supplierId: "gent",
        code: "N-1",
        label: { en: "Nut" },
      }),
      PartModel.fromPlainData({
        _id: "pin",
        supplierId: "nobody",
        code: "P-1",
        label: { en: "Pin" },
      }),
    ]);
    await new OrderModel(db).insert([
      { _id: "o1", partId: "bolt" },
      { _id: "o2", partId: "pin" },
      { _id: "o3", partId: "nothing" },
    ]);
  });

  it("filters on a field whose modifier the controller holds no key for", async () => {
    expect(
      await listed(`${LOCATION}-unkeyed`, { filter_code: "lyon" }),
    ).to.deep.equal([{ _id: "bolt", code: "B-1" }]);
    expect(
      await listed(`${LOCATION}-unkeyed`, { filter_label: "Bolt" }),
    ).to.deep.equal([]);
  });

  it("answers the unlocked value of a joined field", async () => {
    expect(await read(LOCATION, { id: "bolt", locale: "fr" })).to.deep.equal({
      _id: "bolt",
      ...lyonInFrench,
    });
    expect(
      (await listed(LOCATION, { locale: "en" })).sort((a, b) =>
        a._id.localeCompare(b._id),
      ),
    ).to.deep.equal([
      { _id: "bolt", ...lyon },
      {
        _id: "nut",
        supplierCity: "Gent",
        supplierName: "Mill",
        supplierIban: "BE68",
        supplierPin: null,
      },
      { _id: "pin", ...orphan },
    ]);
  });

  it("sorts and filters on a localized joined field in the request's locale", async () => {
    const byName = async (locale: string) =>
      (await listed(LOCATION, { locale, sortKey: "supplierName" }))
        .filter(({ _id }) => _id !== "pin")
        .map(({ _id }) => _id);
    expect(await byName("fr")).to.deep.equal(["bolt", "nut"]);
    expect(await byName("en")).to.deep.equal(["nut", "bolt"]);
    expect(
      await listed(LOCATION, { locale: "fr", filter_supplierName: "Acier" }),
    ).to.deep.equal([{ _id: "bolt", ...lyonInFrench }]);
    expect(
      await listed(LOCATION, { locale: "en", filter_supplierName: "Acier" }),
    ).to.deep.equal([]);
  });

  it("answers the unlocked joined fields of a relation", async () => {
    const orders = (await listed(`${LOCATION}-orders`, { locale: "fr" })).sort(
      (a, b) => a._id.localeCompare(b._id),
    );
    expect(orders).to.deep.equal([
      { _id: "o1", partId: { _id: "bolt", ...lyonInFrench } },
      { _id: "o2", partId: { _id: "pin", ...orphan } },
      { _id: "o3", partId: null },
    ]);
    for (const order of orders) {
      expect(
        await read(`${LOCATION}-orders`, { id: order._id, locale: "fr" }),
      ).to.deep.equal(order);
    }
  });
});
