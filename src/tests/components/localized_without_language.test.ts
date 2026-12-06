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
import { createdRowSchema, readJson } from "../internal/http";
import type { FieldValue } from "../../metadata";
import { getFunctionName, getSchemaInstance } from "../utils";

const currentTestName = path
  .basename(__filename)
  .replace(/\.test\.(ts|js)$/, "");
const pageTableName = `pages-${currentTestName}`;
const schemaName = "default";
const languageHeader = "x-content-language";

@RegisterTable(pageTableName, schemaName)
class Page extends Table.with(LocalizationModifier) {
  declare _id: string;

  @Field("string")
  declare reference: string;

  @Localized()
  declare title: string;
}
class PageModel extends BasicDataModel(Page, pageTableName) {}

const storedTitle = { en: "Draft" };
const sentTitle = { en: "Renamed", fr: "Renommé" };

describe("Localized field without a language", () => {
  it("answers 400 naming the field and the header on new", async () =>
    await expectRefusesNewWithoutLanguage());
  it("answers 400 naming the field and the header on edit", async () =>
    await expectRefusesEditWithoutLanguage());
  it("stores the localized value sent with the header", async () =>
    await expectStoresWithLanguage());
  it("edits the other fields without the header", async () =>
    await expectEditsOtherFieldsWithoutLanguage());
});

async function _createDataController(testName: string) {
  @RegisterDataController()
  class _LocalizedWithoutLanguageTestAPI extends DataController(
    Page,
    { new: DefaultRoutes.New, edit: DefaultRoutes.Edit },
    Controller(`/${testName}`),
  ) {
    @ModelReference()
    @Model(PageModel)
    declare pageModel: PageModel;

    @Parameter(languageHeader, "header")
    @ModifierKey(LocalizationModifier)
    declare language: string | undefined;

    declare _id: string;

    @Access(AccessMode.ReadWrite)
    declare reference: string;

    @Access(AccessMode.ReadWrite)
    declare title: string;
  }
  await RegisterSchema(schemaName);
  const schema = Schema.get(schemaName);
  if (schema) await schema.instance().table(pageTableName).delete().run();
  const pageModel = new PageModel(getSchemaInstance(schemaName));
  const [id] = Object.values(
    await pageModel.insert(
      PageModel.fromPlainData({ reference: "PAGE-1", title: storedTitle }),
    ),
  );
  if (!id) throw new Error("Expected the inserted page id");
  return { id, pageModel };
}

async function _send(
  testName: string,
  route: "new" | "edit",
  body: FieldValue,
  query: Record<string, string>,
  language?: string,
) {
  const headers = new Headers({ "Content-Type": "application/json" });
  if (language) headers.set(languageHeader, language);
  return await fetch(
    `${URL_BASE}/${testName}/${route}?${new URLSearchParams(query).toString()}`,
    {
      method: route === "new" ? "POST" : "PUT",
      headers,
      body: JSON.stringify(body),
    },
  );
}

async function _expectNamesFieldAndHeader(response: Response) {
  expect(response.status).to.equal(400);
  expect(await response.text())
    .to.include("'title'")
    .and.include(languageHeader);
}

async function _storedTitle(pageModel: PageModel, id: string) {
  const page = await pageModel.get(id);
  if (!page) throw new Error("Expected the page to be stored");
  return page.localize("*").title;
}

async function expectRefusesNewWithoutLanguage() {
  const { pageModel } = await _createDataController(getFunctionName());

  const response = await _send(
    getFunctionName(),
    "new",
    { reference: "PAGE-2", title: sentTitle },
    {},
  );

  await _expectNamesFieldAndHeader(response);
  expect(await pageModel.getAll()).to.have.length(1);
}

async function expectRefusesEditWithoutLanguage() {
  const { id, pageModel } = await _createDataController(getFunctionName());

  const response = await _send(
    getFunctionName(),
    "edit",
    { title: sentTitle },
    { id },
  );

  await _expectNamesFieldAndHeader(response);
  expect(await _storedTitle(pageModel, id)).to.deep.equal(storedTitle);
}

async function expectStoresWithLanguage() {
  const { pageModel } = await _createDataController(getFunctionName());

  const response = await _send(
    getFunctionName(),
    "new",
    { reference: "PAGE-2", title: sentTitle },
    {},
    "*",
  );

  expect(response.status).to.equal(200);
  const { _id: id } = await readJson(createdRowSchema, response);
  expect(await _storedTitle(pageModel, id)).to.deep.equal(sentTitle);
}

async function expectEditsOtherFieldsWithoutLanguage() {
  const { id, pageModel } = await _createDataController(getFunctionName());

  const response = await _send(
    getFunctionName(),
    "edit",
    { reference: "PAGE-1-B" },
    { id },
  );

  expect(response.status).to.equal(200);
  const page = await pageModel.get(id);
  expect(page?.reference).to.equal("PAGE-1-B");
  expect(await _storedTitle(pageModel, id)).to.deep.equal(storedTitle);
}
