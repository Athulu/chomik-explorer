"use strict";

const fs = require("node:fs");
const path = require("node:path");
const { ChomikujClient } = require("../src/main/api");
const { crc32FileHex, buildMultipart } = require("../src/main/downloader");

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

  const folderId = 4; // "Test"
  const name = `upload-probe-${Date.now()}.txt`;
  const tmp = path.join(__dirname, "downloads", "probe.bin");
  fs.mkdirSync(path.dirname(tmp), { recursive: true });
  fs.writeFileSync(tmp, "Chomik upload probe content.\n");
  const size = fs.statSync(tmp).size;
  const crc = await crc32FileHex(tmp);

  console.log("partialUpload:", { name, size, crc });
  const nego = await api.partialUpload(folderId, name, size, crc);
  console.log("nego:", JSON.stringify(nego));

  const boundary = `***${Date.now() * 1000}***`;
  const body = buildMultipart(boundary, name, fs.readFileSync(tmp));
  console.log("multipart body bytes:", body.length);

  const res = await fetch(nego.url, {
    method: "POST",
    headers: {
      "User-Agent": "android/3.8.4 (00000000-0000-0000-0000-000000000000; Google Pixel 6)",
      ENCTYPE: "multipart/form-data",
      "File-Range": `0-${size}`,
      "Content-Type": `multipart/form-data;boundary=${boundary}`,
    },
    body,
    redirect: "follow",
  });
  console.log("chunk status:", res.status);
  console.log("chunk body:", (await res.text()).slice(0, 400));

  // final empty confirmation chunk
  const res2 = await fetch(nego.url, {
    method: "POST",
    headers: {
      "User-Agent": "android/3.8.4 (00000000-0000-0000-0000-000000000000; Google Pixel 6)",
      ENCTYPE: "multipart/form-data",
      "File-Range": `${size}-${size}`,
      "Content-Type": `multipart/form-data;boundary=${boundary}`,
    },
    body: buildMultipart(boundary, name, Buffer.alloc(0)),
    redirect: "follow",
  });
  console.log("final status:", res2.status);
  console.log("final body:", (await res2.text()).slice(0, 400));

  const listing = await api.listFolder(folderId, 1);
  const uploaded = listing.files.find((f) => f.name === name);
  console.log("in folder:", uploaded ? `${uploaded.name} ${uploaded.sizeKB} KB` : "NOT FOUND");
}

main().catch((err) => {
  console.error("PROBE FAILED:", err);
  process.exit(1);
});
