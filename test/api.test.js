"use strict";

/* Integration test: runs against the real chomikuj.pl Mobile API.
   Credentials are read from Chomikuj.postman_collection.json (same source as the app).
   Usage: npm run test:api
*/

const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");
const { ChomikujClient } = require("../src/main/api");
const { DownloadManager } = require("../src/main/downloader");

function readCredentials() {
  if (process.env.CHOMIK_LOGIN && process.env.CHOMIK_PASSWORD) {
    return {
      username: process.env.CHOMIK_LOGIN,
      password: process.env.CHOMIK_PASSWORD,
    };
  }
  const file = path.join(__dirname, "..", "Chomikuj.postman_collection.json");
  assert(fs.existsSync(file), "brak Chomikuj.postman_collection.json");
  const col = JSON.parse(fs.readFileSync(file, "utf8"));
  const login = col.item.find((i) => i.name === "Logowanie").item[0];
  const fields = login.request.body.urlencoded;
  const get = (key) => fields.find((f) => f.key === key).value;
  return { username: get("Login"), password: get("Password") };
}

async function main() {
  const { username, password } = readCredentials();
  assert(username && password, "brak danych logowania w kolekcji Postman");

  const api = new ChomikujClient();

  console.log("1. logowanie…");
  const account = await api.login(username, password);
  assert(account.name, "brak nazwy konta w odpowiedzi");
  console.log(`   ok: ${account.name} (id ${account.accountId})`);

  console.log("2. informacje o koncie…");
  const info = await api.accountInfo();
  assert(info, "brak informacji o koncie");
  console.log(`   transfer: ${info.transfer} KB, unlimited: ${info.hasUnlimitedTransfer}`);

  console.log("3. lista katalogu głównego…");
  const root = await api.listFolder(0, 1);
  assert(Array.isArray(root.folders), "brak listy folderów");
  console.log(`   foldery: ${root.folders.map((f) => f.name).join(", ")}`);

  const someFolder = root.folders.find((f) => !f.hasPassword);
  assert(someFolder, "brak otwartego folderu do testu");

  console.log(`4. zawartość folderu „${someFolder.name}”…`);
  const listing = await api.listFolder(someFolder.id, 1);
  const file = listing.files.find((f) => f.sizeKB > 0 && f.sizeKB < 10240);
  assert(file, "brak małego pliku testowego (max 10 MB)");
  console.log(`   plik: ${file.name} (${file.sizeKB} KB)`);

  console.log("5. adres pobierania…");
  const dl = await api.getDownloadUrl(file.fileId);
  assert(dl.url, "brak adresu FileUrl");
  console.log("   ok, adres podpisany");

  console.log("6. pobieranie próbne…");
  const dest = path.join(__dirname, "downloads");
  fs.mkdirSync(dest, { recursive: true });
  const target = path.join(dest, "test-download.bin");
  const res = await fetch(dl.url, {
    headers: { "User-Agent": "android/3.8.4 (test; Google Pixel 6)" },
  });
  assert(res.ok, `HTTP ${res.status}`);
  const buf = Buffer.from(await res.arrayBuffer());
  fs.writeFileSync(target, buf);
  console.log(`   zapisano ${buf.length} bajtów -> test/downloads/test-download.bin`);
  assert(buf.length > 0, "pusty plik");
  fs.unlinkSync(target);

  console.log("7. upload próbny…");
  const folder = root.folders.find((f) => !f.hasPassword && f.name === "Test") || root.folders.find((f) => !f.hasPassword);
  assert(folder, "brak folderu do testu uploadu");
  const uploadName = `upload-test-${Date.now()}.txt`;
  const uploadFile = path.join(__dirname, "downloads", uploadName);
  fs.mkdirSync(path.dirname(uploadFile), { recursive: true });
  fs.writeFileSync(uploadFile, "Chomik Explorer upload test " + new Date().toISOString());
  const manager = new DownloadManager({ api, settings: { get: () => "" } });
  manager.setApi(api);
  manager.on("update", (snapshot) => {
    for (const t of snapshot) {
      if (t.kind === "upload") console.log("   upload status:", t.status, t.error || "");
    }
  });
  const uploadDone = new Promise((resolve) => manager.on("completed", resolve));
  let uploadIv = null;
  const uploadFailed = new Promise((resolve) => {
    uploadIv = setInterval(() => {
      const t = manager.snapshot().find((x) => x.kind === "upload");
      if (t && ["error", "cancelled"].includes(t.status)) {
        clearInterval(uploadIv);
        resolve(t);
      }
    }, 300);
  });
  manager.addUpload(folder.id, uploadFile, uploadName, fs.statSync(uploadFile).size, "test");
  const finished = await Promise.race([uploadDone, uploadFailed]);
  clearInterval(uploadIv);
  assert.strictEqual(finished.status, "done", finished.error || "upload nieukończony");
  console.log("   ok, wysłano:", finished.name);
  const afterUpload = await api.listFolder(folder.id, 1);
  const uploaded = afterUpload.files.find((f) => f.name === uploadName);
  assert(uploaded, "wysłanego pliku nie widać w folderze");
  console.log("   plik widoczny w folderze:", uploaded.name, `(${uploaded.sizeKB} KB)`);
  await api.deleteItems([uploaded.fileId], []);
  console.log("   plik testowy usunięty z konta");
  fs.unlinkSync(uploadFile);

  console.log("WSZYSTKIE TESTY OK");
}

main().catch((err) => {
  console.error("TEST NIEUDANY:", err.message);
  process.exit(1);
});
