"use strict";

/* Generuje zrzuty ekranu aplikacji do docs/screenshots (do README).
   Używa CDP; wymaga zamkniętej aplikacji przed startem. */

const { spawn } = require("node:child_process");
const fs = require("node:fs");
const path = require("node:path");

const ROOT = path.join(__dirname, "..");
const EXE = path.join(ROOT, "release", "win-unpacked", "Chomik Explorer.exe");
const PORT = 9340;
const OUT = path.join(ROOT, "docs", "screenshots");

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function creds() {
  if (process.env.CHOMIK_LOGIN && process.env.CHOMIK_PASSWORD) {
    return { username: process.env.CHOMIK_LOGIN, password: process.env.CHOMIK_PASSWORD };
  }
  const col = JSON.parse(
    fs.readFileSync(path.join(ROOT, "Chomikuj.postman_collection.json"), "utf8")
  );
  const fields = col.item.find((i) => i.name === "Logowanie").item[0].request.body.urlencoded;
  const get = (k) => fields.find((f) => f.key === k).value;
  return { username: get("Login"), password: get("Password") };
}

async function main() {
  const watchdog = setTimeout(() => {
    console.error("screenshots: timeout");
    process.exit(2);
  }, 150000);
  fs.mkdirSync(OUT, { recursive: true });
  const child = spawn(EXE, [], {
    env: { ...process.env, CHOMIK_CDP_PORT: String(PORT) },
    stdio: "ignore",
  });
  try {
    let page = null;
    for (let i = 0; i < 40 && !page; i++) {
      await sleep(500);
      try {
        const targets = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json();
        page = targets.find((t) => t.type === "page");
      } catch {
        /* retry */
      }
    }
    if (!page) throw new Error("brak strony");
    const ws = new WebSocket(page.webSocketDebuggerUrl);
    await new Promise((r) => (ws.onopen = r));
    let id = 0;
    const pending = new Map();
    ws.onmessage = (e) => {
      const m = JSON.parse(e.data);
      if (m.id && pending.has(m.id)) {
        pending.get(m.id)(m.result);
        pending.delete(m.id);
      }
    };
    const ev = (expression) =>
      new Promise((resolve) => {
        const i = ++id;
        pending.set(i, resolve);
        ws.send(
          JSON.stringify({
            id: i,
            method: "Runtime.evaluate",
            params: { expression, awaitPromise: true, returnByValue: true },
          })
        );
      });
    const shot = (name) =>
      new Promise((resolve, reject) => {
        const i = ++id;
        pending.set(i, (res) => {
          if (res && res.data) {
            fs.writeFileSync(path.join(OUT, `${name}.png`), Buffer.from(res.data, "base64"));
            resolve();
          } else {
            reject(new Error(`zrzut ${name} nieudany`));
          }
        });
        ws.send(
          JSON.stringify({ id: i, method: "Page.captureScreenshot", params: { format: "png" } })
        );
      });
    const waitFor = async (expression, timeout = 20000) => {
      const deadline = Date.now() + timeout;
      for (;;) {
        try {
          if (await ev(`Boolean(${expression})`)) return true;
        } catch {
          /* ignore */
        }
        if (Date.now() > deadline) return false;
        await sleep(300);
      }
    };

    await waitFor(`document.querySelector('#login-view') && !document.querySelector('#login-view').hidden || !document.querySelector('#main-view').hidden`);
    // jeśli sesja jest zapamiętana — wyloguj, żeby pokazać ekran logowania
    if (await ev(`!document.querySelector('#main-view').hidden`)) {
      await ev(`window.chomik.auth.logout()`);
      await ev(`location.reload()`);
      await waitFor(`!document.querySelector('#login-view').hidden`);
    }
    await sleep(600);
    await shot("01-login");

    const { username, password } = creds();
    await ev(`(() => {
      document.querySelector('#login-user').value = ${JSON.stringify(username)};
      document.querySelector('#login-pass').value = ${JSON.stringify(password)};
      document.querySelector('#login-remember').checked = false;
      return true;
    })()`);
    await ev(`document.querySelector('#login-form').requestSubmit()`);
    await waitFor(`!document.querySelector('#main-view').hidden`);
    await waitFor(`document.querySelectorAll('#files-area .file-card').length > 0`);
    await sleep(800);
    await shot("02-files");

    await ev(`(() => {
      const c = [...document.querySelectorAll('#files-area .file-card')].find(c => c.querySelector('.file-name') && c.querySelector('.file-name').textContent === 'Galeria');
      if (c) c.dispatchEvent(new MouseEvent('click', { bubbles: true }));
      return !!c;
    })()`);
    await waitFor(`document.querySelectorAll('.crumb').length >= 2`);
    await waitFor(`document.querySelectorAll('#files-area .file-card, #files-area .file-row').length > 0`);
    await sleep(600);
    await shot("03-folder");

    await ev(`document.querySelector('.nav-item[data-route="search"]').click()`);
    await waitFor(`!document.querySelector('#route-search').hidden`);
    await ev(`(() => { const i = document.querySelector('#search-input'); i.value = 'jpg'; i.dispatchEvent(new Event('input')); return true; })()`);
    await waitFor(`document.querySelectorAll('#search-results .file-card').length > 0`);
    await sleep(1200);
    await shot("04-search");

    await ev(`window.chomik.settings.set({ theme: 'light' })`);
    await sleep(500);
    await ev(`document.querySelector('.nav-item[data-route="files"]').click()`);
    await waitFor(`!document.querySelector('#route-files').hidden`);
    await waitFor(`document.querySelectorAll('#files-area .file-card').length > 0`);
    await sleep(600);
    await shot("05-files-light");
    await ev(`window.chomik.settings.set({ theme: 'dark' })`);
    await sleep(400);

    // transfery — pusty stan
    await ev(`document.querySelector('.nav-item[data-route="transfers"]').click()`);
    await waitFor(`!document.querySelector('#route-transfers').hidden`);
    await waitFor(`!!document.querySelector('#transfers-list .empty-state')`);
    await sleep(500);
    await shot("06-transfers");

    await ev(`document.querySelector('.nav-item[data-route="settings"]').click()`);
    await waitFor(`!document.querySelector('#route-settings').hidden`);
    await sleep(500);
    await shot("07-settings");

    console.log("zrzuty zapisane w docs/screenshots");
    ws.close();
    clearTimeout(watchdog);
  } finally {
    child.kill();
    await sleep(1000);
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
