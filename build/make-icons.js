"use strict";

const path = require("node:path");
const sharp = require("sharp");

async function main() {
  const src = path.join(__dirname, "icon.svg");
  const out = path.join(__dirname, "icon.png");
  await sharp(src).resize(512, 512).png().toFile(out);
  console.log("icon written:", out);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
