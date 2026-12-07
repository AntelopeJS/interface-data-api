import path from "node:path";
import { expect } from "chai";
import { Controller, Parameter } from "@antelopejs/interface-api";
import { Schema } from "@antelopejs/interface-database";
import {
  DataController,
  DefaultRoutes,
  RegisterDataController,
} from "../../index";
import {
  Access,
  AccessMode,
  ModelReference,
  ModifierKey,
} from "../../metadata";
import {
  BasicDataModel,
  Field,
  LocalizationModifier,
  Localized,
  Model,
  RegisterSchema,
  RegisterTable,
  Table,
} from "@antelopejs/interface-database-decorators";

import { URL_BASE } from "../constants";
import { getFunctionName, getSchemaInstance } from "../utils";

const currentTestName = path
  .basename(__filename)
  .replace(/\.test\.(ts|js)$/, "");
const productTableName = `products-${currentTestName}`;
const schemaName = "default";
const languageHeader = "x-content-language";

@RegisterTable(productTableName, schemaName)
class Product extends Table.with(LocalizationModifier) {
  declare _id: string;

  @Field("string")
  declare reference: string;

  @Localized()
  declare description: string;
}
class ProductModel extends BasicDataModel(Product, productTableName) {}

const sentDescription = { en: "Sturdy", fr: "Robuste" };

describe("Edit of a row whose localized column reads back as null", () => {
  it("stores the localized value sent with the header", async () =>
    await expectStoresWithLanguage());
  it("refuses the localized value sent without the header", async () =>
    await expectRefusesWithoutLanguage());
});

async function _createDataController(testName: string) {
  @RegisterDataController()
  class _LocalizedNullColumnTestAPI extends DataController(
    Product,
    { edit: DefaultRoutes.Edit },
    Controller(`/${testName}`),
  ) {
    @ModelReference()
    @Model(ProductModel)
    declare productModel: ProductModel;

    @Parameter(languageHeader, "header")
    @ModifierKey(LocalizationModifier)
    declare language: string | undefined;

    declare _id: string;

    @Access(AccessMode.ReadWrite)
    declare reference: string;

    @Access(AccessMode.ReadWrite)
    declare description: string;
  }
  await RegisterSchema(schemaName);
  const schema = Schema.get(schemaName);
  if (!schema) throw new Error("Expected the default schema");
  const table = schema.instance().table(productTableName);
  await table.delete().run();
  const [id] = await table
    .insert({ reference: "PROD-1", description: null })
    .run();
  if (!id) throw new Error("Expected the inserted product id");
  const productModel = new ProductModel(getSchemaInstance(schemaName));
  return { id, productModel };
}

async function _edit(testName: string, id: string, language?: string) {
  const headers = new Headers({ "Content-Type": "application/json" });
  if (language) headers.set(languageHeader, language);
  return await fetch(
    `${URL_BASE}/${testName}/edit?${new URLSearchParams({ id }).toString()}`,
    {
      method: "PUT",
      headers,
      body: JSON.stringify({ description: sentDescription }),
    },
  );
}

async function _storedDescription(productModel: ProductModel, id: string) {
  const product = await productModel.get(id);
  if (!product) throw new Error("Expected the product to be stored");
  return product.localize("*").description;
}

async function expectStoresWithLanguage() {
  const { id, productModel } = await _createDataController(getFunctionName());

  const response = await _edit(getFunctionName(), id, "*");

  expect(response.status).to.equal(200);
  expect(await _storedDescription(productModel, id)).to.deep.equal(
    sentDescription,
  );
}

async function expectRefusesWithoutLanguage() {
  const { id, productModel } = await _createDataController(getFunctionName());

  const response = await _edit(getFunctionName(), id);

  expect(response.status).to.equal(400);
  expect(await response.text())
    .to.include("'description'")
    .and.include(languageHeader);
  expect(await _storedDescription(productModel, id)).to.not.deep.equal(
    sentDescription,
  );
}
