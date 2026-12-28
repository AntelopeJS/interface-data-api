# Changelog

## v0.10.0

[compare changes](https://github.com/AntelopeJS/interface-data-api/compare/v0.9.3...v0.10.0)

### ⚠️ Upgrade notes

- A custom route that calls `Query.List` with `exposeDeferredJoined: true` now also receives, in the third element of the answer, a `@Joined` field whose key is a `@Foreign` field. Resolve the names of that element before the relations, as the docs say, or the route loses the joined value.
- On MongoDB, a list whose relation target joins both `name` and `name.x` from the same remote row now answers `500` with a path collision. `name.x` used to read `null` there. Join only one of the two paths.

### 🚀 Enhancements

- **controllers:** Serve and filter only what a controller declares, on interface-database 0.5 ([#247](https://github.com/AntelopeJS/interface-data-api/pull/247))

### 🔥 Performance

- **list:** Look up a joined field keyed by a relation on the returned page only ([#235](https://github.com/AntelopeJS/interface-data-api/pull/235))
- **foreign:** Read the joined fields of a relation's target with one lookup per remote row ([#239](https://github.com/AntelopeJS/interface-data-api/pull/239))
- **list:** Run the filters on stored fields before the joined and computed ones ([#242](https://github.com/AntelopeJS/interface-data-api/pull/242))

### 🩹 Fixes

- **routes:** Refuse bad page bounds and ids, and fix filters and missing relations ([#233](https://github.com/AntelopeJS/interface-data-api/pull/233))
- **metadata:** Stop derived controllers from sharing field settings, and narrow what edit writes ([#234](https://github.com/AntelopeJS/interface-data-api/pull/234))
- **foreign:** Answer a list with a missing related row on RethinkDB ([#241](https://github.com/AntelopeJS/interface-data-api/pull/241))
- **routes:** Ignore a field without access before validating, and answer 400 to every unlisted pluck mode ([#245](https://github.com/AntelopeJS/interface-data-api/pull/245))
- **modifiers:** Filter on fields without a modifier key, and unlock the remote fields that @Joined reads ([#246](https://github.com/AntelopeJS/interface-data-api/pull/246))

### 📖 Documentation

- **changelog:** Add the upgrade notes of 0.9.3 ([#230](https://github.com/AntelopeJS/interface-data-api/pull/230))

### 📦 Build

- **deps:** Update the AntelopeJS module locks ([#232](https://github.com/AntelopeJS/interface-data-api/pull/232))
- **deps:** Update the AntelopeJS module locks ([#244](https://github.com/AntelopeJS/interface-data-api/pull/244))
- **package:** Leave the compiled tests out of the npm package ([#238](https://github.com/AntelopeJS/interface-data-api/pull/238))

### 🏡 Chore

- **deps:** Update antelopejs packages ([#231](https://github.com/AntelopeJS/interface-data-api/pull/231))
- **deps:** Update pnpm to v10.34.10 ([#237](https://github.com/AntelopeJS/interface-data-api/pull/237))
- **deps:** Update dependency @antelopejs/interface-api to v0.4.2 ([#236](https://github.com/AntelopeJS/interface-data-api/pull/236))
- **deps:** Update non-major dependencies ([#240](https://github.com/AntelopeJS/interface-data-api/pull/240))

### ✅ Tests

- Delete the tests that repeat others, and build consumers in the merge queue only ([#243](https://github.com/AntelopeJS/interface-data-api/pull/243))

#### ⚠️ Breaking Changes

- **controllers:** Serve and filter only what a controller declares, on interface-database 0.5 ([#247](https://github.com/AntelopeJS/interface-data-api/pull/247))

  - A controller derived from another data controller serves only the
  routes its definition names. An empty definition, `{}`, still serves
  every route of the parent. To change one route and keep the others,
  write `{ ...DefaultRoutes.All, list: customList }`. The module logs the
  routes a definition leaves out at start.
  - A request that filters or sorts on a field whose `list` access is
  `AccessMode.WriteOnly` answers `400`.
  - A route filter on a field that no `@Filter` declares stops the module
  at start. Declare the field, or remove the filter.
  - A list no longer holds localized, encrypted or hashed fields that
  `@Listable` leaves out.

### ❤️ Contributors

- Antony Rizzitelli

## v0.9.3

[compare changes](https://github.com/AntelopeJS/interface-data-api/compare/v0.9.2...v0.9.3)

### ⚠️ Upgrade notes

- The `new` and `edit` routes built from `DefaultRoutes` now answer `415` to a request that does not declare its body as JSON. Send `Content-Type: application/json`, or an `application/*+json` type. `curl -d`, `fetch` with a string or Buffer body, and `axios` with a string body do not declare it on their own.

### 🚀 Enhancements

- **routes:** Require a JSON content type on new and edit ([#229](https://github.com/AntelopeJS/interface-data-api/pull/229))

### 🔥 Performance

- **list:** Count the rows without sorting them, and test paging through tied rows ([#223](https://github.com/AntelopeJS/interface-data-api/pull/223))

### 📦 Build

- **deps:** Update the AntelopeJS module locks ([#210](https://github.com/AntelopeJS/interface-data-api/pull/210))
- **deps:** Update the AntelopeJS module locks ([#212](https://github.com/AntelopeJS/interface-data-api/pull/212))
- **deps:** Update the AntelopeJS module locks ([#213](https://github.com/AntelopeJS/interface-data-api/pull/213))
- **deps:** Update the AntelopeJS module locks ([#214](https://github.com/AntelopeJS/interface-data-api/pull/214))
- **deps:** Update the AntelopeJS module locks ([#215](https://github.com/AntelopeJS/interface-data-api/pull/215))
- **deps:** Update the AntelopeJS module locks ([#217](https://github.com/AntelopeJS/interface-data-api/pull/217))
- **deps:** Update the AntelopeJS module locks ([#218](https://github.com/AntelopeJS/interface-data-api/pull/218))
- **deps:** Update the AntelopeJS module locks ([#220](https://github.com/AntelopeJS/interface-data-api/pull/220))
- **deps:** Update the AntelopeJS module locks ([#222](https://github.com/AntelopeJS/interface-data-api/pull/222))
- **deps:** Update the AntelopeJS module locks ([#225](https://github.com/AntelopeJS/interface-data-api/pull/225))
- **deps:** Update the AntelopeJS module locks ([#227](https://github.com/AntelopeJS/interface-data-api/pull/227))
- **deps:** Update the AntelopeJS module locks ([#228](https://github.com/AntelopeJS/interface-data-api/pull/228))

### 🏡 Chore

- **deps:** Update dependency @antelopejs/postgres to v0.4.10 ([#211](https://github.com/AntelopeJS/interface-data-api/pull/211))
- **deps:** Update dependency @antelopejs/api to v1.8.1 ([#216](https://github.com/AntelopeJS/interface-data-api/pull/216))
- **deps:** Update antelopejs packages ([#219](https://github.com/AntelopeJS/interface-data-api/pull/219))
- **deps:** Update antelopejs packages ([#221](https://github.com/AntelopeJS/interface-data-api/pull/221))
- **deps:** Update dependency @antelopejs/tooling-configs to ~0.12.0 ([#224](https://github.com/AntelopeJS/interface-data-api/pull/224))
- **deps:** Update antelopejs packages ([#226](https://github.com/AntelopeJS/interface-data-api/pull/226))

### ❤️ Contributors

- Antony Rizzitelli

## v0.9.2

[compare changes](https://github.com/AntelopeJS/interface-data-api/compare/v0.9.1...v0.9.2)

### 🚀 Enhancements

- **validation:** Mockup UX rework in dms: side panels with a rail that… ([#209](https://github.com/AntelopeJS/interface-data-api/pull/209))

### ❤️ Contributors

- Antony Rizzitelli

## v0.9.1

[compare changes](https://github.com/AntelopeJS/interface-data-api/compare/v0.9.0...v0.9.1)

### 🩹 Fixes

- **ci:** Start the test databases in the module locks refresh ([#205](https://github.com/AntelopeJS/interface-data-api/pull/205))
- **deps:** Test on @antelopejs/mongodb 1.9.1 (mongodb 7.10.0) ([#207](https://github.com/AntelopeJS/interface-data-api/pull/207))

### 📦 Build

- **deps:** Update the AntelopeJS module locks ([#206](https://github.com/AntelopeJS/interface-data-api/pull/206))

### ❤️ Contributors

- Antony Rizzitelli

## v0.9.0

[compare changes](https://github.com/AntelopeJS/interface-data-api/compare/v0.8.4...v0.9.0)

### 🩹 Fixes

- **deps:** Dms, dms-frontend and api ready to release together on… ([#202](https://github.com/AntelopeJS/interface-data-api/pull/202))
- **deps:** Dms, dms-frontend and api ready to release together on… ([#204](https://github.com/AntelopeJS/interface-data-api/pull/204))

### 🏡 Chore

- **deps:** Update dependency @antelopejs/tooling-configs to ~0.11.0 ([#198](https://github.com/AntelopeJS/interface-data-api/pull/198))
- **deps:** Update dependency @antelopejs/tooling-configs to v0.11.8 ([#199](https://github.com/AntelopeJS/interface-data-api/pull/199))

### ❤️ Contributors

- Antony Rizzitelli

## v0.8.4

[compare changes](https://github.com/AntelopeJS/interface-data-api/compare/v0.8.3...v0.8.4)

### 🩹 Fixes

- **lint:** Satisfy antelopejs(no-inherited-key-lookup) ([#184](https://github.com/AntelopeJS/interface-data-api/pull/184))
- Promote work/2026-12-06-fix-the-bugs-and-gaps-found-in-the-2026-93556d1c to main ([#192](https://github.com/AntelopeJS/interface-data-api/pull/192))
- **edit:** Read the stored row through fromDatabase so a null column cannot shadow a Localized accessor ([#194](https://github.com/AntelopeJS/interface-data-api/pull/194))
- **deps:** Depend on the stable @antelopejs/interface-database-decorators

### 📖 Documentation

- Describe isDataAPIMeta in the data controller docs and skill ([#180](https://github.com/AntelopeJS/interface-data-api/pull/180))

### 📦 Build

- Adopt tooling-configs 0.10.7 and pnpm 10.34.9 with a 24h release age ([#159](https://github.com/AntelopeJS/interface-data-api/pull/159))
- **deps:** Update @antelopejs/api to 1.7.9 and interface-api to 0.3.5 ([#162](https://github.com/AntelopeJS/interface-data-api/pull/162))
- **ci:** Adopt tooling-configs 0.10.12 and run its sync ([#163](https://github.com/AntelopeJS/interface-data-api/pull/163))
- **deps:** Update the AntelopeJS module locks ([#166](https://github.com/AntelopeJS/interface-data-api/pull/166))
- **deps:** Update @antelopejs/tooling-configs to 0.10.14 ([#167](https://github.com/AntelopeJS/interface-data-api/pull/167))
- **deps:** Update tooling-configs to 0.10.15 and run its sync ([#168](https://github.com/AntelopeJS/interface-data-api/pull/168))
- **deps:** Update the AntelopeJS module locks ([#170](https://github.com/AntelopeJS/interface-data-api/pull/170))
- **deps:** Update the AntelopeJS module locks ([#173](https://github.com/AntelopeJS/interface-data-api/pull/173))
- **deps:** Update tooling-configs to 0.10.18 and satisfy its lint rules ([#174](https://github.com/AntelopeJS/interface-data-api/pull/174))
- **deps:** Update the AntelopeJS module locks ([#179](https://github.com/AntelopeJS/interface-data-api/pull/179))
- **deps:** Update the AntelopeJS module locks ([#183](https://github.com/AntelopeJS/interface-data-api/pull/183))
- **deps:** Update the AntelopeJS module locks ([#185](https://github.com/AntelopeJS/interface-data-api/pull/185))
- **deps:** Update the AntelopeJS module locks ([#189](https://github.com/AntelopeJS/interface-data-api/pull/189))
- **deps:** Update the AntelopeJS module locks ([#190](https://github.com/AntelopeJS/interface-data-api/pull/190))
- **deps:** Update the AntelopeJS module locks ([#193](https://github.com/AntelopeJS/interface-data-api/pull/193))

### 🏡 Chore

- **deps:** Update dependency @antelopejs/core to v1.24.8 ([#161](https://github.com/AntelopeJS/interface-data-api/pull/161))
- **deps:** Update antelopejs packages ([#164](https://github.com/AntelopeJS/interface-data-api/pull/164))
- **deps:** Update dependency @types/node to ^22.20.7 ([#172](https://github.com/AntelopeJS/interface-data-api/pull/172))
- **deps:** Update dependency @antelopejs/core to ~1.25.0 ([#171](https://github.com/AntelopeJS/interface-data-api/pull/171))
- **deps:** Update dependency @types/chai to v5 ([#175](https://github.com/AntelopeJS/interface-data-api/pull/175))
- **deps:** Update dependency chai to v6 ([#176](https://github.com/AntelopeJS/interface-data-api/pull/176))
- **deps:** Update dependency release-it to v21 ([#178](https://github.com/AntelopeJS/interface-data-api/pull/178))
- **deps:** Update dependency mongodb-memory-server-core to v11 ([#177](https://github.com/AntelopeJS/interface-data-api/pull/177))
- **deps:** Update dependency @antelopejs/core to v1.25.2 ([#181](https://github.com/AntelopeJS/interface-data-api/pull/181))
- **deps:** Update dependency @antelopejs/tooling-configs to v0.10.19 ([#182](https://github.com/AntelopeJS/interface-data-api/pull/182))
- **deps:** Update antelopejs packages ([#186](https://github.com/AntelopeJS/interface-data-api/pull/186))
- **deps:** Update antelopejs tooling configs ([#187](https://github.com/AntelopeJS/interface-data-api/pull/187))
- **deps:** Update dependency @antelopejs/tooling-configs to v0.10.22 ([#188](https://github.com/AntelopeJS/interface-data-api/pull/188))
- Promote work/2026-12-07-dms-doctor-and-testing-skills-a-doctor-b427660e to main ([#196](https://github.com/AntelopeJS/interface-data-api/pull/196))

### ❤️ Contributors

- Antony Rizzitelli

## v0.8.3

[compare changes](https://github.com/AntelopeJS/interface-data-api/compare/v0.8.2...v0.8.3)

### 🚀 Enhancements

- Add isDataAPIMeta and adopt tooling-configs 0.10.3 ([#158](https://github.com/AntelopeJS/interface-data-api/pull/158))

### 📖 Documentation

- Drop retired verify tooling from the formal-field-access skill ([#153](https://github.com/AntelopeJS/interface-data-api/pull/153))
- Put the ts-loader TSDoc on the hooks it describes ([#156](https://github.com/AntelopeJS/interface-data-api/pull/156))
- Bring the formal-field-access skill up to date with its sources ([#157](https://github.com/AntelopeJS/interface-data-api/pull/157))

### 📦 Build

- **deps:** Update the AntelopeJS module locks ([#151](https://github.com/AntelopeJS/interface-data-api/pull/151))
- **deps:** Update the AntelopeJS module locks ([#154](https://github.com/AntelopeJS/interface-data-api/pull/154))

### 🏡 Chore

- Adopt tooling-configs 0.10 and its comment rule ([#155](https://github.com/AntelopeJS/interface-data-api/pull/155))

### 🤖 CI

- Roll out the trunk CI and merge queue ([#147](https://github.com/AntelopeJS/interface-data-api/pull/147))
- Re-sync the AntelopeJS pack for the release app ([#149](https://github.com/AntelopeJS/interface-data-api/pull/149))
- Adopt the shared module lock refresh and checks ([#150](https://github.com/AntelopeJS/interface-data-api/pull/150))
- Stop forwarding the retired RELEASE_GITHUB_TOKEN ([#152](https://github.com/AntelopeJS/interface-data-api/pull/152))

### ❤️ Contributors

- Antony Rizzitelli

## v0.8.2

[compare changes](https://github.com/AntelopeJS/interface-data-api/compare/v0.8.1...v0.8.2)

### 🩹 Fixes

- **foreign:** Return @Localized fields of each multi reference element ([#140](https://github.com/AntelopeJS/interface-data-api/pull/140))
- **foreign:** Answer null for a missing multi reference element on list ([#141](https://github.com/AntelopeJS/interface-data-api/pull/141))
- **verify:** Compile the shop fixture and cover access-lists ([#145](https://github.com/AntelopeJS/interface-data-api/pull/145))
- **foreign:** Refuse a non-array write to a multi reference field with 400 ([#143](https://github.com/AntelopeJS/interface-data-api/pull/143))
- **foreign:** Check a multi reference after its validator parsed it ([#146](https://github.com/AntelopeJS/interface-data-api/pull/146))

### 📦 Build

- Move to @antelopejs/tooling-configs 0.8 and the three-tier CI ([#138](https://github.com/AntelopeJS/interface-data-api/pull/138))

### ✅ Tests

- **foreign:** List a multi reference in its stored order ([#144](https://github.com/AntelopeJS/interface-data-api/pull/144))

### ❤️ Contributors

- Antony Rizzitelli

## v0.8.1

[compare changes](https://github.com/AntelopeJS/interface-data-api/compare/v0.8.0...v0.8.1)

### 📦 Build

- **deps:** Move to the 15 November 2026 releases ([#137](https://github.com/AntelopeJS/interface-data-api/pull/137))

### ❤️ Contributors

- Antony Rizzitelli ([@Upd4ting](http://github.com/Upd4ting))

## v0.8.0

[compare changes](https://github.com/AntelopeJS/interface-data-api/compare/v0.7.1...v0.8.0)

### 🩹 Fixes

- **metadata:** Declare modifier classes without type arguments for decorators 0.5 ([#129](https://github.com/AntelopeJS/interface-data-api/pull/129))
- **metadata:** Keep RowFields as a deprecated alias of StoredRow ([#131](https://github.com/AntelopeJS/interface-data-api/pull/131))
- **routes:** Run every database query with .run() for interface-database 0.4 ([#133](https://github.com/AntelopeJS/interface-data-api/pull/133))
- **filters:** ⚠️  Type a filter value as string or boolean ([#134](https://github.com/AntelopeJS/interface-data-api/pull/134))

### 💅 Refactors

- **metadata:** ⚠️  Remove the RowFields alias of StoredRow ([#135](https://github.com/AntelopeJS/interface-data-api/pull/135))

### 📦 Build

- **deps:** ⚠️  Cap @antelopejs ranges below the next minor on tooling-configs 0.6.0 ([#136](https://github.com/AntelopeJS/interface-data-api/pull/136))

### ✅ Tests

- **verify:** Type-check the consumer shop with library checks on ([#130](https://github.com/AntelopeJS/interface-data-api/pull/130))

### 🤖 CI

- Run the checks on Windows beside Linux ([#132](https://github.com/AntelopeJS/interface-data-api/pull/132))

#### ⚠️ Breaking Changes

- **filters:** ⚠️  Type a filter value as string or boolean ([#134](https://github.com/AntelopeJS/interface-data-api/pull/134))
- **metadata:** ⚠️  Remove the RowFields alias of StoredRow ([#135](https://github.com/AntelopeJS/interface-data-api/pull/135))
- **deps:** ⚠️  Cap @antelopejs ranges below the next minor on tooling-configs 0.6.0 ([#136](https://github.com/AntelopeJS/interface-data-api/pull/136))

### ❤️ Contributors

- Antony Rizzitelli ([@Upd4ting](http://github.com/Upd4ting))

## v0.7.1

[compare changes](https://github.com/AntelopeJS/interface-data-api/compare/v0.7.0...v0.7.1)

### 🩹 Fixes

- **metadata:** Build DataAPIMeta from a DecoratorTarget for interface-core 0.5 ([#128](https://github.com/AntelopeJS/interface-data-api/pull/128))

### 📖 Documentation

- **changelog:** Add the v0.7.0 upgrade notes ([#127](https://github.com/AntelopeJS/interface-data-api/pull/127))

### ❤️ Contributors

- Antony Rizzitelli ([@Upd4ting](http://github.com/Upd4ting))

## v0.7.0

[compare changes](https://github.com/AntelopeJS/interface-data-api/compare/v0.6.3...v0.7.0)

### Upgrade notes

- **Breaking:** `RowFields` is removed ([#126](https://github.com/AntelopeJS/interface-data-api/pull/126)). Import `StoredRow` from `@antelopejs/interface-data-api/metadata` instead. Its values are typed: a value a database stores (`WriteValue`), a relation's row instance, a nested `StoredRow`, or a list of those. `Query.ReadProperties`, `Query.WriteProperties`, `Validation.Lock`, `Validation.Unlock`, `Validation.ClearInternal` and the `get`, `edit` and list routes of `DefaultRoutes`, including `GetGuard`'s `current`, take or answer `StoredRow`. Code that read a field as `unknown` and narrowed it keeps working; code that wrote a value outside that type no longer compiles.
- **Breaking:** a getter that returns a `bigint`, a `symbol` or a function, or an object holding one (an own `toJSON` method or arrow-function field counts), now fails the read with `500` instead of sending it ([#126](https://github.com/AntelopeJS/interface-data-api/pull/126)). Return a stored value instead, for example `String(total)` for a `bigint`, or `null`.
- **Breaking:** a decorated field whose class default is such a value, or a setter that writes one into `this.table`, now fails the write with `500` before the modifiers and the `insert`/`update` event run. A related row from `@Foreign` that holds one fails the read with `500` ([#126](https://github.com/AntelopeJS/interface-data-api/pull/126)). Convert the value in the default or the setter, or move a callback off the decorated fields.
- Inside a getter or setter, `this` holds only the row fields and `table` as own properties; the controller's other fields are inherited ([#126](https://github.com/AntelopeJS/interface-data-api/pull/126)). Read them as `this.name`; do not enumerate `this`. The default of a non-decorated member, such as an arrow-function field, is no longer re-applied over the controller's current value on create.

### 💅 Refactors

- **deferred-join:** Forward stream operations through one typed view ([#123](https://github.com/AntelopeJS/interface-data-api/pull/123))
- **tables:** Type the plucked lookup side as the stream it is ([#124](https://github.com/AntelopeJS/interface-data-api/pull/124))
- **rows:** ⚠️  Type table rows as the values a database stores ([#126](https://github.com/AntelopeJS/interface-data-api/pull/126))

### 📖 Documentation

- **readme:** Adopt the AntelopeJS framework README style ([#122](https://github.com/AntelopeJS/interface-data-api/pull/122))

### ✅ Tests

- **parse-body:** Feed type-forbidden bodies from a plain JS spec ([#125](https://github.com/AntelopeJS/interface-data-api/pull/125))

#### ⚠️ Breaking Changes

- **rows:** ⚠️  Type table rows as the values a database stores ([#126](https://github.com/AntelopeJS/interface-data-api/pull/126))

### ❤️ Contributors

- Antony Rizzitelli ([@Upd4ting](http://github.com/Upd4ting))

## v0.6.3

[compare changes](https://github.com/AntelopeJS/interface-data-api/compare/v0.6.2...v0.6.3)

### 🔥 Performance

- **filters:** Parse a filter value in linear time ([#121](https://github.com/AntelopeJS/interface-data-api/pull/121))

### 📦 Build

- **deps:** Update @antelopejs/tooling-configs to 0.5.0 ([#119](https://github.com/AntelopeJS/interface-data-api/pull/119))
- **deps:** Bump @antelopejs/tooling-configs to 0.5.1 ([#120](https://github.com/AntelopeJS/interface-data-api/pull/120))

### ❤️ Contributors

- Antony Rizzitelli ([@Upd4ting](http://github.com/Upd4ting))

## v0.6.2

[compare changes](https://github.com/AntelopeJS/interface-data-api/compare/v0.6.1...v0.6.2)

### 🚀 Enhancements

- **skills:** Add the verify-interface and formal-field-access skills ([#91](https://github.com/AntelopeJS/interface-data-api/pull/91))

### 🔥 Performance

- **verify:** Compile the shop once per verify run ([#111](https://github.com/AntelopeJS/interface-data-api/pull/111))

### 🩹 Fixes

- **verify:** List every source file a feature's journeys run in its covers ([#110](https://github.com/AntelopeJS/interface-data-api/pull/110))
- **list:** Leave out getters the route's pluck mode does not list ([#117](https://github.com/AntelopeJS/interface-data-api/pull/117))
- **validation:** Read request bodies and field tables by own keys ([#112](https://github.com/AntelopeJS/interface-data-api/pull/112))
- **foreign:** Keep missing elements and raw ids of a multi reference ([#116](https://github.com/AntelopeJS/interface-data-api/pull/116))
- **routes:** Update the row the Edit index option finds ([#113](https://github.com/AntelopeJS/interface-data-api/pull/113))

### 📦 Build

- **deps:** Bump @antelopejs packages to the 2026-11-06 releases ([#109](https://github.com/AntelopeJS/interface-data-api/pull/109))
- **deps:** Bump @antelopejs/tooling-configs to 0.4.0 ([#118](https://github.com/AntelopeJS/interface-data-api/pull/118))

### 🏡 Chore

- **verify:** Remove seeded runs from the verification skill ([#106](https://github.com/AntelopeJS/interface-data-api/pull/106))
- **ci:** Remove the weekly mutation caller ([#107](https://github.com/AntelopeJS/interface-data-api/pull/107))

### 🤖 CI

- Call ci-node.yml@v1 ([#108](https://github.com/AntelopeJS/interface-data-api/pull/108))

### ❤️ Contributors

- Antony Rizzitelli ([@Upd4ting](http://github.com/Upd4ting))

## v0.6.1

[compare changes](https://github.com/AntelopeJS/interface-data-api/compare/v0.6.0...v0.6.1)

### 🏡 Chore

- Land the cleanup campaign on main ([#105](https://github.com/AntelopeJS/interface-data-api/pull/105))

### ❤️ Contributors

- Antony Rizzitelli ([@Upd4ting](http://github.com/Upd4ting))

## v0.6.0

[compare changes](https://github.com/AntelopeJS/interface-data-api/compare/v0.5.0...v0.6.0)

### 💅 Refactors

- **components:** Assert the generic parameter key once in ExtractGeneric ([#55](https://github.com/AntelopeJS/interface-data-api/pull/55))

### 📖 Documentation

- **readme:** Use one Discord invite ([#70](https://github.com/AntelopeJS/interface-data-api/pull/70))
- **github:** Send questions and ideas to Discord ([#87](https://github.com/AntelopeJS/interface-data-api/pull/87))
- **readme:** Link the package to AntelopeJS and AntelopeJS DMS ([2a900b4](https://github.com/AntelopeJS/interface-data-api/commit/2a900b4))

### 📦 Build

- **deps:** Bump @antelopejs/tooling-configs to 0.2.17 ([#58](https://github.com/AntelopeJS/interface-data-api/pull/58))

### 🏡 Chore

- Land the cleanup campaign on main ([#102](https://github.com/AntelopeJS/interface-data-api/pull/102))

### ❤️ Contributors

- Antony Rizzitelli ([@Upd4ting](http://github.com/Upd4ting))

## v0.5.0

[compare changes](https://github.com/AntelopeJS/interface-data-api/compare/v0.4.0...v0.5.0)

### 🚀 Enhancements

- **data-api:** ⚠️  Tighten the published contract ([#54](https://github.com/AntelopeJS/interface-data-api/pull/54))

### 💅 Refactors

- Clean the repo with the guardrail pack ([#51](https://github.com/AntelopeJS/interface-data-api/pull/51))
- Clear avoidable findings with pack 0.2.11 ([#53](https://github.com/AntelopeJS/interface-data-api/pull/53))

### 📖 Documentation

- **changelog:** Upgrade notes of interface-data-api 0.4.0 ([#46](https://github.com/AntelopeJS/interface-data-api/pull/46))

### 🏡 Chore

- Adopt the guardrail pack from tooling-configs 0.2.0 ([#47](https://github.com/AntelopeJS/interface-data-api/pull/47))
- Configure Renovate with the shared preset ([#48](https://github.com/AntelopeJS/interface-data-api/pull/48))

### ✅ Tests

- **skills:** Add eval cases for data-api-interface ([#49](https://github.com/AntelopeJS/interface-data-api/pull/49))

#### ⚠️ Breaking Changes

- **data-api:** ⚠️  Tighten the published contract ([#54](https://github.com/AntelopeJS/interface-data-api/pull/54))

### ❤️ Contributors

- Antony Rizzitelli ([@Upd4ting](http://github.com/Upd4ting))

## v0.4.0

[compare changes](https://github.com/AntelopeJS/interface-data-api/compare/v0.3.0...v0.4.0)

### Upgrade notes

- **Breaking:** `Validation.MandatoryFields` now answers `400 { code: "missing_mandatory_fields", fields: [...] }` instead of the text `Missing mandatory fields: …`, and `Validation.ValidateTypes` answers `400 { code: "invalid_field_types", fields: [...] }` instead of `Invalid field type(s): …` ([#45](https://github.com/AntelopeJS/interface-data-api/pull/45)). There is no English `message` alongside. Clients must read `code` and `fields`; the constants `Validation.MISSING_MANDATORY_FIELDS`, `Validation.INVALID_FIELD_TYPES` and the type `Validation.FieldsErrorBody` are exported from `components`. `@antelopejs/dms` 0.11 reads this body and requires `>=0.4.0`.
- `Components.List` sorts a `@Localized` field on the value in the request's locale (else its `fallbackLocale`) instead of the stored per-language record ([#44](https://github.com/AntelopeJS/interface-data-api/pull/44)). Such a sort never takes the indexed path. Requires `@antelopejs/interface-database-decorators` `>=0.1.10 <1.0.0`.

### 🚀 Enhancements

- **validation:** ⚠️  Structured 400 for mandatory and invalid fields ([#45](https://github.com/AntelopeJS/interface-data-api/pull/45))

### 🩹 Fixes

- **list:** Sort a localized field in the request's locale ([#44](https://github.com/AntelopeJS/interface-data-api/pull/44))

#### ⚠️ Breaking Changes

- **validation:** ⚠️  Structured 400 for mandatory and invalid fields ([#45](https://github.com/AntelopeJS/interface-data-api/pull/45))

### ❤️ Contributors

- Antony Rizzitelli <rizzitelli.antony@pm.me>

## v0.3.0

[compare changes](https://github.com/AntelopeJS/interface-data-api/compare/v0.2.2...v0.3.0)

### 🚀 Enhancements

- **routes:** ⚠️  Computed before foreign, AND filters, row responses and parsed bodies ([#43](https://github.com/AntelopeJS/interface-data-api/pull/43))

### 📖 Documentation

- Improve task-based onboarding and contract guidance ([#40](https://github.com/AntelopeJS/interface-data-api/pull/40))
- Clarify learning paths and illustrate real outcomes ([#42](https://github.com/AntelopeJS/interface-data-api/pull/42))

#### ⚠️ Breaking Changes

- **routes:** ⚠️  Computed before foreign, AND filters, row responses and parsed bodies ([#43](https://github.com/AntelopeJS/interface-data-api/pull/43))

### ❤️ Contributors

- Antony Rizzitelli <rizzitelli.antony@pm.me>

## v0.2.2

[compare changes](https://github.com/AntelopeJS/interface-data-api/compare/v0.2.1...v0.2.2)

### 📖 Documentation

- Rewrite the README ([#37](https://github.com/AntelopeJS/interface-data-api/pull/37))
- **agents:** Simplify repository guidance ([#38](https://github.com/AntelopeJS/interface-data-api/pull/38))
- Correct list modes, typed filters and get guards ([#39](https://github.com/AntelopeJS/interface-data-api/pull/39))

### ❤️ Contributors

- Antony Rizzitelli <rizzitelli.antony@pm.me>

## v0.2.1

[compare changes](https://github.com/AntelopeJS/interface-data-api/compare/v0.2.0...v0.2.1)

### 🩹 Fixes

- **components:** Recognise controllers and tables from another interface instance ([#35](https://github.com/AntelopeJS/interface-data-api/pull/35))

### ❤️ Contributors

- Thomas ([@Thomasims](http://github.com/Thomasims))

## v0.2.0

[compare changes](https://github.com/AntelopeJS/interface-data-api/compare/v0.1.10...v0.2.0)

### 🩹 Fixes

- **routes:** ⚠️  Make edit partial and write validator-parsed values ([#33](https://github.com/AntelopeJS/interface-data-api/pull/33))
- **metadata:** Inherit the model key in derived data controllers ([#34](https://github.com/AntelopeJS/interface-data-api/pull/34))

#### ⚠️ Breaking Changes

- **routes:** ⚠️  Make edit partial and write validator-parsed values ([#33](https://github.com/AntelopeJS/interface-data-api/pull/33))

### ❤️ Contributors

- Antony Rizzitelli <rizzitelli.antony@pm.me>

## v0.1.10

[compare changes](https://github.com/AntelopeJS/interface-data-api/compare/v0.1.9...v0.1.10)

### 🏡 Chore

- Replace Biome with oxlint, oxfmt and Knip ([#24](https://github.com/AntelopeJS/interface-data-api/pull/24))
- Align community files with the organization defaults ([#27](https://github.com/AntelopeJS/interface-data-api/pull/27))
- Remove .git-blame-ignore-revs ([#28](https://github.com/AntelopeJS/interface-data-api/pull/28))

### 🤖 CI

- Use shared npm release workflow ([#26](https://github.com/AntelopeJS/interface-data-api/pull/26))
- **release:** Release next from a dedicated branch and restore requireCommits ([#29](https://github.com/AntelopeJS/interface-data-api/pull/29))
- **release:** Reference the shared release workflows through v1 ([#30](https://github.com/AntelopeJS/interface-data-api/pull/30))

### ❤️ Contributors

- Antony Rizzitelli <rizzitelli.antony@pm.me>
- Thomas

## v0.1.9

[compare changes](https://github.com/AntelopeJS/interface-data-api/compare/v0.1.8...v0.1.9)

### 🩹 Fixes

- Merge mandatory filters and add loaded-model Get guard ([#25](https://github.com/AntelopeJS/interface-data-api/pull/25))

### 🤖 CI

- Standardize npm releases ([#23](https://github.com/AntelopeJS/interface-data-api/pull/23))

### ❤️ Contributors

- Antony Rizzitelli <rizzitelli.antony@pm.me>

## v0.1.8

[compare changes](https://github.com/AntelopeJS/interface-data-api/compare/v0.1.7...v0.1.8)

### 🩹 Fixes

- Resolve deferred joined fields from the List stream itself ([#21](https://github.com/AntelopeJS/interface-data-api/pull/21), [#22](https://github.com/AntelopeJS/interface-data-api/pull/22))

### ❤️ Contributors

- Fabrice Cst <fabrice@altab.be>

## v0.1.7

[compare changes](https://github.com/AntelopeJS/interface-data-api/compare/v0.1.6...v0.1.7)

### 🚀 Enhancements

- **skills:** Ship a consumer skill with the package ([#20](https://github.com/AntelopeJS/interface-data-api/pull/20))

### ❤️ Contributors

- Antony Rizzitelli <upd4ting@gmail.com>

## v0.1.6

[compare changes](https://github.com/AntelopeJS/interface-data-api/compare/v0.1.5...v0.1.6)

### 🔥 Performance

- Defer unused joined-field lookups to the paginated page ([#18](https://github.com/AntelopeJS/interface-data-api/pull/18))

### 📖 Documentation

- Declare table fields with @Field and @Relation decorators in examples ([#19](https://github.com/AntelopeJS/interface-data-api/pull/19))

### ✅ Tests

- Declare table fields with @Field and @Relation decorators in fixtures ([#16](https://github.com/AntelopeJS/interface-data-api/pull/16))

### ❤️ Contributors

- Fabrice Cst <fabrice@altab.be>
- Antony Rizzitelli <upd4ting@gmail.com>

## v0.1.5

[compare changes](https://github.com/AntelopeJS/interface-data-api/compare/v0.1.4...v0.1.5)

### 🩹 Fixes

- Resolve target @Joined fields through relation lookups ([#15](https://github.com/AntelopeJS/interface-data-api/pull/15))

### ❤️ Contributors

- Fabrice Cst <fabrice@altab.be>

## v0.1.4

[compare changes](https://github.com/AntelopeJS/interface-data-api/compare/v0.1.3...v0.1.4)

## v0.1.3

[compare changes](https://github.com/AntelopeJS/interface-data-api/compare/v0.1.2...v0.1.3)

### 🚀 Enhancements

- Add Computed field decorator for in-database computed values ([#12](https://github.com/AntelopeJS/interface-data-api/pull/12))

### 🩹 Fixes

- **types:** Cast ValueProxy arguments to satisfy Table signatures ([2bc5f09](https://github.com/AntelopeJS/interface-data-api/commit/2bc5f09))

### ❤️ Contributors

- Antony Rizzitelli <upd4ting@gmail.com>

## v0.1.2

[compare changes](https://github.com/AntelopeJS/interface-data-api/compare/v0.1.1...v0.1.2)

### 🚀 Enhancements

- Declare interface as standalone ([06e7392](https://github.com/AntelopeJS/interface-data-api/commit/06e7392))

### 🩹 Fixes

- **components:** Guard null foreign values in Validation.Unlock ([#11](https://github.com/AntelopeJS/interface-data-api/pull/11))

### 📖 Documentation

- Document @Joined decorator and @Foreign cross-schema schema param ([c41a51c](https://github.com/AntelopeJS/interface-data-api/commit/c41a51c))

### ❤️ Contributors

- Fabrice Cst <fabrice@altab.be>
- Thomasims <thomasims3@hotmail.fr>

## v0.1.1

[compare changes](https://github.com/AntelopeJS/interface-data-api/compare/v0.1.0...v0.1.1)

### 🚀 Enhancements

- Support cross-schema targets for Foreign and Joined decorators ([56fad2b](https://github.com/AntelopeJS/interface-data-api/commit/56fad2b))

### ❤️ Contributors

- Antony Rizzitelli <upd4ting@gmail.com>

## v0.1.0

[compare changes](https://github.com/AntelopeJS/interface-data-api/compare/v0.0.4...v0.1.0)

### 🚀 Enhancements

- Add Joined field decorator for native cross-table flattening ([#10](https://github.com/AntelopeJS/interface-data-api/pull/10))

### 🏡 Chore

- Bump @antelopejs/mongodb to 1.0.8 in test config ([128fd75](https://github.com/AntelopeJS/interface-data-api/commit/128fd75))
- Bump @antelopejs/interface-database{,-decorators} to ^0.1.1 ([9ef87c6](https://github.com/AntelopeJS/interface-data-api/commit/9ef87c6))

### 🎨 Styles

- **tests:** Sort RegisterSchema import alphabetically ([14a8be6](https://github.com/AntelopeJS/interface-data-api/commit/14a8be6))

### ❤️ Contributors

- Antony Rizzitelli <upd4ting@gmail.com>

## v0.0.4

[compare changes](https://github.com/AntelopeJS/interface-data-api/compare/v0.0.3...v0.0.4)

### 🏡 Chore

- Bump @antelopejs/interface-* deps and revert TS2742 workaround ([a14bb5e](https://github.com/AntelopeJS/interface-data-api/commit/a14bb5e))

### ❤️ Contributors

- Antony Rizzitelli <upd4ting@gmail.com>

## v0.0.3

[compare changes](https://github.com/AntelopeJS/interface-data-api/compare/v0.0.2...v0.0.3)

### 🩹 Fixes

- **types:** Annotate DefaultRoutes exports to avoid TS2742 ([5f6d4da](https://github.com/AntelopeJS/interface-data-api/commit/5f6d4da))

### 💅 Refactors

- Switch test modules from local to npm packages ([8c088b3](https://github.com/AntelopeJS/interface-data-api/commit/8c088b3))

### 📖 Documentation

- Rewrite documentation for production readiness ([9b6ae10](https://github.com/AntelopeJS/interface-data-api/commit/9b6ae10))

### 🏡 Chore

- Update dependencies ([e4ddefe](https://github.com/AntelopeJS/interface-data-api/commit/e4ddefe))
- Package maintenance ([#9](https://github.com/AntelopeJS/interface-data-api/pull/9))

### 🤖 CI

- Add test step to CI workflow ([8c1c6c4](https://github.com/AntelopeJS/interface-data-api/commit/8c1c6c4))

### ❤️ Contributors

- Antony Rizzitelli <upd4ting@gmail.com>

## v0.0.2

### 🚀 Enhancements

- Add data API interface implementation ([f203c57](https://github.com/AntelopeJS/interface-data-api/commit/f203c57))

### 📖 Documentation

- Clarify current version status ([5ded5b4](https://github.com/AntelopeJS/interface-data-api/commit/5ded5b4))
- Update license section in README.md ([16c984f](https://github.com/AntelopeJS/interface-data-api/commit/16c984f))
- Updates badge URL ([1b3e38c](https://github.com/AntelopeJS/interface-data-api/commit/1b3e38c))
- Improved shields ([#2](https://github.com/AntelopeJS/interface-data-api/pull/2))
- Rewrote documentation to make it smoother to read ([#3](https://github.com/AntelopeJS/interface-data-api/pull/3))
- Fix links accordingly to new documents ([#4](https://github.com/AntelopeJS/interface-data-api/pull/4))
- Fix broken link data-api@beta from README.md ([#5](https://github.com/AntelopeJS/interface-data-api/pull/5))
- Rewrote documentation ([#6](https://github.com/AntelopeJS/interface-data-api/pull/6))
- Update existing documentation + added ModifierKey ([#8](https://github.com/AntelopeJS/interface-data-api/pull/8))

### 🏡 Chore

- Import existing codebase ([b40b697](https://github.com/AntelopeJS/interface-data-api/commit/b40b697))
- Rename license file ([8fecfef](https://github.com/AntelopeJS/interface-data-api/commit/8fecfef))

### ❤️ Contributors

- Antony Rizzitelli <upd4ting@gmail.com>
- Glastis ([@Glastis](http://github.com/Glastis))
