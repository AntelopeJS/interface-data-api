/** @internal @packageDocumentation */

import {
  type Datum,
  IsStream,
  type SchemaInstance,
  type Stream,
  ValueProxy,
} from "@antelopejs/interface-database";

import type { DataAPIMeta, ForeignJoinedRef, StoredRow } from "../metadata";
import { heldJoinedFields } from "./joined";
import { Get, pluckedTable, type TableRow, targetTable } from "./tables";

export function Foreign(
  db: SchemaInstance<any>,
  meta: DataAPIMeta,
  query: Stream<any>,
  pluck?: Set<string>,
): Stream<any>;

export function Foreign(
  db: SchemaInstance<any>,
  meta: DataAPIMeta,
  query: Datum<any>,
  pluck?: Set<string>,
): Datum<any>;

export function Foreign(
  db: SchemaInstance<any>,
  meta: DataAPIMeta,
  query: Stream<any> | Datum<any>,
  pluck?: Set<string>,
): Stream<any> | Datum<any>;
export function Foreign(
  db: SchemaInstance<any>,
  meta: DataAPIMeta,
  query: Stream<any> | Datum<any>,
  pluck?: Set<string>,
): Stream<any> | Datum<any> {
  if (IsStream(query)) {
    for (const [name, field] of Object.entries(meta.fields)) {
      if (!field.foreign || (pluck && !pluck.has(name))) {
        continue;
      }
      const [
        table,
        tableClass,
        index,
        multi,
        pluckField,
        schemaName,
        targetJoined,
      ] = field.foreign;
      const other = targetTable(db, { table, tableClass, schemaName });
      const otherKey = index || "_id";
      const hasTargetJoined = !multi && !!targetJoined?.length;
      const keysKey = `__fkeys_${name}`;
      if (multi) {
        query = query.map((row) => row.merge({ [keysKey]: row.key(name) }));
      }
      if (pluckField) {
        const extraKeys = hasTargetJoined
          ? [otherKey, ...targetJoined.map((g) => g.localKey)]
          : multi
            ? [otherKey]
            : [];
        const lookupPluck = Array.from(new Set([...pluckField, ...extraKeys]));
        query = query.lookup(
          pluckedTable(other, ...lookupPluck),
          name,
          otherKey,
        );
      } else {
        query = query.lookup(other, name, otherKey);
      }
      if (multi) {
        query = restoreMultiPositions(query, name, keysKey, otherKey);
      }
      if (hasTargetJoined) {
        query = applyForeignJoinedStream(db, query, name, targetJoined);
      } else if (!multi) {
        query = query.map((row) =>
          row.merge({ [name]: row.key(name).default(null) }),
        );
      }
    }
    return query;
  } else {
    const oldForeign = (obj: TableRow) => {
      const changedFields: Record<string, Datum<any> | ValueProxy<any>> = {};
      for (const [name, field] of Object.entries(meta.fields)) {
        if (!field.foreign || (pluck && !pluck.has(name))) {
          continue;
        }
        const [
          table,
          tableClass,
          index,
          multi,
          pluckField,
          schemaName,
          targetJoined,
        ] = field.foreign;
        const remote = targetTable(db, { table, tableClass, schemaName });
        if (multi) {
          changedFields[name] = obj
            .key(name)
            .cast<string[]>()
            .default([])
            .map((val) => {
              let foreignObject: Datum<any> = Get(remote, val, index);
              if (pluckField) {
                foreignObject = foreignObject.pluck("_internal", ...pluckField);
              }
              return foreignObject.default(null);
            });
        } else {
          let foreignObject: Datum<any> = Get(
            remote,
            obj.key(name).cast<string>(),
            index,
          );
          if (targetJoined && targetJoined.length > 0) {
            foreignObject = applyForeignJoinedDatum(
              db,
              foreignObject,
              targetJoined,
            );
          }
          changedFields[name] = foreignObject.default(null);
        }
      }
      return obj.merge(changedFields);
    };
    return query.do(oldForeign);
  }
}

/**
 * Rebuilds a multi reference from its stored keys after a lookup, which keeps
 * only the matching rows: each key becomes its looked-up row, or `null` when
 * no row matches, so the array keeps the stored length and order.
 */
function restoreMultiPositions(
  stream: Stream<any>,
  foreignName: string,
  keysKey: string,
  otherKey: string,
): Stream<any> {
  return stream
    .map((row) =>
      row.merge({
        [foreignName]: row
          .key(keysKey)
          .default([])
          .map((key) =>
            row
              .key(foreignName)
              .cast<StoredRow[]>()
              .filter((found) => found.key(otherKey).eq(key))
              .index(0)
              .default(null),
          ),
      }),
    )
    .without(keysKey);
}

/**
 * Splits the `@Joined` fields of a relation target into the lookups that
 * resolve them. Consecutive fields read from one remote row share a lookup,
 * except after a field that replaces the local key.
 */
function sharedLookups(fields: ForeignJoinedRef[]): ForeignJoinedRef[][] {
  const lookups: ForeignJoinedRef[][] = [];
  for (const field of fields) {
    const last = lookups.at(-1);
    const sharesRow = last?.every(
      (other) =>
        other.name !== field.localKey &&
        other.localKey === field.localKey &&
        other.schemaName === field.schemaName &&
        other.table === field.table &&
        other.remoteIndex === field.remoteIndex,
    );
    if (last && sharesRow) {
      last.push(field);
    } else {
      lookups.push([field]);
    }
  }
  return lookups;
}

/**
 * Re-materializes the `@Joined` fields of a relation target on the looked-up
 * sub-object (Stream/list path). The base `Foreign` lookup only plucks the
 * target's physical columns, so a joined label would come back empty; here we
 * resolve them with one second lookup per remote row, keyed on the target's
 * (already plucked) local key, then merge them back into the relation object.
 * For an orphan foreign key the merge yields `null` on a database that refuses
 * to merge into a missing relation, and `{ [joined]: null }` on the others: the
 * database DSL has no value-level conditional to null the relation here, so
 * {@link Validation.Unlock} normalizes it back to a null relation.
 */
function applyForeignJoinedStream(
  db: SchemaInstance<any>,
  stream: Stream<any>,
  foreignName: string,
  groups: ForeignJoinedRef[],
): Stream<any> {
  let s = stream;
  for (const fields of sharedLookups(groups)) {
    const [{ name, localKey, remoteIndex }] = fields;
    const remoteTable = pluckedTable(
      targetTable(db, fields[0]),
      remoteIndex,
      ...fields.map((field) => field.remoteField),
    );
    const tmpKey = `__fjoin_${foreignName}_${name}`;
    s = s
      .map((row) =>
        row.merge({
          [tmpKey]: row.key(foreignName).key(localKey).default(null),
        }),
      )
      .lookup(remoteTable, tmpKey, remoteIndex)
      .map((row) => {
        const remote = row.key(tmpKey).default({});
        const merged = heldJoinedFields(row.key(foreignName), fields, remote);
        for (const field of fields) {
          merged[field.name] = remote.key(field.remoteField).default(null);
        }
        return row.merge({
          [foreignName]: row.key(foreignName).merge(merged).default(null),
        });
      })
      .without(tmpKey);
  }
  return s;
}

/**
 * Datum/get counterpart of {@link applyForeignJoinedStream}: resolves each of
 * the target's `@Joined` fields with a secondary `Get` and merges it into the
 * relation object.
 */
function applyForeignJoinedDatum(
  db: SchemaInstance<any>,
  datum: Datum<any>,
  groups: ForeignJoinedRef[],
): Datum<any> {
  let d = datum;
  for (const group of groups) {
    const remoteTable = targetTable(db, group);
    d = d.do((row) => {
      const remote = Get(
        remoteTable,
        row.key(group.localKey),
        group.remoteIndex,
      );
      return row.merge({
        ...heldJoinedFields(row, [group], ValueProxy.constant<any>(remote)),
        [group.name]: remote.key(group.remoteField).default(null),
      });
    });
  }
  return d;
}
