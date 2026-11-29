"use strict";

const { EventEmitter } = require("node:events");
const fs = require("node:fs");
const path = require("node:path");
const { pipeline } = require("node:stream/promises");
const { Readable } = require("node:stream");

const UA = "android/3.8.4 (00000000-0000-0000-0000-000000000000; Google Pixel 6)";

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function sanitizeName(name) {
  let out = String(name)
    .replace(/[<>:"/\\|?*\u0000-\u001f]/g, "_")
    .replace(/\s+$/g, "")
    .replace(/[. ]+$/g, "");
  if (!out || out === "." || out === "..") out = "plik";
  return out.slice(0, 180);
}

function uniquePath(dir, name) {
  const ext = path.extname(name);
  const base = name.slice(0, name.length - ext.length);
  let candidate = path.join(dir, name);
  let i = 1;
  while (fs.existsSync(candidate) || fs.existsSync(candidate + ".part")) {
    candidate = path.join(dir, `${base} (${i})${ext}`);
    i += 1;
  }
  return candidate;
}

function fmtSize(bytes) {
  if (!Number.isFinite(bytes) || bytes <= 0) return "0 B";
  const units = ["B", "KB", "MB", "GB", "TB"];
  const i = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1);
  const v = bytes / 1024 ** i;
  return `${v >= 100 ? Math.round(v) : v.toFixed(1)} ${units[i]}`;
}

function crc32Hex(buf) {
  let crc = 0xffffffff;
  for (let n = 0; n < buf.length; n++) {
    let c = (crc ^ buf[n]) & 0xff;
    for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (c & 1 ? 0xedb88320 : 0);
    crc = (crc >>> 8) ^ c;
  }
  return ((crc ^ 0xffffffff) >>> 0).toString(16);
}

function crc32FileHex(filePath) {
  return new Promise((resolve, reject) => {
    const fd = fs.openSync(filePath, "r");
    const buf = Buffer.allocUnsafe(1024 * 1024);
    let crc = 0xffffffff;
    try {
      for (;;) {
        const n = fs.readSync(fd, buf, 0, buf.length, null);
        if (n <= 0) break;
        for (let i = 0; i < n; i++) {
          let c = (crc ^ buf[i]) & 0xff;
          for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (c & 1 ? 0xedb88320 : 0);
          crc = (crc >>> 8) ^ c;
        }
      }
      resolve(((crc ^ 0xffffffff) >>> 0).toString(16));
    } catch (err) {
      reject(err);
    } finally {
      fs.closeSync(fd);
    }
  });
}

function buildMultipart(boundary, filename, data) {
  const head = Buffer.from(
    `--${boundary}\r\nContent-Disposition: form-data; name="files[]";filename="${sanitizeName(filename)}"\r\n\r\n`,
    "utf8"
  );
  const tail = Buffer.from(`\r\n--${boundary}--\r\n`, "utf8");
  return Buffer.concat([head, data, tail]);
}

class DownloadManager extends EventEmitter {
  constructor({ api, settings, log = () => {} }) {
    super();
    this.api = api;
    this.settings = settings;
    this.log = log;
    this.tasks = new Map();
    this.queue = [];
    this.active = new Set();
    this.seq = 0;
  }

  setApi(api) {
    this.api = api;
  }

  get concurrency() {
    const n = Number(this.settings.get("maxConcurrent") || 2);
    return Math.max(1, Math.min(6, n));
  }

  snapshot() {
    return [...this.tasks.values()].map((t) => ({
      id: t.id,
      kind: t.kind,
      fileId: t.fileId,
      name: t.name,
      dest: t.dest || null,
      folderId: t.kind === "upload" ? t.folderId : null,
      folderName: t.kind === "upload" ? t.folderName || null : null,
      sizeKB: t.sizeKB,
      status: t.status, // queued | resolving | active | done | error | cancelled
      bytes: t.bytes,
      total: t.total,
      speed: t.speed,
      error: t.error,
      destPath: t.destPath,
      startedAt: t.startedAt || null,
      endedAt: t.endedAt || null,
    }));
  }

  addUpload(folderId, localPath, name, size, folderName) {
    const safeName = sanitizeName(name);
    const task = {
      id: ++this.seq,
      kind: "upload",
      folderId,
      folderName: folderName || null,
      localPath,
      name: safeName,
      dest: folderName ? `chomikuj: /${folderName}` : "chomikuj",
      sizeKB: Math.max(1, Math.round(size / 1024)),
      status: "queued",
      bytes: 0,
      total: size,
      speed: 0,
      error: null,
      destPath: null,
      tmpPath: null,
      controller: null,
      cancelled: false,
      startedAt: null,
      endedAt: null,
    };
    this.tasks.set(task.id, task);
    this.queue.push(task.id);
    this._emit();
    this.pump();
    return task.id;
  }

  add(fileId, name, sizeKB = 0) {
    const safeName = sanitizeName(name);
    const destPath = uniquePath(this.settings.get("downloadDir"), safeName);
    const task = {
      id: ++this.seq,
      kind: "download",
      fileId,
      name: safeName,
      sizeKB,
      status: "queued",
      bytes: 0,
      total: sizeKB * 1024 || 0,
      speed: 0,
      error: null,
      destPath,
      tmpPath: destPath + ".part",
      controller: null,
      cancelled: false,
      startedAt: null,
      endedAt: null,
    };
    this.tasks.set(task.id, task);
    this.queue.push(task.id);
    this._emit();
    this.pump();
    return task.id;
  }

  cancel(taskId) {
    const task = this.tasks.get(taskId);
    if (!task) return false;
    if (task.status === "queued") {
      task.status = "cancelled";
      this.queue = this.queue.filter((id) => id !== taskId);
      this._emit();
      return true;
    }
    task.cancelled = true;
    if (task.controller) task.controller.abort();
    return true;
  }

  clearFinished() {
    for (const [id, task] of this.tasks) {
      if (["done", "error", "cancelled"].includes(task.status)) {
        this.tasks.delete(id);
      }
    }
    this._emit();
  }

  remove(taskId) {
    const task = this.tasks.get(taskId);
    if (!task || !["done", "error", "cancelled"].includes(task.status)) return false;
    this.tasks.delete(taskId);
    this._emit();
    return true;
  }

  pump() {
    while (this.active.size < this.concurrency && this.queue.length) {
      const id = this.queue.shift();
      const task = this.tasks.get(id);
      if (!task || task.status !== "queued") continue;
      this.active.add(id);
      this.run(task).catch((err) => {
        this.log("download error:", err && err.message);
        this._fail(task, err && err.message ? err.message : "Nieznany błąd pobierania.");
      });
    }
  }

  async run(task) {
    if (task.kind === "upload") {
      await this.runUpload(task);
      return;
    }
    task.startedAt = Date.now();
    task.status = "resolving";
    this._emit();

    let fileUrl;
    try {
      const info = await this.api.getDownloadUrl(task.fileId);
      fileUrl = info.url;
      if (info.balance) this.emit("balance", info.balance);
    } catch (err) {
      if (task.cancelled) {
        this._cancel(task);
        return;
      }
      this._fail(task, err.message || "Nie udało się przygotować pobierania.");
      return;
    }
    if (task.cancelled) {
      this._cancel(task);
      return;
    }

    task.status = "active";
    this._emit();

    const controller = new AbortController();
    task.controller = controller;

    let res;
    try {
      res = await this.openDownloadStream(fileUrl, controller);
    } catch (err) {
      if (controller.signal.aborted) {
        this._cancel(task);
      } else if (err.statusCode === 403) {
        this._fail(task, "Odmowa dostępu do pliku (link wygasł). Spróbuj ponownie.");
      } else {
        this._fail(task, err.message || "Nie udało się połączyć z serwerem plików.");
      }
      return;
    }

    const contentLength = Number(res.headers["content-length"]) || 0;
    if (contentLength > 0) task.total = contentLength;

    const fd = fs.openSync(task.tmpPath, "w");
    let lastEmit = 0;
    let windowBytes = 0;
    let windowStart = Date.now();
    let streamResolve = null;
    const onAbort = () => {
      try {
        res.destroy();
      } catch {
        /* ignore */
      }
      if (streamResolve) streamResolve();
    };
    controller.signal.addEventListener("abort", onAbort);

    try {
      await new Promise((resolve, reject) => {
        streamResolve = resolve;
        res.on("data", (chunk) => {
          if (controller.signal.aborted) return;
          task.bytes += chunk.length;
          try {
            fs.writeSync(fd, chunk);
          } catch (err) {
            reject(err);
            return;
          }
          windowBytes += chunk.length;
          const now = Date.now();
          const windowSec = (now - windowStart) / 1000;
          if (windowSec >= 0.5) {
            task.speed = windowBytes / windowSec;
            windowBytes = 0;
            windowStart = now;
          }
          if (now - lastEmit > 150) {
            lastEmit = now;
            this._emit();
          }
        });
        res.on("end", resolve);
        res.on("close", resolve);
        res.on("error", (err) => {
          if (controller.signal.aborted) resolve();
          else reject(err);
        });
      });
      fs.closeSync(fd);
      controller.signal.removeEventListener("abort", onAbort);
      if (controller.signal.aborted) {
        this._cancel(task);
        return;
      }
    } catch (err) {
      try {
        fs.closeSync(fd);
      } catch {
        /* ignore */
      }
      controller.signal.removeEventListener("abort", onAbort);
      this._fail(task, "Pobieranie przerwane — problem z siecią.");
      return;
    }

    try {
      fs.renameSync(task.tmpPath, task.destPath);
    } catch (err) {
      this._fail(task, "Nie udało się zapisać pliku na dysku.");
      return;
    }

    task.status = "done";
    task.endedAt = Date.now();
    task.speed = 0;
    task.bytes = task.total;
    task.controller = null;
    this.active.delete(task.id);
    this._emit();
    this.emit("completed", task);
    this.pump();
  }

  async runUpload(task) {
    task.startedAt = Date.now();
    task.status = "resolving";
    this._emit();

    let nego;
    try {
      const crc = await crc32FileHex(task.localPath);
      nego = await this.api.partialUpload(task.folderId, task.name, task.total, crc);
    } catch (err) {
      if (task.cancelled) {
        this._cancel(task);
        return;
      }
      this._fail(task, err.message || "Nie udało się rozpocząć wysyłania.");
      return;
    }
    if (task.cancelled) {
      this._cancel(task);
      return;
    }

    if (nego.completed) {
      task.bytes = task.total;
      task.status = "done";
      task.endedAt = Date.now();
      task.speed = 0;
      this.active.delete(task.id);
      this._emit();
      this.emit("completed", task);
      this.pump();
      return;
    }
    if (!nego.url) {
      this._fail(task, "Serwer nie zwrócił adresu wysyłania.");
      return;
    }

    task.status = "active";
    this._emit();
    const controller = new AbortController();
    task.controller = controller;

    const fd = fs.openSync(task.localPath, "r");
    let offset = Math.max(0, Math.min(nego.chunk || 0, task.total));
    let windowBytes = 0;
    let windowStart = Date.now();
    let lastEmit = 0;

    const emitProgress = () => {
      const now = Date.now();
      const sec = (now - windowStart) / 1000;
      if (sec >= 0.5) {
        task.speed = windowBytes / sec;
        windowBytes = 0;
        windowStart = now;
      }
      if (now - lastEmit > 150) {
        lastEmit = now;
        this._emit();
      }
    };

    try {
      let completedEarly = false;
      while (offset < task.total) {
        if (controller.signal.aborted) {
          fs.closeSync(fd);
          this._cancel(task);
          return;
        }
        const len = Math.min(512 * 1024, task.total - offset);
        const buf = Buffer.allocUnsafe(len);
        fs.readSync(fd, buf, 0, len, offset);
        const sent = await this.sendChunk(task, nego.url, buf, offset, offset + len, controller);
        if (sent === "done") {
          completedEarly = true;
          offset = task.total;
          task.bytes = task.total;
          break;
        }
        if (sent === "cancelled") {
          fs.closeSync(fd);
          this._cancel(task);
          return;
        }
        if (sent === "conflict") {
          throw new Error(
            "Serwer odrzucił fragment (HTTP 409). Plik o tej nazwie może już istnieć w folderze."
          );
        }
        // 206 partial -> advance
        offset += len;
        task.bytes = offset;
        windowBytes += len;
        emitProgress();
      }
      // Only needed when the last data chunk returned 206 (partial accept):
      // confirm with an empty final request carrying File-Range size-size.
      if (!completedEarly) {
        let terminal = 0;
        let finalStatus = null;
        while (terminal < 2) {
          if (controller.signal.aborted) {
            fs.closeSync(fd);
            this._cancel(task);
            return;
          }
          finalStatus = await this.sendChunk(
            task, nego.url, Buffer.alloc(0), task.total, task.total, controller
          );
          if (finalStatus === "done") break;
          if (finalStatus === "cancelled") {
            fs.closeSync(fd);
            this._cancel(task);
            return;
          }
          if (finalStatus === "conflict") break; // server already has the file
          terminal += 1;
        }
      }
      fs.closeSync(fd);
      task.bytes = task.total;
      task.status = "done";
      task.endedAt = Date.now();
      task.speed = 0;
      task.controller = null;
      this.active.delete(task.id);
      this._emit();
      this.emit("completed", task);
      this.pump();
    } catch (err) {
      try {
        fs.closeSync(fd);
      } catch {
        /* ignore */
      }
      if (err.name === "AbortError") {
        this._cancel(task);
      } else {
        this._fail(task, err.message || "Wysyłanie przerwane.");
      }
    }
  }

  // Returns "done" | "cancelled" | throws on fatal error (after retries).
  async sendChunk(task, url, data, start, end, controller) {
    if (controller.signal.aborted) return "cancelled";
    const boundary = `***${Date.now() * 1000}***`;
    const body = buildMultipart(boundary, task.name, data);
    let attempt = 0;
    for (;;) {
      attempt += 1;
      let status;
      try {
        status = await this.postChunk(url, boundary, body, start, end, controller);
      } catch (err) {
        if (attempt <= 2) {
          await sleep(500 * attempt);
          continue;
        }
        throw new Error("Problem z siecią podczas wysyłania.");
      }
      if (status === "cancelled") return "cancelled";
      if (status === 200) return "done";
      if (status === 206) return "partial";
      if (status === 409) return "conflict";
      if ([408, 410, 429].includes(status) || status >= 500) {
        if (attempt <= 2) {
          await sleep(500 * attempt);
          continue;
        }
        throw new Error(`Serwer zwrócił błąd HTTP ${status}.`);
      }
      throw new Error(`Serwer zwrócił błąd HTTP ${status}.`);
    }
  }

  openDownloadStream(url, controller) {
    const httpLib = url.startsWith("https:")
      ? require("node:https")
      : require("node:http");
    const open = (u, redirectsLeft) =>
      new Promise((resolve, reject) => {
        const parsed = new URL(u);
        const req = httpLib.request(
          {
            hostname: parsed.hostname,
            port: parsed.port || (parsed.protocol === "https:" ? 443 : 80),
            path: parsed.pathname + parsed.search,
            method: "GET",
            headers: { "User-Agent": UA },
          },
          (res) => {
            if (
              [301, 302, 303, 307, 308].includes(res.statusCode) &&
              res.headers.location &&
              redirectsLeft > 0
            ) {
              res.resume();
              resolve(open(new URL(res.headers.location, u).toString(), redirectsLeft - 1));
              return;
            }
            if (res.statusCode < 200 || res.statusCode >= 300) {
              res.resume();
              const err = new Error(`Serwer zwrócił błąd HTTP ${res.statusCode}.`);
              err.statusCode = res.statusCode;
              reject(err);
              return;
            }
            resolve(res);
          }
        );
        const onAbort = () => req.destroy();
        controller.signal.addEventListener("abort", onAbort);
        req.on("close", () => controller.signal.removeEventListener("abort", onAbort));
        req.on("error", (err) => {
          if (controller.signal.aborted) {
            reject(Object.assign(new Error("aborted"), { name: "AbortError" }));
          } else {
            reject(err);
          }
        });
        req.end();
      });
    return open(url, 5);
  }

  postChunk(url, boundary, body, start, end, controller) {
    const httpLib = url.startsWith("https:")
      ? require("node:https")
      : require("node:http");
    return new Promise((resolve, reject) => {
      const parsed = new URL(url);
      const req = httpLib.request(
        {
          hostname: parsed.hostname,
          port: parsed.port || (parsed.protocol === "https:" ? 443 : 80),
          path: parsed.pathname + parsed.search,
          method: "POST",
          headers: {
            "User-Agent": UA,
            ENCTYPE: "multipart/form-data",
            "File-Range": `${start}-${end}`,
            "Content-Type": `multipart/form-data;boundary=${boundary}`,
            "Content-Length": body.length,
          },
        },
        (res) => {
          res.resume();
          res.on("end", () => resolve(res.statusCode));
          res.on("error", () => resolve(res.statusCode));
        }
      );
      let resolved = false;
      const settle = (value) => {
        if (!resolved) {
          resolved = true;
          resolve(value);
        }
      };
      const onAbort = () => {
        req.destroy();
        settle("cancelled");
      };
      controller.signal.addEventListener("abort", onAbort);
      req.on("close", () => controller.signal.removeEventListener("abort", onAbort));
      req.on("error", (err) => {
        if (controller.signal.aborted) settle("cancelled");
        else reject(err);
      });
      req.end(body);
    });
  }

  _cancel(task) {
    try {
      if (task.tmpPath && fs.existsSync(task.tmpPath)) fs.unlinkSync(task.tmpPath);
    } catch {
      /* ignore */
    }
    task.status = "cancelled";
    task.endedAt = Date.now();
    task.speed = 0;
    task.error = null;
    task.controller = null;
    this.active.delete(task.id);
    this._emit();
    this.pump();
  }

  _fail(task, message) {
    try {
      if (task.tmpPath && fs.existsSync(task.tmpPath)) fs.unlinkSync(task.tmpPath);
    } catch {
      /* ignore */
    }
    task.status = "error";
    task.endedAt = Date.now();
    task.speed = 0;
    task.error = message;
    task.controller = null;
    this.active.delete(task.id);
    this._emit();
    this.pump();
  }

  _emit() {
    this.emit("update", this.snapshot());
  }
}

module.exports = { DownloadManager, sanitizeName, fmtSize, crc32FileHex, buildMultipart };
