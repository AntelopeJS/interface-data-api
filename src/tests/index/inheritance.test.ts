import { expect } from "chai";
import { z } from "zod";
import { Controller } from "@antelopejs/interface-api";
import eventLog, {
  type Log,
} from "@antelopejs/interface-core/logging/listener";
import { Access, AccessMode, Listable, ModelReference } from "../../metadata";
import {
  DataController,
  DefaultRoutes,
  RegisterDataController,
} from "../../index";
import {
  BasicDataModel,
  Field,
  Model,
  RegisterSchema,
  RegisterTable,
  Table,
} from "@antelopejs/interface-database-decorators";

import { createdRowSchema, readJson } from "../internal/http";
import {
  deleteRequest,
  editRequest,
  getRequest,
  getSchemaInstance,
  listRequest,
  newRequest,
} from "../utils";

const NOTE_TABLE = "inheritance-notes";
const ARCHIVE_TABLE = "inheritance-archives";
const SCHEMA = "default";
const DERIVED_LOCATION = "inheritance-derived";
const OVERRIDE_LOCATION = "inheritance-override";
const SAME_ROUTES_LOCATION = "inheritance-same-routes";
const NARROW_LOCATION = "inheritance-narrow";
const GRANDCHILD_LOCATION = "inheritance-narrow-grandchild";
const SPREAD_LOCATION = "inheritance-spread";
const OK = 200;
const NOT_FOUND = 404;

@RegisterTable(NOTE_TABLE, SCHEMA)
class Note extends Table {
  @Field("string")
  declare title: string;
  @Field("string")
  declare draft: string;
}
class NoteModel extends BasicDataModel(Note, NOTE_TABLE) {}

@RegisterTable(ARCHIVE_TABLE, SCHEMA)
class Archive extends Table {
  @Field("string")
  declare title: string;
}
class ArchiveModel extends BasicDataModel(Archive, ARCHIVE_TABLE) {}

class NoteBaseAPI extends DataController(
  Note,
  {},
  Controller("/inheritance-base"),
) {
  @ModelReference()
  @Model(NoteModel)
  declare model: NoteModel;

  @Listable()
  @Access(AccessMode.ReadOnly)
  declare _id: string;

  @Listable()
  @Access(AccessMode.ReadWrite)
  declare title: string;
}

@RegisterDataController()
class _DerivedNoteAPI extends DataController(
  Note,
  DefaultRoutes.All,
  Controller(`/${DERIVED_LOCATION}`, NoteBaseAPI),
) {}

@RegisterDataController()
class _ArchiveAPI extends DataController(
  Archive,
  { get: DefaultRoutes.Get },
  Controller(`/${OVERRIDE_LOCATION}`, NoteBaseAPI),
) {
  @ModelReference()
  @Model(ArchiveModel)
  declare archiveModel: ArchiveModel;
}

class DraftBaseAPI extends DataController(
  Note,
  { get: DefaultRoutes.Get, list: DefaultRoutes.List },
  Controller("/inheritance-draft-base"),
) {
  @ModelReference()
  @Model(NoteModel)
  declare model: NoteModel;

  @Listable()
  @Access(AccessMode.ReadOnly)
  declare title: string;

  @Access(AccessMode.WriteOnly)
  declare draft: string;
}
RegisterDataController()(DraftBaseAPI);

@RegisterDataController()
class _DraftReaderAPI extends DataController(
  Note,
  { get: DefaultRoutes.Get, list: DefaultRoutes.List },
  Controller("/inheritance-draft-reader", DraftBaseAPI),
) {
  @Listable()
  @Access(AccessMode.ReadOnly)
  declare draft: string;
}

@RegisterDataController()
class _DraftSiblingAPI extends DataController(
  Note,
  { get: DefaultRoutes.Get, list: DefaultRoutes.List },
  Controller("/inheritance-draft-sibling", DraftBaseAPI),
) {}

class NoteCrudAPI extends DataController(
  Note,
  DefaultRoutes.All,
  Controller("/inheritance-crud"),
) {
  @ModelReference()
  @Model(NoteModel)
  declare model: NoteModel;

  @Listable()
  @Access(AccessMode.ReadOnly)
  declare _id: string;

  @Listable()
  @Access(AccessMode.ReadWrite)
  declare title: string;
}
RegisterDataController()(NoteCrudAPI);

@RegisterDataController()
class _SameRoutesAPI extends DataController(
  Note,
  {},
  Controller(`/${SAME_ROUTES_LOCATION}`, NoteCrudAPI),
) {}

class ReadOnlyNoteAPI extends DataController(
  Note,
  { get: DefaultRoutes.Get },
  Controller(`/${NARROW_LOCATION}`, NoteCrudAPI),
) {}
RegisterDataController()(ReadOnlyNoteAPI);

@RegisterDataController()
class _NarrowGrandchildAPI extends DataController(
  Note,
  {},
  Controller(`/${GRANDCHILD_LOCATION}`, ReadOnlyNoteAPI),
) {}

@RegisterDataController()
class _SpreadRoutesAPI extends DataController(
  Note,
  {
    ...DefaultRoutes.All,
    list: DefaultRoutes.WithOptions(DefaultRoutes.List, { maxPage: 1 }),
  },
  Controller(`/${SPREAD_LOCATION}`, NoteCrudAPI),
) {}

/** The status each default route answers at `location`, and whether the row a delete names is gone. */
async function servedRoutes(location: string, model: NoteModel) {
  const [id] = await model.insert({ title: "Served" });
  const created = await newRequest(location, { title: "Created" });
  const edited = await editRequest(location, { title: "Edited" }, { id });
  const listed = await listRequest(location);
  const read = await getRequest(location, { id });
  const deleted = await deleteRequest(location, { id });
  return {
    new: created.status,
    edit: edited.status,
    list: listed.status,
    get: read.status,
    delete: deleted.status,
    title: (await model.get(id))?.title,
  };
}

const EVERY_ROUTE = {
  new: OK,
  edit: OK,
  list: OK,
  get: OK,
  delete: OK,
  title: undefined,
};
const GET_ONLY = {
  new: NOT_FOUND,
  edit: NOT_FOUND,
  list: NOT_FOUND,
  get: OK,
  delete: NOT_FOUND,
  title: "Served",
};

const noteListSchema = z.looseObject({
  results: z.array(
    z.looseObject({ _id: z.string().optional(), title: z.string().optional() }),
  ),
});

describe("Derived data controllers", () => {
  let noteModel: NoteModel;
  let archiveModel: ArchiveModel;
  before(async () => {
    await RegisterSchema(SCHEMA);
    noteModel = new NoteModel(getSchemaInstance(SCHEMA));
    archiveModel = new ArchiveModel(getSchemaInstance(SCHEMA));
  });

  it("inherits the parent model reference for get and list", async () => {
    const [id] = await noteModel.insert({ title: "Inherited" });

    const get = await getRequest(DERIVED_LOCATION, { id });
    expect(get.status).to.equal(OK);
    expect(await get.json()).to.deep.equal({ _id: id, title: "Inherited" });

    const list = await listRequest(DERIVED_LOCATION);
    expect(list.status).to.equal(OK);
    const { results } = await readJson(noteListSchema, list);
    expect(results).to.deep.include({ _id: id, title: "Inherited" });
  });

  it("inherits the parent model reference for new, edit and delete", async () => {
    const created = await newRequest(DERIVED_LOCATION, { title: "Created" });
    expect(created.status).to.equal(OK);
    const { _id: id } = await readJson(createdRowSchema, created);
    expect(await noteModel.get(id)).to.have.property("title", "Created");

    const edited = await editRequest(
      DERIVED_LOCATION,
      { title: "Edited" },
      { id },
    );
    expect(edited.status).to.equal(OK);
    expect(await noteModel.get(id)).to.have.property("title", "Edited");

    const deleted = await deleteRequest(DERIVED_LOCATION, { id });
    expect(deleted.status).to.equal(OK);
    expect(await noteModel.get(id)).to.equal(undefined);
  });

  it("prefers the child's own model reference over the parent's", async () => {
    const [archiveId] = await archiveModel.insert({ title: "Archived" });
    const [noteId] = await noteModel.insert({ title: "Note" });

    const archive = await getRequest(OVERRIDE_LOCATION, { id: archiveId });
    expect(archive.status).to.equal(OK);
    expect(await archive.json()).to.deep.equal({
      _id: archiveId,
      title: "Archived",
    });

    const note = await getRequest(OVERRIDE_LOCATION, { id: noteId });
    expect(note.status).to.equal(NOT_FOUND);
  });

  it("serves every parent route when the definition is empty", async () => {
    expect(await servedRoutes(SAME_ROUTES_LOCATION, noteModel)).to.deep.equal(
      EVERY_ROUTE,
    );
  });

  it("serves only the routes a definition names", async () => {
    expect(await servedRoutes(NARROW_LOCATION, noteModel)).to.deep.equal(
      GET_ONLY,
    );
  });

  it("passes the narrowed routes on to a grandchild with an empty definition", async () => {
    expect(await servedRoutes(GRANDCHILD_LOCATION, noteModel)).to.deep.equal(
      GET_ONLY,
    );
  });

  it("serves every route of a definition that spreads them and overrides one", async () => {
    await noteModel.insert([{ title: "First" }, { title: "Second" }]);
    expect(await servedRoutes(SPREAD_LOCATION, noteModel)).to.deep.equal(
      EVERY_ROUTE,
    );
    const list = await listRequest(SPREAD_LOCATION, { limit: "10" });
    const { results } = await readJson(noteListSchema, list);
    expect(results).to.have.length(1);
  });

  it("logs the parent routes a definition leaves out, once and only then", () => {
    const lines: string[] = [];
    const record = ({ args }: Log) => lines.push(args.join(" "));
    eventLog.register(record);
    try {
      DataController(
        Note,
        { get: DefaultRoutes.Get, list: DefaultRoutes.List },
        Controller("/inheritance-logged", NoteCrudAPI),
      );
      DataController(Note, {}, Controller("/inheritance-quiet", NoteCrudAPI));
      DataController(
        Note,
        DefaultRoutes.All,
        Controller("/inheritance-quiet", NoteCrudAPI),
      );
    } finally {
      eventLog.unregister(record);
    }
    expect(lines).to.have.length(1);
    expect(lines[0]).to.contain("/inheritance-logged");
    expect(lines[0]).to.match(/new, edit, delete/);
  });

  it("keeps a child's redeclared field out of its parent and its siblings", async () => {
    await getSchemaInstance(SCHEMA).table(NOTE_TABLE).delete().run();
    const row = { title: "Public", draft: "Unpublished" };
    const [id] = await noteModel.insert(row);
    const answers = {
      "inheritance-draft-reader": row,
      "inheritance-draft-base": { title: "Public" },
      "inheritance-draft-sibling": { title: "Public" },
    };

    for (const [location, expected] of Object.entries(answers)) {
      const get = await getRequest(location, { id });
      expect(await get.json(), `${location} get`).to.deep.equal(expected);
      const list = await readJson(noteListSchema, await listRequest(location));
      expect(list.results, `${location} list`).to.deep.equal([expected]);
    }
  });
});
