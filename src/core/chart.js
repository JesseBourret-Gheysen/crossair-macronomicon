// The button chart: text that shows what is on the 12 side buttons, 4 wide and 3 tall.
import { CHARS } from "./keys.js";
import { DEFAULT_GAP, MAX_FILE, MacroError, describe, encode } from "./macro.js";

const COLUMNS = 4, WIDEST = 16, NARROWEST = 4;

/** What one macro is called in the chart: its name, or what it does. Only characters the mouse can type. */
function label(macro, factoryKey) {
  if (!macro) return `key ${factoryKey}`;
  const text = macro.name || (macro.kind === "text" ? macro.text : describe(macro));
  const plain = text.replace(/[\u201c\u201d]/g, '"').replace(/[\u2018\u2019]/g, "'").replace(/\s+/g, " ").trim();
  return [...plain].map((c) => (CHARS.has(c) ? c : "?")).join("");
}

function draw(labels, width) {
  const cells = labels.map((text, i) => `${i + 1} ${text.length > width ? `${text.slice(0, width - 2).trimEnd()}..` : text}`);
  const widths = Array.from({ length: COLUMNS }, (_, c) => Math.max(...cells.filter((_, i) => i % COLUMNS === c).map((t) => t.length)));
  const rows = [];
  for (let i = 0; i < cells.length; i += COLUMNS)
    rows.push(cells.slice(i, i + COLUMNS).map((t, c) => t.padEnd(widths[c])).join(" | ").trimEnd());
  // Every line ends in Enter, so the cursor is on a fresh line afterwards.
  return `${rows.join(`\n${widths.map((w) => "-".repeat(w)).join("-+-")}\n`)}\n`;
}

/** @param macros the 12 macros of a loadout, null where the factory key is used
 *  @returns a text macro, with labels as wide as one button file allows */
export function chartFor(macros, factoryKeys) {
  const labels = macros.map((macro, i) => label(macro, factoryKeys[i]));
  for (let width = WIDEST; width >= NARROWEST; width--) {
    const macro = { kind: "text", text: draw(labels, width), gap: DEFAULT_GAP };
    try {
      encode(macro);
      return macro;
    } catch (error) {
      if (!(error instanceof MacroError)) throw error;
    }
  }
  throw new MacroError(`The button chart doesn't fit in ${MAX_FILE} bytes.`);
}
