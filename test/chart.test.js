import test from "node:test";
import assert from "node:assert/strict";
import * as L from "../src/core/library.js";
import { decode, encode } from "../src/core/macro.js";
import { Mouse } from "../src/core/mouse.js";
import { SimulatedMouse } from "../src/core/simulated-mouse.js";

const put = (library, macro, button) => {
  const saved = L.saveMacro(library, { icon: 0, ...macro });
  return L.assign(saved.library, saved.library.loadouts[0].id, button, saved.id);
};
const small = () => {
  let l = put(L.create(), { name: "Copy", kind: "keys", keys: ["ctrl", "c"] }, 1);
  l = put(l, { name: "", kind: "text", text: "gg", gap: 0 }, 2);
  l = put(l, { name: "", kind: "keys", keys: ["ctrl", "v"] }, 5);
  return put(l, { name: "Help", kind: "chart" }, 10);
};
const typed = (library, profile = 0, button = 10) => decode(L.plan(library)[profile][button - 1].bytes);

test("the chart is a grid 4 wide and 3 tall: names first, then contents, then factory keys", () => {
  assert.equal(typed(small()).text, [
    "1 Copy     | 2 gg    | 3 key 3  | 4 key 4",
    "-----------+---------+----------+---------",
    "5 Ctrl + V | 6 key 6 | 7 key 7  | 8 key 8",
    "-----------+---------+----------+---------",
    "9 key 9    | 10 Help | 11 key - | 12 key =",
    ""].join("\n"));
});

test("the chart follows later changes to the loadout and to names", () => {
  const library = small(), copy = library.macros[0];
  const { library: renamed } = L.saveMacro(library, { ...copy, name: "Grab" });
  assert.match(typed(renamed).text, /^1 Grab /);
  assert.match(typed(L.assign(library, library.loadouts[0].id, 1, null)).text, /^1 key 1 /);
});

test("each loadout's chart describes that loadout", () => {
  let library = small();
  const chart = library.macros[3].id;
  const other = L.addLoadout(library, "Other");
  library = L.setProfile(L.assign(other.library, other.id, 10, chart), 1, other.id);
  assert.match(typed(library, 0).text, /^1 Copy/);
  assert.match(typed(library, 1).text, /^1 key 1/);
});

test("long, multi-line and untypeable labels are cut to something the mouse can type", () => {
  const text = typed(put(small(), { name: "", kind: "text", text: "line one\nline two is long", gap: 0 }, 3)).text;
  assert.match(text, /3 line one line\.\./);
  assert.match(typed(put(small(), { name: "Caf\u00e9 \u201chi\u201d", kind: "keys", keys: ["a"] }, 3)).text, /3 Caf\? "hi"/);
});

test("the biggest possible chart fits one button and survives being written", async () => {
  let library = L.create();
  for (let n = 1; n <= 11; n++) library = put(library, { name: "WjWjWjWjWjWjWjWjWj", kind: "keys", keys: ["a"] }, n);
  library = put(library, { name: "", kind: "chart" }, 12);
  const sim = new SimulatedMouse(), mouse = new Mouse(sim.connect, { sleep: async () => {} });
  await mouse.write(L.plan(library));
  const back = decode((await mouse.read()).profiles[0].buttons[11].bytes);
  assert.equal(back.text.trimEnd().split("\n").length, 5);
  assert.match(back.text, /12 Button chart/);
});

test("a mouse that already matches a loadout is recognised, chart included", () => {
  const library = small();
  const result = L.importSnapshot(library, { profiles: L.plan(library).map((buttons) => ({ buttons })) });
  assert.equal(result.added, 0);
  assert.deepEqual(result.library, library);
});

test("a macro without a name keeps no name, and charts survive saving and loading", () => {
  const library = small();
  assert.equal(library.macros[1].name, "");
  assert.deepEqual(L.parse(L.stringify(library)), library);
  assert.equal(L.title(library.macros[1]), "Types \u201cgg\u201d");
});

test("typed text with a gap reads back as text, not as dozens of steps", () => {
  const macro = { kind: "text", text: "Hello\tWorld!\n", gap: 10 };
  assert.deepEqual(decode(encode(macro).bytes), macro);
});
