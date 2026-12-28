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

import { editRequest, getSchemaInstance } from "../utils";

const TABLE = "edit-written-fields-tasks";
const SCHEMA = "default";
const LOCATION = "edit-written-fields";
const ROUNDS = 10;

@RegisterTable(TABLE, SCHEMA)
class Task extends Table {
  declare _id: string;

  @Field("string")
  declare title: string;

  @Field("string")
  declare status: string;

  @Field("boolean")
  declare done: boolean;

  @Field("string")
  declare owner: string;

  @Field("object")
  declare history: { edits: number };
}
class TaskModel extends BasicDataModel(Task, TABLE) {}

@RegisterDataController()
class _TaskAPI extends DataController(
  Task,
  { edit: DefaultRoutes.Edit },
  Controller(`/${LOCATION}`),
) {
  @ModelReference()
  @Model(TaskModel)
  declare model: TaskModel;

  @Access(AccessMode.ReadWrite)
  declare title: string;

  @Access(AccessMode.ReadWrite)
  declare status: string;

  @Access(AccessMode.WriteOnly)
  declare done: boolean;

  @Access(AccessMode.WriteOnly)
  set note(_value: string) {
    this.table.history.edits++;
  }
}

function tasks() {
  return getSchemaInstance(SCHEMA).table(TABLE);
}

describe("Fields an edit writes", () => {
  before(async () => {
    await RegisterSchema(SCHEMA);
  });
  beforeEach(async () => {
    await tasks().delete().run();
    await tasks()
      .insert({ _id: "t1", title: "0", status: "0", history: { edits: 0 } })
      .run();
  });

  it("keeps both of two simultaneous edits of different fields", async () => {
    for (let round = 1; round <= ROUNDS; round++) {
      const value = String(round);
      const responses = await Promise.all([
        editRequest(LOCATION, { title: value }, { id: "t1" }),
        editRequest(LOCATION, { status: value }, { id: "t1" }),
      ]);
      expect(responses.map(({ status }) => status)).to.deep.equal([200, 200]);
      const stored: unknown = await tasks().get("t1").run();
      expect(stored, `round ${value}`).to.deep.include({
        title: value,
        status: value,
      });
    }
  });

  it("stores what a setter changes inside a stored object", async () => {
    const response = await editRequest(LOCATION, { note: "x" }, { id: "t1" });

    expect(response.status).to.equal(200);
    const stored: unknown = await tasks().get("t1").run();
    expect(stored).to.deep.include({ history: { edits: 1 } });
  });

  it("stores a boolean, and ignores a key the controller does not declare", async () => {
    const body = { done: true, owner: "mallory" };
    const response = await editRequest(LOCATION, body, { id: "t1" });

    expect(response.status, await response.clone().text()).to.equal(200);
    const stored: unknown = await tasks().get("t1").run();
    expect(stored).to.include({ done: true });
    expect(stored).to.not.have.property("owner");
  });

  it("answers the row when the body changes nothing", async () => {
    const response = await editRequest(LOCATION, { title: "0" }, { id: "t1" });

    expect(response.status).to.equal(200);
    expect(await response.json()).to.deep.equal({ title: "0", status: "0" });
  });
});
