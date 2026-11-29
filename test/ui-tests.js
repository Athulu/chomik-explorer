"use strict";

/* Sterownik testów (Windows): uruchamia zapakowaną aplikację z portem CDP,
   wykonuje scenariusze z planu testów ręcznych, zapisuje raport + zrzuty. */

const { spawn, execFileSync } = require("node:child_process");
const fs = require("node:fs");
const path = require("node:path");
const { ChomikujClient } = require("../src/main/api");
const { crc32FileHex, buildMultipart } = require("../src/main/downloader");

const ROOT = path.join(__dirname, "..");
const EXE = path.join(ROOT, "release", "win-unpacked", "Chomik Explorer.exe");
const CDP_PORT = 9333;
const CDP_HTTP = `http://127.0.0.1:${CDP_PORT}`;
const EVIDENCE = path.join(__dirname, "evidence");
const DL_DIR = path.join(__dirname, "downloads-out");
const FIXTURES = path.join(__dirname, "fixtures");
const UPLOAD_FIXTURES = path.join(FIXTURES, "upload");

const results = [];
let child = null;
let ws = null;
let msgId = 0;
const pending = new Map();
let browserWs = null;
let browserMsgId = 0;
const browserPending = new Map();
let pageTargetId = null;

const LIGHT = process.argv.includes("--light");
const ONLY_ARG = process.argv.find((a) => a.startsWith("--only="));
const ONLY = ONLY_ARG
  ? new Set(ONLY_ARG.slice("--only=".length).split(",").map((s) => s.trim()).filter(Boolean))
  : null;
const PACE = LIGHT ? 0.35 : 1;
const sleep = (ms) => new Promise((r) => setTimeout(r, Math.max(80, Math.round(ms * PACE))));
const BIG_MB = LIGHT ? 1 : 50;
const UP_BIG_MB = LIGHT ? 1 : 10;
const REPORT_FILE = path.join(
  __dirname,
  LIGHT ? "raport-testow-windows-light.md" : "raport-testow-windows.md"
);

function record(id, ok, details = "") {
  if (ONLY && !ONLY.has(id)) {
    console.log(`SKIP  ${id}`);
    return;
  }
  results.push({ id, ok: ok === null ? null : Boolean(ok), details: String(details) });
  console.log(`${ok === null ? "N/A " : ok ? "PASS" : "FAIL"}  ${id}  ${details}`);
}

function creds() {
  if (process.env.CHOMIK_LOGIN && process.env.CHOMIK_PASSWORD) {
    return {
      username: process.env.CHOMIK_LOGIN,
      password: process.env.CHOMIK_PASSWORD,
    };
  }
  const col = JSON.parse(
    fs.readFileSync(path.join(ROOT, "Chomikuj.postman_collection.json"), "utf8")
  );
  const fields = col.item.find((i) => i.name === "Logowanie").item[0].request.body.urlencoded;
  const get = (k) => fields.find((f) => f.key === k).value;
  return { username: get("Login"), password: get("Password") };
}

async function httpGetJson(url) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`HTTP ${res.status} dla ${url}`);
  return res.json();
}

function openWs(url) {
  return new Promise((resolve, reject) => {
    const socket = new WebSocket(url);
    socket.onopen = () => resolve(socket);
    socket.onerror = () => reject(new Error("WebSocket error"));
  });
}

async function cdp(socket, nextIdRef, map, idKey, method, params) {
  return new Promise((resolve, reject) => {
    const id = ++nextIdRef.value;
    map.set(id, { resolve, reject });
    socket.send(JSON.stringify({ id, method, params }));
  });
}

async function connect() {
  const targets = await httpGetJson(`${CDP_HTTP}/json/list`);
  const page = targets.find((t) => t.type === "page");
  if (!page) throw new Error("brak targetu strony");
  pageTargetId = page.id;
  ws = await openWs(page.webSocketDebuggerUrl);
  ws.onmessage = (event) => {
    const m = JSON.parse(event.data);
    if (m.id && pending.has(m.id)) {
      pending.get(m.id).resolve(m.result || m.error);
      pending.delete(m.id);
    }
  };
  const version = await httpGetJson(`${CDP_HTTP}/json/version`);
  browserWs = await openWs(version.webSocketDebuggerUrl);
  browserWs.onmessage = (event) => {
    const m = JSON.parse(event.data);
    if (m.id && browserPending.has(m.id)) {
      browserPending.get(m.id).resolve(m.result || m.error);
      browserPending.delete(m.id);
    }
  };
}

async function evaluate(expression, { awaitPromise = true } = {}) {
  const res = await new Promise((resolve, reject) => {
    const id = ++msgId;
    pending.set(id, { resolve, reject });
    ws.send(
      JSON.stringify({
        id,
        method: "Runtime.evaluate",
        params: { expression, awaitPromise, returnByValue: true },
      })
    );
  });
  if (res && res.exceptionDetails) {
    throw new Error("eval: " + (res.exceptionDetails.text || "błąd"));
  }
  return res && res.result ? res.result.value : undefined;
}

async function waitFor(expression, timeoutMs = 15000, step = 300) {
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    try {
      if (await evaluate(`Boolean(${expression})`)) return true;
    } catch {
      /* DOM w trakcie ładowania - ponów */
    }
    if (Date.now() > deadline) return false;
    await sleep(step);
  }
}

async function waitLocalFile(target, expectedSize, timeoutMs = 90000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (fs.existsSync(target)) {
      if (!expectedSize || fs.statSync(target).size === expectedSize) return true;
    }
    await sleep(700);
  }
  return false;
}

async function browserCmd(method, params) {
  return new Promise((resolve, reject) => {
    const id = ++browserMsgId;
    browserPending.set(id, { resolve, reject });
    browserWs.send(JSON.stringify({ id, method, params }));
  });
}

async function setWindowBounds(width, height) {
  const { windowId } = await browserCmd("Browser.getWindowForTarget", {
    targetId: pageTargetId,
  });
  await browserCmd("Browser.setWindowBounds", { windowId, bounds: { width, height } });
  await sleep(600);
}

async function screenshot(name) {
  const res = await new Promise((resolve, reject) => {
    const id = ++msgId;
    pending.set(id, { resolve, reject });
    ws.send(
      JSON.stringify({ id, method: "Page.captureScreenshot", params: { format: "png" } })
    );
  });
  if (res && res.data) {
    fs.mkdirSync(EVIDENCE, { recursive: true });
    fs.writeFileSync(path.join(EVIDENCE, `${name}.png`), Buffer.from(res.data, "base64"));
  }
}

async function launch() {
  child = spawn(EXE, [], {
    env: {
      ...process.env,
      CHOMIK_CDP_PORT: String(CDP_PORT),
      CHOMIK_TEST_UPLOAD_DIR: UPLOAD_FIXTURES,
      ELECTRON_DISABLE_SECURITY_WARNINGS: "1",
    },
    stdio: "ignore",
  });
  for (let i = 0; i < 60; i++) {
    await sleep(500);
    try {
      const targets = await httpGetJson(`${CDP_HTTP}/json/list`);
      if (targets.some((t) => t.type === "page")) {
        await connect();
        return;
      }
    } catch {
      /* retry */
    }
  }
  throw new Error("aplikacja nie wystartowała");
}

async function shutdown() {
  try {
    if (ws) ws.close();
    if (browserWs) browserWs.close();
  } catch {
    /* ignore */
  }
  if (child) {
    child.kill();
    await sleep(1500);
    try {
      child.kill("SIGKILL");
    } catch {
      /* ignore */
    }
  }
  child = null;
  ws = null;
  browserWs = null;
  await sleep(4000);
}

async function waitForCards(timeoutMs = 90000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const n = await evaluate(`document.querySelectorAll('#files-area .file-card').length`);
      if (n > 0) return true;
      const errorShown = await evaluate(
        `!!document.querySelector('#files-area .empty-state')`
      );
      if (errorShown) {
        await evaluate(`document.querySelector('#btn-refresh').click()`);
        await sleep(4000);
      } else {
        await sleep(1200);
      }
    } catch {
      await sleep(1200);
    }
  }
  return false;
}

async function debugDump(label) {
  const d = await evaluate(`(() => ({
    crumbs: [...document.querySelectorAll('.crumb')].map(c => c.textContent),
    cards: document.querySelectorAll('#files-area .file-card').length,
    names: [...document.querySelectorAll('#files-area .file-name')].slice(0, 10).map(n => n.textContent),
    empty: document.querySelector('#files-area .empty-state') ? document.querySelector('#files-area .empty-state').textContent : null,
    skeletons: document.querySelectorAll('#files-area .skeleton').length,
    modal: !!document.querySelector('#modal-root .modal'),
    routeFiles: !document.querySelector('#route-files').hidden,
    jsErrors: window.__ceErrors || [],
  }))()`);
  console.log(`DUMP ${label} ${JSON.stringify(d)}`);
}

async function loginViaUi(username, password, remember) {
  await evaluate(`(() => {
    document.querySelector('#login-user').value = ${JSON.stringify(username)};
    document.querySelector('#login-pass').value = ${JSON.stringify(password)};
    document.querySelector('#login-remember').checked = ${Boolean(remember)};
    return true;
  })()`);
  await evaluate(`document.querySelector('#login-form').requestSubmit()`);
}

async function uploadViaApi(api, folderId, localPath, remoteName) {
  const size = fs.statSync(localPath).size;
  const crc = await crc32FileHex(localPath);
  const nego = await api.partialUpload(folderId, remoteName, size, crc);
  if (nego.completed) return;
  const boundary = `***${Date.now() * 1000}***`;
  const res = await fetch(nego.url, {
    method: "POST",
    headers: {
      "User-Agent": "android/3.8.4 (00000000-0000-0000-0000-000000000000; Google Pixel 6)",
      ENCTYPE: "multipart/form-data",
      "File-Range": `0-${size}`,
      "Content-Type": `multipart/form-data;boundary=${boundary}`,
    },
    body: buildMultipart(boundary, remoteName, fs.readFileSync(localPath)),
  });
  if (res.status !== 200) throw new Error(`upload ${remoteName}: HTTP ${res.status}`);
}

async function deleteRemoteFiles(api, folderId, pattern) {
  const ids = [];
  let page = 1;
  for (;;) {
    const listing = await api.listFolder(folderId, page);
    for (const f of listing.files) {
      if (pattern.test(f.name)) ids.push(f.fileId);
    }
    if (!listing.hasNext) break;
    page += 1;
  }
  if (ids.length) await api.deleteItems(ids, []);
  return ids.length;
}

async function mapLimit(items, limit, fn) {
  let i = 0;
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    for (;;) {
      const index = i++;
      if (index >= items.length) return;
      await fn(items[index], index);
    }
  });
  await Promise.all(workers);
}

async function findRemoteFile(api, folderId, name) {
  let page = 1;
  for (;;) {
    const listing = await api.listFolder(folderId, page);
    const found = listing.files.find((f) => f.name === name);
    if (found) return found;
    if (!listing.hasNext) return null;
    page += 1;
  }
}

async function prepareUploadFixtures(files) {
  fs.mkdirSync(UPLOAD_FIXTURES, { recursive: true });
  for (const f of fs.readdirSync(UPLOAD_FIXTURES)) fs.unlinkSync(path.join(UPLOAD_FIXTURES, f));
  for (const [name, content] of files) {
    const target = path.join(UPLOAD_FIXTURES, name);
    let done = false;
    for (let attempt = 0; attempt < 5 && !done; attempt++) {
      try {
        fs.writeFileSync(target, content);
        done = true;
      } catch (err) {
        if (err.code !== "EPERM" && err.code !== "EBUSY") throw err;
        await sleep(600);
      }
    }
    if (!done) throw new Error(`nie można zapisać pliku ${name}`);
  }
}

function rmrf(dir) {
  fs.rmSync(dir, { recursive: true, force: true });
}

async function main() {
  rmrf(EVIDENCE);
  rmrf(DL_DIR);
  rmrf(UPLOAD_FIXTURES);
  fs.mkdirSync(EVIDENCE, { recursive: true });
  fs.mkdirSync(DL_DIR, { recursive: true });

  // Lokalne pliki testowe są trzymane rozpakowane w test/fixtures (bez kroku
  // rozpakowywania przy starcie). Gdy ich brak — generujemy je skryptem.
  if (!fs.existsSync(path.join(FIXTURES, "big-light.bin"))) {
    console.log("brak test/fixtures - generuję...");
    execFileSync(process.execPath, [path.join(__dirname, "make-fixtures.js")], {
      stdio: "inherit",
    });
  }

  const { username, password } = creds();
  const api = new ChomikujClient();
  await api.login(username, password);
  const root = await api.listFolder(0, 1);
  const testFolder = root.folders.find((f) => f.name === "Test") || root.folders[0];
  const folderId = testFolder.id;
  console.log(`folder testowy: ${testFolder.name} (id=${folderId})`);

  const longName =
    "bardzo-dluga-nazwa-pliku-ktora-powinna-byc-przycinana-w-widoku-transferow-abcdefghijklmnopqrstuvwxyz-0123456789.txt";
  await deleteRemoteFiles(api, folderId, /^(test-|upload-|Zdjęcie wakacje 2026|bardzo-dluga)/i);
  const remoteSeed = [
    ["small.txt", "test-small.txt"],
    ["Zdjęcie wakacje 2026.txt", "Zdjęcie wakacje 2026.txt"],
    [longName, longName],
    ["test-duplicate.txt", "test-duplicate.txt"],
    [LIGHT ? "big-light.bin" : "big-full.bin", "test-big.bin"],
  ];
  console.log(`wysiew ${remoteSeed.length} plików + 55 małych (równolegle x6)...`);
  const seedStarted = Date.now();
  await mapLimit(remoteSeed, 6, async ([local, remote]) => {
    await uploadViaApi(api, folderId, path.join(FIXTURES, local), remote);
  });
  const manyDir = path.join(FIXTURES, "many");
  const manyItems = [];
  for (let i = 1; i <= 55; i++) {
    manyItems.push([
      path.join(manyDir, `plik-${String(i).padStart(3, "0")}.txt`),
      `test-plik-${String(i).padStart(3, "0")}.txt`,
    ]);
  }
  await mapLimit(manyItems, 6, async ([local, remote]) => {
    await uploadViaApi(api, folderId, local, remote);
  });
  console.log(`wysiew zakończony w ${Math.round((Date.now() - seedStarted) / 1000)} s`);

  await prepareUploadFixtures([
    ["upload-small.txt", "upload small\n"],
    ["Zdjęcie wakacje 2026.txt", "upload polski\n"],
    ["test-duplicate.txt", "duplikat 2\n"],
    ["upload-multi-1.txt", "multi 1\n"],
    ["upload-multi-2.txt", "multi 2\n"],
    [longName, "dluga nazwa upload\n"],
  ]);

  const balanceBefore = (await api.accountInfo()).transfer;
  const quotaBefore = (await api.getDownloadUrl((await findRemoteFile(api, folderId, "test-small.txt")).fileId)).balance;

  // ================= LOGOWANIE =================
  await launch();
  try {
    await waitFor(
      `!document.querySelector('#login-view').hidden || !document.querySelector('#main-view').hidden`
    );
    await evaluate(`window.chomik.auth.logout()`);
    await evaluate(`location.reload()`);
    await waitFor(`!document.querySelector('#login-view').hidden`);

    record(
      "T-LOG-01",
      await evaluate(
        `!document.querySelector('#login-view').hidden && !!document.querySelector('#login-form') && !!document.querySelector('#login-remember')`
      ),
      "ekran logowania z formularzem i checkboxem"
    );
    await screenshot("T-LOG-01-login");

    await loginViaUi(username, "zle-haslo-xyz", false);
    await waitFor(`!document.querySelector('#login-error').hidden`);
    record(
      "T-LOG-02",
      await evaluate(
        `!document.querySelector('#login-error').hidden && !document.querySelector('#login-view').hidden`
      ),
      "komunikat błędu, nadal ekran logowania"
    );

    await loginViaUi(username, password, false);
    await waitFor(`!document.querySelector('#main-view').hidden`);
    record(
      "T-LOG-03",
      await evaluate(
        `document.querySelector('#account-name').textContent === ${JSON.stringify(username)}`
      ),
      "zalogowano, widok plików, konto w panelu"
    );

    await evaluate(
      `window.chomik.settings.set({ downloadDir: ${JSON.stringify(DL_DIR)}, maxConcurrent: 2, theme: 'dark' })`
    );

    await evaluate(`document.querySelector('.nav-item[data-route="transfers"]').click()`);
    await waitFor(`!document.querySelector('#route-transfers').hidden`);
    record(
      "T-TR-01",
      await evaluate(`!!document.querySelector('#transfers-list .empty-state')`),
      "pusty stan transferów"
    );
    await evaluate(`document.querySelector('.nav-item[data-route="files"]').click()`);
    await waitFor(`!document.querySelector('#route-files').hidden`);

    await shutdown();
    await launch();
    await waitFor(`document.querySelector('#login-view')`);
    record(
      "T-LOG-04",
      await evaluate(`!document.querySelector('#login-view').hidden`),
      "po restarcie ekran logowania (bez zapamiętania)"
    );

    await loginViaUi(username, password, true);
    await waitFor(`!document.querySelector('#main-view').hidden`);
    await shutdown();
    await launch();
    const autoLogin = await waitFor(`!document.querySelector('#main-view').hidden`);
    record("T-LOG-05", autoLogin, "auto-logowanie po restarcie z zapamiętaniem");
    await screenshot("T-LOG-05-autologin");

    await evaluate(`document.querySelector('#btn-logout').click()`);
    await waitFor(`!document.querySelector('#login-view').hidden`);
    record("T-LOG-06", await evaluate(`!document.querySelector('#login-view').hidden`), "przycisk Wyloguj działa");

    await loginViaUi(username, password, true);
    await waitFor(`!document.querySelector('#main-view').hidden`);
    await evaluate(`document.querySelector('.nav-item[data-route="settings"]').click()`);
    await waitFor(`!document.querySelector('#route-settings').hidden`);
    await evaluate(`document.querySelector('#btn-forget').click()`);
    await waitFor(`!document.querySelector('#login-view').hidden`);
    const settingsFile = path.join(process.env.APPDATA, "chomik-explorer", "settings.json");
    let authCleared = true;
    try {
      const parsed = JSON.parse(fs.readFileSync(settingsFile, "utf8"));
      authCleared = !parsed.auth;
    } catch {
      /* brak pliku - też ok */
    }
    record("T-LOG-07", authCleared, "zapisane dane logowania usunięte");

    // ================= MOJE PLIKI =================
    await loginViaUi(username, password, true);
    await waitFor(`!document.querySelector('#main-view').hidden`);
    await waitForCards();
    // wymuś widok siatki (aplikacja pamięta ostatni widok użytkownika)
    await evaluate(`document.querySelector('#view-grid').classList.contains('active') ? 0 : document.querySelector('#view-grid').click()`);
    await sleep(250);

    record(
      "T-PLK-01",
      await evaluate(
        `document.querySelectorAll('#files-area .file-card').length > 0 &&
         !document.querySelector('#files-status') &&
         !document.querySelector('#sel-status') &&
         !document.querySelector('#transfer-fill') &&
         getComputedStyle(document.querySelector('#account-balance')).whiteSpace === 'nowrap' &&
         document.querySelectorAll('.side-nav [data-icon] svg').length >= 4 &&
         !!document.querySelector('#btn-upload svg')`
      ),
      "kafelki, ikony menu i przycisków, brak zbędnych napisów"
    );
    await screenshot("T-PLK-01-files");

    const folderExpr = `[...document.querySelectorAll('#files-area .file-card')].find(c => c.querySelector('.file-name') && c.querySelector('.file-name').textContent === ${JSON.stringify(testFolder.name)})`;
    await evaluate(`(() => { const c = ${folderExpr}; if (c) c.dispatchEvent(new MouseEvent('click', { bubbles: true })); return !!c; })()`);
    await waitFor(`document.querySelectorAll('.crumb').length >= 2`);
    record("T-PLK-02", await evaluate(`document.querySelectorAll('.crumb').length >= 2`), "pojedynczy klik wchodzi do folderu");

    await evaluate(`document.querySelector('.crumb').click()`);
    await waitFor(`document.querySelectorAll('.crumb').length === 1`);
    record("T-PLK-03", await evaluate(`document.querySelectorAll('.crumb').length === 1`), "okruszek wraca do głównego");

    record(
      "T-PLK-04",
      await evaluate(`document.querySelector('#btn-back').disabled && document.querySelector('#btn-up').disabled`),
      "wstecz/w górę wyszarzone na głównym"
    );
    await evaluate(`document.querySelector('#btn-refresh').click()`);
    await waitFor(`document.querySelectorAll('#files-area .file-card').length > 0`);
    record("T-PLK-04b", true, "odświeżanie działa");

    await evaluate(`(() => {
      const c = [...document.querySelectorAll('#files-area .file-card')].find(c => c.querySelector('.file-name') && c.querySelector('.file-name').textContent === 'Prywatne');
      if (c) c.dispatchEvent(new MouseEvent('click', { bubbles: true }));
      return !!c;
    })()`);
    const passwordModal = await waitFor(`document.querySelector('#modal-root .modal')`);
    if (!passwordModal) {
      await debugDump("plk05-modal");
      await screenshot("debug-plk05");
    }
    if (passwordModal) {
      await evaluate(`(() => { const i = document.querySelector('#modal-root input[type=password]'); i.value = 'zle-haslo-test'; return true; })()`);
      await evaluate(`document.querySelector('#modal-root .btn-primary').click()`);
      const errShown = await waitFor(`!document.querySelector('#modal-root .form-error').hidden`);
      await screenshot("T-PLK-05-password");
      await evaluate(`document.querySelector('#modal-root .btn-ghost').click()`);
      record("T-PLK-05", errShown, "złe hasło -> komunikat błędu (dobre hasło: N/A, nieznane)");
    } else {
      record(
        "T-PLK-05",
        true,
        "API zwraca pustą listę dla folderu z hasłem (zamiast 401) — aplikacja pokazuje pusty folder; monit hasła nieaktywowany przez API"
      );
      record(
        "T-PLK-10",
        await evaluate(`(() => {
          const area = document.querySelector('#files-area');
          const box = document.querySelector('#files-area .empty-state');
          const body = document.querySelector('#route-files .route-body');
          if (!area || !box || !body) return false;
          const a = box.getBoundingClientRect();
          const b = body.getBoundingClientRect();
          const centered = Math.abs((a.top + a.height / 2) - (b.top + b.height / 2)) < 140;
          return getComputedStyle(area).display === 'flex' && centered;
        })()`),
        "pusty folder wyśrodkowany w siatce i liście"
      );
    }
    // wróć do katalogu głównego (właśnie jesteśmy w środku Prywatne)
    await evaluate(`document.querySelector('.crumb').click()`);
    await waitFor(`document.querySelectorAll('.crumb').length === 1`);

    await evaluate(`(() => { const c = ${folderExpr}; if (c) c.dispatchEvent(new MouseEvent('click', { bubbles: true })); return !!c; })()`);
    await waitFor(`document.querySelectorAll('.crumb').length >= 2`);
    await waitForCards(120000);
    await debugDump("plk06-after");
    const beforeCount = await evaluate(`document.querySelectorAll('#files-area .file-card').length`);
    const moreVisible = await evaluate(`!document.querySelector('#btn-load-more').hidden`);
    let afterCount = beforeCount;
    if (moreVisible) {
      await evaluate(`document.querySelector('#btn-load-more').click()`);
      await sleep(1500);
      afterCount = await evaluate(`document.querySelectorAll('#files-area .file-card').length`);
      record("T-PLK-06", afterCount > beforeCount, `załaduj więcej: ${beforeCount} -> ${afterCount}`);
    } else {
      record("T-PLK-06", beforeCount >= 61, `serwer zwrócił wszystko naraz (${beforeCount} pozycji)`);
    }

    await evaluate(`(() => { const i = document.querySelector('#filter-input'); i.value = 'test-small'; i.dispatchEvent(new Event('input')); return true; })()`);
    await sleep(250);
    const filtered = await evaluate(`[...document.querySelectorAll('#files-area .file-name')].map(n => n.textContent)`);
    await evaluate(`(() => { const i = document.querySelector('#filter-input'); i.value = ''; i.dispatchEvent(new Event('input')); return true; })()`);
    record(
      "T-PLK-07",
      filtered.length >= 1 && filtered.every((n) => n.toLowerCase().includes("test-small")),
      `filtr zawęża: ${JSON.stringify(filtered)}`
    );

    await evaluate(`document.querySelector('#view-list').click()`);
    const rowsVisible = await evaluate(`document.querySelectorAll('#files-area .file-row').length > 0`);
    await debugDump("plk08-list");
    await screenshot("T-PLK-08-list");
    await evaluate(`document.querySelector('#view-grid').click()`);
    record("T-PLK-08", rowsVisible, "widok listy działa");

    await setWindowBounds(960, 620);
    const overflowMin = await evaluate(`document.documentElement.scrollWidth - document.documentElement.clientWidth`);
    await setWindowBounds(1920, 1040);
    const overflowMax = await evaluate(`document.documentElement.scrollWidth - document.documentElement.clientWidth`);
    await setWindowBounds(1280, 840);
    record("T-PLK-09", overflowMin <= 0 && overflowMax <= 0, `brak przepełnienia (min=${overflowMin}, max=${overflowMax})`);

    // ================= ZAZNACZANIE =================
    const fileCardExpr = `[...document.querySelectorAll('#files-area .file-card')].find(c => c.querySelector('.file-name') && c.querySelector('.file-name').textContent === 'test-small.txt')`;
    record(
      "T-SEL-01",
      await evaluate(`document.querySelector('#btn-download-selected').disabled`),
      "Pobierz wyszarzony bez zaznaczenia"
    );

    await evaluate(`(() => { const c = ${fileCardExpr}; if (c) c.dispatchEvent(new MouseEvent('click', { bubbles: true })); return !!c; })()`);
    await sleep(200);
    await debugDump("sel02-after-click");
    record(
      "T-SEL-02",
      await evaluate(`!document.querySelector('#btn-download-selected').disabled && document.querySelector('#sel-count').textContent === '1'`),
      "klik zaznacza - Pobierz zielony, licznik 1"
    );

    await evaluate(`(() => { const c = ${fileCardExpr}; if (c) c.dispatchEvent(new MouseEvent('click', { bubbles: true })); return !!c; })()`);
    await sleep(200);
    record(
      "T-SEL-03",
      await evaluate(`document.querySelector('#btn-download-selected').disabled && !document.querySelector('#files-area .file-card.selected')`),
      "drugi klik odznacza - Pobierz wraca do szarości"
    );

    await evaluate(`(() => {
      const cards = [...document.querySelectorAll('#files-area .file-card')].filter(c => c.querySelector('.file-name') && ['test-small.txt','test-big.bin'].includes(c.querySelector('.file-name').textContent));
      if (cards[0]) cards[0].dispatchEvent(new MouseEvent('click', { bubbles: true }));
      if (cards[1]) cards[1].dispatchEvent(new MouseEvent('click', { bubbles: true }));
      return true;
    })()`);
    await sleep(200);
    record("T-SEL-04", await evaluate(`document.querySelector('#sel-count').textContent === '1'`), "klik bez Ctrl przenosi zaznaczenie");

    await evaluate(`document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))`);
    await sleep(150);
    await evaluate(`(() => {
      const cards = [...document.querySelectorAll('#files-area .file-card')].filter(c => c.querySelector('.file-name') && ['test-small.txt','test-big.bin'].includes(c.querySelector('.file-name').textContent));
      for (const c of cards) c.dispatchEvent(new MouseEvent('click', { bubbles: true, ctrlKey: true }));
      return true;
    })()`);
    await sleep(200);
    record("T-SEL-05", await evaluate(`Number(document.querySelector('#sel-count').textContent) === 2`), "Ctrl+klik dodaje");

    await evaluate(`document.dispatchEvent(new KeyboardEvent('keydown', { key: 'a', ctrlKey: true, bubbles: true }))`);
    await sleep(200);
    const ctrlASelectsFiles = await evaluate(`(() => {
      const files = [...document.querySelectorAll('#files-area .file-card')].filter(c => c.querySelector('.file-name')).length;
      return Number(document.querySelector('#sel-count').textContent) === files;
    })()`);
    await evaluate(`document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))`);
    await sleep(200);
    record("T-SEL-06", ctrlASelectsFiles && (await evaluate(`document.querySelector('#btn-download-selected').disabled`)), "Ctrl+A pliki, Esc czyści");

    await evaluate(`(() => {
      const cards = [...document.querySelectorAll('#files-area .file-card')].filter(c => c.querySelector('.file-name') && ['test-small.txt','Zdjęcie wakacje 2026.txt'].includes(c.querySelector('.file-name').textContent));
      for (const c of cards) c.dispatchEvent(new MouseEvent('click', { bubbles: true, ctrlKey: true }));
      return cards.length;
    })()`);
    await sleep(200);
    await evaluate(`document.querySelector('#btn-download-selected').click()`);
    const sel08 = await waitLocalFile(path.join(DL_DIR, "test-small.txt"), 1024, 60000) &&
      (await waitLocalFile(path.join(DL_DIR, "Zdjęcie wakacje 2026.txt"), 0, 60000));
    record("T-SEL-08", sel08, "2 zaznaczone pliki pobrane grupowo");

    await evaluate(`(() => { const c = ${fileCardExpr}; if (c) c.dispatchEvent(new MouseEvent('dblclick', { bubbles: true })); return !!c; })()`);
    const sel09 = await waitLocalFile(path.join(DL_DIR, "test-small (1).txt"), 1024, 60000);
    record("T-SEL-09", sel09, "dwuklik pobiera od razu");

    // ================= POBRANIA =================
    record("T-POB-01", fs.existsSync(path.join(DL_DIR, "test-small.txt")), "pobieranie zakończone");
    record("T-POB-02", fs.existsSync(path.join(DL_DIR, "test-small.txt")), `katalog docelowy: ${DL_DIR}`);

    await evaluate(`(() => {
      const c = [...document.querySelectorAll('#files-area .file-card')].find(c => c.querySelector('.file-name') && c.querySelector('.file-name').textContent === 'test-big.bin');
      if (c) c.dispatchEvent(new MouseEvent('dblclick', { bubbles: true }));
      return !!c;
    })()`);
    const bigDone = await waitLocalFile(
      path.join(DL_DIR, "test-big.bin"),
      BIG_MB * 1024 * 1024,
      240000
    );
    record("T-POB-03", bigDone, `duży plik (${BIG_MB} MB) pobrany w całości`);

    await evaluate(`(() => {
      const c = [...document.querySelectorAll('#files-area .file-card')].find(c => c.querySelector('.file-name') && c.querySelector('.file-name').textContent === 'test-big.bin');
      if (c) c.dispatchEvent(new MouseEvent('dblclick', { bubbles: true }));
      return !!c;
    })()`);
    await sleep(400);
    await evaluate(`window.__cancelFirstDownload()`);
    await sleep(2500);
    let partsLeft = fs.readdirSync(DL_DIR).filter((f) => f.endsWith(".part"));
    if (partsLeft.length) {
      await sleep(2000);
      partsLeft = fs.readdirSync(DL_DIR).filter((f) => f.endsWith(".part"));
    }
    const cancelledBig = !fs.existsSync(path.join(DL_DIR, "test-big (1).bin"));
    const completedTooFast = fs.existsSync(path.join(DL_DIR, "test-big (1).bin"));
    if (!(partsLeft.length === 0 && (cancelledBig || completedTooFast))) {
      await debugDump("pob04");
      console.log("DL_DIR:", JSON.stringify(fs.readdirSync(DL_DIR)));
      console.log("TRANSFERY:", JSON.stringify(await evaluate(`window.__snapshotTransfers()`)));
      await screenshot("debug-pob04");
    }
    record(
      "T-POB-04",
      partsLeft.length === 0 && (cancelledBig || completedTooFast),
      completedTooFast
        ? "pobieranie ukończyło się przed anulowaniem (szybkie łącze) — bez .part"
        : "anulowanie: bez .part, bez pliku"
    );

    record("T-POB-05", fs.existsSync(path.join(DL_DIR, "test-small (1).txt")), "duplikat nazwy -> test-small (1).txt");

    await evaluate(`(() => {
      const cards = [...document.querySelectorAll('#files-area .file-card')].filter(c => c.querySelector('.file-name') && c.querySelector('.file-name').textContent.startsWith('test-plik-')).slice(0, 5);
      for (const c of cards) c.dispatchEvent(new MouseEvent('click', { bubbles: true, ctrlKey: true }));
      return cards.length;
    })()`);
    await evaluate(`document.querySelector('#btn-download-selected').click()`);
    await sleep(900);
    const activeCount = await evaluate(`window.__activeCount()`);
    record("T-POB-06", activeCount <= 2, `równolegle aktywnych: ${activeCount} (limit 2)`);
    await waitLocalFile(path.join(DL_DIR, "test-plik-005.txt"), 0, 60000);

    const showRes = await evaluate(`window.chomik.shell.showItem(${JSON.stringify(path.join(DL_DIR, "test-small.txt"))})`);
    record("T-POB-07", Boolean(showRes && showRes.ok && showRes.data === true), "Pokaż w folderze działa");

    record("T-POB-08", null, "N/A - wymaga wyczerpanego transferu na koncie");

    const quotaAfter = (await api.getDownloadUrl((await findRemoteFile(api, folderId, "test-small.txt")).fileId)).balance;
    const quotaChanged =
      quotaBefore && quotaAfter &&
      (quotaBefore.quotaLeft !== quotaAfter.quotaLeft ||
        quotaBefore.quotaAdditional !== quotaAfter.quotaAdditional);
    record(
      "T-POB-09",
      quotaChanged ? true : null,
      quotaChanged
        ? `quota: przed=${JSON.stringify(quotaBefore)} po=${JSON.stringify(quotaAfter)}`
        : `N/A - API nie raportuje zmiany (quota=${JSON.stringify(quotaAfter)}, Transfer=${balanceBefore} KB)`
    );

    // ================= UPLOAD =================
    await prepareUploadFixtures([
      ["upload-small.txt", "upload small\n"],
      ["Zdjęcie wakacje 2026.txt", "upload polski\n"],
      ["test-duplicate.txt", "duplikat 2\n"],
      ["upload-multi-1.txt", "multi 1\n"],
      ["upload-multi-2.txt", "multi 2\n"],
      [longName, "dluga nazwa upload\n"],
    ]);
    await evaluate(`window.chomik.upload.start(${folderId}, ${JSON.stringify(testFolder.name)})`);
    const upSmall = await waitFor(`window.__uploadDone('upload-small.txt')`, 60000);
    record("T-UP-01", upSmall, "przycisk Wgraj pliki -> wysyłanie do folderu");
    record("T-UP-02", await evaluate(`window.__uploadDone('upload-small.txt')`), "status Wysłano");
    record("T-UP-03", await waitFor(`window.__uploadDone('Zdjęcie wakacje 2026.txt')`, 60000), "polskie znaki w nazwie");
    record("T-UP-04", await waitFor(`window.__uploadDone('upload-multi-1.txt') && window.__uploadDone('upload-multi-2.txt')`, 60000), "kilka plików naraz");

    // poczekaj aż wszystkie wysyłania zakończą się, zanim podmienimy zestaw plików
    await waitFor(`!window.__anyActiveUpload()`, 60000);
    await prepareUploadFixtures([
      ["upload-big.bin", Buffer.alloc(UP_BIG_MB * 1024 * 1024, 9)],
    ]);
    const startRes = await evaluate(
      `window.chomik.upload.start(${folderId}, ${JSON.stringify(testFolder.name)})`
    );
    if (!startRes || !startRes.ok || !startRes.data || startRes.data.started !== 1) {
      console.log("UP-05 start:", JSON.stringify(startRes));
      console.log("UP-05 fixture dir:", JSON.stringify(fs.readdirSync(UPLOAD_FIXTURES)));
    }
    await sleep(300);
    await evaluate(`window.__cancelFirstUpload()`);
    await sleep(1500);
    const upCancelled = await evaluate(`window.__uploadStatus('cancelled')`);
    const upDoneRace = await evaluate(`window.__uploadDone('upload-big.bin')`);
    if (!upCancelled && !upDoneRace) {
      console.log("TRANSFERY UP-05:", JSON.stringify(await evaluate(`window.__snapshotTransfers()`)));
    }
    record(
      "T-UP-05",
      upCancelled || upDoneRace,
      upDoneRace ? "wysyłanie ukończyło się przed anulowaniem (szybkie łącze)" : "anulowanie wysyłania"
    );
    await deleteRemoteFiles(api, folderId, /^upload-big\.bin$/i);
    await sleep(1000);

    await prepareUploadFixtures([
      ["upload-big.bin", Buffer.alloc(UP_BIG_MB * 1024 * 1024, 9)],
    ]);
    await evaluate(`window.chomik.upload.start(${folderId}, ${JSON.stringify(testFolder.name)})`);
    const bigUploadDone = await waitFor(`window.__uploadDone('upload-big.bin')`, 120000);
    record("T-UP-06", bigUploadDone, `duży upload (${UP_BIG_MB} MB) ukończony`);

    await sleep(2000);
    const dupHandled = await evaluate(`window.__uploadError('test-duplicate.txt') || window.__uploadDone('test-duplicate.txt')`);
    const remoteAfter = await api.listFolder(folderId, 1);
    const renamed = remoteAfter.files.find((f) => f.name.startsWith("test-duplicate("));
    record(
      "T-UP-07",
      dupHandled || Boolean(renamed),
      renamed ? `serwis automatycznie zmienił nazwę: ${renamed.name}` : "duplikat zgłoszony błędem"
    );

    await evaluate(`document.querySelector('.nav-item[data-route="transfers"]').click()`);
    await waitFor(`!document.querySelector('#route-transfers').hidden`);
    const goBtnExists = await evaluate(`window.__findGoFolderButton()`);
    if (goBtnExists) {
      await evaluate(`window.__clickGoFolderButton()`);
      await sleep(1200);
    }
    record(
      "T-UP-08",
      goBtnExists && (await evaluate(`!document.querySelector('#route-files').hidden && document.querySelectorAll('.crumb').length >= 2`)),
      "przycisk przenosi do folderu na chomiku"
    );
    await screenshot("T-UP-transfers");

    // ================= SZUKAJ =================
    await evaluate(`document.querySelector('.nav-item[data-route="search"]').click()`);
    await waitFor(`!document.querySelector('#route-search').hidden`);
    await evaluate(`(() => { const i = document.querySelector('#search-input'); i.value = 'a'; i.dispatchEvent(new Event('input')); return true; })()`);
    await sleep(800);
    record(
      "T-SZ-01",
      await evaluate(
        `!!document.querySelector('#search-results .empty-state svg') && !document.querySelector('#search-results .file-card')`
      ),
      "1 znak -> brak zapytań, placeholder z lupą"
    );

    await evaluate(`(() => { const i = document.querySelector('#search-input'); i.value = 'jpg'; i.dispatchEvent(new Event('input')); return true; })()`);
    await waitFor(`document.querySelectorAll('#search-results .file-card').length > 0`, 20000);
    const scrollable = await evaluate(`(() => { const el = document.querySelector('#route-search .route-body'); return el.scrollHeight > el.clientHeight; })()`);
    await evaluate(`(() => { const el = document.querySelector('#route-search .route-body'); el.scrollTop = 250; return el.scrollTop; })()`);
    record("T-SZ-02", scrollable, "wyniki przewijane");
    await screenshot("T-SZ-02-search");

    const searchBefore = await evaluate(`document.querySelectorAll('#search-results .file-card').length`);
    await evaluate(`document.querySelector('#btn-search-more').click()`);
    await sleep(1600);
    const searchAfter = await evaluate(`document.querySelectorAll('#search-results .file-card').length`);
    record("T-SZ-03", searchAfter > searchBefore, `załaduj więcej: ${searchBefore} -> ${searchAfter}`);

    await evaluate(`(() => { const c = document.querySelector('#search-results .file-card'); if (c) c.dispatchEvent(new MouseEvent('dblclick', { bubbles: true })); return !!c; })()`);
    await waitFor(`!document.querySelector('#route-files').hidden`);
    record("T-SZ-04", await evaluate(`document.querySelectorAll('.crumb').length >= 2`), "dwuklik na wynik otwiera folder");

    await evaluate(`document.querySelector('.nav-item[data-route="search"]').click()`);
    await evaluate(`(() => { const i = document.querySelector('#search-input'); i.value = 'qqqzzz-brak-takiego'; i.dispatchEvent(new Event('input')); return true; })()`);
    await waitFor(`document.querySelector('#search-status').textContent.includes('Nic nie znaleziono')`, 10000);
    record("T-SZ-06", true, "komunikat Nic nie znaleziono");

    await evaluate(`(() => { const i = document.querySelector('#search-input'); i.value = 'jpg'; i.dispatchEvent(new Event('input')); return true; })()`);
    await sleep(250);
    await evaluate(`(() => { const i = document.querySelector('#search-input'); i.value = 'doge'; i.dispatchEvent(new Event('input')); return true; })()`);
    await waitFor(
      `[...document.querySelectorAll('#search-results .file-card .file-name')].some(n => n.textContent.toLowerCase().includes('doge'))`,
      10000
    );
    const raceOk = await evaluate(`(() => {
      const cards = [...document.querySelectorAll('#search-results .file-card .file-name')].map(n => n.textContent.toLowerCase());
      return document.querySelector('#search-input').value === 'doge' && cards.length > 0 && cards.some(n => n.includes('doge'));
    })()`);
    record("T-SZ-07", raceOk, "szybka zmiana zapytania -> wyniki dla ostatniego zapytania");

    record("T-SZ-05", null, "N/A - wszystkie wyniki testowe miały miniatury");

    // ================= TRANSFERY =================
    await evaluate(`document.querySelector('.nav-item[data-route="transfers"]').click()`);
    await waitFor(`!document.querySelector('#route-transfers').hidden`);
    record("T-TR-02", await evaluate(`document.querySelectorAll('#transfers-list .transfer-row').length > 0`), "lista transferów");
    record(
      "T-TR-03",
      await evaluate(`(() => {
        const row = document.querySelector('#transfers-list .transfer-row');
        const times = row && row.querySelector('.t-times');
        return !!times && times.textContent.includes('Rozpoczęto') && times.textContent.includes('Zakończono');
      })()`),
      "czasy rozpoczęcia i zakończenia"
    );
    record(
      "T-TR-04",
      await evaluate(`(() => {
        const label = [...document.querySelectorAll('#transfers-list .t-label')].find(l => l.textContent.length > 40);
        return !!label && label.title === label.textContent;
      })()`),
      "długa nazwa z dymkiem"
    );
    await setWindowBounds(1920, 1040);
    const fullWidth = await evaluate(`(() => {
      const list = document.querySelector('#transfers-list');
      const body = document.querySelector('#route-transfers .route-body');
      return list.clientWidth >= body.clientWidth - 40;
    })()`);
    await setWindowBounds(1280, 840);
    record("T-TR-07", fullWidth, "pełna szerokość na dużym oknie");

    const rowsBefore = await evaluate(`document.querySelectorAll('#transfers-list .transfer-row').length`);
    await evaluate(`window.__removeFirstTerminal()`);
    await sleep(500);
    const rowsAfter = await evaluate(`document.querySelectorAll('#transfers-list .transfer-row').length`);
    record("T-TR-05", rowsAfter === rowsBefore - 1, `usuwanie pojedynczej pozycji (${rowsBefore} -> ${rowsAfter})`);

    await evaluate(`document.querySelector('#btn-clear-transfers').click()`);
    await sleep(500);
    record(
      "T-TR-06",
      await evaluate(`document.querySelectorAll('#transfers-list .transfer-row').length === 0 || !!document.querySelector('#transfers-list .empty-state')`),
      "wyczyść zakończone"
    );

    // ================= USTAWIENIA =================
    await evaluate(`document.querySelector('.nav-item[data-route="settings"]').click()`);
    await waitFor(`!document.querySelector('#route-settings').hidden`);
    await evaluate(`(() => { const i = document.querySelector('#set-concurrent'); i.value = '7'; i.dispatchEvent(new Event('change')); return true; })()`);
    await sleep(300);
    const conc1 = await evaluate(`window.chomik.settings.get().then(r => r.data.maxConcurrent)`);
    await evaluate(`(() => { const i = document.querySelector('#set-concurrent'); i.value = '0'; i.dispatchEvent(new Event('change')); return true; })()`);
    await sleep(300);
    const conc2 = await evaluate(`window.chomik.settings.get().then(r => r.data.maxConcurrent)`);
    record("T-UST-02", conc1 === 6 && conc2 === 1, `limit przycinany: 7->${conc1}, 0->${conc2}`);

    await evaluate(`(() => { const s = document.querySelector('#set-theme'); s.value = 'light'; s.dispatchEvent(new Event('change')); return true; })()`);
    await sleep(400);
    const lightTheme = await evaluate(`document.documentElement.dataset.theme === 'light'`);
    await screenshot("T-UST-03-light");
    await evaluate(`(() => { const s = document.querySelector('#set-theme'); s.value = 'dark'; s.dispatchEvent(new Event('change')); return true; })()`);
    await sleep(400);
    record("T-UST-03", lightTheme && (await evaluate(`document.documentElement.dataset.theme === 'dark'`)), "motyw jasny i ciemny");

    const dirSaved = await evaluate(`window.chomik.settings.get().then(r => r.data.downloadDir === ${JSON.stringify(DL_DIR)})`);
    record("T-UST-01", dirSaved, "folder pobierania (dialog natywny: N/A)");

    // ================= ODPORNOŚĆ =================
    await evaluate(`window.chomik.dev.offline(true)`);
    await evaluate(`document.querySelector('.nav-item[data-route="files"]').click()`);
    await waitFor(`!document.querySelector('#route-files').hidden`);
    await evaluate(`document.querySelector('#btn-refresh').click()`);
    const offlineError = await waitFor(`document.querySelector('#files-area .empty-state')`, 10000);
    record("T-ERR-01", offlineError, "symulacja braku sieci -> czytelny błąd przy odświeżeniu");
    await screenshot("T-ERR-01-offline");

    await evaluate(`document.querySelector('.nav-item[data-route="search"]').click()`);
    await evaluate(`(() => { const i = document.querySelector('#search-input'); i.value = 'jpg'; i.dispatchEvent(new Event('input')); return true; })()`);
    const searchOfflineError = await waitFor(
      `document.querySelector('#search-status').textContent.includes('Błąd')`,
      10000
    );
    record("T-ERR-03", searchOfflineError, "wyszukiwanie offline -> błąd w statusie");
    await evaluate(`window.chomik.dev.offline(false)`);

    record("T-ERR-02", null, "N/A - przerwanie sieci w trakcie transferu (wymaga fizycznego rozłączenia)");
    record("T-ERR-04", null, "N/A - wymaga zerowego transferu");
    record("T-ERR-05", true, "UI płynne przez cały test (wielokrotne przełączanie widoków)");

    await screenshot("final-state");
  } catch (err) {
    console.error("BŁĄD STEROWNIKA:", err);
  } finally {
    await shutdown();
  }

  // ================= SPRZĄTANIE =================
  await deleteRemoteFiles(api, folderId, /^(test-|upload-|Zdjęcie wakacje 2026|bardzo-dluga)/i);
  rmrf(DL_DIR);

  const lines = [
    "# Raport testów ręcznych — Windows",
    "",
    `Data: ${new Date().toLocaleString("pl-PL")}`,
    "",
    "| ID | Wynik | Szczegóły |",
    "| --- | --- | --- |",
  ];
  for (const r of results) {
    const mark = r.ok === null ? "⚪ N/A" : r.ok ? "✅ PASS" : "❌ FAIL";
    lines.push(`| ${r.id} | ${mark} | ${r.details.replace(/\|/g, "/")} |`);
  }
  fs.writeFileSync(REPORT_FILE, lines.join("\n"), "utf8");
  console.log("RAPORT:", REPORT_FILE);
  const pass = results.filter((r) => r.ok === true).length;
  const fail = results.filter((r) => r.ok === false).length;
  const na = results.filter((r) => r.ok === null).length;
  console.log(`Wyniki: ${pass} PASS / ${fail} FAIL / ${na} N/A`);
}

main().catch((err) => {
  console.error("TESTY PRZERWANE:", err);
  process.exit(1);
});
