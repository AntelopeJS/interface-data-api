import { expect } from "chai";
import { Controller } from "@antelopejs/interface-api";
import {
  BasicDataModel,
  Field,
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
import { Access, AccessMode, ModelReference } from "../../metadata";

import { getSchemaInstance, request } from "../utils";

const TABLE = "null-character-id-notes";
const SCHEMA = "default";
const LOCATION = "null-character-id";
const REFUSED_ID = "a\0b";

@RegisterTable(TABLE, SCHEMA)
class Note extends Table {
  declare _id: string;

  @Field("string")
  declare title: string;
}
class NoteModel extends BasicDataModel(Note, TABLE) {}

@RegisterDataController()
class _NoteAPI extends DataController(
  Note,
  DefaultRoutes.All,
  Controller(`/${LOCATION}`),
) {
  @ModelReference()
  @Model(NoteModel)
  declare model: NoteModel;

  @Access(AccessMode.ReadWrite)
  declare title: string;
}

describe("An id that holds a null character", () => {
  before(async () => {
    await RegisterSchema(SCHEMA);
    const notes = getSchemaInstance(SCHEMA).table(TABLE);
    await notes.delete().run();
    await notes.insert({ _id: "kept", title: "Kept" }).run();
  });

  it("answers 400 on get, edit and delete", async () => {
    const id = { id: REFUSED_ID };
    const responses = {
      get: await request(LOCATION, "get", "GET", undefined, id),
      edit: await request(LOCATION, "edit", "PUT", { title: "New" }, id),
      delete: await request(LOCATION, "delete", "DELETE", undefined, id),
    };

    for (const [route, response] of Object.entries(responses)) {
      expect(response.status, route).to.equal(400);
    }
  });

  it("deletes nothing when one of several ids is refused", async () => {
    const response = await request(LOCATION, "delete", "DELETE", undefined, [
      ["id", "kept"],
      ["id", REFUSED_ID],
    ]);

    expect(response.status).to.equal(400);
    const kept: unknown = await getSchemaInstance(SCHEMA)
      .table(TABLE)
      .get("kept")
      .run();
    expect(kept).to.deep.include({ title: "Kept" });
  });
});
