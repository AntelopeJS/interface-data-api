/** @internal @packageDocumentation */

import type { DataAPIMeta } from "../metadata";
import type { FieldFilter, FilterValue } from "./field-types";

function isFilterList(filter: FieldFilter): filter is FilterValue[] {
  return Array.isArray(filter[0]);
}

/** The filters of one field as a list, whether it holds one or several. */
export function FilterValuesOf(filter: FieldFilter): FilterValue[] {
  return isFilterList(filter) ? filter : [filter];
}

/**
 * Throws when `filters` names a field the controller declares no filter for.
 * A list that skipped it would answer the rows it was meant to leave out.
 */
export function assertDeclaredFilters(
  meta: DataAPIMeta,
  filters: Record<string, FieldFilter> | undefined,
  source: string,
) {
  const undeclared = Object.keys(filters ?? {}).filter(
    (name) => !Object.hasOwn(meta.filters, name),
  );
  if (undeclared.length > 0) {
    throw new TypeError(
      `${source} filters on '${undeclared.join("', '")}', which the controller declares no filter for. Add @Filter() to the field, or fix its name.`,
    );
  }
}

export function parseFilter(searchVal: string): FilterValue {
  const match = searchVal.match(/^:*([^:]+):(.*)/s);
  return match ? [match[2], match[1]] : [searchVal, "eq"];
}

export function copyFilter(filter: FieldFilter): FieldFilter {
  const copies = FilterValuesOf(filter).map((value): FilterValue => [...value]);
  return copies.length === 1 ? copies[0] : copies;
}
