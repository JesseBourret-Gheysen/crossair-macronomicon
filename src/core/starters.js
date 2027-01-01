// Ready-made macros for common jobs. A new library starts with them; an existing one can add the missing ones.
const keys = (name, icon, ...list) => ({ name, icon, kind: "keys", keys: list });
const media = (name, icon, id) => ({ name, icon, kind: "media", media: id });

export const STARTERS = [
  keys("Select all", 663, "ctrl", "a"), keys("Cut", 952, "ctrl", "x"), keys("Copy", 104, "ctrl", "c"),
  keys("Paste", 105, "ctrl", "v"), keys("Save", 10, "ctrl", "s"), keys("Undo", 864, "ctrl", "z"),
  keys("Redo", 880, "ctrl", "y"), keys("Find", 293, "ctrl", "f"), keys("New tab", 1040, "ctrl", "t"),
  keys("Close tab", 639, "ctrl", "w"), keys("Reopen tab", 967, "ctrl", "shift", "t"),
  keys("Switch window", 15, "alt", "tab"), keys("Show desktop", 292, "win", "d"), keys("Screenshot", 11, "win", "shift", "s"),
  media("Play / pause", 946, "playpause"), media("Next track", 2, "next"), media("Previous track", 944, "previous"),
  media("Stop", 663, "stop"), media("Mute", 949, "mute"), media("Volume up", 630, "volup"), media("Volume down", 631, "voldown"),
];
