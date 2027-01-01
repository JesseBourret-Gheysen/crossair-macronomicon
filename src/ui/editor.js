// The macro editor dialog. Resolves to the edited macro, or null when cancelled.
import { KEYS, MEDIA, keyByCode, keyById } from "../core/keys.js";
import { DEFAULT_GAP, MAX_FILE, encode, stepsFromEvents } from "../core/macro.js";
import { ICONS } from "../core/library.js";
import PICTURES from "../core/pictures.json" with { type: "json" };
import { ICON_COLUMNS, button, h, icon, openDialog } from "./dom.js";

const KINDS = [
  ["keys", "Keys together", "Holds up to 6 keys at the same time, for as long as you hold the mouse button."],
  ["text", "Type text", "Types a piece of text once per press."],
  ["sequence", "Sequence", "Runs steps in order once per press: taps, waits, text, and keys held across steps."],
  ["media", "Media key", "Sends a media key. Not tested on a real Scimitar yet, so try it before you rely on it."],
  ["chart", "Button chart", "Types a chart of what all 12 buttons do. It is made fresh from the loadout each time you click Write to mouse."],
];

/** previewChart() gives the chart text for the loadout that is open. */
export function editMacro(macro, previewChart) {
  const drafts = {
    keys: { keys: [] }, text: { text: "", gap: 0 }, sequence: { steps: [], gap: DEFAULT_GAP }, media: { media: "playpause" }, chart: {},
  };
  let kind = macro?.kind ?? "keys", picture = macro?.icon ?? ICONS[kind], pictureChosen = Boolean(macro);
  if (macro) drafts[kind] = structuredClone(macro);

  return openDialog(macro?.id ? "Edit macro" : "New macro", (close) => {
    const nameInput = h("input", { type: "text", maxlength: 40, value: macro?.name ?? "", placeholder: "Leave empty to show what the macro does", autofocus: !macro });
    const pictureButton = h("button", { type: "button", class: "slot", title: "Choose a picture", "aria-label": "Choose a picture" });
    const showPicture = () => pictureButton.replaceChildren(icon(picture));
    pictureButton.addEventListener("click", async () => {
      const chosen = await pickIcon(picture);
      if (chosen !== null) { picture = chosen; pictureChosen = true; showPicture(); }
    });
    const tabs = h("div", { class: "tabs", role: "group", "aria-label": "Macro type" });
    const body = h("div", { class: "editor-body" });
    const status = h("p", { class: "status", role: "status" });
    const save = button("Save macro", () => {
      const result = { ...drafts[kind], id: macro?.id, kind, icon: picture, name: nameInput.value };
      close(result);
    }, "gold");

    const check = () => {
      if (kind === "chart") { status.textContent = "Its size depends on the loadout."; status.className = "status"; save.disabled = false; return; }
      try {
        const size = encode({ ...drafts[kind], kind }).bytes.length;
        status.textContent = `${size} of ${MAX_FILE} bytes in each onboard profile`;
        status.className = "status";
        save.disabled = false;
      } catch (error) {
        status.textContent = error.message;
        status.className = "status bad";
        save.disabled = true;
      }
    };
    const show = () => {
      tabs.replaceChildren(...KINDS.map(([id, label]) =>
        button(label, () => { kind = id; if (!pictureChosen) { picture = ICONS[id]; showPicture(); } show(); }, id === kind ? "gold" : "brown", { "aria-pressed": String(id === kind) })));
      body.replaceChildren(h("p", { class: "muted" }, KINDS.find(([id]) => id === kind)[2]), ...forms[kind](drafts[kind], check, previewChart));
      check();
    };
    showPicture();
    show();
    return [
      h("div", { class: "row" }, pictureButton, h("label", { class: "field grow" }, "Name", nameInput)),
      tabs, body, status,
      h("div", { class: "row end" }, button("Cancel", () => close()), save),
    ];
  }, "wide");
}

const forms = {
  keys: (draft, changed) => [keyList(draft.keys, changed)],
  media: (draft, changed) => [h("label", { class: "field" }, "Media key",
    h("select", { onchange: (e) => { draft.media = e.target.value; changed(); } },
      MEDIA.map((m) => h("option", { value: m.id, selected: m.id === draft.media }, m.label))))],
  text: (draft, changed) => [
    h("label", { class: "field" }, "Text to type",
      h("textarea", { rows: 6, spellcheck: "false", value: draft.text, oninput: (e) => { draft.text = e.target.value; changed(); } })),
    msField("Wait between characters", draft, "gap", changed, "Use 0 first. If a program misses characters, try 10."),
    h("p", { class: "muted" }, "The mouse sends key presses, so symbols come out right only where the keyboard layout is US. The text is stored unencrypted: don't use it for passwords."),
  ],
  sequence: sequenceForm,
  chart: (_draft, _changed, previewChart) => [
    h("p", {}, "With the loadout you have open, it would type:"),
    h("pre", { class: "data chart", tabindex: 0 }, previewChart()),
    h("p", { class: "muted" }, "Each cell shows the macro's name, or its contents if it has no name. Long ones are cut short. Press it in a text editor: every line ends with Enter, so a chat program would send each line as a message."),
  ],
};

function msField(label, target, key, changed, hint) {
  return h("label", { class: "field" }, label,
    h("span", { class: "row tight" },
      h("input", { type: "number", min: 0, max: 65535, step: 1, value: String(target[key] ?? 0), oninput: (e) => { target[key] = e.target.value === "" ? NaN : Number(e.target.value); changed(); } }), "ms"),
    hint && h("span", { class: "muted" }, hint));
}

/** Edits an array of key ids in place: press them on the keyboard, or pick them from the list. */
function keyList(keys, changed) {
  const chips = h("span", { class: "chips" });
  const add = (id) => { if (id && !keys.includes(id)) keys.push(id); draw(); changed(); };
  const draw = () => chips.replaceChildren(...(keys.length ? keys.map((id, i) =>
    h("button", { type: "button", class: "key", title: "Remove this key", "aria-label": `Remove ${keyById.get(id).label}`, onclick: () => { keys.splice(i, 1); draw(); changed(); } }, keyById.get(id).label, h("span", { class: "x", "aria-hidden": "true" }, "×")))
    : [h("span", { class: "muted" }, "No keys yet")]));
  const picker = h("select", { "aria-label": "Add a key from the list", onchange: (e) => { add(e.target.value); e.target.value = ""; } },
    h("option", { value: "" }, "Add from list"),
    [...new Set(KEYS.map((k) => k.group))].map((group) =>
      h("optgroup", { label: group }, KEYS.filter((k) => k.group === group).map((k) => h("option", { value: k.id }, k.label)))));
  let stop = null;
  const capture = button("Press keys", () => {
    if (stop) return stop();
    capture.textContent = "Done";
    capture.classList.add("live");
    const release = grabKeyboard((event) => { if (event.type === "keydown") add(keyByCode.get(event.code)?.id); });
    stop = () => { release(); stop = null; capture.textContent = "Press keys"; capture.classList.remove("live"); };
  });
  draw();
  return h("div", { class: "key-list" }, chips, capture, picker);
}

let releaseCurrent = null;
/** Sends every key press to the handler instead of the page, until released or the dialog goes away. */
function grabKeyboard(handler) {
  releaseCurrent?.();
  const dialog = [...document.querySelectorAll("dialog[open]")].at(-1);
  const listen = (event) => { event.preventDefault(); event.stopPropagation(); if (!event.repeat) handler(event); };
  const keepOpen = (event) => event.preventDefault(); // Esc is a key to record here, not "close"
  window.addEventListener("keydown", listen, true);
  window.addEventListener("keyup", listen, true);
  dialog.addEventListener("cancel", keepOpen);
  const release = () => {
    window.removeEventListener("keydown", listen, true);
    window.removeEventListener("keyup", listen, true);
    dialog.removeEventListener("cancel", keepOpen);
    if (releaseCurrent === release) releaseCurrent = null;
  };
  dialog.addEventListener("close", release, { once: true });
  releaseCurrent = release;
  return release;
}

const STEP_TYPES = [
  ["tap", "Tap keys", () => ({ do: "tap", keys: [], hold: 0 })],
  ["wait", "Wait", () => ({ do: "wait", ms: 100 })],
  ["text", "Type text", () => ({ do: "text", text: "" })],
  ["down", "Hold down", () => ({ do: "down", keys: [] })],
  ["up", "Release", () => ({ do: "up", keys: [] })],
];

function sequenceForm(draft, changed) {
  const list = h("ol", { class: "steps" });
  const redraw = () => {
    list.replaceChildren(...draft.steps.map((step, i) => {
      const move = (to) => { draft.steps.splice(to, 0, ...draft.steps.splice(i, 1)); redraw(); changed(); };
      return h("li", {},
        h("span", { class: "step-type" }, `${i + 1}. ${STEP_TYPES.find(([t]) => t === step.do)[1]}`),
        h("span", { class: "step-body" }, stepBody(step, changed)),
        h("span", { class: "row tight" },
          button("▲", () => move(i - 1), "brown small", { "aria-label": "Move up", disabled: i === 0 }),
          button("▼", () => move(i + 1), "brown small", { "aria-label": "Move down", disabled: i === draft.steps.length - 1 }),
          button("×", () => { draft.steps.splice(i, 1); redraw(); changed(); }, "red small", { "aria-label": "Remove step" })));
    }));
    if (!draft.steps.length) list.replaceChildren(h("li", { class: "muted" }, "No steps yet. Add one below, or record your keyboard."));
  };
  const timing = h("input", { type: "checkbox", checked: true });
  redraw();
  return [
    list,
    h("div", { class: "row wrap" }, STEP_TYPES.map(([, label, make]) =>
      button(`+ ${label}`, () => { draft.steps.push(make()); redraw(); changed(); list.lastElementChild.scrollIntoView({ block: "nearest" }); }))),
    h("div", { class: "row wrap" }, recorder((steps) => {
      // The pause after each tap is added anyway, so take it off the recorded waits.
      steps.forEach((step, i) => { if (step.do === "wait" && steps[i - 1]?.do === "tap") step.ms = Math.max(0, step.ms - (draft.gap || 0)); });
      draft.steps.push(...steps.filter((step) => step.do !== "wait" || step.ms > 0));
      redraw(); changed();
    }, timing), h("label", { class: "check" }, timing, "Keep my timing")),
    msField("Pause after each tap or typed character", draft, "gap", changed, "10 ms stopped this mouse from dropping repeated letters."),
  ];
}

function stepBody(step, changed) {
  if (step.do === "wait") return msField("", step, "ms", changed);
  if (step.do === "text") return h("input", { type: "text", "aria-label": "Text to type", spellcheck: "false", value: step.text, oninput: (e) => { step.text = e.target.value; changed(); } });
  if (step.do !== "tap") return keyList(step.keys, changed);
  return [keyList(step.keys, changed), msField("Held for", step, "hold", changed)];
}

function recorder(done, timing) {
  let events = null, release = null;
  const toggle = button("Record keyboard", () => {
    if (!events) {
      events = [];
      toggle.textContent = "Stop recording";
      toggle.classList.add("live");
      release = grabKeyboard((event) => {
        const key = keyByCode.get(event.code)?.id;
        if (key) events.push({ op: event.type === "keydown" ? 1 : 2, key, at: event.timeStamp });
      });
      return;
    }
    release();
    toggle.textContent = "Record keyboard";
    toggle.classList.remove("live");
    const recorded = events;
    events = null;
    const steps = stepsFromEvents(tidy(recorded, timing.checked));
    if (steps.length) done(steps);
  }, "red");
  return toggle;
}

/** Drops releases without a press, releases what is still held, and adds the waits if wanted. */
function tidy(recorded, timed) {
  const held = new Set(), out = [];
  let last = null;
  for (const { op, key, at } of recorded) {
    if (op === 1 ? held.has(key) : !held.has(key)) continue;
    op === 1 ? held.add(key) : held.delete(key);
    const ms = last === null ? 0 : Math.min(65535, Math.round(at - last));
    if (timed && ms > 0) out.push({ op: 7, ms });
    last = at;
    out.push({ op, key });
  }
  for (const key of [...held].reverse()) out.push({ op: 2, key });
  return out;
}

function pickIcon(current) {
  return openDialog("Choose a picture", (close) => {
    const rows = Math.ceil(PICTURES.length / ICON_COLUMNS);
    const mark = h("span", { class: "icon-mark" });
    let at = Math.max(0, PICTURES.indexOf(current));
    const sheet = h("div", { class: "icon-sheet", tabindex: 0, role: "application", "aria-label": "Pictures. Use the arrow keys and Enter.", autofocus: true, style: `height:${rows * 32}px` }, mark);
    const place = (scroll) => {
      mark.style.left = `${(at % ICON_COLUMNS) * 32}px`;
      mark.style.top = `${Math.floor(at / ICON_COLUMNS) * 32}px`;
      if (scroll) mark.scrollIntoView({ block: "nearest" });
    };
    sheet.addEventListener("click", (e) => {
      const box = sheet.getBoundingClientRect();
      const x = Math.floor((e.clientX - box.left) / 32), y = Math.floor((e.clientY - box.top) / 32);
      const clicked = PICTURES[y * ICON_COLUMNS + x];
      if (x >= 0 && x < ICON_COLUMNS && clicked !== undefined) close(clicked);
    });
    sheet.addEventListener("keydown", (e) => {
      const by = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -ICON_COLUMNS, ArrowDown: ICON_COLUMNS }[e.key];
      if (by) { e.preventDefault(); at = Math.min(PICTURES.length - 1, Math.max(0, at + by)); place(true); }
      if (e.key === "Enter") { e.preventDefault(); close(PICTURES[at]); }
    });
    place(false);
    setTimeout(() => place(true));
    return [h("div", { class: "icon-scroll" }, sheet), h("div", { class: "row end" }, button("Cancel", () => close()))];
  }, "icons");
}
