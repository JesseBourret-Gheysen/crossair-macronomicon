import PICTURES from "../core/pictures.json" with { type: "json" };

/** h("button", {class: "x", onclick}, "text", child) -> element. Text is always set as text, never as HTML. */
export function h(tag, props = {}, ...children) {
  const el = document.createElement(tag);
  for (const [key, value] of Object.entries(props)) {
    if (value === undefined || value === null || value === false) continue;
    if (key.startsWith("on")) el.addEventListener(key.slice(2), value);
    else if (key === "value" || key === "checked") el[key] = value;
    else el.setAttribute(key, value === true ? "" : value);
  }
  el.append(...children.flat().filter((c) => c !== null && c !== undefined && c !== false && c !== ""));
  return el;
}

export const button = (label, onclick, kind = "brown", props = {}) =>
  h("button", { type: "button", class: `btn ${kind}`, onclick, ...props }, label);

export const ICON_COLUMNS = 16;
/** A macro's picture is a number from pictures.json. A number that isn't there shows the first picture. */
export const icon = (picture) => {
  const at = Math.max(0, PICTURES.indexOf(picture));
  return h("span", { class: "icon", "aria-hidden": "true", style: `background-position:${-(at % ICON_COLUMNS) * 32}px ${-Math.floor(at / ICON_COLUMNS) * 32}px` });
};

/** Opens a modal dialog. build(close) returns its content; the promise gives what close() got, or null on Esc. */
export function openDialog(title, build, className = "") {
  return new Promise((resolve) => {
    let result = null;
    const dialog = h("dialog", { class: `stone ${className}`, "aria-label": title });
    const close = (value = null) => { result = value; dialog.close(); };
    dialog.append(h("h2", { class: "plate" }, title), h("div", { class: "dialog-body" }, build(close, dialog)));
    dialog.addEventListener("close", () => { dialog.remove(); resolve(result); });
    document.body.append(dialog);
    dialog.showModal();
  });
}

export const ask = (title, lines, yes, { kind = "gold", no = "Cancel" } = {}) =>
  openDialog(title, (close) => [
    ...[lines].flat().map((line) => (typeof line === "string" ? h("p", {}, line) : line)),
    h("div", { class: "row end" }, no && button(no, () => close(false)), button(yes, () => close(true), kind)),
  ]);

export const tell = (title, lines) => ask(title, lines, "OK", { no: null });

export const askText = (title, label, value = "") =>
  openDialog(title, (close) => {
    const input = h("input", { type: "text", value, maxlength: 40, autofocus: true });
    return h("form", { onsubmit: (e) => { e.preventDefault(); close(input.value.trim() || null); } },
      h("label", { class: "field" }, label, input),
      h("div", { class: "row end" }, button("Cancel", () => close()), h("button", { class: "btn gold" }, "Save")));
  });
