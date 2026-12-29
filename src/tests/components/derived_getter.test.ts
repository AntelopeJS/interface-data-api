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
  Joined,
  Listable,
  ModelReference,
  Sortable,
} from "../../metadata";

import { getRequest, getSchemaInstance } from "../utils";

const TABLE = "derived-getter-books";
const AUTHOR_TABLE = "derived-getter-authors";
const SCHEMA = "default";
const COMPUTED = "derived-getter-computed";
const JOINED = "derived-getter-joined";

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
class _ComputedAPI extends DataController(
  Book,
  { get: DefaultRoutes.Get },
  Controller(`/${COMPUTED}`),
) {
  @ModelReference()
  @Model(BookModel)
  declare model: BookModel;

  @Access(AccessMode.ReadOnly)
  declare title: string;

  @Listable()
  @Computed((row) => row.key("title"))
  get label(): string {
    return `<${this.table.title}>`;
  }
}

@RegisterDataController()
class _JoinedAPI extends DataController(
  Book,
  { get: DefaultRoutes.Get },
  Controller(`/${JOINED}`),
) {
  @ModelReference()
  @Model(BookModel)
  declare model: BookModel;

  @Access(AccessMode.ReadOnly)
  declare title: string;

  @Sortable()
  @Joined({ table: Author, localKey: "author_id", remoteField: "name" })
  get author(): string {
    return `by ${this.table.author_id}`;
  }
}

async function expectBook(location: string, expected: Record<string, string>) {
  const response = await getRequest(location, { id: "b1" });
  expect(response.status, await response.clone().text()).to.equal(200);
  expect(await response.json()).to.deep.equal(expected);
}

describe("A getter on the last field of a controller", () => {
  before(async () => {
    await RegisterSchema(SCHEMA);
    const schema = getSchemaInstance(SCHEMA);
    await schema.table(TABLE).delete().run();
    await schema.table(AUTHOR_TABLE).delete().run();
    await schema.table(AUTHOR_TABLE).insert({ _id: "a1", name: "Ada" }).run();
    await schema
      .table(TABLE)
      .insert({ _id: "b1", title: "Notes", author_id: "a1" })
      .run();
  });

  it("answers for a computed field under @Listable", async () => {
    await expectBook(COMPUTED, { title: "Notes", label: "<Notes>" });
  });

  it("answers for a joined field under @Sortable", async () => {
    await expectBook(JOINED, { title: "Notes", author: "by a1" });
  });
});
