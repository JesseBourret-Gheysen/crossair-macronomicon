import gemOn from "../assets/gem-on.png";
import gemOff from "../assets/gem-off.png";
import * as L from "../core/library.js";
import { FACTORY_KEYS } from "../core/keys.js";
import { describe, encode, fromButton } from "../core/macro.js";
import { Mouse } from "../core/mouse.js";
import { SimulatedMouse } from "../core/simulated-mouse.js";
import { barReady, drawBar } from "./bar.js";
import { ask, askText, button, h, icon, openDialog, tell } from "./dom.js";
import { editMacro } from "./editor.js";
import { findMouse, hidSupported, isScimitar, openMouse, requestMouse } from "./hid-transport.js";
import { storage } from "./storage.js";

const realMouse = new Mouse(openMouse);
const state = {
  library: L.create(), loadoutId: null, selected: null,
  link: "none", // none, waking, busy, ready, blocked
  practice: null, snapshot: null, message: "", folder: null, platform: "",
};
const mouse = () => state.practice?.mouse ?? realMouse;
const loadout = () => state.library.loadouts.find((l) => l.id === state.loadoutId) ?? state.library.loadouts[0];
const $ = (id) => document.getElementById(id);

// ---------------------------------------------------------------- library changes
let saving = Promise.resolve();
function setLibrary(library) {
  state.library = library;
  const text = L.stringify(library);
  saving = saving.then(() => storage.save(text)).catch((e) => tell("Not saved", `Your last change couldn't be saved: ${e.message}`));
  render();
}

async function guarded(job) {
  try { return await job(); } catch (error) { await tell("That didn't work", error.message); return undefined; }
}

const editAt = (macro, slot) => guarded(async () => {
  if (macro?.kind === "raw") return tell("Can't edit this one", "Another program made this action and this app doesn't understand it. You can still put it on a button.");
  const edited = await editMacro(macro, () => L.loadoutChart(state.library, loadout()).text);
  if (!edited) return;
  const { library, id } = L.saveMacro(state.library, edited, slot);
  state.selected = id;
  setLibrary(library);
});

const addCommon = () => guarded(async () => {
  const { library, added } = L.addStarters(state.library);
  setLibrary(library);
  await tell("Common macros added", `${added} ready-made ${added === 1 ? "macro is" : "macros are"} in the library. Ones you already had were skipped.`);
});

async function removeMacro(macro) {
  const uses = state.library.loadouts.filter((l) => l.buttons.includes(macro.id)).map((l) => l.name);
  const lines = [`Delete ${L.title(macro)} from the library?`, uses.length && `It is used in: ${uses.join(", ")}. Those buttons go back to their factory key in the loadout.`].filter(Boolean);
  if (await ask("Delete macro", lines, "Delete", { kind: "red" })) {
    state.selected = null;
    setLibrary(L.deleteMacro(state.library, macro.id));
  }
}

// ---------------------------------------------------------------- mouse
async function readMouse({ quiet = false } = {}) {
  if (state.link === "busy") return;
  state.link = "busy";
  render();
  try {
    if (!state.practice && await storage.icueRunning()) throw new Error("iCUE is running. Close it first, because both programs can't use the mouse at once.");
    state.snapshot = await mouse().read();
    state.link = "ready";
  } catch (error) {
    state.snapshot = null;
    state.link = error.code === "blocked" ? "blocked" : "none";
    state.message = error.message;
    render();
    if (!quiet) await (error.code === "blocked" && /linux/i.test(navigator.userAgent) ? linuxHelp() : tell("Can't read the mouse", error.message));
    return;
  }
  render();
  await offerImport();
}

const isFactory = (snapshot) => {
  const factory = L.plan(L.create())[0];
  return snapshot.profiles.every((p) => p.buttons.every((b, i) => L.sameButton(b, factory[i])));
};

/** On first use, saves what is already on the mouse from being overwritten by an empty loadout. */
async function offerImport() {
  if (state.practice || state.library.loadouts.some((l) => l.buttons.some(Boolean)) || isFactory(state.snapshot)) return;
  if (await ask("Your mouse already has macros", ["Copy the macros on your mouse into the library? They become a loadout called \u201cFrom mouse\u201d."], "Copy them", { no: "Not now" })) await importMouse();
}

const importMouse = () => guarded(async () => {
  const { library, added } = L.importSnapshot(state.library, state.snapshot);
  state.loadoutId = library.profiles[0];
  setLibrary(library);
  await tell("Copied from the mouse", `${added} new ${added === 1 ? "macro is" : "macros are"} in the library. Buttons on their factory key stay empty.`);
});

async function connect() {
  if (!hidSupported()) return tell("This browser can't reach USB devices", "Open this page in Chrome or Edge on a computer, or use the desktop app.");
  state.practice = null;
  await guarded(async () => {
    if (!await requestMouse()) throw new Error("No Scimitar RGB Elite was found. Check that it is plugged in, then try again.");
    await readMouse();
  });
  render();
}

function practise() {
  const sim = new SimulatedMouse();
  state.practice = { mouse: new Mouse(sim.connect, { sleep: () => new Promise((r) => setTimeout(r, 60)) }), backup: null };
  readMouse();
}

/** What writing would change, from the last snapshot: [{profile, button, from, to}]. */
function pendingChanges() {
  const plan = L.plan(state.library);
  return state.snapshot.profiles.flatMap(({ buttons }, p) => (plan[p] ?? []).flatMap((to, i) =>
    (L.sameButton(buttons[i], to) ? [] : [{ profile: p + 1, button: i + 1, from: buttons[i], to }])));
}

const short = (text) => (text.length > 90 ? `${text.slice(0, 88)}\u2026` : text);

/** One table row per button, joining profiles that change in the same way. */
function summarise(changes) {
  const rows = new Map();
  for (const { profile, button: n, from } of changes) {
    const target = state.library.loadouts.find((l) => l.id === state.library.profiles[profile - 1]);
    const macro = L.macroById(state.library, target.buttons[n - 1]);
    const after = short(macro ? (macro.name ? `${macro.name} (${describe(macro)})` : describe(macro)) : `Factory key ${FACTORY_KEYS[n - 1]}`);
    const now = short(describe(fromButton(from))), key = JSON.stringify([n, now, after]);
    rows.set(key, { n, now, after, profiles: [...(rows.get(key)?.profiles ?? []), profile] });
  }
  return [...rows.values()].sort((a, b) => a.n - b.n).map((r) => [String(r.n), r.profiles.join(", "), r.now, r.after]);
}

/** Extra storage the changes need. The real mouse reports storage in whole 4096-byte blocks, so files are counted that way there. */
function sizeChange(changes, { total, free }) {
  const block = total % 4096 === 0 && free % 4096 === 0 ? 4096 : 1;
  const room = (bytes) => Math.ceil(bytes.length / block) * block;
  return changes.reduce((sum, c) => sum + room(c.to.bytes) - room(c.from.bytes), 0);
}

async function writeMouse() {
  await readMouse();
  if (state.link !== "ready") return;
  const changes = pendingChanges();
  if (!changes.length) return tell("Nothing to write", "The mouse already matches your loadouts.");
  const rows = summarise(changes).map((row) => h("tr", {}, row.map((cell) => h("td", {}, cell))));
  const table = h("div", { class: "scroll" }, h("table", {}, h("thead", {}, h("tr", {}, ["Button", "Profiles", "Now", "After"].map((t) => h("th", {}, t)))), h("tbody", {}, rows)));
  const yes = await ask(`Write to the ${state.practice ? "practice mouse" : "mouse"}?`,
    [table, "A backup is saved first, and Undo last write puts it back. Don't unplug the mouse while it writes."], "Write to mouse", { kind: "green" });
  if (yes) await runWrite("Writing to the mouse", (options) => mouse().write(L.plan(state.library), options), "The macros are on the mouse and were read back correctly.");
}

async function undoWrite() {
  await guarded(async () => {
    const text = state.practice ? state.practice.backup : await storage.latestBackup();
    if (!text) throw new Error("There is no earlier write to undo.");
    if (await ask("Undo last write", "Put the buttons on the mouse back to how they were before the last write? Your library stays as it is.", "Undo it", { kind: "red" }))
      await runWrite("Putting the old buttons back", (options) => mouse().restore(JSON.parse(text), options), "The mouse is back to how it was before the last write.");
  });
}

async function runWrite(title, job, success) {
  if (!state.practice && await storage.icueRunning()) return tell("iCUE is running", "Close iCUE first, because both programs can't use the mouse at once.");
  state.link = "busy";
  render();
  let finish;
  const canvas = h("canvas", { class: "bar" }), note = h("p", { role: "status" }, "Saving a backup of the old buttons");
  drawBar(canvas, 0, 0);
  const closed = openDialog(title, (close, dialog) => {
    finish = close;
    dialog.addEventListener("cancel", (e) => e.preventDefault());
    return [canvas, note];
  });
  let failure = null;
  try {
    await job({
      onBackup: async (files) => {
        const text = JSON.stringify(files);
        if (state.practice) state.practice.backup = text;
        else await storage.saveBackup(text);
      },
      onProgress: (done, total) => {
        drawBar(canvas, done / total * 0.69, 0); // stays green: this bar is progress, not fullness
        note.textContent = done === total ? "Restarting the mouse and checking every file" : `File ${done} of ${total}`;
      },
    });
  } catch (error) { failure = error; }
  finish();
  await closed;
  state.link = "ready";
  await readMouse({ quiet: true });
  await (failure ? tell("The write didn't finish", failure.message) : tell("Done", success));
}

const linuxHelp = () => ask("Linux needs one permission", [
  "Linux blocks programs from changing USB devices until you allow it. Run this once in a terminal, then replug the mouse:",
  h("textarea", { readonly: true, rows: 5, class: "code" },
    `echo 'KERNEL=="hidraw*", ATTRS{idVendor}=="1b1c", ATTRS{idProduct}=="1be3", TAG+="uaccess"' | sudo tee /etc/udev/rules.d/60-scimitar.rules && sudo udevadm control --reload && sudo udevadm trigger`),
], "OK", { no: null });

// ---------------------------------------------------------------- files
function exportLibrary() {
  const url = URL.createObjectURL(new Blob([L.stringify(state.library)], { type: "application/json" }));
  h("a", { href: url, download: "crossair-macronomicon-library.json" }).click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

function importLibrary() {
  const input = h("input", { type: "file", accept: ".json,application/json" });
  input.addEventListener("change", () => guarded(async () => {
    const library = L.parse(await input.files[0].text());
    const count = library.macros.filter(Boolean).length;
    if (await ask("Import library", `Replace your whole library with this file? It has ${count} macros and ${library.loadouts.length} loadouts. Export your current library first if you want to keep it.`, "Replace", { kind: "red" })) {
      state.selected = null;
      state.loadoutId = library.loadouts[0].id;
      setLibrary(library);
    }
  }));
  input.click();
}

const credits = () => {
  const link = (url) => h("a", { href: url, target: "_blank", rel: "noreferrer" }, url.replace("https://", ""));
  return tell("Credits", [
    h("p", {}, "Icons: Raven Fantasy Icons by Clockwork Raven. ", link("https://clockworkraven.itch.io/raven-fantasy-icons")),
    h("p", {}, "Fullness bar and glowing outlines: Basic Pixel Health Bar and Scroll Bar by BDragon1727. ", link("https://bdragon1727.itch.io/basic-pixel-health-bar-and-scroll-bar")),
    h("p", {}, "Frames and buttons: UI User Interface Mega Pack by ToffeeCraft. ", link("https://toffeecraft.itch.io/ui-user-interface-mega-pack")),
    h("p", {}, "Fonts: Pixelify Sans and VT323, SIL Open Font License."),
    h("p", {}, "Mouse protocol: m75tool (MIT) and the notes of the iCUE-Debloated project. Not made or endorsed by Corsair."),
    state.folder && h("p", { class: "muted" }, `Your library is saved in ${state.folder}`),
  ].filter(Boolean));
};

// ---------------------------------------------------------------- drawing
function render() {
  const focus = document.activeElement?.dataset?.focus;
  renderStatus();
  renderLibrary();
  renderLoadout();
  renderMouse();
  if (focus) document.querySelector(`[data-focus="${focus}"]`)?.focus();
}

function renderStatus() {
  const text = {
    none: "Mouse not connected", waking: "Mouse found, waiting for it to start", busy: "Talking to the mouse", blocked: "The system blocked the mouse",
    ready: state.practice ? "Practice mouse: nothing real is changed" : `Scimitar connected, firmware ${state.snapshot?.firmware}`,
  }[state.link];
  const on = state.link === "ready";
  const wait = state.link === "busy" || state.link === "waking";
  $("status").replaceChildren(...[
    h("img", { src: on ? gemOn : gemOff, alt: "", width: 58, height: 56 }),
    h("span", { role: "status" }, text),
    (!on || state.practice) && button("Connect mouse", connect, "gold", { disabled: wait }),
    !on && !state.practice && button("Try a practice mouse", practise, "brown", { disabled: wait })].filter(Boolean));
}

/** True when the description adds something to the title. */
const showsMore = (macro) => L.title(macro) !== describe(macro);

function renderLibrary() {
  const { macros } = state.library, used = new Set(loadout().buttons);
  $("slots").replaceChildren(...macros.map((macro, i) => {
    const el = h("button", {
      type: "button", "data-focus": `slot${i}`, draggable: macro ? "true" : null,
      class: `slot${macro ? " full" : ""}${macro && used.has(macro.id) ? " used" : ""}${macro && macro.id === state.selected ? " picked" : ""}`,
      title: macro ? `${L.title(macro)}\n${describe(macro).slice(0, 200)}` : "Empty slot: make a macro here",
      "aria-label": macro ? L.title(macro) : `Empty slot ${i + 1}`, "aria-pressed": macro ? String(macro.id === state.selected) : null,
      onclick: () => {
        if (!macro) return editAt(null, i);
        state.selected = state.selected === macro.id ? null : macro.id;
        render();
      },
      ondblclick: () => macro && editAt(macro),
      ondragstart: (e) => e.dataTransfer.setData("text/plain", `slot:${i}`),
      ondragover: (e) => e.preventDefault(),
      ondrop: (e) => {
        e.preventDefault();
        const from = /^slot:(\d+)$/.exec(e.dataTransfer.getData("text/plain"));
        if (from) setLibrary(L.moveMacro(state.library, Number(from[1]), i));
      },
    }, macro && icon(macro.icon));
    return el;
  }));
  const count = macros.filter(Boolean).length, macro = L.macroById(state.library, state.selected);
  $("count").textContent = `${count} of ${L.SLOTS} macros`;
  $("detail").replaceChildren(...(macro ? [
    h("div", { class: "row" }, icon(macro.icon), h("div", { class: "grow clip" }, h("strong", { class: "clip" }, L.title(macro)), showsMore(macro) && h("div", { class: "data clip" }, describe(macro))),
      macro.kind !== "chart" && h("span", { class: "muted" }, `${encode(macro).bytes.length} bytes`)),
    h("div", { class: "row wrap" },
      button("Edit", () => editAt(macro)),
      button("Duplicate", () => guarded(() => {
        const { library, id } = L.saveMacro(state.library, { ...macro, id: undefined, name: macro.name && `${macro.name.slice(0, 35)} copy` });
        state.selected = id;
        setLibrary(library);
      })),
      button("Delete", () => removeMacro(macro), "red"),
      h("span", { class: "muted" }, "Now click a button on the right.")),
  ] : [h("p", { class: "muted" }, "Pick a macro, then click the side buttons it should go on. Click an empty slot to make a new macro."),
    h("div", { class: "row" }, button("New macro", () => editAt(null), "gold"),
      count < L.SLOTS && L.missingStarters(state.library).length > 0 && button("Add common macros", addCommon))]));
}

function renderLoadout() {
  const current = loadout();
  const put = (n, id) => setLibrary(L.assign(state.library, current.id, n, id));
  $("loadout-pick").replaceChildren(
    h("select", { "aria-label": "Loadout", "data-focus": "loadout", onchange: (e) => { state.loadoutId = e.target.value; render(); } },
      state.library.loadouts.map((l) => h("option", { value: l.id, selected: l.id === current.id }, l.name))),
    button("New", () => guarded(async () => {
      const title = await askText("New loadout", "Name", "");
      if (!title) return;
      const { library, id } = L.addLoadout(state.library, title);
      state.loadoutId = id;
      setLibrary(library);
    })),
    button("Copy", () => guarded(() => {
      const { library, id } = L.addLoadout(state.library, `${current.name.slice(0, 35)} copy`, current.buttons);
      state.loadoutId = id;
      setLibrary(library);
    })),
    button("Rename", async () => {
      const title = await askText("Rename loadout", "Name", current.name);
      if (title) setLibrary(L.renameLoadout(state.library, current.id, title));
    }),
    button("Delete", async () => {
      if (await ask("Delete loadout", `Delete \u201c${current.name}\u201d? Its macros stay in the library.`, "Delete", { kind: "red" }))
        await guarded(() => { const library = L.deleteLoadout(state.library, current.id); state.loadoutId = library.loadouts[0].id; setLibrary(library); });
    }, "red", { disabled: state.library.loadouts.length === 1 }));

  $("buttons").replaceChildren(...current.buttons.map((id, i) => {
    const macro = id && L.macroById(state.library, id), n = i + 1;
    return h("div", { class: "side" },
      h("button", {
        type: "button", class: `side-main${macro ? " full" : ""}`, "data-focus": `side${n}`,
        title: macro ? describe(macro).slice(0, 200) : `Factory key ${FACTORY_KEYS[i]}`,
        onclick: () => {
          if (state.selected && state.selected !== id) return put(n, state.selected);
          if (macro) { state.selected = state.selected === id ? null : id; render(); }
        },
        ondragover: (e) => e.preventDefault(),
        ondrop: (e) => {
          e.preventDefault();
          const from = /^slot:(\d+)$/.exec(e.dataTransfer.getData("text/plain"));
          const dropped = from && state.library.macros[from[1]];
          if (dropped) put(n, dropped.id);
        },
      }, h("span", { class: "number" }, String(n)), macro ? icon(macro.icon) : null,
      h("span", { class: "clip grow" }, h("strong", { class: "clip" }, macro ? L.title(macro) : "Empty"), h("span", { class: "data clip" }, macro ? (showsMore(macro) ? describe(macro) : "") : `sends ${FACTORY_KEYS[i]}`))),
      macro && button("×", () => put(n, null), "red small", { "aria-label": `Empty button ${n}`, title: "Empty this button" }));
  }));
}

function renderMouse() {
  const { snapshot, library } = state, ready = state.link === "ready" && snapshot;
  $("profiles").replaceChildren(...library.profiles.map((id, i) =>
    h("label", { class: "field" }, `Profile ${i + 1}`,
      h("select", { "data-focus": `profile${i}`, onchange: (e) => setLibrary(L.setProfile(library, i, e.target.value || null)) },
        h("option", { value: "", selected: !id }, "Leave as it is"),
        library.loadouts.map((l) => h("option", { value: l.id, selected: l.id === id }, l.name))))));

  const changes = ready ? pendingChanges() : [], delta = ready && snapshot.storage ? sizeChange(changes, snapshot.storage) : 0;
  const canvas = $("fullness"), storageNow = ready && snapshot.storage;
  const kb = (n) => (n < 1024 ? `${n} bytes` : `${(n / 1024).toFixed(1)} KB`);
  let text = "Connect the mouse to see how full it is.";
  if (ready && !storageNow) text = "This mouse doesn't report its storage. Each button can hold up to 4000 bytes.";
  if (storageNow) {
    const used = storageNow.total - storageNow.free, after = used + delta;
    drawBar(canvas, used / storageNow.total, after / storageNow.total);
    const percent = (n) => `${Math.round((n / storageNow.total) * 100)}%`;
    text = `${percent(used)} full: ${kb(used)} of ${kb(storageNow.total)} used.`;
    if (after > storageNow.total) text += ` Your loadouts need ${kb(after - storageNow.total)} more than it has.`;
    else if (delta) text += ` After writing: ${percent(after)}, ${kb(Math.abs(delta))} ${delta > 0 ? "more" : "less"}.`;
  } else drawBar(canvas, 0, 0);
  canvas.setAttribute("aria-label", text);
  $("fullness-text").textContent = text;
  $("mouse-actions").replaceChildren(
    button(ready && !changes.length ? "Mouse is up to date" : "Write to mouse", writeMouse, "green big", { disabled: !ready || !changes.length }),
    button("Copy mouse to library", importMouse, "brown", { disabled: !ready }),
    button("Undo last write", undoWrite, "brown", { disabled: !ready }));
}

// ---------------------------------------------------------------- start
async function start() {
  $("file-actions").replaceChildren(button("Import", importLibrary), button("Export", exportLibrary), button("Credits", credits));
  await barReady;
  Object.assign(state, await storage.info());
  const text = await storage.load();
  if (!text) state.library = L.addStarters(state.library).library;
  else {
    try { state.library = L.parse(text); } catch (error) {
      await storage.setAside(text);
      await tell("Your library couldn't be read", `${error.message} The damaged file was kept, and a new empty library was started.`);
    }
  }
  state.loadoutId = state.library.profiles.find(Boolean) ?? state.library.loadouts[0].id;
  render();
  if (!hidSupported()) return;
  navigator.hid.addEventListener("connect", ({ device }) => {
    // The mouse also reconnects by itself during a write; that is handled there.
    if (!isScimitar(device) || state.practice || state.link !== "none") return;
    state.link = "waking"; // this model needs about 5 seconds after being plugged in
    render();
    setTimeout(() => readMouse({ quiet: true }), 5000);
  });
  navigator.hid.addEventListener("disconnect", ({ device }) => {
    if (!isScimitar(device) || state.practice || state.link !== "ready") return;
    state.link = "none";
    state.snapshot = null;
    render();
  });
  if (await findMouse()) await readMouse({ quiet: true });
}

start();
