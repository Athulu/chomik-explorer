"use strict";

const fs = require("node:fs");
const path = require("node:path");

const DEFAULTS = {
  downloadDir: "",
  maxConcurrent: 2,
  theme: "dark",
};

class Store {
  constructor(file, { safeStorage = null, logger = () => {} } = {}) {
    this.file = file;
    this.safeStorage = safeStorage;
    this.log = logger;
    this.data = this._load();
  }

  _load() {
    try {
      if (fs.existsSync(this.file)) {
        const parsed = JSON.parse(fs.readFileSync(this.file, "utf8"));
        return { ...DEFAULTS, ...(parsed && typeof parsed === "object" ? parsed : {}) };
      }
    } catch (err) {
      this.log("store load error:", err.message);
    }
    return { ...DEFAULTS, auth: null };
  }

  _save() {
    try {
      fs.mkdirSync(path.dirname(this.file), { recursive: true });
      const tmp = this.file + ".tmp";
      fs.writeFileSync(tmp, JSON.stringify(this.data, null, 2), "utf8");
      fs.renameSync(tmp, this.file);
    } catch (err) {
      this.log("store save error:", err.message);
    }
  }

  get(key) {
    return this.data[key];
  }

  set(key, value) {
    this.data[key] = value;
    this._save();
  }

  setMany(values) {
    Object.assign(this.data, values);
    this._save();
  }

  // --- credentials -------------------------------------------------------

  canEncrypt() {
    try {
      return Boolean(this.safeStorage && this.safeStorage.isEncryptionAvailable());
    } catch {
      return false;
    }
  }

  saveAuth(username, password) {
    if (!username) {
      this.data.auth = null;
      this._save();
      return;
    }
    if (password && this.canEncrypt()) {
      const encrypted = this.safeStorage.encryptString(password).toString("base64");
      this.data.auth = { username, encrypted, remember: true };
    } else {
      this.data.auth = { username, remember: false };
    }
    this._save();
  }

  loadAuth() {
    const auth = this.data.auth;
    if (!auth || !auth.username) return null;
    let password = null;
    if (auth.encrypted && this.canEncrypt()) {
      try {
        password = this.safeStorage.decryptString(
          Buffer.from(auth.encrypted, "base64")
        );
      } catch {
        password = null;
      }
    }
    return { username: auth.username, password, remember: Boolean(auth.remember) };
  }

  clearAuth() {
    this.data.auth = null;
    this._save();
  }
}

module.exports = { Store, DEFAULTS };
