/** @internal @packageDocumentation */

import {
  type Datum,
  IsStream,
  type SchemaInstance,
  type Stream,
  type ValueProxy,
} from "@antelopejs/interface-database";
import { getMetadata } from "@antelopejs/interface-database-decorators/common";
import { ModifiersStaticMetadata } from "@antelopejs/interface-database-decorators/modifiers/common";

import type { DataAPIMeta, FieldFilter } from "../metadata";
import type { FieldData, ForeignJoinedRef } from "./field-types";
import { ownEntry } from "./meta-records";
import { pluckedTable, type TableTargetReference, targetTable } from "./tables";

type FieldModifiers = ModifiersStaticMetadata["fields"][string];

/** A joined field, and the remote field it reads. */
type JoinedSource = Pick<
  ForeignJoinedRef,
  "name" | "tableClass" | "remoteField"
>;

interface JoinedGroup extends TableTargetReference {
  localKey: string;
  remoteIndex: string;
  schemaName?: string;
  fields: JoinedSource[];
}

/**
 * The modifiers that hold the remote field of a joined one, none when one of
 * them is one-way: no read unlocks a hash, so a join does not carry it.
 */
export function joinedModifiers({
  tableClass,
  remoteField,
}: Pick<JoinedSource, "tableClass" | "remoteField">): FieldModifiers {
  if (!tableClass) return [];
  const { fields } = getMetadata(tableClass, ModifiersStaticMetadata);
  const modifiers = ownEntry(fields, remoteField) ?? [];
  return modifiers.every(({ modifier }) => "unlock" in modifier)
    ? modifiers
    : [];
}

/** The modifiers that hold a field, or the remote field it reads when it is `joined`. */
export function fieldModifiers(
  meta: DataAPIMeta,
  name: string,
  joined: FieldData["joined"],
): FieldModifiers {
  if (joined) return joinedModifiers(joined);
  const { fields } = getMetadata(meta.tableClass, ModifiersStaticMetadata);
  return ownEntry(fields, name) ?? [];
}

/**
 * Where the `_internal` of a row keeps, for a joined field a modifier holds,
 * the remote row reduced to that field, still locked.
 */
export function heldJoinedKey(name: string) {
  return `joined_${name}`;
}

/** The fields a lookup merges into a row, by name. */
interface MergedFields {
  [field: string]: ValueProxy<any>;
}

/**
 * What a lookup merges into `row` for the joined fields a modifier holds:
 * their locked remote values, which {@link Validation.Unlock} and
 * {@link Validation.UnlockRequest} read with the controller's keys.
 */
export function heldJoinedFields(
  row: ValueProxy<any>,
  fields: JoinedSource[],
  remote: ValueProxy<any>,
): MergedFields {
  const held = fields.filter((field) => joinedModifiers(field).length > 0);
  if (held.length === 0) return {};
  const internal = remote.key("_internal");
  const meta = internal.key("meta").default({});
  const locked = held.map(({ name, remoteField }) => {
    const value = internal.key("data").key(remoteField).default(null);
    const data = { [remoteField]: value };
    return [heldJoinedKey(name), { _internal: { data, meta } }] as const;
  });
  return {
    _internal: row
      .key("_internal")
      .default({})
      .merge(Object.fromEntries(locked)),
  };
}

function collectJoinedGroups(meta: DataAPIMeta): JoinedGroup[] {
  const groups = new Map<string, JoinedGroup>();
  for (const [name, field] of Object.entries(meta.fields)) {
    if (!field.joined) continue;
    const j = field.joined;
    const groupKey = `${j.schemaName ?? ""}|${j.table}|${j.localKey}|${j.remoteIndex}`;
    let group = groups.get(groupKey);
    if (!group) {
      group = {
        table: j.table,
        tableClass: j.tableClass,
        localKey: j.localKey,
        remoteIndex: j.remoteIndex,
        schemaName: j.schemaName,
        fields: [],
      };
      groups.set(groupKey, group);
    }
    group.fields.push({
      name,
      tableClass: j.tableClass,
      remoteField: j.remoteField,
    });
  }
  return Array.from(groups.values());
}

export interface JoinedFieldSplit {
  filter: Set<string>;
  sort: Set<string>;
}

function addAll(target: Set<string>, names: string[]) {
  for (const name of names) {
    target.add(name);
  }
}

/**
 * Splits the joined fields of `meta` between those {@link List} must
 * materialize before the filter and count (`filter`) and those it only
 * needs after the count (`sort`). Joined fields referenced by neither are
 * left out so the list route can defer their lookups to the returned page.
 *
 * Computed expressions may read joined fields, so materializing a computed
 * field pulls every remaining joined group in with it. A group read through
 * a foreign key also resolves early when it holds the local key of another
 * group, which may be materialized before the page.
 */
export function splitJoinedFields(
  meta: DataAPIMeta,
  sorting?: [string, "asc" | "desc" | undefined],
  filters?: Record<string, FieldFilter>,
): JoinedFieldSplit {
  const split: JoinedFieldSplit = { filter: new Set(), sort: new Set() };
  const filterNames = Object.keys(meta.filters).filter(
    (name) => filters && Object.hasOwn(filters, name),
  );
  const hasComputedFilter = filterNames.some(
    (name) => meta.fields[name]?.computed,
  );
  const sortField = sorting?.[0];
  const hasComputedSort = !!sortField && !!meta.fields[sortField]?.computed;
  const groups = collectJoinedGroups(meta);
  const localKeys = new Set(groups.map((group) => group.localKey));
  for (const group of groups) {
    const names = group.fields.map((field) => field.name);
    if (hasComputedFilter || names.some((name) => filterNames.includes(name))) {
      addAll(split.filter, names);
    } else if (
      hasComputedSort ||
      (sortField && names.includes(sortField)) ||
      (names.some((name) => localKeys.has(name)) &&
        Object.hasOwn(meta.fields, group.localKey) &&
        meta.fields[group.localKey].foreign)
    ) {
      addAll(split.sort, names);
    }
  }
  return split;
}

/**
 * Joined field names that {@link List} does not materialize for the given
 * split. The default list route resolves these after pagination so their
 * lookups only run on the returned page.
 */
export function deferredJoinedFields(
  meta: DataAPIMeta,
  split: JoinedFieldSplit,
): Set<string> {
  return new Set(
    Object.entries(meta.fields)
      .filter(
        ([name, field]) =>
          field.joined && !split.filter.has(name) && !split.sort.has(name),
      )
      .map(([name]) => name),
  );
}

export function Joined(
  db: SchemaInstance<any>,
  meta: DataAPIMeta,
  query: Stream<any>,
  only?: Set<string>,
): Stream<any>;

export function Joined(
  db: SchemaInstance<any>,
  meta: DataAPIMeta,
  query: Datum<any>,
  only?: Set<string>,
): Datum<any>;

export function Joined(
  db: SchemaInstance<any>,
  meta: DataAPIMeta,
  query: Stream<any> | Datum<any>,
  only?: Set<string>,
): Stream<any> | Datum<any>;
export function Joined(
  db: SchemaInstance<any>,
  meta: DataAPIMeta,
  query: Stream<any> | Datum<any>,
  only?: Set<string>,
): Stream<any> | Datum<any> {
  const groups = collectJoinedGroups(meta).filter(
    (group) => !only || group.fields.some((field) => only.has(field.name)),
  );
  if (groups.length === 0) {
    return query;
  }

  const emptyRemote = {};
  const tmpKeyFor = (localKey: string) => `__joined_orig_${localKey}`;

  if (IsStream(query)) {
    let stream = query;
    const tmpKeys: string[] = [];
    for (const group of groups) {
      const remoteFields = group.fields.map((f) => f.remoteField);
      const remoteTable = pluckedTable(
        targetTable(db, group),
        group.remoteIndex,
        ...remoteFields,
      );
      const tmpKey = tmpKeyFor(group.localKey);
      tmpKeys.push(tmpKey);
      stream = stream
        .map((row) => row.merge({ [tmpKey]: row.key(group.localKey) }))
        .lookup(remoteTable, group.localKey, group.remoteIndex)
        .map((row) => {
          const remote = row.key(group.localKey).default(emptyRemote);
          const merged = heldJoinedFields(row, group.fields, remote);
          for (const f of group.fields) {
            merged[f.name] = remote.key(f.remoteField).default(null);
          }
          merged[group.localKey] = row.key(tmpKey);
          return row.merge(merged);
        });
    }
    return stream.without(...tmpKeys);
  }

  let datum = query;
  for (const group of groups) {
    const remoteFields = group.fields.map((f) => f.remoteField);
    const remoteTable = pluckedTable(
      targetTable(db, group),
      group.remoteIndex,
      ...remoteFields,
    );
    const tmpKey = tmpKeyFor(group.localKey);
    datum = datum
      .do((row) => row.merge({ [tmpKey]: row.key(group.localKey) }))
      .lookup(remoteTable, group.localKey, group.remoteIndex)
      .do((row) => {
        const remote = row.key(group.localKey).default(emptyRemote);
        const merged = heldJoinedFields(row, group.fields, remote);
        for (const f of group.fields) {
          merged[f.name] = remote.key(f.remoteField).default(null);
        }
        merged[group.localKey] = row.key(tmpKey);
        return row.merge(merged);
      });
  }
  return datum;
}
