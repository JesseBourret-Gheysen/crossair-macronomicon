// The library: 100 macro slots, the loadouts that use them, and which loadout goes in which onboard profile.
// Every change returns a new library, so the caller can keep the old one for undo.
import { FACTORY_KEYS } from "./keys.js";
import { chartFor } from "./chart.js";
import { describe, encode, fromButton } from "./macro.js";
import { STARTERS } from "./starters.js";

export const SLOTS = 100, BUTTONS = 12, PROFILES = 3;
const MAX_LOADOUTS = 50;
const fields = { keys: ["keys"], text: ["text", "gap"], sequence: ["steps", "gap"], media: ["media"], raw: ["hex", "option"], chart: [] };
const newId = () => globalThis.crypto.randomUUID();
const name = (text, fallback) => String(text ?? "").trim().slice(0, 40) || fallback;

export function create() {
  const loadout = { id: newId(), name: "First loadout", buttons: Array(BUTTONS).fill(null) };
  return { version: 1, macros: Array(SLOTS).fill(null), loadouts: [loadout], profiles: Array(PROFILES).fill(loadout.id) };
}

/** Adds a macro, or replaces the one with the same id. Throws MacroError if the mouse couldn't store it. */
export function saveMacro(library, macro, slot) {
  validate(macro);
  const macros = [...library.macros];
  let at = macro.id ? macros.findIndex((m) => m?.id === macro.id) : -1;
  if (at < 0) at = slot !== undefined && !macros[slot] ? slot : macros.indexOf(null);
  if (at < 0) throw new Error(`The library is full. It holds ${SLOTS} macros, so delete one first.`);
  const id = macro.id ?? newId();
  macros[at] = clean({ ...macro, id });
  return { library: { ...library, macros }, id };
}

// A chart has no bytes of its own: plan() makes them from the loadout it is in.
const validate = (macro) => { if (macro.kind !== "chart") encode(macro); };

/** What to call a macro on screen: its name, or what it does if it has none. */
export const title = (macro) => macro.name || describe(macro);

function clean(macro) {
  const kept = Object.fromEntries(fields[macro.kind].filter((f) => macro[f] !== undefined).map((f) => [f, macro[f]]));
  const icon = Number.isInteger(macro.icon) && macro.icon >= 0 ? macro.icon : 0;
  return { id: macro.id, name: name(macro.name, ""), icon, kind: macro.kind, ...kept };
}

export function moveMacro(library, from, to) {
  const macros = [...library.macros];
  [macros[from], macros[to]] = [macros[to], macros[from]];
  return { ...library, macros };
}

export function deleteMacro(library, id) {
  return {
    ...library,
    macros: library.macros.map((m) => (m?.id === id ? null : m)),
    loadouts: library.loadouts.map((l) => ({ ...l, buttons: l.buttons.map((b) => (b === id ? null : b)) })),
  };
}

export const macroById = (library, id) => library.macros.find((m) => m && m.id === id) ?? null;

export function addLoadout(library, title, buttons = Array(BUTTONS).fill(null)) {
  if (library.loadouts.length >= MAX_LOADOUTS) throw new Error(`There is room for ${MAX_LOADOUTS} loadouts. Delete one first.`);
  const loadout = { id: newId(), name: name(title, "New loadout"), buttons: [...buttons] };
  return { library: { ...library, loadouts: [...library.loadouts, loadout] }, id: loadout.id };
}

const changeLoadout = (library, id, change) => ({
  ...library, loadouts: library.loadouts.map((l) => (l.id === id ? { ...l, ...change(l) } : l)),
});

export const renameLoadout = (library, id, title) => changeLoadout(library, id, (l) => ({ name: name(title, l.name) }));

/** Puts a macro on side button 1-12. A null macro means the factory key. */
export const assign = (library, loadoutId, button, macroId) =>
  changeLoadout(library, loadoutId, (l) => ({ buttons: l.buttons.map((b, i) => (i === button - 1 ? macroId : b)) }));

export function deleteLoadout(library, id) {
  if (library.loadouts.length === 1) throw new Error("Keep at least one loadout.");
  return {
    ...library,
    loadouts: library.loadouts.filter((l) => l.id !== id),
    profiles: library.profiles.map((p) => (p === id ? null : p)),
  };
}

/** Chooses the loadout for onboard profile 0-2. Null leaves that profile as it is on the mouse. */
export const setProfile = (library, profile, loadoutId) =>
  ({ ...library, profiles: library.profiles.map((p, i) => (i === profile ? loadoutId : p)) });

const factory = (button) => encode({ kind: "keys", keys: [FACTORY_KEYS[button]] });

const buttonsOf = (library, loadout) => loadout.buttons.map((id) => (id ? macroById(library, id) : null));

/** The chart text for a loadout, as a text macro. */
export const loadoutChart = (library, loadout) => chartFor(buttonsOf(library, loadout), FACTORY_KEYS);

const filesOf = (library, loadout) => buttonsOf(library, loadout).map((macro, i) =>
  (macro ? encode(macro.kind === "chart" ? loadoutChart(library, loadout) : macro) : factory(i)));

/** What the mouse should hold: per onboard profile 12 {bytes, option}, or null to leave it alone. */
export function plan(library) {
  return library.profiles.map((id) => {
    const loadout = library.loadouts.find((l) => l.id === id);
    return loadout ? filesOf(library, loadout) : null;
  });
}

const same = (a, b) => a.option === b.option && a.bytes.length === b.bytes.length && a.bytes.every((x, i) => x === b.bytes[i]);
export const sameButton = same;

/** Turns what is on the mouse into macros and loadouts. Loadouts and macros already in the library are reused. */
export function importSnapshot(library, snapshot) {
  const known = library.macros.filter((m) => m && m.kind !== "chart").map((m) => ({ id: m.id, file: encode(m) }));
  const seen = library.loadouts.map((l) => ({ id: l.id, buttons: filesOf(library, l) }));
  let made = 0;
  let added = 0, result = library;
  const profiles = snapshot.profiles.map(({ buttons }) => {
    const twin = seen.find((s) => s.buttons.every((b, i) => same(b, buttons[i])));
    if (twin) return twin.id;
    const ids = buttons.map((button, i) => {
      if (same(button, factory(i))) return null;
      const match = known.find((k) => same(k.file, button));
      if (match) return match.id;
      const macro = fromButton(button);
      const saved = saveMacro(result, { ...macro, icon: ICONS[macro.kind] });
      result = saved.library;
      added += 1;
      known.push({ id: saved.id, file: button });
      return saved.id;
    });
    made += 1;
    const loadout = addLoadout(result, made > 1 ? `From mouse ${made}` : "From mouse", ids);
    result = loadout.library;
    seen.push({ buttons, id: loadout.id });
    return loadout.id;
  });
  return { library: { ...result, profiles }, added };
}

/** The ready-made macros this library has no equal of, whatever the equal one is called. */
export function missingStarters(library) {
  const have = library.macros.filter((m) => m && m.kind !== "chart").map(encode);
  return STARTERS.filter((starter) => { const file = encode(starter); return !have.some((h) => same(h, file)); });
}

/** Adds the missing ready-made macros, as many as there is room for. */
export function addStarters(library) {
  const room = library.macros.filter((m) => !m).length, wanted = missingStarters(library).slice(0, room);
  return { library: wanted.reduce((l, starter) => saveMacro(l, starter).library, library), added: wanted.length };
}

// Default pictures. The numbers are listed in pictures.json.
export const ICONS = { keys: 178, text: 304, sequence: 1, media: 944, raw: 12, chart: 102 };

export const stringify = (library) => JSON.stringify(library, null, 1);

/** Reads a saved or imported library file, and refuses one that is damaged. */
export function parse(text) {
  try {
    const data = JSON.parse(text);
    if (data.version !== 1 || data.macros.length > SLOTS || !data.loadouts.length || data.loadouts.length > MAX_LOADOUTS) throw new Error("wrong shape");
    const macros = Array.from({ length: SLOTS }, (_, i) => {
      const macro = data.macros[i];
      if (!macro) return null;
      if (typeof macro.id !== "string") throw new Error("macro without id");
      validate(macro);
      return clean(macro);
    });
    const ids = macros.filter(Boolean).map((m) => m.id);
    if (new Set(ids).size !== ids.length) throw new Error("duplicate macro id");
    const loadouts = data.loadouts.map((l) => {
      if (typeof l.id !== "string" || l.buttons.length !== BUTTONS) throw new Error("bad loadout");
      return { id: l.id, name: name(l.name, "Loadout"), buttons: l.buttons.map((b) => (ids.includes(b) ? b : null)) };
    });
    const profiles = Array.from({ length: PROFILES }, (_, i) => (loadouts.some((l) => l.id === data.profiles[i]) ? data.profiles[i] : null));
    return { version: 1, macros, loadouts, profiles };
  } catch (error) {
    throw new Error(`This isn't a usable Crossair Macronomicon library (${error.message}).`);
  }
}
