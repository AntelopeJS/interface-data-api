import path from "node:path";
import { expect } from "chai";
import { z } from "zod";
import { Controller } from "@antelopejs/interface-api";
import {
  DataController,
  DefaultRoutes,
  RegisterDataController,
} from "../../index";
import {
  Access,
  AccessMode,
  Computed,
  Listable,
  ModelReference,
  Sortable,
} from "../../metadata";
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
import { getSchemaInstance, listRequest } from "../utils";

const currentTestName = path
  .basename(__filename)
  .replace(/\.test\.(ts|js)$/, "");
const ticketTableName = `tickets-${currentTestName}`;
const schemaName = "default";
const location = currentTestName;
const ticketCount = 500;
const pageSize = 30;
const noteLength = 2000;
const statuses = ["closed", "open", "pending"];

@RegisterTable(ticketTableName, schemaName)
class Ticket extends Table {
  declare _id: string;

  @Index()
  @Field("string")
  declare status: string;

  @Field("string")
  declare queue: string;

  @Field("string")
  declare note: string;
}
class TicketModel extends BasicDataModel(Ticket, ticketTableName) {}

@RegisterDataController()
class _ListPagingTestAPI extends DataController(
  Ticket,
  { list: DefaultRoutes.List },
  Controller(`/${location}`),
) {
  @ModelReference()
  @Model(TicketModel)
  declare ticketModel: TicketModel;

  @Listable()
  @Access(AccessMode.ReadOnly)
  declare _id: string;

  @Listable()
  @Sortable()
  @Access(AccessMode.ReadOnly)
  declare status: string;

  @Listable()
  @Sortable({ noIndex: true })
  @Access(AccessMode.ReadOnly)
  declare queue: string;

  @Listable()
  @Sortable()
  @Computed((row) => row.key("status"))
  declare label: string;
}

const ticketListSchema = z.looseObject({
  total: z.number(),
  results: z.array(z.looseObject({ _id: z.string() })),
});

describe("Paging through a list whose rows share the sorted value", () => {
  before(async () => {
    await RegisterSchema(schemaName);
  });

  for (const sortKey of ["status", "queue", "label"]) {
    for (const sortDirection of ["asc", "desc"]) {
      it(`answers each row once, sorted on ${sortKey} ${sortDirection}`, async () => {
        const ticketIds = await seedTickets();
        const listed = await listEveryPage({ sortKey, sortDirection });

        expect(new Set(listed).size, "distinct rows listed").to.equal(
          ticketCount,
        );
        expect(listed).to.have.members(ticketIds);
      });
    }
  }

  it("answers 400 for a page bound the database refuses", async () => {
    const bounds: Record<string, string>[] = [
      { limit: "-1" },
      { offset: "-1" },
      { offset: "9".repeat(20) },
    ];
    for (const bound of bounds) {
      const response = await listRequest(location, bound);
      expect(response.status, JSON.stringify(bound)).to.equal(400);
    }
  });
});

async function seedTickets(): Promise<string[]> {
  const table = getSchemaInstance(schemaName).table(ticketTableName);
  await table.delete().run();
  return await table
    .insert(
      Array.from({ length: ticketCount }, (_, position) => ({
        status: statuses[position % statuses.length],
        queue: statuses[position % statuses.length],
        note: "x".repeat(noteLength),
      })),
    )
    .run();
}

/** Writes to rows between two pages, on a field the list does not sort on. */
async function touchTickets(ids: string[]) {
  await getSchemaInstance(schemaName)
    .table(ticketTableName)
    .getAll(ids)
    .update({ note: "x".repeat(3 * noteLength) })
    .run();
}

async function listEveryPage(sort: Record<string, string>): Promise<string[]> {
  const listed: string[] = [];
  for (let offset = 0; offset < ticketCount; offset += pageSize) {
    const response = await listRequest(location, {
      ...sort,
      offset: String(offset),
      limit: String(pageSize),
    });
    expect(response.status).to.equal(200);
    const page = await readJson(ticketListSchema, response);
    listed.push(...page.results.map((ticket) => ticket._id));
    await touchTickets(page.results.map((ticket) => ticket._id));
  }
  return listed;
}
