/** @internal @packageDocumentation */

import { getMetadata } from "@antelopejs/interface-database-decorators/common";
import type { RequestContext } from "@antelopejs/interface-api";
import {
  type Datum,
  type SchemaInstance,
  type Stream,
  type Table,
  ValueProxy,
  type ValueProxyOrValue,
} from "@antelopejs/interface-database";
import { ModifiersStaticMetadata } from "@antelopejs/interface-database-decorators/modifiers/common";

import type { Query } from "../components";
import {
  type DataAPIMeta,
  type DataControllerInstance,
  type FieldFilter,
  type FilterValue,
  FilterValuesOf,
} from "../metadata";
import { Computed } from "./computed";
import { wrapDeferredJoined } from "./deferred-joined-stream";
import { Foreign } from "./foreign";
import { isObject } from "./guards";
import { ownEntry } from "./meta-records";
import {
  deferredJoinedFields,
  Joined,
  type JoinedFieldSplit,
  splitJoinedFields,
} from "./joined";
import { UnlockRequest } from "./validation";

type ListOptions = Query.ListOptions;
type ListPageOptions = Query.ListPageOptions;

/** The arguments {@link Query.List} takes after the request context. */
interface ListArguments {
  sorting?: Parameters<typeof Query.List>[4];
  filters?: Parameters<typeof Query.List>[5];
  db?: Parameters<typeof Query.List>[6];
  options?: Parameters<typeof Query.List>[7];
}

/** Where {@link List} may resolve the joined fields it deferred. */
interface DeferralContext {
  db?: SchemaInstance<any>;
  options?: ListOptions;
}

function listResultTuple<T extends Record<string, any>>(
  tmpRequest: Stream<T>,
  total: Datum<number>,
  meta: DataAPIMeta,
  joinedSplit: JoinedFieldSplit,
  { db, options }: DeferralContext,
): [sorted: Stream<T>, total: Datum<number>, deferredJoined: Set<string>] {
  const deferredJoined = deferredJoinedFields(meta, joinedSplit);
  if (options?.exposeDeferredJoined || !db || deferredJoined.size === 0) {
    return [tmpRequest, total, deferredJoined];
  }
  return [
    wrapDeferredJoined(db, meta, deferredJoined, tmpRequest),
    total,
    new Set(),
  ];
}

/** Where a list sorted on a modifier-held field keeps the value it sorts on. */
const MODIFIED_SORT_KEY = "__dataApiSortValue";

/**
 * Whether a field is held by a modifier the controller keys (a localized
 * field read in the request's locale): stored under the modifier, it sorts
 * on the value the request reads, not on the stored field.
 */
function isHeldByKeyedModifier(meta: DataAPIMeta, field: string): boolean {
  const keyed = new Set(
    Array.from(meta.modifierKeys.keys(), (modifier) => modifier.name),
  );
  return (
    ownEntry(
      getMetadata(meta.tableClass, ModifiersStaticMetadata).fields,
      field,
    )?.some(({ id }) => keyed.has(id)) ?? false
  );
}

type FilterEntries = Array<
  [name: string, filter: DataAPIMeta["filters"][string]]
>;
type ListSorting = ListArguments["sorting"];

/** The row a filter reads and a modified sort merges into. */
type FilterRow = Parameters<DataAPIMeta["filters"][string]>[5];
type FilterRowValue = FilterRow extends ValueProxy<infer Row> ? Row : never;

/** The filters a request holds for a field, none when it holds none. */
function filterValuesIn(
  filters: Record<string, FieldFilter> | undefined,
  field: string,
) {
  return filters && Object.hasOwn(filters, field)
    ? FilterValuesOf(filters[field])
    : [];
}

/** Stands for the whole row while {@link List} looks at what a filter reads. */
const FILTER_ROW_MARKER = "__dataApiFilterRow";

/** Whether the expressions filters built hold {@link FILTER_ROW_MARKER}. */
function holdsRowMarker(expressions: ValueProxyOrValue<boolean>[]): boolean {
  const parts = new Set<unknown>(expressions);
  for (const part of parts) {
    if (part === FILTER_ROW_MARKER) return true;
    if (!isObject(part)) continue;
    for (const inner of Object.values(part)) parts.add(inner);
  }
  return false;
}

/** The filters {@link List} runs before and after it merges fields. */
interface FilterSplit {
  /** Run on the stored rows, so that fewer rows need a lookup. */
  stored: FilterEntries;
  /** Run once the joined and computed fields are merged. */
  merged: FilterEntries;
}

/**
 * Splits the filters of a request that filters on both stored and merged
 * fields. A filter that reads the whole row runs merged, because it may read
 * a joined or computed field there. Every other request runs all its filters
 * merged.
 */
function splitFilters(
  meta: DataAPIMeta,
  entries: FilterEntries,
  readsRow: (entry: FilterEntries[number]) => boolean,
): FilterSplit {
  const isMergedField = ([name]: FilterEntries[number]) => {
    const field = ownEntry(meta.fields, name);
    return !!(field?.joined || field?.computed);
  };
  if (!entries.some(isMergedField) || entries.every(isMergedField)) {
    return { stored: [], merged: entries };
  }
  const merged = entries.filter(
    (entry) => readsRow(entry) || isMergedField(entry),
  );
  return {
    stored: entries.filter((entry) => !merged.includes(entry)),
    merged,
  };
}

/**
 * The rows {@link List} starts from: the index lookup serving the one field
 * filtered once with `eq` on a single-field index, else the whole table.
 */
function indexedSource<T extends Record<string, any>>(
  meta: DataAPIMeta,
  request: Table<T>,
  filterList: FilterEntries,
  filters?: Record<string, FieldFilter>,
) {
  const indexed = filterList.find(([field]) => {
    const fieldFilters = filterValuesIn(filters, field);
    return (
      fieldFilters.length === 1 &&
      fieldFilters[0][1] === "eq" &&
      meta.fields[field]?.indexable &&
      !isHeldByKeyedModifier(meta, field)
    );
  })?.[0];
  const indexName = indexed
    ? meta.fields[indexed].dbName || indexed
    : undefined;
  const equality = indexed ? filterValuesIn(filters, indexed)[0] : undefined;
  const source: Stream<T> = indexName
    ? request.getAll(equality?.[0] ?? "", indexName)
    : request;
  return { indexFilter: indexed, source };
}

/**
 * Merges the joined and computed fields the filters read, before
 * {@link List} filters and counts.
 */
function materializeFilterFields<T extends Record<string, any>>(
  source: Stream<T>,
  meta: DataAPIMeta,
  db: SchemaInstance<any> | undefined,
  joinedSplit: JoinedFieldSplit,
  { filterList }: { filterList: FilterEntries },
) {
  const joined =
    db && joinedSplit.filter.size > 0
      ? Joined(db, meta, source, joinedSplit.filter)
      : source;
  const filteredComputed = new Set(
    filterList
      .map(([field]) => field)
      .filter((field) => meta.fields[field]?.computed),
  );
  const stream: Stream<T> =
    db && filteredComputed.size > 0
      ? Computed(db, meta, joined, filteredComputed)
      : joined;
  return { stream, filteredComputed };
}

/** The field a list request sorts on, how, and whether a modifier holds it. */
function sortPlan(meta: DataAPIMeta, sorting: ListSorting) {
  const sortField = sorting?.[0];
  const shouldSort = sortField ? meta.fields[sortField]?.sortable : undefined;
  const isModifiedSort =
    !!shouldSort && !!sortField && isHeldByKeyedModifier(meta, sortField);
  return { sortField, shouldSort, isModifiedSort };
}

/** Sorts on an indexed field before the filters, when the plan allows it. */
function orderedByIndex<T extends Record<string, any>>(
  stream: Stream<T>,
  { sortField, shouldSort, isModifiedSort }: ReturnType<typeof sortPlan>,
  sorting: ListSorting,
): Stream<T> {
  if (shouldSort?.indexed && sortField && !isModifiedSort) {
    return stream.orderBy(sortField, sorting?.[1] ?? "asc");
  }
  return stream;
}

/** What {@link List} merges after the count. */
interface SortFieldsContext {
  db?: SchemaInstance<any>;
  meta: DataAPIMeta;
  joinedSplit: JoinedFieldSplit;
  filteredComputed: Set<string>;
}

/**
 * Merges the joined fields the sort reads, then a computed sort field no
 * filter already merged, after {@link List} counts.
 */
function materializeSortFields<T extends Record<string, any>>(
  stream: Stream<T>,
  sortField: string | undefined,
  { db, meta, joinedSplit, filteredComputed }: SortFieldsContext,
): Stream<T> {
  if (!db) return stream;
  const joined: Stream<T> =
    joinedSplit.sort.size > 0
      ? Joined(db, meta, stream, joinedSplit.sort)
      : stream;
  const sortsOnComputed =
    !!sortField &&
    Object.hasOwn(meta.fields, sortField) &&
    !!meta.fields[sortField]?.computed &&
    !filteredComputed.has(sortField);
  return sortsOnComputed
    ? Computed(db, meta, joined, new Set([sortField]))
    : joined;
}

export function List<T extends Record<string, any>>(
  obj: DataControllerInstance,
  meta: DataAPIMeta,
  request: Table<T>,
  reqCtx: RequestContext,
  { sorting, filters, db, options }: ListArguments,
): [sorted: Stream<T>, total: Datum<number>, deferredJoined: Set<string>] {
  const filterList = Object.entries(meta.filters).filter(
    ([name]) => filters && Object.hasOwn(filters, name),
  );
  const { indexFilter, source } = indexedSource(
    meta,
    request,
    filterList,
    filters,
  );
  const joinedSplit = splitJoinedFields(meta, sorting, filters);
  const plan = sortPlan(meta, sorting);
  const { sortField, shouldSort, isModifiedSort } = plan;
  const matches = (
    [name, filter]: FilterEntries[number],
    [value, mode]: FilterValue,
    stored: ValueProxy<T>,
    row: FilterRow,
  ) =>
    filter(
      Object.assign(reqCtx, { this: obj }),
      UnlockRequest(obj, meta, stored, name),
      name,
      value,
      mode,
      row,
    );
  const filtered = (stream: Stream<T>, entries: FilterEntries) =>
    entries.reduce(
      (req, entry) =>
        filterValuesIn(filters, entry[0]).reduce(
          (rows, value) =>
            rows.filter((row) =>
              matches(entry, value, row, row.cast<FilterRowValue>()),
            ),
          req,
        ),
      stream,
    );
  const { stored, merged } = splitFilters(
    meta,
    filterList.filter(([name]) => name !== indexFilter),
    (entry) =>
      holdsRowMarker(
        filterValuesIn(filters, entry[0]).map((value) =>
          matches(
            entry,
            value,
            ValueProxy.constant({}).cast<T>(),
            ValueProxy.constant(FILTER_ROW_MARKER).cast<FilterRowValue>(),
          ),
        ),
      ),
  );
  const filtering = materializeFilterFields(
    filtered(source, stored),
    meta,
    db,
    joinedSplit,
    { filterList },
  );
  const total = filtered(filtering.stream, merged).count();
  let tmpRequest = filtered(
    orderedByIndex(filtering.stream, plan, sorting),
    merged,
  );
  tmpRequest = materializeSortFields(tmpRequest, sortField, {
    db,
    meta,
    joinedSplit,
    filteredComputed: filtering.filteredComputed,
  });
  if (isModifiedSort && sortField) {
    tmpRequest = tmpRequest
      .cast<FilterRowValue>()
      .map((row) =>
        row.merge({
          [MODIFIED_SORT_KEY]: UnlockRequest(obj, meta, row, sortField),
        }),
      )
      .orderBy(MODIFIED_SORT_KEY, sorting?.[1] ?? "asc")
      .without(MODIFIED_SORT_KEY)
      .cast<T>();
  } else if (shouldSort && !shouldSort.indexed && sortField) {
    tmpRequest = tmpRequest.orderBy(sortField, sorting?.[1] ?? "asc");
  }
  return listResultTuple(tmpRequest, total, meta, joinedSplit, {
    db,
    options,
  });
}

function pageComputedFields(
  meta: DataAPIMeta,
  options: ListPageOptions,
): Set<string> {
  const merged = new Set(
    Object.keys(options.filters ?? {}).filter((name) =>
      Object.hasOwn(meta.filters, name),
    ),
  );
  if (options.sortKey) merged.add(options.sortKey);
  const names = Object.entries(meta.fields)
    .filter(
      ([name, field]) =>
        field.computed &&
        !merged.has(name) &&
        (!options.pluck || options.pluck.has(name)),
    )
    .map(([name]) => name);
  return new Set(names);
}

function pageJoinedFields(
  options: ListPageOptions,
  materializeAll: boolean,
): Set<string> {
  const deferred = options.deferredJoined ?? new Set<string>();
  if (materializeAll || !options.pluck) return deferred;
  const pluck = options.pluck;
  return new Set(Array.from(deferred).filter((name) => pluck.has(name)));
}

export function ListPage(
  db: SchemaInstance<any>,
  meta: DataAPIMeta,
  query: Stream<any>,
  options: ListPageOptions,
): Stream<any> {
  let page = query.slice(options.offset, options.limit);
  const computed = pageComputedFields(meta, options);
  const joined = pageJoinedFields(options, computed.size > 0);
  if (joined.size > 0) page = Joined(db, meta, page, joined);
  if (computed.size > 0) page = Computed(db, meta, page, computed);
  if (!options.noForeign) page = Foreign(db, meta, page, options.pluck);
  return options.pluck ? page.pluck("_internal", ...options.pluck) : page;
}
