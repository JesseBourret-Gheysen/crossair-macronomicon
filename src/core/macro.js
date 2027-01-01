// Macro <-> action file. The byte layouts are documented in ../../docs/mouse-format.md.
import { CHARS, MEDIA, keyById, keyByUsage } from "./keys.js";

export const MAX_FILE = 4000;
export const DEFAULT_GAP = 10;
const MAX_WAIT = 65535;
const WHILE_HELD = 0x61, ONCE_PER_PRESS = 0x31;
const REMAP = 0x076e, MACRO = 0x30ac, TEXT = 0x03ac;
const BLOCK = 8, HEADER = 16;

/** A problem with a macro, worded for the person using the app. */
export class MacroError extends Error {}
const fail = (message) => { throw new MacroError(message); };

/** @returns {{bytes: Uint8Array, option: number}} the action file and how the assignment list should run it */
export function encode(macro) {
  const file = encoders[macro?.kind]?.(macro) ?? fail("This macro has an unknown type.");
  if (file.bytes.length > MAX_FILE)
    fail(`This macro is too big: ${file.bytes.length} bytes, and one button holds at most ${MAX_FILE}.`);
  return file;
}

const encoders = {
  keys({ keys }) {
    const usages = keyUsages(keys);
    if (usages.length > 6) fail("Use at most 6 keys together.");
    return { bytes: Uint8Array.from([0x6e, 0x07, 1, 0, 0, 0, 0, 0, usages.length, ...usages]), option: WHILE_HELD };
  },
  media({ media }) {
    const key = MEDIA.find((m) => m.id === media) ?? fail("Choose a media key.");
    return { bytes: Uint8Array.from([0x6e, 0x07, 3, 0, 0, 0, 0, 0, key.usage, 0]), option: WHILE_HELD };
  },
  // An action another program put on the mouse. It is kept byte for byte so that it isn't lost.
  raw({ hex, option }) {
    if (!/^([0-9a-f]{2})+$/.test(hex ?? "") || !Number.isInteger(option) || option < 0 || option > 0xffff)
      fail("This unrecognised action is damaged.");
    return { bytes: Uint8Array.from(hex.match(/../g), (h) => parseInt(h, 16)), option };
  },
  text({ text, gap = 0 }) {
    if (!text) fail("The text is empty.");
    checkText(text);
    // The mouse's text file has only been proven with plain characters and no gap, so anything else becomes key presses.
    if (gap > 0 || /[\n\t]/.test(text)) return macroFile(typing(text, checkMs(gap)));
    const bytes = new Uint8Array(HEADER + text.length);
    const view = new DataView(bytes.buffer);
    view.setUint16(0, TEXT, true);
    view.setUint16(6, text.length, true);
    bytes.set(new TextEncoder().encode(text), HEADER);
    return { bytes, option: ONCE_PER_PRESS };
  },
  sequence({ steps, gap = DEFAULT_GAP }) {
    if (!steps?.length) fail("Add at least one step.");
    checkMs(gap);
    const held = [], events = [];
    const press = (usages) => usages.forEach((u) => {
      if (held.includes(u)) fail(`${keyByUsage.get(u).label} is already held at that step.`);
      held.push(u);
      events.push([1, u]);
    });
    const release = (usages) => usages.forEach((u) => {
      if (!held.includes(u)) fail(`${keyByUsage.get(u).label} isn't held at that step, so it can't be released.`);
      held.splice(held.indexOf(u), 1);
      events.push([2, u]);
    });
    for (const step of steps) {
      if (step.do === "wait") events.push(...wait(step.ms));
      else if (step.do === "down") press(keyUsages(step.keys));
      else if (step.do === "up") release(keyUsages(step.keys));
      else if (step.do === "tap") {
        const usages = keyUsages(step.keys);
        press(usages);
        events.push(...wait(step.hold ?? 0));
        release([...usages].reverse());
        events.push(...wait(gap));
      } else if (step.do === "text") {
        if (!step.text) fail("A text step is empty.");
        checkText(step.text);
        const typed = typing(step.text, gap);
        const clash = typed.find(([op, u]) => op === 1 && held.includes(u));
        if (clash) fail(`${keyByUsage.get(clash[1]).label} is already held at that step.`);
        events.push(...typed);
      } else fail("A step has an unknown type.");
    }
    if (!events.some(([op]) => op === 1)) fail("The sequence never presses a key.");
    release([...held].reverse());
    return macroFile(events);
  },
};

function keyUsages(keys) {
  if (!keys?.length) fail("Choose at least one key.");
  if (new Set(keys).size !== keys.length) fail("The same key is listed twice.");
  return keys.map((id) => keyById.get(id)?.usage ?? fail(`The mouse can't send the key "${id}".`));
}

function checkText(text) {
  const odd = [...text].find((c) => !CHARS.has(c));
  if (odd) fail(`The mouse can't type "${odd}". Only characters on a US keyboard work.`);
}

function checkMs(ms) {
  if (!Number.isInteger(ms) || ms < 0 || ms > MAX_WAIT) fail(`Times must be whole numbers from 0 to ${MAX_WAIT} ms.`);
  return ms;
}

function wait(ms) {
  checkMs(ms);
  if (ms === 0) return [];
  return [ms < 256 ? [0x0c, ms] : [0x07, ms & 0xff, ms >> 8]];
}

/** Presses and releases that type a string. Shift stays down across neighbouring shifted characters. */
function typing(text, gap) {
  const shiftKey = keyById.get("shift").usage, events = [];
  let shifted = false;
  for (const char of text) {
    const { key, shift } = CHARS.get(char), usage = keyById.get(key).usage;
    if (shift !== shifted) events.push([shift ? 1 : 2, shiftKey]);
    shifted = shift;
    events.push([1, usage], [2, usage], ...wait(gap));
  }
  if (shifted) events.push([2, shiftKey]);
  return events;
}

/** Packs events into 8-byte blocks. An event never crosses a block edge. */
function macroFile(events) {
  const body = [];
  const pad = () => { while (body.length % BLOCK) body.push(0); };
  for (const event of events) {
    if (event.length > BLOCK - (body.length % BLOCK)) pad();
    body.push(...event);
  }
  pad();
  const bytes = new Uint8Array(HEADER + body.length);
  const view = new DataView(bytes.buffer);
  view.setUint16(0, MACRO, true);
  view.setUint16(2, body.length / BLOCK, true);
  bytes.set(body, HEADER);
  return { bytes, option: ONCE_PER_PRESS };
}

/** A button read from the mouse -> macro. Anything unfamiliar becomes a `raw` macro. */
export function fromButton({ bytes, option }) {
  const macro = decode(bytes);
  if (macro && encode(macro).option === option) return macro;
  return { kind: "raw", hex: Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join(""), option };
}

/** Action file -> macro, or null when the file is something this app doesn't write. */
export function decode(bytes) {
  try {
    const macro = decodeFile(Uint8Array.from(bytes));
    encode(macro);
    return macro;
  } catch {
    return null;
  }
}

function decodeFile(bytes) {
  const view = new DataView(bytes.buffer);
  const tag = view.getUint16(0, true);
  const ids = (usages) => [...usages].map((u) => keyByUsage.get(u).id);
  if (tag === REMAP && bytes[2] === 1 && bytes.length === 9 + bytes[8]) return { kind: "keys", keys: ids(bytes.subarray(9)) };
  if (tag === REMAP && bytes[2] === 3)
    return { kind: "media", media: MEDIA.find((m) => m.usage === view.getUint16(8, true)).id };
  if (tag === TEXT && view.getUint32(2, true) === 0 && bytes.length === HEADER + view.getUint16(6, true))
    return { kind: "text", text: new TextDecoder("utf-8", { fatal: true }).decode(bytes.subarray(HEADER)), gap: 0 };
  if (tag === MACRO && bytes.length === HEADER + BLOCK * view.getUint16(2, true)) {
    const events = readEvents(bytes, view);
    return typedText(events, bytes) ?? { kind: "sequence", gap: 0, steps: stepsFromEvents(events) };
  }
  return null;
}

/** The text macro that makes exactly these bytes, or null. */
function typedText(events, bytes) {
  const gap = events.find((e) => e.ms)?.ms;
  if (!gap) return null;
  let text = "", shift = false;
  for (const { op, key } of events) {
    if (key === "shift") shift = op === 1;
    else if (op === 1) text += [...CHARS].find(([, c]) => c.key === key && c.shift === shift)?.[0] ?? "";
  }
  const macro = { kind: "text", text, gap };
  try {
    const made = encode(macro).bytes;
    return made.length === bytes.length && made.every((b, i) => b === bytes[i]) ? macro : null;
  } catch {
    return null;
  }
}

function readEvents(bytes, view) {
  const events = [];
  for (let pos = HEADER; pos < bytes.length;) {
    const op = bytes[pos];
    if (op === 0) pos += 1;
    else if (op === 1 || op === 2) { events.push({ op, key: keyByUsage.get(bytes[pos + 1]).id }); pos += 2; }
    else if (op === 0x0c) { events.push({ op, ms: bytes[pos + 1] }); pos += 2; }
    else if (op === 0x07) { events.push({ op, ms: view.getUint16(pos + 1, true) }); pos += 3; }
    else throw new Error("unknown event");
  }
  return events;
}

/** Presses (op 1), releases (op 2) and waits ({op: 7, ms}) -> the shortest matching steps. */
export function stepsFromEvents(events) {
  const steps = [];
  for (let i = 0; i < events.length;) {
    const first = events[i];
    if (first.op === 2) { steps.push({ do: "up", keys: [first.key] }); i += 1; continue; }
    if (first.op !== 1) { steps.push({ do: "wait", ms: first.ms }); i += 1; continue; }
    // downs, an optional wait, then the same keys released in reverse = one tap
    let j = i;
    const keys = [];
    while (events[j]?.op === 1) keys.push(events[j++].key);
    const hold = events[j]?.ms ? events[j++].ms : 0;
    const ups = events.slice(j, j + keys.length);
    let n = 0; // how many of the most recent keys are released here
    while (n < keys.length && ups[n]?.op === 2 && ups[n].key === keys[keys.length - 1 - n]) n += 1;
    if (n === 0) { steps.push({ do: "down", keys }); i += keys.length; continue; }
    if (n < keys.length) steps.push({ do: "down", keys: keys.slice(0, -n) });
    steps.push({ do: "tap", keys: keys.slice(-n), hold });
    i = j + n;
  }
  return steps;
}

const label = (id) => keyById.get(id)?.label ?? id;

/** One line that says what a macro does. */
export function describe(macro) {
  if (macro.kind === "keys") return macro.keys.map(label).join(" + ") || "No keys yet";
  if (macro.kind === "media") return MEDIA.find((m) => m.id === macro.media)?.label ?? "No media key yet";
  if (macro.kind === "chart") return "Button chart";
  if (macro.kind === "raw") return "Unrecognised action, kept as it was";
  if (macro.kind === "text") return `Types \u201c${macro.text.replace(/\n/g, "\u21b5").replace(/\t/g, "\u21e5")}\u201d`;
  return macro.steps.map(describeStep).join(", ") || "No steps yet";
}

export function describeStep(step) {
  if (step.do === "wait") return `wait ${step.ms} ms`;
  if (step.do === "text") return `type \u201c${step.text}\u201d`;
  const keys = step.keys.map(label).join(" + ");
  if (step.do === "down") return `press ${keys}`;
  if (step.do === "up") return `release ${keys}`;
  return step.hold ? `${keys} for ${step.hold} ms` : keys;
}
