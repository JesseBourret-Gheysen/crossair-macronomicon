const { app, BrowserWindow, ipcMain, session, shell } = require("electron");
const { execFile } = require("node:child_process");
const fs = require("node:fs");
const path = require("node:path");

const VENDOR = 0x1b1c, PRODUCT = 0x1be3;
const LINKS = ["https://clockworkraven.itch.io/", "https://bdragon1727.itch.io/", "https://toffeecraft.itch.io/"];

/** Data sits beside the program, so it travels on a USB stick. If that folder is read-only, use the user's own. */
function chooseFolder() {
  if (process.env.MACRONOMICON_DATA) return process.env.MACRONOMICON_DATA;
  if (app.isPackaged && process.platform !== "darwin") {
    const beside = path.join(path.dirname(app.getPath("exe")), "macronomicon-data");
    try {
      fs.mkdirSync(beside, { recursive: true });
      fs.accessSync(beside, fs.constants.W_OK);
      return beside;
    } catch { /* fall through */ }
  }
  return path.join(app.getPath("userData"), "data");
}

/** The app was called Macro Forge, then Corsair Macronomicon. On the first run, copy the newest of those libraries with
 * its backups; the old files stay. */
function adoptOldLibrary(folder) {
  if (process.env.MACRONOMICON_DATA || fs.existsSync(path.join(folder, "library.json"))) return;
  const program = path.dirname(app.getPath("exe"));
  const old = [path.join(program, "..", "Corsair Macronomicon", "macronomicon-data"),
    path.join(app.getPath("appData"), "corsair-macronomicon", "data"), path.join(program, "macro-forge-data"),
    path.join(program, "..", "MacroForge", "macro-forge-data"),
    path.join(app.getPath("appData"), "macro-forge", "data")].find((f) => fs.existsSync(path.join(f, "library.json")));
  if (old) fs.cpSync(old, folder, { recursive: true });
}

function handlers(folder) {
  const library = path.join(folder, "library.json"), backups = path.join(folder, "backups");
  fs.mkdirSync(backups, { recursive: true });
  const stamp = () => new Date().toISOString().replace(/[:.]/g, "-");
  const text = (value) => {
    if (typeof value !== "string" || value.length > 20_000_000) throw new Error("bad data");
    return value;
  };
  return {
    load: () => (fs.existsSync(library) ? fs.readFileSync(library, "utf8") : null),
    save: (value) => {
      fs.writeFileSync(`${library}.new`, text(value));
      fs.renameSync(`${library}.new`, library); // never leaves a half-written library
    },
    setAside: (value) => fs.writeFileSync(path.join(folder, `library-damaged-${stamp()}.json`), text(value)),
    saveBackup: (value) => fs.writeFileSync(path.join(backups, `${stamp()}.json`), text(value)),
    latestBackup: () => {
      const last = fs.readdirSync(backups).filter((f) => f.endsWith(".json")).sort().at(-1);
      return last ? fs.readFileSync(path.join(backups, last), "utf8") : null;
    },
    icueRunning: () => new Promise((resolve) => {
      if (process.platform === "win32") execFile("tasklist", ["/FI", "IMAGENAME eq iCUE.exe", "/NH"], (_e, out) => resolve(/icue\.exe/i.test(out ?? "")));
      else if (process.platform === "darwin") execFile("pgrep", ["-x", "iCUE"], (error) => resolve(!error));
      else resolve(false);
    }),
    info: () => ({ folder, platform: process.platform }),
  };
}

function createWindow() {
  const window = new BrowserWindow({
    width: 1240, height: 900, minWidth: 1000, minHeight: 640, backgroundColor: "#1c1520", title: "Crossair Macronomicon",
    icon: path.join(__dirname, "icon.png"), autoHideMenuBar: true,
    webPreferences: { preload: path.join(__dirname, "preload.cjs"), sandbox: true, contextIsolation: true, nodeIntegration: false },
  });
  window.removeMenu();
  window.webContents.on("will-navigate", (event) => event.preventDefault());
  window.webContents.setWindowOpenHandler(({ url }) => {
    if (LINKS.some((link) => url.startsWith(link))) shell.openExternal(url);
    return { action: "deny" };
  });
  window.loadFile(path.join(__dirname, "..", "dist", "crossair-macronomicon.html"));
}

if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.on("second-instance", () => {
    const [window] = BrowserWindow.getAllWindows();
    if (window?.isMinimized()) window.restore();
    window?.focus();
  });
  app.whenReady().then(() => {
    const scimitar = (d) => d.vendorId === VENDOR && d.productId === PRODUCT;
    session.defaultSession.setPermissionCheckHandler((_c, permission) => permission === "hid");
    session.defaultSession.setPermissionRequestHandler((_c, _p, allow) => allow(false));
    session.defaultSession.setDevicePermissionHandler((d) => d.deviceType === "hid" && scimitar(d.device));
    session.defaultSession.on("select-hid-device", (event, details, choose) => {
      event.preventDefault();
      choose(details.deviceList.find(scimitar)?.deviceId);
    });
    const folder = chooseFolder();
    try { adoptOldLibrary(folder); } catch (error) { console.error("The old library was not copied:", error); }
    for (const [name, run] of Object.entries(handlers(folder))) ipcMain.handle(name, (_e, value) => run(value));
    createWindow();
    app.on("activate", () => { if (!BrowserWindow.getAllWindows().length) createWindow(); });
  });
  app.on("window-all-closed", () => { if (process.platform !== "darwin") app.quit(); });
}
