import { expect } from "chai";
import { z } from "zod";
import {
  Context,
  Controller,
  HandlerPriority,
  Prefix,
  type RequestContext,
} from "@antelopejs/interface-api";
import {
  DataController,
  type DataControllerDef,
  DefaultRoutes,
  RegisterDataController,
} from "../../index";
import {
  Access,
  AccessMode,
  Filter,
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
import { getSchemaInstance, listRequest, request } from "../utils";

const TABLE = "route-options-posts";
const SCHEMA = "default";
const OWN_LOCATION = "route-options-own";
const SHARED_LOCATION = "route-options-shared";
const LEGACY_LOCATION = "route-options-legacy";
const TWIN_LOCATION = "route-options-twin";

@RegisterTable(TABLE, SCHEMA)
class Post extends Table {
  @Field("string")
  declare name: string;
  @Field("string")
  declare status: string;
}
class PostModel extends BasicDataModel(Post, TABLE) {}

const publicList = DefaultRoutes.WithOptions(DefaultRoutes.List, {
  filters: { status: ["public", "eq"] },
  maxPage: 1,
});

class PostBaseAPI extends DataController(
  Post,
  {},
  Controller("/route-options-base"),
) {
  @ModelReference()
  @Model(PostModel)
  declare model: PostModel;

  @Listable()
  @Access(AccessMode.ReadOnly)
  declare name: string;

  @Listable()
  @Access(AccessMode.ReadOnly)
  @Filter()
  declare status: string;
}

function RegisterPostAPI(routes: DataControllerDef, location: string) {
  RegisterDataController()(
    DataController(Post, routes, Controller(location, PostBaseAPI)),
  );
}

RegisterPostAPI(
  {
    list: publicList,
    get: DefaultRoutes.WithOptions(DefaultRoutes.Get, undefined, ":id"),
  },
  `/${OWN_LOCATION}`,
);

RegisterPostAPI({ list: publicList }, `/${SHARED_LOCATION}`);
RegisterPostAPI(
  {
    drafts: DefaultRoutes.WithOptions(
      DefaultRoutes.List,
      { filters: { status: ["draft", "eq"] } },
      "",
    ),
  },
  `/${SHARED_LOCATION}/:workspace`,
);

RegisterPostAPI({ list: publicList }, `/${TWIN_LOCATION}`);
RegisterPostAPI(
  {
    list: DefaultRoutes.WithOptions(DefaultRoutes.List, {
      filters: { status: ["draft", "eq"] },
    }),
  },
  `/${TWIN_LOCATION}`,
);

class _LegacyServerAPI extends Controller(`/${LEGACY_LOCATION}`) {
  @Prefix("get", "", HandlerPriority.HIGHEST)
  forgetMatchedRoute(@Context() ctx: RequestContext) {
    delete ctx.matchedRoute;
  }
}
RegisterPostAPI({ list: publicList }, `/${LEGACY_LOCATION}`);

const listSchema = listResponseSchema(
  z.object({ name: z.string(), status: z.string() }),
);

/** The rows a list route answers, failing on any status other than 200. */
async function listed(response: Response) {
  expect(response.status, await response.clone().text()).to.equal(200);
  return await readJson(listSchema, response);
}

/** The total a page counts and the status of each row it holds. */
function visibleRows(page: { total: number; results: { status: string }[] }) {
  return {
    total: page.total,
    statuses: page.results.map(({ status }) => status),
  };
}

describe("Route options of the route that handles the request", () => {
  before(async () => {
    await RegisterSchema(SCHEMA);
    await getSchemaInstance(SCHEMA).table(TABLE).delete().run();
    await new PostModel(getSchemaInstance(SCHEMA)).insert([
      { name: "public-a", status: "public" },
      { name: "public-b", status: "public" },
      { name: "secret-draft", status: "draft" },
    ]);
  });

  it("keeps the list options when the same controller has a route at :id", async () => {
    const page = await listed(await listRequest(OWN_LOCATION));

    expect(visibleRows(page)).to.eql({ total: 2, statuses: ["public"] });
  });

  it("keeps the list options when another controller has a route at a parameterised path", async () => {
    const page = await listed(await listRequest(SHARED_LOCATION));

    expect(visibleRows(page)).to.eql({ total: 2, statuses: ["public"] });
  });

  it("applies the options of a route at its controller's own location", async () => {
    const page = await listed(
      await request(SHARED_LOCATION, "acme", "GET", undefined),
    );

    expect(page.results.map(({ name }) => name)).to.eql(["secret-draft"]);
  });

  it("applies the options of the controller whose route answers when two share a location", async () => {
    const page = await listed(await listRequest(TWIN_LOCATION));

    expect(visibleRows(page)).to.eql({ total: 2, statuses: ["public"] });
  });

  it("keeps the list options on a server that names no matched route", async () => {
    const page = await listed(await listRequest(LEGACY_LOCATION));

    expect(visibleRows(page)).to.eql({ total: 2, statuses: ["public"] });
  });
});
