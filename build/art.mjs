// The app's art, kept as one encrypted file so the repository holds no loose copies. The key is right here because the
// build needs it: this discourages lifting the art, it doesn't prevent it. See ../ATTRIBUTION.md.
//
//   node build/art.mjs <folder of .png files>     encrypt them into src/assets/art.bin
import { createCipheriv, createDecipheriv, createHash } from "node:crypto";
import { readFileSync, readdirSync, writeFileSync } from "node:fs";
import { basename, join } from "node:path";
import { fileURLToPath } from "node:url";

const FILE = fileURLToPath(new URL("../src/assets/art.bin", import.meta.url));
const sha = (data) => createHash("sha256").update(data).digest();
const KEY = sha("crossair-macronomicon art: please get it from the artists instead");

/** { "name.png": Buffer } -> encrypted bytes: 12 of nonce, 16 of check, then the data. Same images, same bytes. */
export function lock(images) {
  const plain = JSON.stringify(Object.fromEntries(Object.keys(images).sort().map((n) => [n, images[n].toString("base64")])));
  const nonce = sha(plain).subarray(0, 12), cipher = createCipheriv("aes-256-gcm", KEY, nonce);
  const data = Buffer.concat([cipher.update(plain, "utf8"), cipher.final()]);
  return Buffer.concat([nonce, cipher.getAuthTag(), data]);
}

export function unlock(bytes) {
  const decipher = createDecipheriv("aes-256-gcm", KEY, bytes.subarray(0, 12));
  decipher.setAuthTag(bytes.subarray(12, 28));
  const plain = Buffer.concat([decipher.update(bytes.subarray(28)), decipher.final()]).toString("utf8");
  return Object.fromEntries(Object.entries(JSON.parse(plain)).map(([n, text]) => [n, Buffer.from(text, "base64")]));
}

export const readArt = () => unlock(readFileSync(FILE));

/** Lets the source keep saying ../assets/name.png while the image comes out of art.bin. */
export const artPlugin = {
  name: "art",
  setup(build) {
    const art = readArt();
    build.onResolve({ filter: /\/assets\/[^/]+\.png$/ }, ({ path }) => ({ path: basename(path), namespace: "art" }));
    build.onLoad({ filter: /.*/, namespace: "art" }, ({ path }) =>
      art[path] ? { contents: art[path], loader: "dataurl" } : { errors: [{ text: `${path} is not in art.bin` }] });
  },
};

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const folder = process.argv[2];
  const names = readdirSync(folder).filter((n) => n.endsWith(".png"));
  writeFileSync(FILE, lock(Object.fromEntries(names.map((n) => [n, readFileSync(join(folder, n))]))));
  console.log(`${names.length} images -> src/assets/art.bin`);
}
