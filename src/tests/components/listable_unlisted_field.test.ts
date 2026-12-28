import path from "node:path";
import { expect } from "chai";
import { z } from "zod";
import { Controller, Parameter } from "@antelopejs/interface-api";
import {
  BasicDataModel,
  Encrypted,
  EncryptionModifier,
  Field,
  Hashed,
  HashModifier,
  LocalizationModifier,
  Localized,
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
  Listable,
  ModelReference,
  ModifierKey,
  Sortable,
} from "../../metadata";
import { listResponseSchema, readJson } from "../internal/http";
import { getRequest, getSchemaInstance, request } from "../utils";

const testName = path.basename(__filename).replace(/\.test\.(ts|js)$/, "");
const articleTableName = `articles-${testName}`;
const schemaName = "default";
const locale = "fr";

@RegisterTable(articleTableName, schemaName)
class Article extends Table.with(
  LocalizationModifier,
  EncryptionModifier,
  HashModifier,
) {
  declare _id: string;

  @Field("string")
  declare code: string;

  @Field("string")
  declare notes: string;

  @Localized({ fallbackLocale: "en" })
  declare title: string;

  @Localized({ fallbackLocale: "en" })
  declare body: string;

  @Encrypted({ secretKey: "k".repeat(32) })
  declare secret: string;

  @Hashed()
  declare password: string;
}
class ArticleModel extends BasicDataModel(Article, articleTableName) {}

@RegisterDataController()
class _UnlistedFieldAPI extends DataController(
  Article,
  {
    get: DefaultRoutes.Get,
    list: DefaultRoutes.List,
    preview: DefaultRoutes.WithOptions(DefaultRoutes.List, {
      pluckMode: "preview",
    }),
    full: DefaultRoutes.WithOptions(DefaultRoutes.List, {
      pluckMode: "full",
    }),
    raw: DefaultRoutes.WithOptions(DefaultRoutes.List, { noPluck: true }),
  },
  Controller(`/${testName}`),
) {
  @ModelReference()
  @Model(ArticleModel)
  declare articleModel: ArticleModel;

  @Parameter("locale", "query")
  @ModifierKey(LocalizationModifier)
  declare locale: string | true | undefined;

  declare _id: string;

  @Listable()
  @Listable(true, "preview")
  @Listable(true, "full")
  @Access(AccessMode.ReadOnly)
  declare code: string;

  @Access(AccessMode.ReadOnly)
  declare notes: string;

  @Listable()
  @Listable(false, "preview")
  @Access(AccessMode.ReadOnly)
  declare title: string;

  @Listable(true, "full")
  @Sortable({ noIndex: true })
  @Filter()
  @Access(AccessMode.ReadOnly)
  declare body: string;

  @Listable(true, "full")
  @Access(AccessMode.ReadOnly)
  declare secret: string;

  @Listable(true, "full")
  @Access(AccessMode.ReadOnly)
  declare password: string;

  @Listable()
  @Computed((row) => row.key("notes").concat("!"))
  declare loudNotes: string;

  @Listable(["body", "secret", "notes"], "preview")
  @Access(AccessMode.ReadOnly)
  get excerpt() {
    return `${this.body.slice(0, 3)} ${this.secret.length} ${this.notes}`;
  }
}

const rowSchema = z.looseObject({ code: z.string() });

describe("Modified fields a list mode does not list", () => {
  let ids: string[] = [];

  before(async () => {
    await RegisterSchema(schemaName);
    const database = getSchemaInstance(schemaName);
    await database.table(articleTableName).delete().run();
    ids = await new ArticleModel(database).insert([
      ArticleModel.fromPlainData({
        code: "a",
        notes: "first",
        title: { en: "One", fr: "Un" },
        body: { en: "Alpha", fr: "Zoulou" },
        secret: "s3cret",
        password: "p".repeat(12),
      }),
      ArticleModel.fromPlainData({
        code: "b",
        notes: "second",
        title: { en: "Two", fr: "Deux" },
        body: { en: "Beta", fr: "Bravo" },
        secret: "other",
        password: "p".repeat(12),
      }),
    ]);
  });

  async function rowsOf(route: string, query: Record<string, string> = {}) {
    const response = await request(testName, route, "GET", undefined, {
      locale,
      ...query,
    });
    expect(response.status, await response.clone().text()).to.equal(200);
    const { results } = await readJson(listResponseSchema(rowSchema), response);
    return results.sort((a, b) => a.code.localeCompare(b.code));
  }

  it("leaves localized, encrypted and hashed fields out", async () => {
    expect(await rowsOf("list")).to.deep.equal([
      { code: "a", title: "Un", loudNotes: "first!" },
      { code: "b", title: "Deux", loudNotes: "second!" },
    ]);
  });

  it("answers the ones the mode lists", async () => {
    const [row] = await rowsOf("full");
    expect(row).to.have.all.keys("code", "body", "secret", "password");
    expect(row).to.include({ code: "a", body: "Zoulou", secret: "s3cret" });
  });

  it("gives a listed getter the modified fields it names without answering them", async () => {
    expect(await rowsOf("preview")).to.deep.equal([
      { code: "a", notes: "first", excerpt: "Zou 6 first" },
      { code: "b", notes: "second", excerpt: "Bra 5 second" },
    ]);
  });

  it("still sorts and filters on them", async () => {
    const response = await request(testName, "list", "GET", undefined, {
      locale,
      sortKey: "body",
      sortDirection: "asc",
    });
    const { results } = await readJson(listResponseSchema(rowSchema), response);
    expect(results.map(({ code }) => code)).to.deep.equal(["b", "a"]);
    expect(await rowsOf("list", { filter_body: "Bravo" })).to.deep.equal([
      { code: "b", title: "Deux", loudNotes: "second!" },
    ]);
  });

  it("answers every readable field from a list without pluck and from get", async () => {
    const readable = {
      code: "a",
      notes: "first",
      title: "Un",
      body: "Zoulou",
      secret: "s3cret",
      loudNotes: "first!",
      excerpt: "Zou 6 first",
    };
    const [row] = await rowsOf("raw");
    expect(row).to.include(readable);
    const response = await getRequest(testName, { locale, id: ids[0] });
    expect(await readJson(rowSchema, response)).to.include(readable);
  });
});
