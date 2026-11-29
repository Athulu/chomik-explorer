"use strict";

const fs = require("node:fs");
const path = require("node:path");
const { ChomikujClient } = require("../src/main/api");

function readCredentials() {
  const file = path.join(__dirname, "..", "Chomikuj.postman_collection.json");
  const col = JSON.parse(fs.readFileSync(file, "utf8"));
  const login = col.item.find((i) => i.name === "Logowanie").item[0];
  const fields = login.request.body.urlencoded;
  const get = (key) => fields.find((f) => f.key === key).value;
  return { username: get("Login"), password: get("Password") };
}

async function main() {
  const { username, password } = readCredentials();
  const api = new ChomikujClient();
  await api.login(username, password);
  const folderId = Number(process.argv[2] || 4);
  const listing = await api.listFolder(folderId, 1);
  const toDelete = listing.files
    .filter((f) => /^upload-(test|probe)/i.test(f.name))
    .map((f) => f.fileId);
  console.log("do usunięcia:", toDelete.length, "plik(ów)");
  if (toDelete.length) {
    await api.deleteItems(toDelete, []);
    console.log("usunięto");
  }
  const after = await api.listFolder(folderId, 1);
  console.log(
    "pozostałe pliki:",
    after.files.map((f) => `${f.name} (${f.sizeKB} KB)`).join(", ") || "brak"
  );
}

main().catch((err) => {
  console.error("CLEANUP FAILED:", err);
  process.exit(1);
});
