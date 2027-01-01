import test from "node:test";
import assert from "node:assert/strict";
import * as L from "../src/core/library.js";

const keys = (...k) => ({ name: k.join("+"), icon: 1, kind: "keys", keys: k });
const hex = (b) => Buffer.from(b).toString("hex");

test("the library holds 100 macros and refuses the 101st", () => {
  let lib = L.create();
  for (let i = 0; i < 100; i++) lib = L.saveMacro(lib, keys("a")).library;
  assert.equal(lib.macros.filter(Boolean).length, 100);
  assert.throws(() => L.saveMacro(lib, keys("b")), /100/);
});

test("a macro can be saved to a chosen slot, edited in place and moved", () => {
  let { library, id } = L.saveMacro(L.create(), keys("a"), 41);
  assert.equal(library.macros[41].id, id);
  ({ library } = L.saveMacro(library, { ...library.macros[41], name: "Renamed" }));
  assert.equal(library.macros[41].name, "Renamed");
  library = L.moveMacro(library, 41, 3);
  assert.equal(library.macros[3].id, id);
  assert.equal(library.macros[41], null);
});

test("a broken macro is not saved", () => {
  assert.throws(() => L.saveMacro(L.create(), { ...keys(), keys: [] }), /key/);
});

test("deleting a macro empties the buttons that used it", () => {
  let { library, id } = L.saveMacro(L.create(), keys("a"));
  const loadout = library.loadouts[0].id;
  library = L.assign(library, loadout, 7, id);
  assert.equal(library.loadouts[0].buttons[6], id);
  library = L.deleteMacro(library, id);
  assert.equal(library.loadouts[0].buttons[6], null);
});

test("the plan has the chosen macro, factory keys for empty buttons, and null for untouched profiles", () => {
  let { library, id } = L.saveMacro(L.create(), keys("ctrl", "c"));
  const loadout = library.loadouts[0].id;
  library = L.assign(library, loadout, 3, id);
  library = L.setProfile(library, 1, null);
  const plan = L.plan(library);
  assert.equal(hex(plan[0][2].bytes), "6e0701000000000002e006");
  assert.equal(hex(plan[0][0].bytes), "6e07010000000000011e"); // factory file of button 1
  assert.equal(hex(plan[0][11].bytes), "6e07010000000000012e"); // factory file of button 12
  assert.equal(plan[1], null);
  assert.equal(plan[2].length, 12);
});

test("deleting a loadout frees its profiles, and the last one can't be deleted", () => {
  let { library, id } = L.addLoadout(L.create(), "Game");
  library = L.setProfile(library, 2, id);
  library = L.deleteLoadout(library, id);
  assert.equal(library.profiles[2], null);
  assert.throws(() => L.deleteLoadout(library, library.loadouts[0].id), /at least one/);
});

test("a library survives saving and loading", () => {
  let { library, id } = L.saveMacro(L.create(), { name: "Hi", icon: 5, kind: "text", text: "hi", gap: 0 });
  library = L.assign(library, library.loadouts[0].id, 1, id);
  assert.deepEqual(L.parse(L.stringify(library)), library);
});

test("a damaged library file is refused", () => {
  const good = JSON.parse(L.stringify(L.create()));
  for (const text of ["", "[]", "{}", JSON.stringify({ ...good, macros: [{ id: "x", kind: "keys", keys: ["f13"] }] }),
    JSON.stringify({ ...good, loadouts: [] })])
    assert.throws(() => L.parse(text), /library/i);
});

test("importing a mouse reuses matching macros and leaves factory keys empty", () => {
  let { library, id } = L.saveMacro(L.create(), keys("ctrl", "c"));
  const profile = L.plan(L.create())[0].map((b) => ({ ...b }));
  profile[2] = { bytes: Buffer.from("6e0701000000000002e006", "hex"), option: 0x61 };
  profile[6] = { bytes: Buffer.from("ac030000000002000000000000000000" + "6869", "hex"), option: 0x31 };
  profile[8] = { bytes: Buffer.from("6e070400000000000600", "hex"), option: 0x61 };
  const result = L.importSnapshot(library, { profiles: [{ buttons: profile }, { buttons: profile }, { buttons: profile }] });
  assert.equal(result.added, 2);
  assert.equal(result.library.loadouts.length, 2); // three equal profiles make one loadout
  const loadout = result.library.loadouts[1];
  assert.equal(loadout.buttons[2], id);
  assert.equal(loadout.buttons[0], null);
  assert.deepEqual(result.library.profiles, [loadout.id, loadout.id, loadout.id]);
  const plan = L.plan(result.library);
  profile.forEach((b, i) => assert.equal(hex(plan[0][i].bytes), hex(b.bytes))); // writing it back changes nothing
  assert.equal(plan[0][8].option, 0x61);
});
