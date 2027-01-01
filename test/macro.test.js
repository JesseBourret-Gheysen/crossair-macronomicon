import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { encode, decode, describe } from "../src/core/macro.js";

// Files that typed the right thing on the real mouse on 2026-12-30 (scimitar_experiments.py).
const proven = JSON.parse(readFileSync(new URL("./fixtures/device-proven-files.json", import.meta.url)));
const onMouse = JSON.parse(readFileSync(new URL("./fixtures/programmed-mouse.json", import.meta.url)));
const hex = (b) => Buffer.from(b).toString("hex");

test("keys held together match the file that worked for Ctrl+C and Win+Shift+S", () => {
  assert.equal(hex(encode({ kind: "keys", keys: ["ctrl", "c"] }).bytes), onMouse["6D69"]);
  assert.equal(hex(encode({ kind: "keys", keys: ["win", "shift", "s"] }).bytes), onMouse["6D70"]);
  assert.equal(encode({ kind: "keys", keys: ["ctrl", "c"] }).option, 0x61);
});

test("text matches the file that typed it on the mouse", () => {
  const { bytes, option } = encode({ kind: "text", text: "aB!", gap: 0 });
  assert.equal(hex(bytes), proven["4"].hex);
  assert.equal(option, 0x31);
});

test("text with a gap uses a macro file with a wait after each character", () => {
  // a, wait 10, press Shift | B, wait 10, press 1 | release 1, wait 10, release Shift
  assert.equal(hex(encode({ kind: "text", text: "aB!", gap: 10 }).bytes),
    "ac300300" + "00".repeat(12) + "010402040c0a01e1" + "010502050c0a011e" + "021e0c0a02e10000");
});

test("a sequence with Shift and a wait matches the files that worked", () => {
  assert.equal(hex(encode({ kind: "sequence", gap: 0, steps: [{ do: "text", text: "aB!" }] }).bytes), proven["2"].hex);
  const steps = [{ do: "tap", keys: ["a"] }, { do: "wait", ms: 500 }, { do: "tap", keys: ["b"] }];
  assert.equal(hex(encode({ kind: "sequence", gap: 0, steps }).bytes), proven["3"].hex);
});

test("a multi-key tap presses in order, holds, and releases in reverse", () => {
  const { bytes } = encode({ kind: "sequence", gap: 0, steps: [{ do: "tap", keys: ["ctrl", "c"], hold: 50 }] });
  // 01 e0 press Ctrl, 01 06 press C, 0c 32 wait 50, 02 06 release C | 02 e0 release Ctrl
  assert.equal(hex(bytes), "ac300200" + "00".repeat(12) + "01e001060c320206" + "02e0000000000000");
});

test("a key left down at the end of a sequence is released", () => {
  const { bytes } = encode({ kind: "sequence", gap: 0, steps: [{ do: "down", keys: ["shift"] }, { do: "tap", keys: ["a"] }] });
  assert.equal(hex(bytes).slice(32), "01e10104020402e1");
});

test("every file on the programmed mouse decodes and encodes back to the same bytes", () => {
  const files = [...Object.entries(onMouse).filter(([, h]) => h.startsWith("6e0701") || h.startsWith("ac03")).map(([, h]) => h),
    ...["1", "2", "3", "4"].map((k) => proven[k].hex)];
  for (const h of files) assert.equal(hex(encode(decode(Buffer.from(h, "hex"))).bytes), h);
});

test("damaged or unknown files decode to null instead of throwing", () => {
  for (const h of ["", "6e07", "6e070400000000000600", "ac300500", "ac03000000001c00", "6e070100000000000500", "ac30010000000000000000000000000055aa000000000000"])
    assert.equal(decode(Buffer.from(h, "hex")), null, h);
});

test("invalid macros are refused with a readable reason", () => {
  const bad = [
    [{ kind: "keys", keys: [] }, /at least one key/],
    [{ kind: "keys", keys: ["a", "a"] }, /twice/],
    [{ kind: "keys", keys: [..."abcdefg"] }, /at most 6/],
    [{ kind: "keys", keys: ["f13"] }, /can't send/],
    [{ kind: "text", text: "" }, /empty/],
    [{ kind: "text", text: "café" }, /é/],
    [{ kind: "text", text: "a".repeat(4000) }, /too big/],
    [{ kind: "sequence", steps: [] }, /at least one step/],
    [{ kind: "sequence", steps: [{ do: "wait", ms: 500 }] }, /press/],
    [{ kind: "sequence", steps: [{ do: "wait", ms: 70000 }, { do: "tap", keys: ["a"] }] }, /65535/],
    [{ kind: "sequence", steps: [{ do: "up", keys: ["a"] }] }, /isn't held/],
    [{ kind: "sequence", steps: [{ do: "down", keys: ["a"] }, { do: "tap", keys: ["a"] }] }, /already held/],
    [{ kind: "media", media: "eject" }, /media key/],
  ];
  for (const [m, why] of bad) assert.throws(() => encode(m), why);
});

test("summaries are short and readable", () => {
  assert.equal(describe({ kind: "keys", keys: ["ctrl", "c"] }), "Ctrl + C");
  assert.equal(describe({ kind: "text", text: "hi\nyou" }), "Types \u201chi\u21b5you\u201d");
});
