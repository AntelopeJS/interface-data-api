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
import {
  Access,
  AccessMode,
  Mandatory,
  ModelReference,
  Validator,
} from "../../metadata";

import { editRequest, getSchemaInstance, newRequest } from "../utils";

const TABLE = "read-only-validation-accounts";
const SCHEMA = "default";
const LOCATION = "read-only-validation";
const account = {
  _id: "a1",
  owner: "ada",
  plan: "free",
  label: "Old",
  audit: "kept",
};

@RegisterTable(TABLE, SCHEMA)
class Account extends Table {
  declare _id: string;

  @Field("string")
  declare owner: string;

  @Field("string")
  declare plan: string;

  @Field("string")
  declare label: string;

  @Field("string")
  declare audit: string;
}
class AccountModel extends BasicDataModel(Account, TABLE) {}

@RegisterDataController()
class _AccountAPI extends DataController(
  Account,
  { new: DefaultRoutes.New, edit: DefaultRoutes.Edit },
  Controller(`/${LOCATION}`),
) {
  @ModelReference()
  @Model(AccountModel)
  declare model: AccountModel;

  @Mandatory("new", "edit")
  @Access(AccessMode.ReadWrite, { edit: AccessMode.ReadOnly })
  declare owner: string;

  @Validator((value) => value === "paid")
  @Access(AccessMode.ReadOnly)
  declare plan: string;

  @Validator((value) => value !== "refused")
  @Access(AccessMode.ReadWrite)
  declare label: string;

  @Validator((value) => value === "checked")
  declare audit: string;
}

function accounts() {
  return getSchemaInstance(SCHEMA).table(TABLE);
}

describe("A value sent for a field the route does not write", () => {
  before(async () => {
    await RegisterSchema(SCHEMA);
  });
  beforeEach(async () => {
    await accounts().delete().run();
    await accounts().insert(account).run();
  });

  it("is ignored on edit, whatever the field's validator and mandatory check", async () => {
    const response = await editRequest(
      LOCATION,
      { owner: null, plan: "free", label: "New" },
      { id: "a1" },
    );

    expect(response.status, await response.clone().text()).to.equal(200);
    const stored: unknown = await accounts().get("a1").run();
    expect(stored).to.deep.include({ ...account, label: "New" });
  });

  it("is ignored on new", async () => {
    const response = await newRequest(LOCATION, { owner: "bob", plan: "free" });

    expect(response.status, await response.clone().text()).to.equal(200);
    expect(await response.json()).to.not.have.property("plan");
  });

  it("is ignored when the field has a validator and no access", async () => {
    const edited = await editRequest(
      LOCATION,
      { audit: "bad", label: "New" },
      { id: "a1" },
    );
    expect(edited.status, await edited.clone().text()).to.equal(200);
    const stored: unknown = await accounts().get("a1").run();
    expect(stored).to.deep.include({ ...account, label: "New" });

    const created = await newRequest(LOCATION, { owner: "bob", audit: "bad" });
    expect(created.status, await created.clone().text()).to.equal(200);
    const bob: unknown = await accounts()
      .filter((row) => row.key("owner").eq("bob"))
      .nth(0)
      .run();
    expect(bob).to.not.have.property("audit");
  });

  it("does not exempt the writable fields beside it", async () => {
    const response = await editRequest(
      LOCATION,
      { plan: "free", label: "refused" },
      { id: "a1" },
    );

    expect(response.status).to.equal(400);
    expect(await response.json()).to.deep.include({ fields: ["label"] });
  });
});
