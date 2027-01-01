// Where the library and backups live: files next to the desktop app, or this browser's storage for the HTML version.
const browser = {
  load: async () => localStorage.getItem("macronomicon-library") ?? localStorage.getItem("macro-forge-library"),
  save: async (text) => localStorage.setItem("macronomicon-library", text),
  setAside: async (text) => localStorage.setItem(`macronomicon-damaged-${Date.now()}`, text),
  saveBackup: async (text) => localStorage.setItem("macronomicon-backup", text),
  latestBackup: async () => localStorage.getItem("macronomicon-backup") ?? localStorage.getItem("macro-forge-backup"),
  icueRunning: async () => false,
  info: async () => ({ folder: null, platform: "browser" }),
};

// The macro-forge names are from before the app was renamed.
export const storage = window.forge ?? browser;
