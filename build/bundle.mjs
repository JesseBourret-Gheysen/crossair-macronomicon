// Builds everything into one file: dist/crossair-macronomicon.html. The desktop apps load the same file.
import { build } from "esbuild";
import { artPlugin } from "./art.mjs";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";

const at = (p) => new URL(`../${p}`, import.meta.url).pathname.replace(/^\/([A-Z]:)/, "$1");
const run = async (entry) => {
  const { outputFiles } = await build({
    entryPoints: [at(entry)], bundle: true, write: false, minify: false, format: "iife", target: "chrome120",
    plugins: [artPlugin], loader: { ".woff2": "dataurl" }, charset: "utf8",
  });
  return outputFiles[0].text;
};
const js = (await run("src/ui/app.js")).replaceAll("</script", "<\\/script");
const css = await run("src/ui/style.css");
const html = readFileSync(at("src/ui/index.html"), "utf8").replace("/*CSS*/", () => css).replace("/*JS*/", () => js);
mkdirSync(at("dist"), { recursive: true });
writeFileSync(at("dist/crossair-macronomicon.html"), html);
console.log(`dist/crossair-macronomicon.html ${(html.length / 1024).toFixed(0)} KB`);
