const { contextBridge, ipcRenderer } = require("electron");
const calls = ["load", "save", "setAside", "saveBackup", "latestBackup", "icueRunning", "info"];
contextBridge.exposeInMainWorld("forge", Object.fromEntries(calls.map((name) => [name, (text) => ipcRenderer.invoke(name, text)])));
