"use strict";

/* Generuje deterministyczne pliki testowe i pakuje je do fixtures.zip.
   Zip jest mały (~60 KB), bo duży plik to powtarzalne bajty. */

const fs = require("node:fs");
const path = require("node:path");
const yazl = require("yazl");

const ROOT = path.join(__dirname, "..");
const FIXTURES = path.join(__dirname, "fixtures");
const ZIP = path.join(__dirname, "fixtures.zip");

function main() {
  fs.rmSync(FIXTURES, { recursive: true, force: true });
  fs.mkdirSync(FIXTURES, { recursive: true });

  fs.writeFileSync(path.join(FIXTURES, "small.txt"), "x".repeat(1024));
  fs.writeFileSync(
    path.join(FIXTURES, "Zdjęcie wakacje 2026.txt"),
    "polskie znaki ąćęłńóśźż\n".repeat(50)
  );
  fs.writeFileSync(
    path.join(FIXTURES, "bardzo-dluga-nazwa-pliku-ktora-powinna-byc-przycinana-w-widoku-transferow-abcdefghijklmnopqrstuvwxyz-0123456789.txt"),
    "long\n"
  );
  fs.writeFileSync(path.join(FIXTURES, "test-duplicate.txt"), "duplikat 1\n");
  fs.writeFileSync(path.join(FIXTURES, "big-full.bin"), Buffer.alloc(50 * 1024 * 1024, 7));
  fs.writeFileSync(path.join(FIXTURES, "big-light.bin"), Buffer.alloc(1024 * 1024, 7));

  const many = path.join(FIXTURES, "many");
  fs.mkdirSync(many, { recursive: true });
  for (let i = 1; i <= 55; i++) {
    fs.writeFileSync(path.join(many, `plik-${String(i).padStart(3, "0")}.txt`), `plik ${i}\n`);
  }

  fs.rmSync(ZIP, { force: true });
  const zip = new yazl.ZipFile();
  const addDir = (dir, prefix) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      const rel = prefix ? `${prefix}/${entry.name}` : entry.name;
      if (entry.isDirectory()) addDir(full, rel);
      else zip.addFile(full, rel);
    }
  };
  addDir(FIXTURES, "");
  zip.outputStream.pipe(fs.createWriteStream(ZIP)).on("close", () => {
    const size = fs.statSync(ZIP).size;
    console.log(`fixtures.zip: ${(size / 1024).toFixed(1)} KB`);
  });
  zip.end();
}

main();
