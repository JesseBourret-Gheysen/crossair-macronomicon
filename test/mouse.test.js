import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { Mouse } from "../src/core/mouse.js";
import { SimulatedMouse } from "../src/core/simulated-mouse.js";
import * as L from "../src/core/library.js";

const programmed = JSON.parse(readFileSync(new URL("./fixtures/programmed-mouse.json", import.meta.url)));
const hex = (b) => Buffer.from(b).toString("hex");
const dump = (sim) => Object.fromEntries([...sim.files].map(([k, v]) => [k.toString(16).toUpperCase().padStart(4, "0"), hex(v)]));
const mouseOn = (sim) => new Mouse(sim.connect, { sleep: async () => {} });
const withMacro = (macro, button = 7) => {
  const { library, id } = L.saveMacro(L.create(), { name: "m", icon: 0, ...macro });
  return L.assign(library, library.loadouts[0].id, button, id);
};
const TEXT = { kind: "text", text: "aB!", gap: 0 };

test("reading the programmed mouse shows its 12 buttons in all 3 profiles, and its storage", async () => {
  const sim = new SimulatedMouse({ files: programmed });
  const snapshot = await mouseOn(sim).read();
  assert.equal(snapshot.firmware, "1.2.21");
  assert.equal(snapshot.storage.total, 65536);
  assert.equal(snapshot.storage.free, sim.free);
  assert.equal(snapshot.profiles.length, 3);
  assert.equal(hex(snapshot.profiles[1].buttons[2].bytes), "6e0701000000000002e006");
  assert.equal(snapshot.profiles[2].buttons[6].option, 0x31);
  assert.equal(sim.writes, 0);
});

test("writing changes only the button's action file and its assignment entry, then reloads", async () => {
  const sim = new SimulatedMouse();
  const before = dump(sim);
  await mouseOn(sim).write(L.plan(withMacro(TEXT)));
  const after = dump(sim);
  const changed = Object.keys(before).filter((k) => before[k] !== after[k]).sort();
  assert.deepEqual(changed, ["6D64", "6D6D", "6D77", "6D80", "6D8A", "6D93"]);
  // The layout the working scripts left on the real mouse for button 7, with a shorter text.
  for (const k of changed) assert.equal(after[k], programmed[k], k);
  assert.equal(sim.reloads, 1);
  assert.equal(sim.mode, 1);
});

test("writing back what was imported touches nothing", async () => {
  const sim = new SimulatedMouse({ files: programmed });
  const mouse = mouseOn(sim);
  const { library } = L.importSnapshot(L.create(), await mouse.read());
  const result = await mouse.write(L.plan(library));
  assert.equal(result.changed, 0);
  assert.equal(sim.writes, 0);
  assert.equal(sim.reloads, 0);
});

test("a profile set to null is left alone", async () => {
  const sim = new SimulatedMouse();
  const before = dump(sim);
  await mouseOn(sim).write(L.plan(L.setProfile(withMacro(TEXT), 1, null)));
  assert.equal(dump(sim)["6D80"], before["6D80"]);
  assert.notEqual(dump(sim)["6D6D"], before["6D6D"]);
});

test("a file near the 4000-byte limit is written in hunks and reads back", async () => {
  const sim = new SimulatedMouse();
  const text = "The quick brown fox. ".repeat(180);
  await mouseOn(sim).write(L.plan(withMacro({ kind: "text", text, gap: 0 })));
  assert.equal(Buffer.from(sim.files.get(0x6d6d).subarray(16)).toString(), text);
});

test("if any write fails, the mouse is put back exactly as it was", async () => {
  for (let n = 1; n <= 6; n++) {
    const sim = new SimulatedMouse({ failWrite: n });
    const before = dump(sim);
    await assert.rejects(mouseOn(sim).write(L.plan(withMacro(TEXT))), /put back/);
    assert.deepEqual(dump(sim), before, `failure at write ${n}`);
  }
});

test("macros that don't fit are refused before anything is written", async () => {
  const sim = new SimulatedMouse({ total: 12000 });
  const plan = L.plan(withMacro({ kind: "text", text: "x".repeat(3000), gap: 0 }));
  await assert.rejects(mouseOn(sim).write(plan), /doesn't fit/);
  assert.equal(sim.writes, 0);
});

test("the old files are handed over before the first write, and restoring them undoes it", async () => {
  const sim = new SimulatedMouse({ files: programmed });
  const before = dump(sim);
  const mouse = mouseOn(sim);
  let backup;
  await mouse.write(L.plan(L.create()), { onBackup: async (files) => { assert.equal(sim.writes, 0); backup = files; } });
  assert.notDeepEqual(dump(sim), before);
  await mouse.restore(JSON.parse(JSON.stringify(backup)));
  assert.deepEqual(dump(sim), before);
});

test("no backup, no write", async () => {
  const sim = new SimulatedMouse();
  const onBackup = async () => { throw new Error("disk full"); };
  await assert.rejects(mouseOn(sim).write(L.plan(withMacro(TEXT)), { onBackup }), /disk full/);
  assert.equal(sim.writes, 0);
});

test("the mouse dropping off USB during the reload is survived", async () => {
  const sim = new SimulatedMouse({ dropOnReload: true });
  await mouseOn(sim).write(L.plan(withMacro(TEXT)));
  assert.equal(dump(sim)["6D6D"], programmed["6D6D"]);
});

test("a mouse under another program's control is refused", async () => {
  const sim = new SimulatedMouse();
  sim.mode = 2;
  await assert.rejects(mouseOn(sim).read(), /another program/);
});

test("a firmware without storage numbers still works", async () => {
  const snapshot = await mouseOn(new SimulatedMouse({ storage: false })).read();
  assert.equal(snapshot.storage, null);
});

test("restore refuses anything that isn't a side-button file", async () => {
  const sim = new SimulatedMouse();
  await assert.rejects(mouseOn(sim).restore({ "0007": "00" }), /backup/);
  assert.equal(sim.writes, 0);
});
