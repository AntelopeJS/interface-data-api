/** @internal @packageDocumentation */

import {
  HTTPResult,
  ReadBody,
  SetParameterProvider,
} from "@antelopejs/interface-api";
import { assert } from "@antelopejs/interface-api-util";
import { MakeParameterDecorator } from "@antelopejs/interface-core/decorators";
import type {
  Constructible,
  PlainRow,
} from "@antelopejs/interface-database-decorators/common";
import type { ValueProxy } from "@antelopejs/interface-database";
import {
  fromDatabase,
  getModifiedFields,
  lock,
  type OneWayModifier,
  toPlainData,
  type TwoWayModifier,
  unlock,
  unlockrequest,
} from "@antelopejs/interface-database-decorators/modifiers/common";

import type { Validation } from "../components";
import type {
  DataAPIMeta,
  DataControllerInstance,
  StoredRow,
} from "../metadata";
import type {
  FieldData,
  FieldParseResult,
  FieldValidationResult,
  FieldValue,
  ForeignJoinedRef,
  StoredValue,
} from "./field-types";
import { controllerField } from "./prototypes";
import { isClass, isFieldValues, isObject, isWriteValue } from "./guards";
import { fieldModifiers, heldJoinedKey, joinedModifiers } from "./joined";
import { ownEntry } from "./meta-records";

type RequestBody = Validation.RequestBody;

/** `application/json` or `application/<name>+json`, with or without parameters. */
const JSON_CONTENT_TYPE = /^application\/(?:[\w!#$&^.+-]+\+)?json\s*(?:;|$)/i;

/**
 * The fields `keys` of a related row, refused with 500 when one holds a value
 * no response can.
 */
function relatedRow(plain: PlainRow<any>, keys: string[]) {
  const row: StoredRow = {};
  for (const key of keys) {
    const value: unknown = plain[key];
    assert(
      isWriteValue(value),
      500,
      `Field '${key}' of a related row holds a bigint, a symbol or a function, which a response cannot hold`,
    );
    row[key] = value;
  }
  return row;
}

/** Whether a row value is a list, whose items are row values too. */
function isStoredList(value: StoredValue): value is readonly StoredValue[] {
  return Array.isArray(value);
}

/** Whether a row value is the one row a relation resolved to. */
function isRelatedRow(value: StoredValue): value is StoredRow {
  return isObject(value) && !isStoredList(value) && !(value instanceof Date);
}

type WrittenBody = Validation.WrittenBody;

/**
 * A modifier a controller keys, handed what the controller holds as its key.
 * `ContainerModifier` declares its key a string, and a controller holds none on
 * a request that does not send it (a missing language header): the modifier
 * then finds nothing under the key.
 */
type KeyedModifier = Constructible<OneWayModifier<any, [key: unknown]>>;

/** Whether a modifier class reads back what it locks. */
function isTwoWayModifier(
  value: Function,
): value is Constructible<TwoWayModifier<any, any[]>> {
  return isClass(value) && "unlock" in value.prototype;
}

/** Normalizes the outcome of a field validator to a parse result. */
export function toParseResult(
  result: FieldValidationResult,
  value: FieldValue | undefined,
): FieldParseResult {
  if (result !== true && result !== false) return result;
  return result ? { success: true, data: value } : { success: false };
}

/** Rejects with 400 and a {@link Validation.FieldsErrorBody} when `fields` is not empty. */
export function rejectFields(
  code: Validation.FieldsErrorBody["code"],
  fields: string[],
  messages: Record<string, string> = {},
) {
  if (fields.length === 0) return;
  const hasMessages = Object.keys(messages).length > 0;
  throw new HTTPResult(
    400,
    (hasMessages
      ? { code, fields, messages }
      : { code, fields }) satisfies Validation.FieldsErrorBody,
  );
}

/**
 * Whether `value` is written to a multi reference field and is neither an
 * array nor `null`, the two shapes a multi reference reads back from.
 */
export function isMultiReferenceMisuse(
  field: FieldData,
  value: RequestBody[string] | undefined,
) {
  return (
    !!field.foreign?.[3] &&
    value !== undefined &&
    value !== null &&
    !Array.isArray(value)
  );
}

/**
 * Provides the raw body of a request that declares it as JSON, and answers
 * 415 to any other before the handler runs.
 */
export const RawJSONBody = MakeParameterDecorator((target, key, index) =>
  SetParameterProvider(target, key, index, async (context) => {
    assert(
      JSON_CONTENT_TYPE.test(context.rawRequest.headers["content-type"] ?? ""),
      415,
      "The request body must be sent as application/json.",
    );
    return ReadBody(context);
  }),
);

export function ParseBody(body: WrittenBody): RequestBody {
  let data: unknown = body;
  if (Buffer.isBuffer(body)) {
    try {
      data = JSON.parse(body.toString());
    } catch {
      assert(false, 400, "Invalid JSON body.");
    }
  }
  assert(isFieldValues(data), 400, "The request body must be a JSON object.");
  return data;
}

export function Lock(
  obj: DataControllerInstance,
  meta: DataAPIMeta,
  data: StoredRow,
  written: string[],
) {
  for (const [modifier, field] of meta.modifierKeys.entries()) {
    const keyed: KeyedModifier = modifier;
    const key = controllerField(obj, field);
    if (key[0] === undefined) {
      rejectUnkeyedWrite(data, keyed, written, field);
    }
    lock(data, keyed, written, ...key);
  }
}

/**
 * Refuses with 400 a value written to a field of `modifier` while the
 * controller holds no key for it: `ContainerModifier.lock` keeps the stored
 * container then, so the value would be dropped while the route answers 200.
 */
function rejectUnkeyedWrite(
  data: StoredRow,
  modifier: KeyedModifier,
  written: string[],
  keyField: string,
) {
  const modified = new Set(getModifiedFields(data, modifier));
  const field = written.find(
    (name) => modified.has(name) && data[name] !== undefined,
  );
  assert(
    field === undefined,
    400,
    `Field '${field}' is written without a ${modifier.name} key: send the request value the controller reads into '${keyField}', such as the x-content-language header.`,
  );
}

/**
 * Whether a relation holds only the `@Joined` fields its lookup merged: the
 * record it names, whose key the lookup always reads, does not exist.
 */
function isMissingRelation(
  [, , index, multi, , , targetJoined]: NonNullable<FieldData["foreign"]>,
  related: StoredValue,
) {
  if (multi || !targetJoined?.length || !isObject(related)) return false;
  const key: unknown = new Map(Object.entries(related)).get(index || "_id");
  return key === null || key === undefined;
}

/**
 * Gives each of the joined fields a modifier holds its unlocked value, read
 * from the locked remote value the lookup left in the row's `_internal`.
 */
function unlockJoined(
  obj: DataControllerInstance,
  meta: DataAPIMeta,
  row: StoredRow,
  fields: Pick<ForeignJoinedRef, "name" | "tableClass" | "remoteField">[],
) {
  if (!isObject(row._internal)) return;
  const internal = new Map<string, unknown>(Object.entries(row._internal));
  for (const field of fields) {
    const held = internal.get(heldJoinedKey(field.name));
    if (!field.tableClass || !held || !joinedModifiers(field).length) continue;
    const remote = fromDatabase(held, field.tableClass);
    for (const [modifier, key] of meta.modifierKeys) {
      const keyed: KeyedModifier = modifier;
      unlock(remote, keyed, undefined, ...controllerField(obj, key));
    }
    const unlocked: StoredRow = toPlainData(remote);
    row[field.name] = ownEntry(unlocked, field.remoteField) ?? null;
  }
}

export function Unlock(
  obj: DataControllerInstance,
  meta: DataAPIMeta,
  dbData: StoredRow,
) {
  for (const [name, field] of Object.entries(meta.fields)) {
    if (field.foreign && isMissingRelation(field.foreign, dbData[name])) {
      dbData[name] = null;
    }
    if (field.foreign && isObject(dbData[name]) && field.foreign[1]) {
      const foreignSchema = field.foreign[1];
      const related = dbData[name];
      dbData[name] = isStoredList(related)
        ? related.map((entry) =>
            isObject(entry) ? fromDatabase(entry, foreignSchema) : entry,
          )
        : fromDatabase(related, foreignSchema);
    }
  }
  const joined = Object.entries(meta.fields).flatMap(([name, field]) =>
    field.joined ? [{ ...field.joined, name }] : [],
  );
  unlockJoined(obj, meta, dbData, joined);
  for (const [name, { foreign }] of Object.entries(meta.fields)) {
    const related = dbData[name];
    if (foreign?.[6] && isRelatedRow(related)) {
      unlockJoined(obj, meta, related, foreign[6]);
    }
  }
  for (const [modifier, field] of meta.modifierKeys.entries()) {
    const keyed: KeyedModifier = modifier;
    const key = controllerField(obj, field);
    unlock(dbData, keyed, undefined, ...key);
    for (const [foreign, fieldData] of Object.entries(meta.fields)) {
      const related = dbData[foreign];
      if (!fieldData.foreign || !isObject(related)) continue;
      const rows: readonly unknown[] = isStoredList(related)
        ? related
        : [related];
      for (const row of rows) {
        if (isObject(row)) unlock(row, keyed, undefined, ...key);
      }
    }
  }
}

export function UnlockRequest<T extends {}, K extends keyof T>(
  obj: DataControllerInstance,
  meta: DataAPIMeta,
  row: ValueProxy<T>,
  field: K,
): ValueProxy<T[K]> {
  const name = String(field);
  const joined = ownEntry(meta.fields, name)?.joined;
  const unkeyed = fieldModifiers(meta, name, joined)
    .map(({ modifier }) => modifier.constructor)
    .filter(isTwoWayModifier)
    .map((modifier) => ({ modifier, args: [] }));
  const keyed = Array.from(meta.modifierKeys.entries()).map(
    ([modifier, field]) => ({
      modifier,
      args: controllerField(obj, field),
    }),
  );
  const modifiers = [...unkeyed, ...keyed];
  if (joined?.tableClass && unkeyed.length > 0) {
    const held = row
      .cast<any>()
      .key("_internal")
      .key(heldJoinedKey(name))
      .cast<StoredRow>();
    return unlockrequest<StoredRow, string>(
      joined.tableClass,
      held,
      joined.remoteField,
      modifiers,
    )
      .default(null)
      .cast<T[K]>();
  }
  return unlockrequest<T, K>(meta.tableClass, row, field, modifiers);
}

export function ClearInternal(
  meta: DataAPIMeta,
  obj: Parameters<typeof Validation.ClearInternal>[1],
) {
  const results = Array.isArray(obj) ? obj : [obj];

  const foreignFields = Object.entries(meta.fields).filter(
    ([, field]) => field.foreign,
  );
  for (const entry of results) {
    delete entry._internal;
    for (const [name, { foreign }] of foreignFields) {
      if (
        foreign &&
        isObject(entry[name]) &&
        (!Array.isArray(entry[name]) ||
          entry[name][0] === null ||
          isObject(entry[name][0]))
      ) {
        const processForeign = (data: any): StoredRow | null => {
          const plain = toPlainData(data);
          return relatedRow(plain, foreign[4] ?? Object.keys(plain));
        };
        const related = entry[name];
        entry[name] = isStoredList(related)
          ? related.map((item) =>
              isObject(item) ? processForeign(item) : item,
            )
          : processForeign(related);
      }
    }
  }
}
