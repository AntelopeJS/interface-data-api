---
name: data-api-interface
description: AntelopeJS interface that generates CRUD REST endpoints from a database table via a DataController class and field decorators (Access, Listable, Mandatory, Sortable, Filter, Foreign, Joined, Computed, Validator). Use when importing @antelopejs/interface-data-api or @antelopejs/interface-data-api/metadata, when building a data controller / data API over an interface-database table, or when working with DataController, DefaultRoutes, RegisterDataController, ModelReference, or filter_/sortKey/sortDirection list query parameters.
category: antelopejs-interface
tags: [antelopejs, data-api, crud, rest, decorators]
---

# Data API Interface

Declarative CRUD layer on top of `@antelopejs/interface-api` (HTTP) and
`@antelopejs/interface-database(-decorators)` (storage). You build a controller class with
`DataController(tableClass, routes, Controller("/path"))`, decorate fields to expose them, and get
`get/list/new/edit/delete` routes generated. Everything here is consumer-side: there is no proxy
point of its own to implement — the underlying api/database interfaces do the actual crossings, so
your module must also import those peer interfaces.

## Imports

```typescript
import {
  DataController,
  DefaultRoutes,
  RegisterDataController,
  GetDataControllerMeta,
} from "@antelopejs/interface-data-api";
import {
  Access,
  AccessMode,
  Listable,
  Mandatory,
  Optional,
  Sortable,
  Filter,
  Foreign,
  Joined,
  Computed,
  Validator,
  ModelReference,
  ModifierKey,
  isDataAPIMeta,
} from "@antelopejs/interface-data-api/metadata";
import {
  Parameters,
  Query,
  Validation,
} from "@antelopejs/interface-data-api/components";
```

`/components` is only needed for custom route callbacks (query building, validation helpers).

`isDataAPIMeta(value)` from `/metadata` returns whether a value is a `DataAPIMeta`, including one built by another copy of this package, where `instanceof` fails.

## Minimal consumption example

```typescript
import { Controller } from "@antelopejs/interface-api";
import {
  DataController,
  DefaultRoutes,
  RegisterDataController,
} from "@antelopejs/interface-data-api";
import {
  Access,
  AccessMode,
  Listable,
  Mandatory,
  ModelReference,
  Sortable,
} from "@antelopejs/interface-data-api/metadata";
import {
  BasicDataModel,
  Field,
  Model,
  RegisterTable,
  Table,
} from "@antelopejs/interface-database-decorators";

@RegisterTable("tasks", "default")
class Task extends Table {
  declare _id: string;

  @Field("string")
  declare summary: string;
}

class TaskModel extends BasicDataModel(Task, "tasks") {}

@RegisterDataController()
class TaskAPI extends DataController(
  Task,
  DefaultRoutes.All,
  Controller("/tasks"),
) {
  @ModelReference()
  @Model(TaskModel, "my-database")
  declare taskModel: TaskModel;

  @Listable()
  @Access(AccessMode.ReadOnly)
  declare _id: string;

  @Listable()
  @Sortable()
  @Mandatory("new")
  @Access(AccessMode.ReadWrite)
  declare summary: string;
}
```

This exposes `GET /tasks/get?id=`, `GET /tasks/list`, `POST /tasks/new`, `PUT /tasks/edit?id=`,
`DELETE /tasks/delete?id=` (repeat `id` to delete several).

## Gotchas

- `@RegisterDataController()` is mandatory: it wires field decorators, parameter providers, and
  routes. A `@ModelReference()` property holding a `@Model` instance is required too (`Query.GetModel`
  throws 500 without it). A controller derived from another data controller inherits it unless it
  declares its own.
- A controller derived from another data controller (`Controller("/path", ParentAPI)`) serves all the
  parent's routes when its definition is `{}`, and only the routes it names otherwise. To override one
  route and keep the rest, spread them: `{ ...DefaultRoutes.All, list: customList }`.
- Fields with no decorator are invisible to the API — neither returned nor writable; visibility
  requires `@Access`. `@Optional()` only registers a field as not-mandatory (it does not expose it).
- `list` responds `{ results, total, offset, limit }`. `limit` defaults to 10 and is capped at 100
  (`maxPage`); a negative `limit` or `offset` answers 400. Sorting uses
  `sortKey`/`sortDirection` query params and requires `@Sortable` on the field (400 otherwise). List
  responses only include `@Listable` fields unless `noPluck` is set.
- Filters come from `filter_<name>=<mode>:<value>` query params (plain value means `eq`). `mode` is
  text: the default filter accepts `eq|ne|gt|ge|lt|le` and answers 400 for anything else (it compares
  the raw query-string value — pass a custom filter function to cast for numeric ranges), and a custom
  filter receives it unchecked and defines its own modes. Only fields declared with `@Filter()` are
  filterable.
  A request that filters or sorts on a field whose `list` access is `AccessMode.WriteOnly` answers 400.
  A field with `@Filter()` and no `@Access` stays filterable, so never put `@Filter()` on a secret.
  Repeating a field's filter (`filter_age=ge:18&filter_age=lt:65`) keeps the rows passing them all;
  the route then receives a list of tuples for it (`FieldFilter`, read with `FilterValuesOf`).
  A tuple is `FilterValue = [value: string | boolean, mode: string]`: a request sends text, and a
  route may write a boolean (an archive filter does), which reaches the filter function, the default
  filter and the indexed lookup unchanged. A custom filter narrows `value` before it parses text.
  Beside a filter on a `@Joined` or `@Computed` field, a filter on a stored field runs first, on fewer
  lookups, unless it uses its `row` parameter: read the filter's own field through `proxy`.
- `@Joined` and `@Computed` fields are materialized in-database, so `@Sortable` and `@Filter()` work
  efficiently on them — but those decorators must still be applied explicitly. Such fields are
  forced read-only, whatever `@Access` says, and to non-indexed sorting.
- Route selection: pass a subset like `{ get: DefaultRoutes.Get, list: DefaultRoutes.List }` instead
  of `DefaultRoutes.All`; use `DefaultRoutes.WithOptions(route, options, endpoint)` to rename an
  endpoint or preset parameter options. A `filters` option may only name fields declared with
  `@Filter()`: `@RegisterDataController()` throws on any other name, and `Query.List` throws on one a
  route adds per request.
- `@Access` accepts per-action overrides, e.g. `@Access(AccessMode.ReadOnly, { edit: AccessMode.ReadWrite })`.
  `GetEffectiveMode(field, action)` reads the mode a field has in one action, `undefined` when it has none.
- A custom list route reads its page with `Query.ListPage(db, meta, query, options)` (`offset`,
  `limit`, `filters`, `sortKey`, `pluck`, `noForeign`, `deferredJoined`): joined, then computed, then
  foreign, then pluck.
- A route is `DataControllerCallback<O, R, A>`: `A` is the tuple `func` receives, one element per
  `args` entry. The default routes declare theirs (`Get` takes `[RequestContext, GetParameters]`), so a
  wrapper generic over `[RequestContext, P, ...Rest]` calls `route.func.call(this, ctx, params, ...rest)`
  typed; without `A` its parameters are not checked.
- `new` answers the created row as `get` reads it, with its `_id`; `edit` answers the stored row after
  the update. Both accept a body already parsed (`Validation.WrittenBody`), so a wrapping route can
  amend it before the write.
- `new` and `edit` answer 415 unless the request sends `Content-Type: application/json` (or a `+json`
  type). The check is in the routes' `args`: spread the default route to keep it.
- `edit` is a partial update: a field absent from the body is left unchanged, `null` clears it, and
  setters only run for the fields present. `@Mandatory("edit")` rejects a field cleared by the body
  (`null`, `""`, `[]`), not an absent one. `new` still writes every writable field and runs every setter.
- A parsed request body is `FieldValues` (fields by name; a `FieldValue` is JSON or a `Date`). A
  `@Validator` receives `FieldValue | undefined`, and `Validation.ParseBody` answers 400 for a body that
  holds anything else, even one a wrapping route already parsed. The default routes run with the
  controller as `this` (`DataControllerInstance`); a wrapper calls `route.func.call(this, ...)`.
- A `@Validator` may return a parse result `{ success, data }` (e.g. zod's `safeParseAsync(value)`)
  instead of a boolean: `data` is then written in place of the raw value.

## Deeper reference

See this package's `docs/` chapters — Introduction, Data Controllers, Routes, Access Rights,
Validators, Listable Fields, Foreign Keys, Filters, Modifiers, Joined Fields, Computed Fields — and
the shipped `.d.ts` files for exact signatures. Do not duplicate them here.
