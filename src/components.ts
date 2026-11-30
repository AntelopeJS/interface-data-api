import { assert } from "@antelopejs/interface-api-util";
import { getMetadata } from "@antelopejs/interface-database-decorators/common";
import { MakeParameterAndPropertyDecorator } from "@antelopejs/interface-core/decorators";
import {
  type computeParameter,
  HTTPResult,
  type RequestContext,
  SetParameterProvider,
} from "@antelopejs/interface-api";
import type {
  Datum,
  SchemaInstance,
  Stream,
  Table,
  ValueProxy,
} from "@antelopejs/interface-database";
import "@antelopejs/interface-database";
import { ModifiersDynamicMetadata } from "@antelopejs/interface-database-decorators/modifiers/common";

import {
  type DataAPIMeta,
  type DataControllerCallbackWithOptions,
  type DataControllerInstance,
  type FieldFilter,
  type FieldValues,
  type FieldParseResult,
  type FieldValidationResult,
  type FieldValidator,
  GetDataControllerMeta,
  type StoredRow,
} from "./metadata";
import * as computed from "./internal/computed";
import { copyFilter, parseFilter } from "./internal/filters";
import * as foreign from "./internal/foreign";
import * as extractors from "./internal/extractors";
import { isString } from "./internal/guards";
import * as joined from "./internal/joined";
import * as list from "./internal/list";
import * as properties from "./internal/properties";
import { controllerField } from "./internal/prototypes";
import { ReadProperties as readProperties } from "./internal/read-properties";
import * as tables from "./internal/tables";
import * as validation from "./internal/validation";

export namespace Parameters {
  /** The controller a parameter provider computes its parameter for. */
  type Owner = Parameters<typeof computeParameter>[2];

  /**
   * A request context as a data route holds it: {@link RegisterDataController}
   * sets the route's entry on it. `Options` is what the route's parameter
   * reads, which `WithOptions` wrote.
   */
  export interface DataRequestContext<Options = any> extends RequestContext {
    dataAPIEntry?: DataControllerCallbackWithOptions<Options>;
  }

  /** The options the route's `WithOptions` set, none when it set none. */
  export function GetOptionOverrides<Options>(
    reqCtx: DataRequestContext<Options>,
  ): Partial<Options> {
    return reqCtx.dataAPIEntry?.options ?? {};
  }

  /**
   * Extracts request filters and mandatory route filters, with route field
   * keys winning. A field the request filters once (`?filter_status=open`)
   * gets one {@link FilterValue}; one it filters several times
   * (`?filter_age=ge:18&filter_age=lt:65`) gets them all, which a row must
   * all pass. Returns fresh tuples.
   */
  export function ExtractFilters(
    reqCtx: DataRequestContext<ListParameters>,
    meta: DataAPIMeta,
  ) {
    const result: Record<string, FieldFilter> = {};
    for (const filter of Object.keys(meta.filters)) {
      const values = reqCtx.url.searchParams
        .getAll(`filter_${filter}`)
        .map(parseFilter);
      if (values.length > 0) {
        result[filter] = values.length === 1 ? values[0] : values;
      }
    }
    const overrides = GetOptionOverrides<ListParameters>(reqCtx);
    for (const [key, value] of Object.entries(overrides.filters ?? {})) {
      result[key] = copyFilter(value);
    }
    return result;
  }

  export type ParameterExtractor<Value> = extractors.ParameterExtractor<Value>;
  export type ParameterExtractors<T> = extractors.ParameterExtractors<T>;
  export const FromSearch = extractors.FromSearch;

  function combinesWithOptions(extractor: Function) {
    return extractor === ExtractFilters;
  }

  /**
   * Builds a route's parameters: the options its `WithOptions` set, then each
   * extracted field those options leave out. An extractor of `undefined` is
   * skipped like an absent key. {@link ExtractFilters} also runs for a route
   * that sets `filters`, since it combines them with the request's.
   */
  export function ExtractGeneric<T extends Record<string, any>>(
    reqCtx: DataRequestContext<T>,
    meta: DataAPIMeta,
    dynamic: ParameterExtractors<T>,
  ) {
    const result: Partial<T> = { ...GetOptionOverrides(reqCtx) };
    for (const key in dynamic) {
      const extractor = dynamic[key];
      if (
        !extractor ||
        (Object.hasOwn(result, key) && !combinesWithOptions(extractor))
      ) {
        continue;
      }
      const value = extractor(reqCtx, meta, key);
      if (value !== undefined) result[key] = value;
    }
    return result;
  }

  export interface ListParameters {
    /**
     * The filters of the request, by field; a row passes every filter of
     * every field. Mandatory route filters when supplied through
     * WithOptions, combined with request filters by field key.
     */
    filters?: Record<string, FieldFilter>;

    offset?: number;
    limit?: number;

    sortKey?: string;
    sortDirection?: "asc" | "desc";

    maxPage?: number;
    noForeign?: boolean;
    noPluck?: boolean;

    pluckMode?: string;
  }

  /**
   * The sort direction a request sends. Any other text sorts ascending, as an
   * absent direction does.
   */
  const sortDirectionOf: ParameterExtractor<ListParameters["sortDirection"]> =
    extractors.fromSearch((text) =>
      text === "asc" || text === "desc" ? text : undefined,
    );

  export const List = MakeParameterAndPropertyDecorator((target, key, param) =>
    SetParameterProvider(target, key, param, function (this: Owner, context) {
      const meta = GetDataControllerMeta(this);
      const params = ExtractGeneric<ListParameters>(context, meta, {
        filters: ExtractFilters,
        offset: FromSearch.int,
        limit: FromSearch.int,
        sortKey: FromSearch.string,
        sortDirection: sortDirectionOf,
      });

      assert(
        !params.sortKey || meta.fields[params.sortKey]?.sortable,
        400,
        "Field is not sortable.",
      );
      params.limit = params.limit
        ? Math.min(params.limit, params.maxPage ?? 100)
        : params.maxPage;

      return params;
    }),
  );

  export interface GetParameters {
    id: string;
    index?: string;
    noForeign?: string;
  }

  export const Get = MakeParameterAndPropertyDecorator((target, key, param) =>
    SetParameterProvider(target, key, param, function (this: Owner, context) {
      const params = ExtractGeneric<GetParameters>(
        context,
        GetDataControllerMeta(this),
        {
          id: FromSearch.string,
        },
      );

      assert(params.id && isString(params.id), 400, "Missing id.");

      return params;
    }),
  );

  export interface NewParameters {
    noMandatory?: string;
  }

  export const New = MakeParameterAndPropertyDecorator((target, key, param) =>
    SetParameterProvider(target, key, param, function (this: Owner, context) {
      const params = ExtractGeneric<NewParameters>(
        context,
        GetDataControllerMeta(this),
        {},
      );

      return params;
    }),
  );

  export interface EditParameters {
    id: string;
    index?: string;
    noMandatory?: string;
  }

  export const Edit = MakeParameterAndPropertyDecorator((target, key, param) =>
    SetParameterProvider(target, key, param, function (this: Owner, context) {
      const params = ExtractGeneric<EditParameters>(
        context,
        GetDataControllerMeta(this),
        {
          id: FromSearch.string,
        },
      );

      assert(params.id && isString(params.id), 400, "Missing id.");

      return params;
    }),
  );

  export interface DeleteParameters {
    id: string[];
  }

  export const Delete = MakeParameterAndPropertyDecorator(
    (target, key, param) =>
      SetParameterProvider(target, key, param, function (this: Owner, context) {
        const params = ExtractGeneric<DeleteParameters>(
          context,
          GetDataControllerMeta(this),
          {
            id: FromSearch.strings,
          },
        );

        assert(
          params.id && Array.isArray(params.id) && params.id.length > 0,
          400,
          "Missing id.",
        );

        return params;
      }),
  );
}

export namespace Query {
  /**
   * The database model a controller holds under its `@ModelReference` field,
   * typed by the table rows it reads.
   */
  export type ModelInstance = tables.ModelInstance;

  export function GetModel(
    obj: DataControllerInstance,
    meta: DataAPIMeta,
  ): ModelInstance {
    assert(meta.modelKey, 500, "Missing model key.");
    const [model] = controllerField(obj, meta.modelKey);
    assert(
      tables.isModelInstance(model),
      500,
      "The controller holds no model.",
    );
    return model;
  }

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
  ): Stream<any> | Datum<any> {
    return foreign.Foreign(db, meta, query, pluck);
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
  ): Stream<any> | Datum<any> {
    return joined.Joined(db, meta, query, only);
  }

  export function Computed(
    db: SchemaInstance<any>,
    meta: DataAPIMeta,
    query: Stream<any>,
    only?: Set<string>,
  ): Stream<any>;
  export function Computed(
    db: SchemaInstance<any>,
    meta: DataAPIMeta,
    query: Datum<any>,
    only?: Set<string>,
  ): Datum<any>;
  export function Computed(
    db: SchemaInstance<any>,
    meta: DataAPIMeta,
    query: Stream<any> | Datum<any>,
    only?: Set<string>,
  ): Stream<any> | Datum<any> {
    return computed.Computed(db, meta, query, only);
  }

  export async function ReadProperties(
    obj: DataControllerInstance,
    meta: DataAPIMeta,
    dbData: StoredRow,
    action?: string,
    onlyList?: boolean,
  ) {
    return readProperties(obj, meta, dbData, action, { onlyList });
  }

  /**
   * Writes the writable fields of `bodyData` into a database row.
   *
   * Without `existingDBData` (creation), the row starts from the controller
   * defaults and every writable field is written: a field absent from the body
   * is written as `undefined` and every setter runs. With `existingDBData`
   * (update), only the fields present in the body are written over the stored
   * row and only their setters run: an absent field keeps its stored value,
   * `null` clears it.
   */
  export async function WriteProperties(
    obj: DataControllerInstance,
    meta: DataAPIMeta,
    bodyData: FieldValues,
    action?: string,
    existingDBData?: StoredRow,
  ) {
    return properties.WriteProperties(
      obj,
      meta,
      bodyData,
      action,
      existingDBData,
    );
  }

  export function Get<T extends object>(
    table: Table<T>,
    id: string | ValueProxy<string>,
    index?: string,
  ) {
    return tables.Get(table, id, index);
  }

  export interface ListOptions {
    /**
     * Return the joined field names {@link List} did not materialize as the
     * third tuple element instead of a self-resolving stream, leaving their
     * page-time resolution to the caller. The default list route uses this
     * to restrict the page lookups to the plucked fields.
     */
    exposeDeferredJoined?: boolean;
  }

  /** What {@link List} takes after the request context. */
  export type ListTail = [
    sorting?: [string, "asc" | "desc" | undefined],
    filters?: Record<string, FieldFilter>,
    db?: SchemaInstance<any>,
    options?: ListOptions,
  ];

  /**
   * Builds the filtered and sorted stream of a list request along with its
   * total count. Joined fields that no filter or sort references are not
   * materialized in either pipeline; by default the returned stream resolves
   * them itself once the caller pages it (or otherwise observes rows), so the
   * third tuple element is empty. With
   * {@link ListOptions.exposeDeferredJoined} — or when no `db` is provided,
   * since no lookup can be built without one — the raw stream is returned
   * and the third element names the joined fields left for the caller.
   */
  export function List<T extends Record<string, any>>(
    obj: DataControllerInstance,
    meta: DataAPIMeta,
    request: Table<T>,
    reqCtx: RequestContext,
    ...[sorting, filters, db, options]: ListTail
  ): [sorted: Stream<T>, total: Datum<number>, deferredJoined: Set<string>] {
    return list.List(obj, meta, request, reqCtx, {
      sorting,
      filters,
      db,
      options,
    });
  }

  /** How {@link ListPage} reads one page of a {@link List} stream. */
  export interface ListPageOptions {
    offset: number;
    limit: number;
    /**
     * The filters {@link List} applied: the computed fields they read are
     * already merged.
     */
    filters?: Record<string, FieldFilter>;
    /** The sort {@link List} applied: a computed sort field is merged. */
    sortKey?: string;
    /** The fields the page answers; every field when unset. */
    pluck?: Set<string>;
    /** Leave the foreign keys unresolved. */
    noForeign?: boolean;
    /**
     * The joined fields {@link List} left unresolved
     * ({@link ListOptions.exposeDeferredJoined}).
     */
    deferredJoined?: Set<string>;
  }

  /**
   * One page of the stream {@link List} built, with the fields it answers:
   * the deferred joined fields, then the computed fields no filter or sort
   * merged, then the foreign keys, then the pluck. Computed fields come
   * before the foreign keys because a lookup replaces a key with the row it
   * names, and a computed expression reading that key would no longer find
   * it.
   */
  export function ListPage(
    db: SchemaInstance<any>,
    meta: DataAPIMeta,
    query: Stream<any>,
    options: ListPageOptions,
  ): Stream<any> {
    return list.ListPage(db, meta, query, options);
  }

  export function Delete(table: Table<any>, id: string | string[]) {
    return Array.isArray(id)
      ? table.getAll(id).delete()
      : table.get(id).delete();
  }
}

export namespace Validation {
  /** A request body, parsed. */
  export type RequestBody = FieldValues;

  function isClearingValue(value: Parameters<FieldValidator>[0]): boolean {
    if (value === null || value === undefined) return true;
    if (value === "") return true;
    return Array.isArray(value) && value.length === 0;
  }

  const isAbsentFromBody = (body: RequestBody, name: string) =>
    !Object.hasOwn(body, name);

  const isClearedByBody = (body: RequestBody, name: string) =>
    Object.hasOwn(body, name) && isClearingValue(body[name]);

  /** How each action decides that a body lacks a mandatory field. */
  interface MissingFieldChecks {
    [action: string]: typeof isAbsentFromBody;
  }

  const MISSING_MANDATORY_FIELD_CHECKS: MissingFieldChecks = {
    edit: isClearedByBody,
  };

  /** The `code` of a 400 naming the mandatory fields a body lacks. */
  export const MISSING_MANDATORY_FIELDS = "missing_mandatory_fields";
  /** The `code` of a 400 naming the fields whose validator refused the value. */
  export const INVALID_FIELD_TYPES = "invalid_field_types";

  /**
   * The body of a 400 refusing some fields of a request body: what went
   * wrong (`code`) and the fields concerned, for the client to word it and
   * show it under each one.
   */
  export interface FieldsErrorBody {
    code: typeof MISSING_MANDATORY_FIELDS | typeof INVALID_FIELD_TYPES;
    fields: string[];
  }

  function rejectFields(code: FieldsErrorBody["code"], fields: string[]) {
    if (fields.length === 0) return;
    throw new HTTPResult(400, { code, fields } satisfies FieldsErrorBody);
  }

  /**
   * Rejects with 400 the request bodies missing a field mandatory for `type`.
   * On `edit`, a mandatory field is missing when the body clears it (`null`,
   * `""` or `[]`); a field absent from the body keeps its stored value. On any
   * other action, it is missing when absent from the body. The body of the
   * 400 is a {@link FieldsErrorBody} with {@link MISSING_MANDATORY_FIELDS}.
   */
  export function MandatoryFields(
    meta: DataAPIMeta,
    obj: RequestBody,
    type: string,
  ) {
    const isMissing = Object.hasOwn(MISSING_MANDATORY_FIELD_CHECKS, type)
      ? (MISSING_MANDATORY_FIELD_CHECKS[type] ?? isAbsentFromBody)
      : isAbsentFromBody;
    const missing = Object.entries(meta.fields)
      .filter(
        ([name, field]) => field.mandatory?.has(type) && isMissing(obj, name),
      )
      .map(([name]) => name);
    rejectFields(MISSING_MANDATORY_FIELDS, missing);
  }

  function toParseResult(
    result: FieldValidationResult,
    value: Parameters<FieldValidator>[0],
  ): FieldParseResult {
    if (result !== true && result !== false) return result;
    return result ? { success: true, data: value } : { success: false };
  }

  /**
   * Runs the validator of each field present in `obj`, and rejects with 400
   * a multi reference field whose value, once parsed, is anything but an array
   * or `null`. A rejection carries a {@link FieldsErrorBody} of
   * {@link INVALID_FIELD_TYPES}. Returns a copy of `obj` where each validated field holds
   * the value its validator parsed (see {@link FieldValidationResult}).
   */
  export async function ValidateTypes(
    meta: DataAPIMeta,
    obj: RequestBody,
  ): Promise<RequestBody> {
    const parsed = { ...obj };
    const invalid: string[] = [];
    for (const [name, field] of Object.entries(meta.fields)) {
      if (!Object.hasOwn(obj, name)) continue;
      const result = field.validator
        ? toParseResult(await field.validator(obj[name]), obj[name])
        : { success: true as const, data: obj[name] };
      if (
        result.success &&
        !validation.isMultiReferenceMisuse(field, result.data)
      ) {
        parsed[name] = result.data;
      } else {
        invalid.push(name);
      }
    }
    rejectFields(INVALID_FIELD_TYPES, invalid);
    return parsed;
  }

  /**
   * A request body the `new` and `edit` routes write: the raw request, or
   * the object a wrapping route already parsed (and may have amended, to
   * stamp or drop a field), which the route then writes as handed.
   */
  export type WrittenBody = Buffer | RequestBody;

  /**
   * Parses a request body, rejecting with 400 anything but a JSON object. A
   * body already parsed is checked, not parsed again.
   */
  export function ParseBody(body: WrittenBody): RequestBody {
    return validation.ParseBody(body);
  }

  /**
   * Locks the modifier fields (localized, encrypted…) written into `data`
   * since it was read, with the controller's modifier keys. A field left
   * untouched keeps its stored locked value: read while locked it would be
   * `undefined`, and locking it again would store that over it.
   */
  export function Lock(
    obj: DataControllerInstance,
    meta: DataAPIMeta,
    data: StoredRow,
  ) {
    const written = Object.keys(
      getMetadata(data, ModifiersDynamicMetadata).floating,
    );
    validation.Lock(obj, meta, data, written);
  }

  export function Unlock(
    obj: DataControllerInstance,
    meta: DataAPIMeta,
    dbData: StoredRow,
  ) {
    validation.Unlock(obj, meta, dbData);
  }

  export function UnlockRequest<T extends {}, K extends keyof T>(
    obj: DataControllerInstance,
    meta: DataAPIMeta,
    row: ValueProxy<T>,
    field: K,
  ): ValueProxy<T[K]> {
    return validation.UnlockRequest(obj, meta, row, field);
  }

  export function ClearInternal(
    meta: DataAPIMeta,
    obj: StoredRow | StoredRow[],
  ) {
    validation.ClearInternal(meta, obj);
  }
}
