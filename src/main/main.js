"use strict";

const { app, BrowserWindow, ipcMain, dialog, shell, nativeTheme, safeStorage } = require("electron");
const path = require("node:path");
const fs = require("node:fs");

const { ChomikujClient, ApiError } = require("./api");
const { DownloadManager } = require("./downloader");
const { Store } = require("./store");

const isDev = !app.isPackaged;
const captureDir =
  process.env.CHOMIK_CAPTURE_DIR ||
  (process.argv.includes("--capture") ? path.join(app.getPath("temp"), "chomik-capture") : null);
const cdpPort = process.env.CHOMIK_CDP_PORT ? Number(process.env.CHOMIK_CDP_PORT) : null;
if (cdpPort) {
  app.commandLine.appendSwitch("remote-debugging-port", String(cdpPort));
}

let mainWindow = null;
let store = null;
let api = null;
let downloads = null;
let accountInfo = null;

function log(...args) {
  console.log("[main]", ...args);
}

function send(channel, payload) {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send(channel, payload);
  }
}

function pushTransfers() {
  send("transfers", downloads ? downloads.snapshot() : []);
}

function pushAccount(info) {
  accountInfo = info;
  send("account", info);
}

async function refreshAccount() {
  if (!api || !api.apiKey) return null;
  try {
    const info = await api.accountInfo();
    pushAccount(info);
    return info;
  } catch (err) {
    log("account info error:", err.message);
    return null;
  }
}

function ensureDownloadDir(dir) {
  try {
    fs.mkdirSync(dir, { recursive: true });
    return true;
  } catch {
    return false;
  }
}

function defaultDownloadDir() {
  return path.join(app.getPath("downloads"), "Chomik");
}

function captureDownloadDir() {
  return captureDir ? path.join(captureDir, "downloads") : null;
}

function effectiveDownloadDir() {
  return captureDownloadDir() || store.get("downloadDir") || defaultDownloadDir();
}

async function createWindow() {
  const theme = store ? store.get("theme") : "dark";
  nativeTheme.themeSource = theme === "system" ? "system" : theme;

  mainWindow = new BrowserWindow({
    width: 1280,
    height: 840,
    minWidth: 960,
    minHeight: 620,
    title: "Chomik Explorer",
    backgroundColor: theme === "light" ? "#f5f7fa" : "#0d1117",
    show: false,
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, "..", "preload", "preload.js"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  mainWindow.loadFile(path.join(__dirname, "..", "renderer", "index.html"), {
    search: captureDir ? "capture=1" : cdpPort ? "test=1" : undefined,
  });
  if (isDev) {
    mainWindow.webContents.on("console-message", (_event, level, message) => {
      log(`[renderer:${level}]`, message);
    });
  }
  mainWindow.once("ready-to-show", () => mainWindow.show());
  mainWindow.on("closed", () => {
    mainWindow = null;
  });

  if (captureDir) {
    fs.mkdirSync(captureDir, { recursive: true });
  }
}

function registerIpc() {
  ipcMain.handle("auth:login", async (_e, { username, password, remember }) => {
    api = new ChomikujClient({ logger: log });
    const account = await api.login(username, password);
    downloads.setApi(api);
    if (remember) store.saveAuth(username, password);
    else store.saveAuth(null);
    const info = await refreshAccount();
    return { account, info };
  });

  ipcMain.handle("auth:restore", async () => {
    const auth = store.loadAuth();
    if (!auth) return { ok: false, reason: "none" };
    if (!auth.password) {
      return { ok: false, reason: "password", username: auth.username };
    }
    try {
      api = new ChomikujClient({ logger: log });
      const account = await api.login(auth.username, auth.password);
      downloads.setApi(api);
      const info = await refreshAccount();
      return { ok: true, account, info };
    } catch (err) {
      return { ok: false, reason: "invalid", username: auth.username, message: err.message };
    }
  });

  ipcMain.handle("auth:logout", () => {
    store.clearAuth();
    api = null;
    accountInfo = null;
    return true;
  });

  ipcMain.handle("folder:list", async (_e, { parent, page }) => {
    if (!api) throw new ApiError("Brak aktywnej sesji.", { kind: "auth" });
    return api.listFolder(parent, page || 1);
  });

  ipcMain.handle("folder:unlock", async (_e, { accountId, folderId, password }) => {
    if (!api) throw new ApiError("Brak aktywnej sesji.", { kind: "auth" });
    if (!accountId) throw new ApiError("Nie można odblokować folderu — brak identyfikatora konta.");
    await api.unlockFolder(accountId, folderId, password);
    return true;
  });

  ipcMain.handle("files:search", async (_e, { query, page }) => {
    if (!api) throw new ApiError("Brak aktywnej sesji.", { kind: "auth" });
    return api.search(query, page || 1);
  });

  ipcMain.handle("account:info", async () => {
    if (!api) throw new ApiError("Brak aktywnej sesji.", { kind: "auth" });
    return refreshAccount();
  });

  ipcMain.handle("downloads:list", () => downloads.snapshot());

  ipcMain.handle("downloads:start", (_e, { items }) => {
    const ids = [];
    for (const item of items || []) {
      ids.push(downloads.add(item.fileId, item.name, item.sizeKB || 0));
    }
    return ids;
  });

  ipcMain.handle("downloads:cancel", (_e, { id }) => downloads.cancel(id));
  ipcMain.handle("downloads:clear", () => {
    downloads.clearFinished();
    return true;
  });

  ipcMain.handle("downloads:remove", (_e, { id }) => downloads.remove(id));

  ipcMain.handle("upload:start", async (_e, { folderId, folderName }) => {
    if (!api) throw new ApiError("Brak aktywnej sesji.", { kind: "auth" });
    let filePaths;
    const testDir = process.env.CHOMIK_TEST_UPLOAD_DIR;
    if (testDir && fs.existsSync(testDir)) {
      filePaths = fs
        .readdirSync(testDir)
        .map((f) => path.join(testDir, f))
        .filter((f) => {
          try {
            return fs.statSync(f).isFile();
          } catch {
            return false; // plik mógł zniknąć w trakcie skanowania
          }
        });
    } else {
      const result = await dialog.showOpenDialog(mainWindow, {
        title: "Wybierz pliki do wgrania",
        properties: ["openFile", "multiSelections"],
      });
      if (result.canceled || !result.filePaths.length) return { started: 0 };
      filePaths = result.filePaths;
    }
    let started = 0;
    for (const filePath of filePaths) {
      try {
        const stat = fs.statSync(filePath);
        if (!stat.isFile()) continue;
        downloads.addUpload(
          folderId,
          filePath,
          path.basename(filePath),
          stat.size,
          folderName
        );
        started += 1;
      } catch (err) {
        log("upload add error:", err.message);
      }
    }
    return { started };
  });

  ipcMain.handle("settings:get", () => ({
    downloadDir: effectiveDownloadDir(),
    maxConcurrent: store.get("maxConcurrent"),
    theme: store.get("theme"),
    canRememberPassword: store.canEncrypt(),
  }));

  ipcMain.handle("settings:set", (_e, values) => {
    if (values.theme) nativeTheme.themeSource = values.theme === "system" ? "system" : values.theme;
    store.setMany(values);
    return true;
  });

  ipcMain.handle("settings:pickDir", async () => {
    const result = await dialog.showOpenDialog(mainWindow, {
      title: "Wybierz folder pobierania",
      defaultPath: effectiveDownloadDir(),
      properties: ["openDirectory", "createDirectory"],
    });
    if (result.canceled || !result.filePaths.length) return null;
    return result.filePaths[0];
  });

  ipcMain.handle("shell:openPath", async (_e, { target }) => {
    if (!target) return false;
    return shell.openPath(target).then((err) => (err ? false : true));
  });

  ipcMain.handle("shell:showItem", (_e, { target }) => {
    if (!target || !fs.existsSync(target)) return false;
    shell.showItemInFolder(target);
    return true;
  });

  ipcMain.handle("dev:capture", async (_e, { name }) => {
    if (!captureDir || !mainWindow) return null;
    const image = await mainWindow.webContents.capturePage();
    const file = path.join(captureDir, `${name}.png`);
    fs.writeFileSync(file, image.toPNG());
    return file;
  });

  ipcMain.handle("dev:audit", async (_e, { name }) => {
    if (!captureDir || !mainWindow) return null;
    const script = `(() => {
      const vis = (sel) => {
        const el = document.querySelector(sel);
        if (!el) return null;
        const r = el.getBoundingClientRect();
        const cs = getComputedStyle(el);
        return { w: Math.round(r.width), h: Math.round(r.height), display: cs.display, visible: cs.display !== 'none' && cs.visibility !== 'hidden' };
      };
      const route = [...document.querySelectorAll('.route')].find((r) => !r.hidden);
      return {
        viewport: [innerWidth, innerHeight],
        docOverflowX: document.documentElement.scrollWidth - document.documentElement.clientWidth,
        bodyBg: getComputedStyle(document.body).backgroundColor,
        theme: document.documentElement.dataset.theme || null,
        loginVisible: !document.querySelector('#login-view').hidden,
        mainVisible: !document.querySelector('#main-view').hidden,
        mainView: vis('#main-view'),
        route: route ? route.id : null,
        sidebar: vis('.sidebar'),
        toolbar: vis('.toolbar'),
        breadcrumbs: document.querySelectorAll('.crumb').length,
        cards: document.querySelectorAll('#files-area .file-card, #search-results .file-card').length,
        cardSample: [...document.querySelectorAll('#files-area .file-card, #search-results .file-card')].slice(0, 6).map((c) => {
          const r = c.getBoundingClientRect();
          return { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height), name: c.querySelector('.file-name') ? c.querySelector('.file-name').textContent : null };
        }),
        dockVisible: !document.querySelector('#download-dock').hidden,
        balance: document.querySelector('#account-balance') ? document.querySelector('#account-balance').textContent : null,
        searchStatus: document.querySelector('#search-status') ? document.querySelector('#search-status').textContent : null,
        emptyState: Boolean(document.querySelector('.empty-state')),
        jsErrors: window.__ceErrors || [],
        routeBody: (() => {
          const el = document.querySelector('.route:not([hidden]) .route-body');
          if (!el) return null;
          const cs = getComputedStyle(el);
          return { scrollHeight: el.scrollHeight, clientHeight: el.clientHeight, overflowY: cs.overflowY, scrollable: el.scrollHeight > el.clientHeight };
        })(),
        selectionBar: (() => {
          const btn = document.querySelector('#btn-download-selected');
          if (!btn) return null;
          return {
            visible: !btn.disabled,
            disabled: btn.disabled,
            iconOk: Boolean(document.querySelector('#btn-download-selected svg')),
            uploadIconOk: Boolean(document.querySelector('#btn-upload svg')),
          };
        })(),
        searchMoreVisible: !document.querySelector('#btn-search-more').hidden,
        searchResultButtons: document.querySelectorAll('#search-results .file-card button').length,
        transferRows: [...document.querySelectorAll('#transfers-list .transfer-row')].map((r) => ({
          name: r.querySelector('.t-label') ? r.querySelector('.t-label').textContent : null,
          times: r.querySelector('.t-times') ? r.querySelector('.t-times').textContent : null,
          actions: r.querySelectorAll('.t-actions .icon-btn').length,
          hasProgress: Boolean(r.querySelector('.progress')),
        })),
      };
    })()`;
    try {
      const data = await mainWindow.webContents.executeJavaScript(script);
      fs.writeFileSync(path.join(captureDir, `${name}.json`), JSON.stringify(data, null, 2));
      return data;
    } catch (err) {
      return { error: err.message };
    }
  });

  ipcMain.handle("dev:creds", () => {
    if (!captureDir) return null;
    if (process.env.CHOMIK_CAPTURE_USER && process.env.CHOMIK_CAPTURE_PASS) {
      return {
        username: process.env.CHOMIK_CAPTURE_USER,
        password: process.env.CHOMIK_CAPTURE_PASS,
      };
    }
    try {
      const file = path.join(app.getAppPath(), "Chomikuj.postman_collection.json");
      const col = JSON.parse(fs.readFileSync(file, "utf8"));
      const login = col.item.find((i) => i.name === "Logowanie").item[0];
      const fields = login.request.body.urlencoded;
      const get = (key) => fields.find((f) => f.key === key).value;
      return { username: get("Login"), password: get("Password") };
    } catch (err) {
      log("dev creds error:", err.message);
      return null;
    }
  });

  ipcMain.handle("dev:done", () => {
    if (captureDir) app.quit();
    return true;
  });

  // Test-only: toggles simulated network failure inside the API client.
  ipcMain.handle("dev:offline", (_e, { enabled }) => {
    if (!captureDir && !cdpPort) throw new ApiError("Niedostępne poza trybem testowym.");
    if (api) api.simulateOffline = Boolean(enabled);
    return Boolean(enabled);
  });
}

app.whenReady().then(async () => {
  app.setAppUserModelId("pl.chomikexplorer.app");
  if (!app.requestSingleInstanceLock()) {
    app.quit();
    return;
  }

  store = new Store(path.join(app.getPath("userData"), "settings.json"), {
    safeStorage,
    logger: log,
  });
  const dir = effectiveDownloadDir();
  if (!ensureDownloadDir(dir)) {
    store.set("downloadDir", defaultDownloadDir());
    ensureDownloadDir(defaultDownloadDir());
  }

  api = null;
  downloads = new DownloadManager({
    api: null,
    settings: {
      get: (key) => {
        if (key === "downloadDir") return effectiveDownloadDir();
        return store.get(key);
      },
    },
    log,
  });
  downloads.on("update", pushTransfers);
  downloads.on("balance", async () => {
    await refreshAccount();
  });
  downloads.on("completed", async (task) => {
    await refreshAccount();
  });

  registerIpc();
  await createWindow();

  app.on("second-instance", () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.focus();
    }
  });
});

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") app.quit();
});

app.on("activate", () => {
  if (BrowserWindow.getAllWindows().length === 0) createWindow();
});
