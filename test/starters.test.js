import test from "node:test";
import assert from "node:assert/strict";
import * as L from "../src/core/library.js";
import { MEDIA } from "../src/core/keys.js";
import { STARTERS } from "../src/core/starters.js";
import PICTURES from "../src/core/pictures.json" with { type: "json" };

test("a library gets every ready-made macro once, and a second time adds none", () => {
  const { library, added } = L.addStarters(L.create());
  assert.equal(added, STARTERS.length);
  assert.equal(L.addStarters(library).added, 0);
  assert.deepEqual(L.parse(L.stringify(library)), library);
});

test("an equal macro the user already named is kept and not doubled", () => {
  const { library } = L.saveMacro(L.create(), { name: "My copy", icon: 1, kind: "keys", keys: ["ctrl", "c"] });
  const result = L.addStarters(library).library.macros.filter((m) => m?.keys?.join() === "ctrl,c");
  assert.deepEqual(result.map((m) => m.name), ["My copy"]);
});

test("a nearly full library takes only what fits", () => {
  let library = L.create();
  for (let i = 0; i < 98; i++) ({ library } = L.saveMacro(library, { name: "", icon: 1, kind: "keys", keys: ["f1"] }));
  assert.equal(L.addStarters(library).added, 2);
});

test("the ready-made macros cover every media key, hold no typed text, and have a picture that exists", () => {
  assert.deepEqual(STARTERS.filter((s) => s.kind === "media").map((s) => s.media).sort(), MEDIA.map((m) => m.id).sort());
  for (const s of STARTERS) {
    assert.ok(["keys", "media"].includes(s.kind), s.name);
    assert.ok(PICTURES.includes(s.icon), s.name);
  }
});
