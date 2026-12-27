import path from "node:path";
import { expect } from "chai";
import { z } from "zod";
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
  GetDataControllerMeta,
  RegisterDataController,
} from "../../index";
import { Query } from "../../components";
import {
  Access,
  AccessMode,
  Foreign,
  Joined,
  Listable,
  ModelReference,
  Sortable,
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
const teamTableName = `teams-${currentTestName}`;
const userTableName = `users-${currentTestName}`;
const taskTableName = `tasks-${currentTestName}`;
const schemaName = "default";
const flatRoute = `${currentTestName}_flat`;
const chainRoute = `${currentTestName}_chain`;

@RegisterTable(teamTableName, schemaName)
class Team extends Table {
  declare _id: string;

  @Field("string")
  declare label: string;
}
class TeamModel extends BasicDataModel(Team, teamTableName) {}

@RegisterTable(userTableName, schemaName)
class User extends Table {
  declare _id: string;

  @Field("string")
  declare name: string;

  @Field("string")
  declare teamId: string;
}
class UserModel extends BasicDataModel(User, userTableName) {}

@RegisterTable(taskTableName, schemaName)
class Task extends Table {
  declare _id: string;

  @Field("string")
  declare title: string;

  @Field("string")
  declare userId: string;
}
class TaskModel extends BasicDataModel(Task, taskTableName) {}

/** `userId` is a relation and the key of a joined field. */
@RegisterDataController()
class FlatTaskAPI extends DataController(
  Task,
  { list: DefaultRoutes.List },
  Controller(`/${flatRoute}`),
) {
  @ModelReference()
  @Model(TaskModel)
  declare taskModel: TaskModel;

  @Listable()
  @Sortable({ noIndex: true })
  @Access(AccessMode.ReadOnly)
  declare title: string;

  @Listable()
  @Foreign(User, undefined, false, ["_id", "name"])
  @Access(AccessMode.ReadOnly)
  declare userId: string;

  @Listable()
  @Joined({ table: User, localKey: "userId", remoteField: "name" })
  declare userName: string;
}

/** `userId` is a relation and the key of `teamId`, which keys `teamName`. */
@RegisterDataController()
class _ChainTaskAPI extends DataController(
  Task,
  { list: DefaultRoutes.List },
  Controller(`/${chainRoute}`),
) {
  @ModelReference()
  @Model(TaskModel)
  declare taskModel: TaskModel;

  @Listable()
  @Access(AccessMode.ReadOnly)
  declare title: string;

  @Listable()
  @Foreign(User, undefined, false, ["_id", "name"])
  @Access(AccessMode.ReadOnly)
  declare userId: string;

  @Listable()
  @Joined({ table: User, localKey: "userId", remoteField: "teamId" })
  declare teamId: string;

  @Listable()
  @Sortable({ noIndex: true })
  @Joined({ table: Team, localKey: "teamId", remoteField: "label" })
  declare teamName: string;
}

const flatListSchema = listResponseSchema(
  z.looseObject({
    title: z.string(),
    userId: z.object({ _id: z.string(), name: z.string() }).nullable(),
    userName: z.string().nullable(),
  }),
);
const chainListSchema = listResponseSchema(
  z.looseObject({ title: z.string(), teamName: z.string() }),
);

describe("Joined field keyed by a relation", () => {
  let taskModel: TaskModel;

  before(async () => {
    await RegisterSchema(schemaName);
    const schemaInstance = getSchemaInstance(schemaName);
    for (const table of [taskTableName, userTableName, teamTableName]) {
      await schemaInstance.table(table).delete().run();
    }
    await new TeamModel(schemaInstance).insert([
      { _id: "team-1", label: "Zebra" },
      { _id: "team-2", label: "Antelope" },
    ]);
    await new UserModel(schemaInstance).insert([
      { _id: "user-1", name: "Alice", teamId: "team-1" },
      { _id: "user-2", name: "Bob", teamId: "team-2" },
    ]);
    taskModel = new TaskModel(schemaInstance);
    await taskModel.insert([
      { title: "A", userId: "user-1" },
      { title: "B", userId: "user-2" },
    ]);
  });

  it("runs its lookup on the returned page only", () => {
    const controller = new FlatTaskAPI();
    const [query] = Query.List(
      controller,
      GetDataControllerMeta(controller),
      taskModel.table,
      createRequestContext(),
      ["title", "asc"],
      undefined,
      taskModel.database,
    );
    const stages = query
      .slice(0, 1)
      .build()
      .map(({ stage }) => stage);
    expect(stages).to.include("lookup");
    expect(stages.indexOf("lookup")).to.be.greaterThan(stages.indexOf("slice"));
  });

  it("answers both the relation and the joined field", async () => {
    const response = await listRequest(flatRoute, { sortKey: "title" });
    const { results } = await readJson(flatListSchema, response);
    expect(results).to.deep.equal([
      {
        title: "A",
        userId: { _id: "user-1", name: "Alice" },
        userName: "Alice",
      },
      { title: "B", userId: { _id: "user-2", name: "Bob" }, userName: "Bob" },
    ]);
  });

  it("sorts on a field joined through another joined field", async () => {
    const response = await listRequest(chainRoute, { sortKey: "teamName" });
    const { results } = await readJson(chainListSchema, response);
    expect(
      results.map(({ title, teamName }) => [title, teamName]),
    ).to.deep.equal([
      ["B", "Antelope"],
      ["A", "Zebra"],
    ]);
  });
});
