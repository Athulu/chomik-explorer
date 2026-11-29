"use strict";

const { contextBridge, ipcRenderer } = require("electron");

async function call(channel, payload) {
  try {
    const data = await ipcRenderer.invoke(channel, payload);
    return { ok: true, data };
  } catch (err) {
    const raw = err && err.message ? err.message : "Nieznany błąd.";
    const cleaned = raw.replace(/^Error invoking remote method '[^']+':\s*/i, "");
    return { ok: false, error: cleaned };
  }
}

contextBridge.exposeInMainWorld("chomik", {
  auth: {
    login: (username, password, remember) =>
      call("auth:login", { username, password, remember }),
    restore: () => call("auth:restore"),
    logout: () => call("auth:logout"),
  },
  folder: {
    list: (parent, page) => call("folder:list", { parent, page }),
    unlock: (accountId, folderId, password) =>
      call("folder:unlock", { accountId, folderId, password }),
  },
  files: {
    search: (query, page) => call("files:search", { query, page }),
  },
  account: {
    info: () => call("account:info"),
  },
  downloads: {
    list: () => call("downloads:list"),
    start: (items) => call("downloads:start", { items }),
    cancel: (id) => call("downloads:cancel", { id }),
    clear: () => call("downloads:clear"),
    remove: (id) => call("downloads:remove", { id }),
  },
  upload: {
    start: (folderId, folderName) => call("upload:start", { folderId, folderName }),
  },
  settings: {
    get: () => call("settings:get"),
    set: (values) => call("settings:set", values),
    pickDir: () => call("settings:pickDir"),
  },
  shell: {
    openPath: (target) => call("shell:openPath", { target }),
    showItem: (target) => call("shell:showItem", { target }),
  },
  dev: {
    capture: (name) => call("dev:capture", { name }),
    audit: (name) => call("dev:audit", { name }),
    creds: () => call("dev:creds"),
    done: () => call("dev:done"),
    offline: (enabled) => call("dev:offline", { enabled }),
  },
  on: (channel, handler) => {
    const allowed = ["transfers", "account"];
    if (!allowed.includes(channel)) return () => {};
    const listener = (_event, payload) => handler(payload);
    ipcRenderer.on(channel, listener);
    return () => ipcRenderer.removeListener(channel, listener);
  },
  isCaptureMode: () =>
    new URLSearchParams(location.search).has("capture") ||
    new URLSearchParams(location.search).has("capture-login"),
});
