import path from "node:path";
import { expect } from "chai";
import { z } from "zod";
import { Controller, Parameter } from "@antelopejs/interface-api";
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
  ModifierKey,
} from "../../metadata";
import {
  BasicDataModel,
  Index,
  LocalizationModifier,
  Localized,
  Model,
  RegisterSchema,
  RegisterTable,
  Table,
} from "@antelopejs/interface-database-decorators";

import { listResponseSchema, readJson } from "../internal/http";
import { getSchemaInstance, listRequest, newRequest } from "../utils";

const location = path.basename(__filename).replace(/\.test\.(ts|js)$/, "");
const fruitTableName = `fruits-${location}`;
const schemaName = "default";

@RegisterTable(fruitTableName, schemaName)
class Fruit extends Table.with(LocalizationModifier) {
  declare _id: string;

  @Index()
  @Localized({ fallbackLocale: "en" })
  declare name: string;
}
class FruitModel extends BasicDataModel(Fruit, fruitTableName) {}

@RegisterDataController()
class _LocalizedIndexedFilterTestAPI extends DataController(
  Fruit,
  { list: DefaultRoutes.List, new: DefaultRoutes.New },
  Controller(`/${location}`),
) {
  @ModelReference()
  @Model(FruitModel)
  declare fruitModel: FruitModel;

  @Parameter("locale", "query")
  @ModifierKey(LocalizationModifier)
  declare locale: string | true | undefined;

  @Listable()
  @Filter()
  @Access(AccessMode.ReadWrite)
  declare name: string;
}

const fruitListSchema = listResponseSchema(z.looseObject({ name: z.string() }));

describe("Default filter on an indexed localized field", () => {
  it("compares the value of the request's locale, not the stored column", async () => {
    await RegisterSchema(schemaName);
    await getSchemaInstance(schemaName).table(fruitTableName).delete().run();
    for (const name of [
      { en: "Apple", fr: "Pomme" },
      { en: "Banana", fr: "Banane" },
    ]) {
      const created = await newRequest(location, { name }, { locale: "*" });
      expect(created.status).to.equal(200);
    }

    const response = await listRequest(location, {
      locale: "fr",
      filter_name: "Pomme",
    });

    expect(response.status, await response.clone().text()).to.equal(200);
    const { results, total } = await readJson(fruitListSchema, response);
    expect(results.map(({ name }) => name)).to.deep.equal(["Pomme"]);
    expect(total).to.equal(1);
  });
});
