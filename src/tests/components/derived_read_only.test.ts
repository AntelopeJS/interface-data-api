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
  Computed,
  Filter,
  Joined,
  Listable,
  ModelReference,
  Sortable,
} from "../../metadata";

import {
  editRequest,
  getRequest,
  getSchemaInstance,
  listRequest,
  newRequest,
} from "../utils";

const TABLE = "derived-read-only-books";
const AUTHOR_TABLE = "derived-read-only-authors";
const SCHEMA = "default";
const LOCATION = "derived-read-only";
const stored = { _id: "b1", title: "Notes", author_id: "a1" };
const derived = { label: "Notes", code: "Notes", author: "Ada" };
const sent = { label: "sent", code: "sent", author: "sent", secret: "sent" };

@RegisterTable(AUTHOR_TABLE, SCHEMA)
class Author extends Table {
  @Field("string")
  declare name: string;
}

@RegisterTable(TABLE, SCHEMA)
class Book extends Table {
  @Field("string")
  declare title: string;

  @Field("string")
  declare author_id: string;
}
class BookModel extends BasicDataModel(Book, TABLE) {}

@RegisterDataController()
class _BookAPI extends DataController(
  Book,
  DefaultRoutes.All,
  Controller(`/${LOCATION}`),
) {
  @ModelReference()
  @Model(BookModel)
  declare model: BookModel;

  @Listable()
  @Access(AccessMode.ReadWrite)
  declare title: string;

  @Access(AccessMode.ReadWrite)
  declare author_id: string;

  @Access(AccessMode.ReadWrite)
  @Computed((row) => row.key("title"))
  declare label: string;

  @Computed((row) => row.key("title"))
  @Access(AccessMode.ReadOnly, {
    new: AccessMode.ReadWrite,
    edit: AccessMode.WriteOnly,
  })
  declare code: string;

  @Access(AccessMode.ReadWrite)
  @Joined({ table: Author, localKey: "author_id", remoteField: "name" })
  declare author: string;

  @Filter()
  @Sortable()
  @Listable()
  @Access(AccessMode.WriteOnly)
  @Computed((row) => row.key("title"))
  declare secret: string;
}

function books() {
  return getSchemaInstance(SCHEMA).table(TABLE);
}

describe("A computed or joined field that @Access opens to writes", () => {
  before(async () => {
    await RegisterSchema(SCHEMA);
    const authors = getSchemaInstance(SCHEMA).table(AUTHOR_TABLE);
    await authors.delete().run();
    await authors.insert({ _id: "a1", name: "Ada" }).run();
  });
  beforeEach(async () => {
    await books().delete().run();
    await books().insert(stored).run();
  });

  it("is not stored on new", async () => {
    const response = await newRequest(LOCATION, {
      title: "Draft",
      author_id: "a1",
      ...sent,
    });

    expect(response.status, await response.clone().text()).to.equal(200);
    const created: unknown = await books()
      .filter((row) => row.key("title").eq("Draft"))
      .nth(0)
      .run();
    expect(created).to.not.have.any.keys(...Object.keys(sent));
  });

  it("is not stored on edit", async () => {
    const response = await editRequest(LOCATION, sent, { id: "b1" });

    expect(response.status, await response.clone().text()).to.equal(200);
    const row: unknown = await books().get("b1").run();
    expect(row).to.not.have.any.keys(...Object.keys(sent));
  });

  it("is read where @Access lets it be read, and nowhere else", async () => {
    const response = await getRequest(LOCATION, { id: "b1" });

    expect(await response.json()).to.deep.equal({
      title: "Notes",
      author_id: "a1",
      ...derived,
    });
  });

  it("answers 400 to a filter or a sort when @Access hides it from the list", async () => {
    for (const [parameter, value] of [
      ["filter_secret", "Notes"],
      ["sortKey", "secret"],
    ]) {
      const response = await listRequest(LOCATION, { [parameter]: value });
      expect(response.status, parameter).to.equal(400);
    }
  });
});
