/** @internal @packageDocumentation */

import { assert } from "@antelopejs/interface-api-util";
import { getMetadata } from "@antelopejs/interface-database-decorators/common";
import { ModifiersStaticMetadata } from "@antelopejs/interface-database-decorators/modifiers/common";

import type {
  DataAPIMeta,
  DataControllerInstance,
  StoredRow,
} from "../metadata";
import type { FieldData } from "./field-types";
import { isFunction, isWriteValue } from "./guards";
import { ownEntry } from "./meta-records";
import { controllerReceiver } from "./prototypes";

/** Which fields a read leaves out. */
interface ReadFilter {
  /** Leaves out the fields that no list mode lists. */
  onlyList?: boolean;
  /**
   * Leaves out the getters that this list mode does not list, and the fields
   * a modifier holds that it does not list either: a query reads those
   * together, so listing one brings them all.
   */
  listMode?: string;
}

/** The database fields a field selects in a list mode, `undefined` when it does not name the mode. */
function selectedIn(field: FieldData, mode: string) {
  return field.listable && ownEntry(field.listable, mode);
}

export async function ReadProperties(
  obj: DataControllerInstance,
  meta: DataAPIMeta,
  dbData: StoredRow,
  action?: string,
  { onlyList, listMode }: ReadFilter = {},
) {
  const readable =
    meta.readable[action ?? "_default"] ?? meta.readable._default;
  const fields: StoredRow = {};
  const res: StoredRow = {};
  const { fields: modified } = getMetadata(
    meta.tableClass,
    ModifiersStaticMetadata,
  );
  for (const [key, field] of readable.props) {
    if (onlyList && !field.listable) {
      continue;
    }
    const column = field.dbName || key;
    fields[key] = dbData[column];
    if (
      listMode !== undefined &&
      ownEntry(modified, column) !== undefined &&
      !selectedIn(field, listMode)?.length
    ) {
      continue;
    }
    res[key] = dbData[column];
  }
  fields.table = dbData;
  const instance = controllerReceiver(obj, meta.target, fields);
  for (const [key, field] of readable.getters) {
    if (onlyList && !field.listable) {
      continue;
    }
    if (listMode !== undefined && !selectedIn(field, listMode)) {
      continue;
    }
    const val: unknown = field.desc?.get?.apply(instance);
    const result: unknown = await (isFunction(val) ? val() : val);
    assert(
      isWriteValue(result),
      500,
      `Getter '${key}' returned a bigint, a symbol or a function, which a response cannot hold`,
    );
    res[key] = result;
  }
  return res;
}
