// Every key the mouse can send. Its keyboard interface only reports usages 0x00-0x67 and 0x87-0x8E,
// plus the modifiers, so F13 to F24 are missing on purpose.
const group = (name, rows) => rows.map(([id, label, usage, code]) => ({ id, label, usage, code, group: name }));

const letters = [..."abcdefghijklmnopqrstuvwxyz"].map((c, i) => [c, c.toUpperCase(), 0x04 + i, `Key${c.toUpperCase()}`]);
const digits = [..."1234567890"].map((c, i) => [c, c, 0x1e + i, `Digit${c}`]);
const fkeys = Array.from({ length: 12 }, (_, i) => [`f${i + 1}`, `F${i + 1}`, 0x3a + i, `F${i + 1}`]);
const padDigits = [..."1234567890"].map((c, i) => [`num${c}`, `Num ${c}`, 0x59 + i, `Numpad${c}`]);

export const KEYS = [
  ...group("Modifiers", [
    ["ctrl", "Ctrl", 0xe0, "ControlLeft"], ["shift", "Shift", 0xe1, "ShiftLeft"],
    ["alt", "Alt", 0xe2, "AltLeft"], ["win", "Win/Cmd", 0xe3, "MetaLeft"],
    ["rctrl", "Right Ctrl", 0xe4, "ControlRight"], ["rshift", "Right Shift", 0xe5, "ShiftRight"],
    ["ralt", "Right Alt", 0xe6, "AltRight"], ["rwin", "Right Win/Cmd", 0xe7, "MetaRight"],
  ]),
  ...group("Letters", letters),
  ...group("Numbers and symbols", [
    ...digits,
    ["-", "-", 0x2d, "Minus"], ["=", "=", 0x2e, "Equal"], ["[", "[", 0x2f, "BracketLeft"],
    ["]", "]", 0x30, "BracketRight"], ["\\", "\\", 0x31, "Backslash"], [";", ";", 0x33, "Semicolon"],
    ["'", "'", 0x34, "Quote"], ["`", "`", 0x35, "Backquote"], [",", ",", 0x36, "Comma"],
    [".", ".", 0x37, "Period"], ["/", "/", 0x38, "Slash"],
  ]),
  ...group("Editing and arrows", [
    ["enter", "Enter", 0x28, "Enter"], ["esc", "Esc", 0x29, "Escape"], ["backspace", "Backspace", 0x2a, "Backspace"],
    ["tab", "Tab", 0x2b, "Tab"], ["space", "Space", 0x2c, "Space"], ["capslock", "Caps Lock", 0x39, "CapsLock"],
    ["insert", "Insert", 0x49, "Insert"], ["home", "Home", 0x4a, "Home"], ["pageup", "Page Up", 0x4b, "PageUp"],
    ["delete", "Delete", 0x4c, "Delete"], ["end", "End", 0x4d, "End"], ["pagedown", "Page Down", 0x4e, "PageDown"],
    ["right", "Right", 0x4f, "ArrowRight"], ["left", "Left", 0x50, "ArrowLeft"],
    ["down", "Down", 0x51, "ArrowDown"], ["up", "Up", 0x52, "ArrowUp"],
    ["printscreen", "Print Screen", 0x46, "PrintScreen"], ["scrolllock", "Scroll Lock", 0x47, "ScrollLock"],
    ["pause", "Pause", 0x48, "Pause"], ["menu", "Menu", 0x65, "ContextMenu"],
  ]),
  ...group("Function keys", fkeys),
  ...group("Number pad", [
    ...padDigits,
    ["numdot", "Num .", 0x63, "NumpadDecimal"], ["numenter", "Num Enter", 0x58, "NumpadEnter"],
    ["numplus", "Num +", 0x57, "NumpadAdd"], ["numminus", "Num -", 0x56, "NumpadSubtract"],
    ["numstar", "Num *", 0x55, "NumpadMultiply"], ["numslash", "Num /", 0x54, "NumpadDivide"],
    ["numlock", "Num Lock", 0x53, "NumLock"],
  ]),
  // Kept so that a binding already on a mouse can be read back.
  ...group("Other", [["iso", "ISO \\", 0x64, "IntlBackslash"], ["intl1", "Intl 1", 0x87, "IntlRo"]]),
];

export const keyById = new Map(KEYS.map((k) => [k.id, k]));
export const keyByUsage = new Map(KEYS.map((k) => [k.usage, k]));
export const keyByCode = new Map(KEYS.map((k) => [k.code, k]));

export const MEDIA = [
  { id: "playpause", label: "Play / pause", usage: 0xcd }, { id: "next", label: "Next track", usage: 0xb5 },
  { id: "previous", label: "Previous track", usage: 0xb6 }, { id: "stop", label: "Stop", usage: 0xb7 },
  { id: "mute", label: "Mute", usage: 0xe2 }, { id: "volup", label: "Volume up", usage: 0xe9 },
  { id: "voldown", label: "Volume down", usage: 0xea },
];

// What each side button sends on a factory-fresh mouse.
export const FACTORY_KEYS = [..."1234567890-="];

// Character -> key and Shift, on a US keyboard layout.
export const CHARS = new Map([["\n", { key: "enter", shift: false }], ["\t", { key: "tab", shift: false }],
  [" ", { key: "space", shift: false }]]);
for (const c of "abcdefghijklmnopqrstuvwxyz") {
  CHARS.set(c, { key: c, shift: false });
  CHARS.set(c.toUpperCase(), { key: c, shift: true });
}
const plain = "1234567890-=[]\\;'`,./", shifted = '!@#$%^&*()_+{}|:"~<>?';
[...plain].forEach((c, i) => {
  CHARS.set(c, { key: c, shift: false });
  CHARS.set(shifted[i], { key: c, shift: true });
});
