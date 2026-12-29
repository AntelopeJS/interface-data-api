import path from "node:path";
import { expect } from "chai";
import { z } from "zod";
import { Controller, type RequestContext } from "@antelopejs/interface-api";
import {
  DataController,
  DefaultRoutes,
  RegisterDataController,
} from "../../index";
import { Access, AccessMode, Listable, ModelReference } from "../../metadata";
import { Validation } from "../../components";
import {
  BasicDataModel,
  Field,
  Index,
  Model,
  RegisterSchema,
  RegisterTable,
  Table,
} from "@antelopejs/interface-database-decorators";

import { readJson } from "../internal/http";
import {
  deleteRequest,
  editRequest,
  getFunctionName,
  getRequest,
  getSchemaInstance,
  listRequest,
  newRequest,
} from "../utils";

const currentTestName = path
  .basename(__filename)
  .replace(/\.test\.(ts|js)$/, "");
const userTableName = `users-${currentTestName}`;
const schemaName = "default";

@RegisterTable(userTableName, schemaName)
class User extends Table {
  declare _id: string;

  @Index()
  @Field("string")
  declare email: string;

  @Field("string")
  declare password: string;

  @Field("string")
  declare name: string;

  @Field("number")
  declare age: number;
}
class UserModel extends BasicDataModel(User, userTableName) {}

const userRowSchema = z.looseObject({
  _id: z.string(),
  email: z.string().optional(),
  password: z.string().optional(),
  name: z.string().optional(),
  age: z.number().optional(),
});

const validUserDataset = {
  default: {
    name: "Bob",
    email: "bob@email.com",
    age: 30,
    password: "very-secure-qwerty123",
  },
  alternative: {
    name: "Alice",
    email: "alice@email.com",
    age: 25,
    password: "very-secure-qwerty123",
  },
} satisfies Record<string, Partial<User>>;

describe("Routes", () => {
  beforeEach(async () => {
    await getSchemaInstance(schemaName).table(userTableName).delete().run();
  });

  it("accessing undefined route", async () =>
    await expectRequestingUndefinedRoute());
  it("writes a body a wrapping route parsed and amended", async () =>
    await expectWritesParsedBodyAsHanded());
});

async function _createDataController(
  testName: string,
  user: Partial<User>,
  routes?: any,
) {
  @RegisterDataController()
  class _AccessTestAPI extends DataController(
    User,
    routes ?? DefaultRoutes.All,
    Controller(`/${testName}`),
  ) {
    @ModelReference()
    @Model(UserModel)
    declare userModel: UserModel;

    @Listable()
    @Access(AccessMode.ReadOnly)
    declare _id: string;

    @Listable()
    @Access(AccessMode.ReadWrite)
    declare password: string;

    @Listable()
    @Access(AccessMode.ReadWrite)
    declare name: string;

    @Listable()
    @Access(AccessMode.ReadWrite)
    declare age: number;

    @Listable()
    @Access(AccessMode.ReadWrite)
    declare email: string;
  }
  await RegisterSchema(schemaName);
  const userModel = new UserModel(getSchemaInstance(schemaName));
  const insertResult = await userModel.insert(user);
  return { id: insertResult[0], userModel };
}

async function expectRequestingUndefinedRoute() {
  await _createDataController(getFunctionName(), validUserDataset.default, {
    get: DefaultRoutes.Get,
    new: DefaultRoutes.New,
    delete: DefaultRoutes.Delete,
  });

  const [
    get_response,
    list_response,
    new_response,
    edit_response,
    delete_response,
  ] = await Promise.all([
    getRequest(getFunctionName(), {}),
    listRequest(getFunctionName(), {}),
    newRequest(getFunctionName(), {}),
    editRequest(getFunctionName(), {}),
    deleteRequest(getFunctionName(), {}),
  ]);

  expect(list_response.status).to.equal(404);
  expect(edit_response.status).to.equal(404);

  expect(get_response.status).to.not.equal(404);
  expect(new_response.status).to.not.equal(404);
  expect(delete_response.status).to.not.equal(404);
}

async function validateUserUsingModel(
  userModel: UserModel,
  id: string,
  validDataset: Partial<User>,
) {
  const user = await userModel.get(id);
  await validateUser(user, validDataset);
}

async function validateUser(
  user: Partial<User> | undefined,
  validDataset: Partial<User>,
) {
  expect(user).to.be.an("object");
  expect(user).to.have.property("name", validDataset.name);
  expect(user).to.have.property("email", validDataset.email);
  expect(user).to.have.property("age", validDataset.age);
  expect(user).to.have.property("password", validDataset.password);
}

async function expectWritesParsedBodyAsHanded() {
  const stampedName = "Stamped by the wrapper";
  const amendBody = (body: Validation.WrittenBody) => {
    const parsed = Validation.ParseBody(body);
    parsed.name = stampedName;
    return parsed;
  };
  const amendRoute = (
    route: typeof DefaultRoutes.New | typeof DefaultRoutes.Edit,
  ) => ({
    ...route,
    func: function (
      this: ThisParameterType<typeof route.func>,
      ctx: RequestContext,
      params: any,
      body: Buffer,
    ) {
      return route.func.call(this, ctx, params, amendBody(body));
    },
  });
  const { id, userModel } = await _createDataController(
    getFunctionName(),
    validUserDataset.default,
    {
      new: amendRoute(DefaultRoutes.New),
      edit: amendRoute(DefaultRoutes.Edit),
    },
  );

  const created = await readJson(
    userRowSchema,
    await newRequest(getFunctionName(), validUserDataset.alternative),
  );
  expect(created.name).to.equal(stampedName);
  await validateUserUsingModel(userModel, created._id, {
    ...validUserDataset.alternative,
    name: stampedName,
  });

  const edited = await readJson(
    userRowSchema,
    await editRequest(getFunctionName(), { age: 51 }, { id }),
  );
  expect(edited.name).to.equal(stampedName);
  expect(edited.age).to.equal(51);
}
