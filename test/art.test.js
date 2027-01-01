import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { lock, readArt, unlock } from "../build/art.mjs";
import { ICONS } from "../src/core/library.js";
import PICTURES from "../src/core/pictures.json" with { type: "json" };

const root = new URL("../", import.meta.url);
const read = (p) => readFileSync(new URL(p, root), "utf8");

test("locked art comes back unchanged, and a damaged file is refused", () => {
  const locked = lock({ "a.png": Buffer.from([1, 2, 3]) });
  assert.deepEqual(unlock(locked), { "a.png": Buffer.from([1, 2, 3]) });
  locked[locked.length - 1] ^= 1;
  assert.throws(() => unlock(locked));
});

test("the art file holds exactly the images the app uses, and no loose copies sit beside it", () => {
  const source = readdirSync(new URL("src/ui/", root)).map((n) => read(`src/ui/${n}`)).join("\n");
  const used = new Set([...source.matchAll(/\.\.\/assets\/([\w-]+\.png)/g)].map((m) => m[1]));
  assert.deepEqual(Object.keys(readArt()).sort(), [...used].sort());
  assert.deepEqual(readdirSync(new URL("src/assets/", root)), ["art.bin"]);
});

test("the icon sheet holds only the listed pictures, including every default", () => {
  const sheet = readArt()["icons.png"];
  assert.deepEqual([sheet.readUInt32BE(16), sheet.readUInt32BE(20)], [256, 128]); // 16 x 8 icons of 16 px
  assert.equal(new Set(PICTURES).size, 128);
  for (const [kind, picture] of Object.entries(ICONS)) assert.ok(PICTURES.includes(picture), kind);
});
