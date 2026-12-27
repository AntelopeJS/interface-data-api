import path from "node:path";
import { expect } from "chai";
import { z } from "zod";
import { Controller } from "@antelopejs/interface-api";
import { GetMetadata } from "@antelopejs/interface-core";
import {
  DataController,
  DefaultRoutes,
  RegisterDataController,
} from "../../index";
import {
  Access,
  AccessMode,
  DataAPIMeta,
  Foreign,
  Joined,
  Listable,
  ModelReference,
} from "../../metadata";
import {
  BasicDataModel,
  Field,
  Model,
  RegisterSchema,
  RegisterTable,
  Table,
} from "@antelopejs/interface-database-decorators";

import { listResponseSchema, readJson } from "../internal/http";
import { getRequest, getSchemaInstance, listRequest } from "../utils";

const location = path.basename(__filename).replace(/\.test\.(ts|js)$/, "");
const authorTableName = `authors-${location}`;
const bookTableName = `books-${location}`;
const shelfTableName = `shelves-${location}`;
const schemaName = "default";

@RegisterTable(authorTableName, schemaName)
class Author extends Table {
  declare _id: string;

  @Field("string")
  declare name: string;
}
class AuthorModel extends BasicDataModel(Author, authorTableName) {}

@RegisterTable(bookTableName, schemaName)
class Book extends Table {
  declare _id: string;

  @Field("string")
  declare authorId: string;

  @Field("string")
  declare title: string | null;
}
class BookModel extends BasicDataModel(Book, bookTableName) {}

@RegisterTable(shelfTableName, schemaName)
class Shelf extends Table {
  declare _id: string;

  @Field("string")
  declare plain: string;

  @Field("string")
  declare whole: string;

  @Field("string")
  declare plucked: string;
}
class ShelfModel extends BasicDataModel(Shelf, shelfTableName) {}

@RegisterDataController()
class BookAPI extends DataController(
  Book,
  {},
  Controller(`/${location}-books`),
) {
  @ModelReference()
  @Model(BookModel)
  declare bookModel: BookModel;

  @Joined({
    table: authorTableName,
    localKey: "authorId",
    remoteField: "name",
  })
  declare authorName: string;
}
const bookMeta = GetMetadata(BookAPI, DataAPIMeta);

@RegisterDataController()
class _ShelfAPI extends DataController(
  Shelf,
  { list: DefaultRoutes.List, get: DefaultRoutes.Get },
  Controller(`/${location}`),
) {
  @ModelReference()
  @Model(ShelfModel)
  declare shelfModel: ShelfModel;

  @Listable()
  @Foreign(Book)
  @Access(AccessMode.ReadOnly)
  declare plain: string;

  @Listable()
  @Foreign(Book, undefined, false, undefined, undefined, bookMeta)
  @Access(AccessMode.ReadOnly)
  declare whole: string;

  @Listable()
  @Foreign(Book, undefined, false, ["title", "authorName"], undefined, bookMeta)
  @Access(AccessMode.ReadOnly)
  declare plucked: string;
}

@RegisterDataController()
class _ShelfLabelAPI extends DataController(
  Shelf,
  { list: DefaultRoutes.List, get: DefaultRoutes.Get },
  Controller(`/${location}-labels`),
) {
  @ModelReference()
  @Model(ShelfModel)
  declare shelfModel: ShelfModel;

  @Listable(["plucked"])
  @Foreign(Book, undefined, false, ["title", "authorName"], undefined, bookMeta)
  @Access(AccessMode.ReadOnly)
  get plucked(): { title: string; authorName: string } | null {
    const book = bookSchema.nullable().parse(this.table.plucked);
    return (
      book && {
        title: book.title ?? "Untitled",
        authorName: book.authorName,
      }
    );
  }
}

const bookSchema = z.looseObject({
  title: z.string().nullable(),
  authorName: z.string(),
});
const shelfSchema = z.record(z.string(), z.unknown());

/** Stores one shelf whose relations all hold `bookId`, and answers its id. */
async function seedShelf(bookId?: string) {
  await RegisterSchema(schemaName);
  const schema = getSchemaInstance(schemaName);
  for (const table of [authorTableName, bookTableName, shelfTableName]) {
    await schema.table(table).delete().run();
  }
  const [authorId] = Object.values(
    await new AuthorModel(schema).insert({ name: "Ada" }),
  );
  const [untitledId] = Object.values(
    await new BookModel(schema).insert({ authorId, title: null }),
  );
  const key = bookId ?? untitledId;
  const [shelfId] = Object.values(
    await new ShelfModel(schema).insert({
      plain: key,
      whole: key,
      plucked: key,
    }),
  );
  return shelfId;
}

async function readShelf(id: string, controller = location) {
  const list = await listRequest(controller);
  expect(list.status, await list.clone().text()).to.equal(200);
  const get = await getRequest(controller, { id });
  expect(get.status, await get.clone().text()).to.equal(200);
  return {
    list: (await readJson(listResponseSchema(shelfSchema), list)).results[0],
    get: await readJson(shelfSchema, get),
  };
}

describe("Foreign relation, missing or empty", () => {
  it("answers null for a missing record on list and get", async () => {
    const id = await seedShelf("missing-book-id");
    const orphan = { plain: null, whole: null, plucked: null };

    const shelf = await readShelf(id);

    expect(shelf.list, "list").to.deep.equal(orphan);
    expect(shelf.get, "get").to.deep.equal(orphan);
  });

  it("answers an existing record whose plucked columns are all null", async () => {
    const id = await seedShelf();

    const shelf = await readShelf(id);

    const untitled = { title: null, authorName: "Ada" };
    expect(shelf.list.plucked, "list").to.deep.equal(untitled);
    expect(shelf.get.plucked, "get").to.deep.equal(untitled);
  });

  it("answers what a getter builds from the relation", async () => {
    const foundId = await seedShelf();
    const found = await readShelf(foundId, `${location}-labels`);
    const labelled = { plucked: { title: "Untitled", authorName: "Ada" } };
    expect(found.list, "list").to.deep.equal(labelled);
    expect(found.get, "get").to.deep.equal(labelled);

    const orphanId = await seedShelf("missing-book-id");
    const orphan = await readShelf(orphanId, `${location}-labels`);
    expect(orphan.list, "orphan list").to.deep.equal({ plucked: null });
    expect(orphan.get, "orphan get").to.deep.equal({ plucked: null });
  });
});
