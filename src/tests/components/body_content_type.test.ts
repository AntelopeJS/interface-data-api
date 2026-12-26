import path from "node:path";
import { expect } from "chai";
import {
  Context,
  Controller,
  RawBody,
  type RequestContext,
} from "@antelopejs/interface-api";
import {
  BasicDataModel,
  Field,
  Model,
  RegisterSchema,
  RegisterTable,
  Table,
} from "@antelopejs/interface-database-decorators";

import { Parameters } from "../../components";
import {
  DataController,
  type DataControllerInstance,
  DefaultRoutes,
  RegisterDataController,
} from "../../index";
import { Access, AccessMode, ModelReference } from "../../metadata";
import { URL_BASE } from "../constants";
import { createdRowSchema, readJson } from "../internal/http";
import { getSchemaInstance } from "../utils";

const currentTestName = path
  .basename(__filename)
  .replace(/\.test\.(ts|js)$/, "");
const tableName = `notes-${currentTestName}`;
const schemaName = "default";
const LOCATION = `/${currentTestName}`;
const ROW = JSON.stringify({ title: "Sent" });

const JSON_TYPES = [
  "application/json",
  "application/json; charset=utf-8",
  "Application/JSON;charset=utf-8",
  "application/merge-patch+json",
  "application/vnd.api+json; version=1",
];

const OTHER_TYPES = [
  "text/plain",
  "text/plain;charset=UTF-8",
  "text/plain; application/json",
  "text/plain, application/json",
  "application/x-www-form-urlencoded",
  "multipart/form-data; boundary=application/json",
  "application/jsonp",
  "application/json-seq",
  "text/application/json",
];

@RegisterTable(tableName, schemaName)
class Note extends Table {
  declare _id: string;

  @Field("string")
  declare title: string;
}
class NoteModel extends BasicDataModel(Note, tableName) {}

/** The calls the wrapping route received. */
const wrapped = { count: 0 };

const routes = {
  new: DefaultRoutes.New,
  edit: DefaultRoutes.Edit,
  wrappedNew: {
    ...DefaultRoutes.New,
    func(
      this: DataControllerInstance,
      ...args: globalThis.Parameters<typeof DefaultRoutes.New.func>
    ) {
      wrapped.count += 1;
      return DefaultRoutes.New.func.apply(this, args);
    },
  },
  importLine: {
    args: [Context(), Parameters.New(), RawBody()],
    method: "post",
    func(
      this: DataControllerInstance,
      ctx: RequestContext,
      params: Parameters.NewParameters,
      csv: Buffer,
    ) {
      return DefaultRoutes.New.func.call(this, ctx, params, {
        title: csv.toString(),
      });
    },
  },
};

@RegisterDataController()
class _NoteAPI extends DataController(Note, routes, Controller(LOCATION)) {
  @ModelReference()
  @Model(NoteModel)
  declare noteModel: NoteModel;

  @Access(AccessMode.ReadWrite)
  declare title: string;
}

/** Sends the bytes of `body`, which carry no content type of their own. */
function send(method: string, uri: string, type?: string, body = ROW) {
  return fetch(`${URL_BASE}${LOCATION}/${uri}`, {
    method,
    headers: type === undefined ? {} : { "Content-Type": type },
    body: new TextEncoder().encode(body),
  });
}

describe("Content type of a written body", () => {
  let model: NoteModel;

  const titles = async () =>
    (await model.getAll()).map(({ title }) => title).sort();

  before(async () => {
    await RegisterSchema(schemaName);
    model = new NoteModel(getSchemaInstance(schemaName));
  });

  beforeEach(async () => {
    await getSchemaInstance(schemaName).table(tableName).delete().run();
  });

  for (const type of JSON_TYPES) {
    it(`writes a body sent as ${type}`, async () => {
      const created = await send("POST", "new", type);
      expect(created.status).to.equal(200);
      const { _id: id } = await readJson(createdRowSchema, created);

      const body = JSON.stringify({ title: "Edited" });
      const edited = await send("PUT", `edit?id=${id}`, type, body);
      expect(edited.status).to.equal(200);
      expect(await titles()).to.eql(["Edited"]);
    });
  }

  for (const type of [undefined, ...OTHER_TYPES]) {
    it(`answers 415 and writes nothing for ${type ?? "no content type"}`, async () => {
      const [id] = await model.insert({ title: "Stored" });

      const created = await send("POST", "new", type);
      const edited = await send("PUT", `edit?id=${id}`, type);

      expect([created.status, edited.status]).to.eql([415, 415]);
      expect(await titles()).to.eql(["Stored"]);
    });
  }

  it("answers 415 before a route that spreads the default one runs", async () => {
    wrapped.count = 0;

    expect((await send("POST", "wrappedNew", "text/plain")).status).to.equal(
      415,
    );
    expect(wrapped.count).to.equal(0);
    expect(
      (await send("POST", "wrappedNew", "application/json")).status,
    ).to.equal(200);
    expect(wrapped.count).to.equal(1);
  });

  it("leaves a route with its own body parameter free to call the default one", async () => {
    const response = await send("POST", "importLine", "text/csv", "Imported");

    expect(response.status).to.equal(200);
    expect(await titles()).to.eql(["Imported"]);
  });
});
