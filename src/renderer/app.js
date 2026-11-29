"use strict";

window.__ceErrors = [];
window.addEventListener("error", (e) => {
  window.__ceErrors.push(String(e.message || e.error || "unknown"));
});
window.addEventListener("unhandledrejection", (e) => {
  const r = e.reason;
  window.__ceErrors.push("promise: " + String(r && r.message ? r.message : r));
});

/* ================= helpers ================= */

const $ = (sel) => document.querySelector(sel);
const $$ = (sel) => [...document.querySelectorAll(sel)];

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text != null) node.textContent = text;
  return node;
}

function fmtSize(bytes) {
  if (!Number.isFinite(bytes) || bytes <= 0) return "0 B";
  const units = ["B", "KB", "MB", "GB", "TB"];
  const i = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1);
  const v = bytes / 1024 ** i;
  return `${v >= 100 ? Math.round(v) : v.toFixed(1)} ${units[i]}`;
}

function fmtKB(kb) {
  return fmtSize((Number(kb) || 0) * 1024);
}

function fmtSpeed(bps) {
  return `${fmtSize(bps)}/s`;
}

function fmtEta(seconds) {
  if (!Number.isFinite(seconds) || seconds <= 0) return "";
  if (seconds < 60) return `${Math.ceil(seconds)} s`;
  if (seconds < 3600) return `${Math.floor(seconds / 60)} min ${seconds % 60 ? Math.floor(seconds % 60) + " s" : ""}`;
  return `${Math.floor(seconds / 3600)} godz ${Math.floor((seconds % 3600) / 60)} min`;
}

function fmtTime(ts) {
  if (!ts) return "";
  const d = new Date(ts);
  const now = new Date();
  const sameDay = d.toDateString() === now.toDateString();
  const clock = d.toLocaleTimeString("pl-PL", {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
  return sameDay ? clock : `${d.toLocaleDateString("pl-PL")} ${clock}`;
}

function debounce(fn, ms) {
  let t;
  return (...args) => {
    clearTimeout(t);
    t = setTimeout(() => fn(...args), ms);
  };
}

function toast(message, kind = "info", ms = 4200) {
  const box = $("#toasts");
  const node = el("div", `toast ${kind}`, message);
  box.appendChild(node);
  setTimeout(() => {
    node.style.opacity = "0";
    node.style.transition = "opacity .25s";
    setTimeout(() => node.remove(), 260);
  }, ms);
}

/* ================= icons ================= */

const I = {
  folder:
    '<svg viewBox="0 0 24 24" fill="none"><path d="M3 7.5A2.5 2.5 0 0 1 5.5 5h4l2 2.2h7A2.5 2.5 0 0 1 21 9.7v7.3a2.5 2.5 0 0 1-2.5 2.5h-13A2.5 2.5 0 0 1 3 17V7.5Z" fill="#f3b34c"/><path d="M3 10.5h18" stroke="#00000022" stroke-width="1"/></svg>',
  folderLocked:
    '<svg viewBox="0 0 24 24" fill="none"><path d="M3 7.5A2.5 2.5 0 0 1 5.5 5h4l2 2.2h7A2.5 2.5 0 0 1 21 9.7v7.3a2.5 2.5 0 0 1-2.5 2.5h-13A2.5 2.5 0 0 1 3 17V7.5Z" fill="#f3b34c"/><rect x="9" y="10.5" width="7" height="5.5" rx="1" fill="#0d1117"/><path d="M10.2 10.5v-1.2a2.6 2.6 0 0 1 5.2 0v1.2" stroke="#0d1117" stroke-width="1.4"/></svg>',
  file:
    '<svg viewBox="0 0 24 24" fill="none"><path d="M6 2.8h7.2L19 8.6v11.2a1.4 1.4 0 0 1-1.4 1.4H6A1.4 1.4 0 0 1 4.6 19.8V4.2A1.4 1.4 0 0 1 6 2.8Z" fill="#8b98a8"/><path d="M13 3v5.8h5.8" fill="#c8d2dc"/></svg>',
  image:
    '<svg viewBox="0 0 24 24" fill="none"><rect x="3.5" y="4.5" width="17" height="15" rx="2.5" fill="#4d9de0"/><circle cx="9" cy="10" r="1.8" fill="#fff"/><path d="m5 17.5 4.5-4.5 3.5 3.5 2.8-2.8 3.2 3.2" stroke="#fff" stroke-width="1.6" fill="none" stroke-linecap="round"/></svg>',
  video:
    '<svg viewBox="0 0 24 24" fill="none"><rect x="3.5" y="5" width="17" height="14" rx="2.5" fill="#a06bd8"/><path d="M10.2 9.2v5.6L15 12l-4.8-2.8Z" fill="#fff"/></svg>',
  audio:
    '<svg viewBox="0 0 24 24" fill="none"><circle cx="12" cy="12" r="8.5" fill="#e56b9f"/><path d="M9.2 9.2 9.2 14.8 12.4 12.9v-2.3l2.4-1.4v6" stroke="#fff" stroke-width="1.5" fill="none" stroke-linecap="round"/></svg>',
  archive:
    '<svg viewBox="0 0 24 24" fill="none"><rect x="3.5" y="4" width="17" height="4.5" rx="1.2" fill="#d8a13a"/><path d="M3.5 8.5h17V19a1.4 1.4 0 0 1-1.4 1.4H4.9A1.4 1.4 0 0 1 3.5 19V8.5Z" fill="#e8b45a"/><path d="M10 12.5h4" stroke="#8a6417" stroke-width="1.4"/></svg>',
  pdf:
    '<svg viewBox="0 0 24 24" fill="none"><path d="M6 2.8h7.2L19 8.6v11.2a1.4 1.4 0 0 1-1.4 1.4H6A1.4 1.4 0 0 1 4.6 19.8V4.2A1.4 1.4 0 0 1 6 2.8Z" fill="#ef6b5f"/><path d="M13 3v5.8h5.8" fill="#f8a49c"/><text x="12" y="18.4" text-anchor="middle" font-size="6.4" font-weight="800" fill="#fff" font-family="sans-serif">PDF</text></svg>',
  text:
    '<svg viewBox="0 0 24 24" fill="none"><path d="M6 2.8h7.2L19 8.6v11.2a1.4 1.4 0 0 1-1.4 1.4H6A1.4 1.4 0 0 1 4.6 19.8V4.2A1.4 1.4 0 0 1 6 2.8Z" fill="#7f8ea0"/><path d="M13 3v5.8h5.8" fill="#c8d2dc"/><path d="M8 13h8M8 15.5h8M8 18h5" stroke="#fff" stroke-width="1.3" stroke-linecap="round"/></svg>',
  search: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><circle cx="11" cy="11" r="6.5"/><path d="m20 20-3.8-3.8"/></svg>',
  download: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 4v10m0 0 4.2-4.2M12 14l-4.2-4.2"/><path d="M5 19h14"/></svg>',
  upload: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 14V4m0 0-4.2 4.2M12 4l4.2 4.2"/><path d="M5 19h14"/></svg>',
  trash: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4 7h16M9 7V5a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2m3 0-1 12a2 2 0 0 1-2 2H9a2 2 0 0 1-2-2L6 7"/><path d="M10 11v6M14 11v6"/></svg>',
  cog: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"><circle cx="12" cy="12" r="3.2"/><path d="M19.2 12a7.2 7.2 0 0 0-.1-1.2l2-1.5-2-3.4-2.3 1a7.5 7.5 0 0 0-2-1.2L14.3 3h-4.6l-.5 2.7a7.5 7.5 0 0 0-2 1.2l-2.3-1-2 3.4 2 1.5a7.2 7.2 0 0 0 0 2.4l-2 1.5 2 3.4 2.3-1a7.5 7.5 0 0 0 2 1.2l.5 2.7h4.6l.5-2.7a7.5 7.5 0 0 0 2-1.2l2.3 1 2-3.4-2-1.5c.1-.4.1-.8.1-1.2Z"/></svg>',
  logout: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M14 4H7a1.5 1.5 0 0 0-1.5 1.5v13A1.5 1.5 0 0 0 7 20h7"/><path d="m11 12 8-8M19 4h-6m6 0v6M19 12v6a1.5 1.5 0 0 1-1.5 1.5H15"/></svg>',
  back: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M14.5 5 8 12l6.5 7"/></svg>',
  up: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 19V6m0 0-5.5 5.5M12 6l5.5 5.5"/></svg>',
  refresh: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M20 12a8 8 0 1 1-2.3-5.6"/><path d="M20 4v4h-4"/></svg>',
  grid: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"><rect x="4" y="4" width="6.5" height="6.5" rx="1.5"/><rect x="13.5" y="4" width="6.5" height="6.5" rx="1.5"/><rect x="4" y="13.5" width="6.5" height="6.5" rx="1.5"/><rect x="13.5" y="13.5" width="6.5" height="6.5" rx="1.5"/></svg>',
  list: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M9 6h11M9 12h11M9 18h11"/><circle cx="4.8" cy="6" r="1" fill="currentColor"/><circle cx="4.8" cy="12" r="1" fill="currentColor"/><circle cx="4.8" cy="18" r="1" fill="currentColor"/></svg>',
  chevronUp: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="m6 15 6-6 6 6"/></svg>',
  chevronDown: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="m6 9 6 6 6-6"/></svg>',
  x: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"><path d="m6 6 12 12M18 6 6 18"/></svg>',
  folderOpen: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"><path d="M3 7.5A2.5 2.5 0 0 1 5.5 5h4l2 2.2h7A2.5 2.5 0 0 1 21 9.7v1.1H5.6L3.8 16 3 7.5Z"/><path d="M3.8 16 5.6 10.8h15L18.8 16a1 1 0 0 1-1 .8H4.8a1 1 0 0 1-1-.8Z"/></svg>',
  empty: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.3"><path d="M3 8.5A2.5 2.5 0 0 1 5.5 6h4l2 2.2h7A2.5 2.5 0 0 1 21 10.7v6.8a2.5 2.5 0 0 1-2.5 2.5h-13A2.5 2.5 0 0 1 3 17.5V8.5Z"/></svg>',
  check: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="m5 13 4.5 4.5L19 7"/></svg>',
  lock: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><rect x="5.5" y="10.5" width="13" height="9" rx="2"/><path d="M8.5 10.5V8a3.5 3.5 0 0 1 7 0v2.5"/></svg>',
};

function icon(name) {
  const span = document.createElement("span");
  span.dataset.icon = name;
  span.innerHTML = I[name] || I.file;
  return span;
}

function extOf(name) {
  const m = /\.([a-z0-9]{1,8})$/i.exec(name || "");
  return m ? m[1].toLowerCase() : "";
}

function fileIcon(file) {
  const ext = file.type || extOf(file.name);
  let name = "file";
  if (["png", "jpg", "jpeg", "gif", "webp", "bmp", "svg", "tif", "tiff"].includes(ext)) name = "image";
  else if (["mp4", "mkv", "avi", "mov", "wmv", "webm", "flv", "m4v"].includes(ext)) name = "video";
  else if (["mp3", "wav", "flac", "ogg", "m4a", "aac", "wma", "opus"].includes(ext)) name = "audio";
  else if (["zip", "rar", "7z", "tar", "gz", "bz2", "xz", "iso", "cab"].includes(ext)) name = "archive";
  else if (ext === "pdf") name = "pdf";
  else if (["txt", "md", "log", "csv", "json", "xml", "ini", "srt", "nfo"].includes(ext)) name = "text";
  const span = document.createElement("span");
  span.className = "file-thumb";
  span.innerHTML = I[name];
  return span;
}

/* ================= state ================= */

const state = {
  account: null,
  info: null,
  route: "files",
  path: [{ id: 0, name: "Mój chomik" }],
  entries: [],
  hasNext: false,
  page: 1,
  loading: false,
  filter: "",
  view: localStorage.getItem("ce.view") || "grid",
  selected: new Set(),
  transfers: [],
  settings: null,
  search: { query: "", page: 1, hasNext: false },
};

const seenDoneUploads = new Set();

/* ================= routing ================= */

function showRoute(route) {
  state.route = route;
  for (const item of $$(".nav-item[data-route]")) {
    item.classList.toggle("active", item.dataset.route === route);
  }
  $("#route-files").hidden = route !== "files";
  $("#route-search").hidden = route !== "search";
  $("#route-transfers").hidden = route !== "transfers";
  $("#route-settings").hidden = route !== "settings";
  hideCtx();
  if (route === "transfers") renderTransfersPage();
  if (route === "settings") loadSettings();
  if (route === "search") {
    $("#search-input").focus();
    if (!document.querySelector("#search-results .file-card")) {
      renderSearchPlaceholder();
    }
  }
}

/* ================= login ================= */

async function restoreSession() {
  const res = await window.chomik.auth.restore();
  if (res.ok && res.data && res.data.ok) {
    enterMain(res.data);
    return;
  }
  const username = (res.ok && res.data && res.data.username) || localStorage.getItem("ce.username") || "";
  $("#login-user").value = username;
  const note = $("#login-note");
  if (res.ok && res.data && res.data.reason === "password") {
    note.hidden = false;
    note.textContent = "Mamy zapisany login, ale hasło musisz podać ponownie (nie można go było zapisać bezpiecznie).";
  }
}

async function doLogin(event) {
  event.preventDefault();
  const username = $("#login-user").value.trim();
  const password = $("#login-pass").value;
  const remember = $("#login-remember").checked;
  const errorBox = $("#login-error");
  errorBox.hidden = true;

  const submit = $("#login-submit");
  submit.disabled = true;
  submit.querySelector(".btn-label").hidden = true;
  submit.querySelector(".spinner").hidden = false;

  const res = await window.chomik.auth.login(username, password, remember);
  submit.disabled = false;
  submit.querySelector(".btn-label").hidden = false;
  submit.querySelector(".spinner").hidden = true;

  if (!res.ok) {
    errorBox.textContent = res.error;
    errorBox.hidden = false;
    return;
  }
  localStorage.setItem("ce.username", username);
  enterMain(res.data);
}

function enterMain(data) {
  state.account = data.account;
  state.info = data.info;
  $("#login-view").hidden = true;
  $("#main-view").hidden = false;
  renderAccount();
  showRoute("files");
  state.path = [{ id: 0, name: "Mój chomik" }];
  openFolder(0, { push: false });
  if (window.chomik.isCaptureMode()) captureFlow();
}

/* ================= account ================= */

function renderAccount() {
  if (!state.account) return;
  $("#account-name").textContent = state.account.name;
  const avatar = $("#account-avatar");
  avatar.textContent = "";
  if (state.account.avatarUrl) {
    const img = document.createElement("img");
    img.src = state.account.avatarUrl;
    img.onerror = () => {
      avatar.textContent = state.account.name.charAt(0).toUpperCase();
    };
    avatar.appendChild(img);
  } else {
    avatar.textContent = state.account.name.charAt(0).toUpperCase();
  }
  renderAccountInfo(state.info);
}

function renderAccountInfo(info) {
  if (!info) {
    $("#account-balance").textContent = "";
    $("#transfer-line").textContent = "";
    return;
  }
  if (info.hasUnlimitedTransfer) {
    $("#account-balance").textContent = "Dostępne: bez limitu";
    $("#transfer-line").textContent = info.pointsInfo || "";
  } else {
    const raw = info.balanceInfo || `Transfer: ${fmtSize(info.transfer * 1024)}`;
    $("#account-balance").textContent = raw
      .replace(/^Dostępny transfer\s*:\s*/i, "Dostępne: ")
      .replace(/^Transfer\s*:\s*/i, "Dostępne: ");
    $("#transfer-line").textContent = info.pointsInfo ? `${info.pointsInfo} · transfer` : "";
  }
}

/* ================= files ================= */

async function openFolder(id, { push = true } = {}) {
  const targetFolder = state.entries.find((e) => e.fileId === undefined && e.id === id);
  state.loading = true;
  state.selected.clear();
  state.page = 1;
  renderFiles();
  const res = await window.chomik.folder.list(id, 1);
  state.loading = false;
  if (!res.ok) {
    if (res.error.toLowerCase().includes("hasł") || res.error.toLowerCase().includes("unauthorized")) {
      const ok = await promptPassword(
        targetFolder || { id, name: "Folder", accountId: null }
      );
      if (ok) {
        await openFolder(id, { push });
        return;
      }
    }
    renderEmpty(`Błąd: ${res.error}`);
    return;
  }
  if (push) {
    state.path.push({ id, name: targetFolder ? targetFolder.name : "…" });
  } else {
    state.path[state.path.length - 1] = { id, name: state.path[state.path.length - 1].name };
  }
  state.entries = [...res.data.folders, ...res.data.files];
  state.hasNext = res.data.hasNext;
  renderFiles();
  updateNavButtons();
}

async function loadMore() {
  state.page += 1;
  const res = await window.chomik.folder.list(state.path[state.path.length - 1].id, state.page);
  if (!res.ok) {
    toast(res.error, "error");
    return;
  }
  state.entries.push(...res.data.folders, ...res.data.files);
  state.hasNext = res.data.hasNext;
  renderFiles();
}

function goBack() {
  if (state.path.length <= 1) return;
  state.path.pop();
  openFolder(state.path[state.path.length - 1].id, { push: false });
}

function goUp() {
  if (state.path.length <= 1) return;
  goBack();
}

function goHome() {
  state.path = [{ id: 0, name: "Mój chomik" }];
  openFolder(0, { push: false });
}

function renderFiles() {
  const area = $("#files-area");
  area.className = `files-area ${state.view}`;
  area.textContent = "";

  if (state.loading) {
    for (let i = 0; i < 12; i++) area.appendChild(el("div", "skeleton"));
    return;
  }

  const term = state.filter.trim().toLowerCase();
  const entries = term
    ? state.entries.filter((e) => e.name.toLowerCase().includes(term))
    : state.entries;

  $("#btn-load-more").hidden = !state.hasNext;
  updateSelectionCount();

  if (entries.length === 0) {
    renderEmpty(term ? "Brak wyników dla tego filtru" : "Ten folder jest pusty");
    return;
  }

  for (const entry of entries) {
    area.appendChild(state.view === "grid" ? fileCard(entry) : fileRow(entry));
  }
}

function renderEmpty(message) {
  const area = $("#files-area");
  area.classList.add("has-empty");
  const box = el("div", "empty-state");
  box.appendChild(icon("empty"));
  box.appendChild(el("div", "empty-title", message));
  area.appendChild(box);
}

function entryKey(entry) {
  return entry.fileId !== undefined ? `f:${entry.fileId}` : `d:${entry.id}`;
}

function fileCard(entry) {
  const isFolder = entry.fileId === undefined;
  const card = el("div", "file-card");
  card.dataset.key = entryKey(entry);
  if (!isFolder && state.selected.has(entryKey(entry))) card.classList.add("selected");

  if (isFolder) {
    const thumb = el("span", "file-thumb");
    thumb.innerHTML = entry.hasPassword ? I.folderLocked : I.folder;
    card.appendChild(thumb);
    card.appendChild(el("div", "file-name", entry.name));
    card.appendChild(el("div", "file-sub", entry.hasPassword ? "Chroniony" : "Folder"));
  } else {
    card.appendChild(fileIcon(entry));
    card.appendChild(el("div", "file-name", entry.name));
    card.appendChild(el("div", "file-sub", fmtKB(entry.sizeKB)));
  }

  card.addEventListener("click", (event) => onEntryClick(entry, card, event));
  if (!isFolder) card.addEventListener("dblclick", () => startDownloads([entry]));
  card.addEventListener("contextmenu", (event) => openCtx(event, entry, card));
  return card;
}

function fileRow(entry) {
  const isFolder = entry.fileId === undefined;
  const row = el("div", "file-row");
  row.dataset.key = entryKey(entry);
  if (!isFolder && state.selected.has(entryKey(entry))) row.classList.add("selected");

  const nameBox = el("div", "row-name");
  if (isFolder) {
    const thumb = el("span", "file-thumb");
    thumb.innerHTML = entry.hasPassword ? I.folderLocked : I.folder;
    nameBox.appendChild(thumb);
  } else {
    nameBox.appendChild(fileIcon(entry));
  }
  nameBox.appendChild(el("div", "file-name", entry.name));
  row.appendChild(nameBox);
  row.appendChild(el("div", "cell", isFolder ? (entry.hasPassword ? "Chroniony" : "Folder") : fmtKB(entry.sizeKB)));
  row.appendChild(el("div", "cell", isFolder ? "" : entry.mediaType || extOf(entry.name).toUpperCase() || "—"));

  row.addEventListener("click", (event) => onEntryClick(entry, row, event));
  if (!isFolder) row.addEventListener("dblclick", () => startDownloads([entry]));
  row.addEventListener("contextmenu", (event) => openCtx(event, entry, row));
  return row;
}

function onEntryClick(entry, node, event) {
  // Single click on a folder navigates into it.
  if (entry.fileId === undefined) {
    openFolder(entry.id);
    return;
  }
  const key = entryKey(entry);
  const add = event.ctrlKey || event.metaKey;
  const wasSelected = state.selected.has(key);
  if (!add && !wasSelected) state.selected.clear();
  if (state.selected.has(key)) state.selected.delete(key);
  else state.selected.add(key);
  syncSelection();
}

function syncSelection() {
  for (const node of $$("#files-area [data-key]")) {
    const selected = state.selected.has(node.dataset.key);
    node.classList.toggle("selected", selected);
  }
  updateSelectionCount();
}

function updateSelectionCount() {
  const count = state.selected.size;
  const btn = $("#btn-download-selected");
  const badge = $("#sel-count");
  btn.disabled = count === 0;
  badge.hidden = count === 0;
  badge.textContent = String(count);
}

function clearSelection() {
  state.selected.clear();
  syncSelection();
}

function downloadSelected() {
  const files = state.entries.filter(
    (e) => e.fileId !== undefined && state.selected.has(entryKey(e))
  );
  if (files.length) startDownloads(files);
}

function updateNavButtons() {
  $("#btn-back").disabled = state.path.length <= 1;
  $("#btn-up").disabled = state.path.length <= 1;
  const crumbs = $("#breadcrumbs");
  crumbs.textContent = "";
  state.path.forEach((part, i) => {
    if (i > 0) crumbs.appendChild(el("span", "crumb-sep", "/"));
    const btn = el("button", "crumb", part.name);
    btn.title = part.name;
    btn.addEventListener("click", () => {
      if (i === state.path.length - 1) return;
      state.path = state.path.slice(0, i + 1);
      openFolder(part.id, { push: false });
    });
    crumbs.appendChild(btn);
  });
  crumbs.scrollLeft = crumbs.scrollWidth;
}

/* ================= password modal ================= */

function promptPassword(folder) {
  return new Promise((resolve) => {
    const root = $("#modal-root");
    root.textContent = "";
    const backdrop = el("div", "modal-backdrop");
    const modal = el("div", "modal");
    modal.appendChild(el("h3", null, "Folder chroniony"));
    modal.appendChild(
      el("p", "modal-desc", `Folder „${folder.name || ""}” wymaga hasła. Podaj hasło, aby go otworzyć.`)
    );
    const field = el("label", "field");
    field.appendChild(el("span", null, "Hasło"));
    const input = el("input");
    input.type = "password";
    field.appendChild(input);
    modal.appendChild(field);
    const err = el("p", "form-error");
    err.hidden = true;
    modal.appendChild(err);
    const actions = el("div", "modal-actions");
    const cancelBtn = el("button", "btn btn-ghost", "Anuluj");
    const okBtn = el("button", "btn btn-primary", "Odblokuj");
    actions.appendChild(cancelBtn);
    actions.appendChild(okBtn);
    modal.appendChild(actions);
    backdrop.appendChild(modal);
    root.appendChild(backdrop);

    const close = (value) => {
      root.textContent = "";
      resolve(value);
    };
    cancelBtn.addEventListener("click", () => close(false));
    backdrop.addEventListener("click", (e) => {
      if (e.target === backdrop) close(false);
    });
    okBtn.addEventListener("click", async () => {
      const known = state.entries.find((e) => e.accountId);
      const accountId = folder.accountId || (known && known.accountId);
      const res = await window.chomik.folder.unlock(accountId, folder.id, input.value);
      if (res.ok) close(true);
      else {
        err.textContent = res.error;
        err.hidden = false;
        input.select();
      }
    });
    input.addEventListener("keydown", (e) => {
      if (e.key === "Enter") okBtn.click();
    });
    setTimeout(() => input.focus(), 30);
  });
}

/* ================= downloads ================= */

function startDownloads(files) {
  const items = files.map((f) => ({
    fileId: f.fileId !== undefined ? f.fileId : f.id,
    name: f.name,
    sizeKB: f.sizeKB || 0,
  }));
  window.chomik.downloads.start(items).then((res) => {
    if (!res.ok) toast(res.error, "error");
    else toast(`Dodano do pobierania: ${items.length}`, "info", 2200);
  });
  renderDock();
}

function transfersChanged(snapshot) {
  state.transfers = snapshot || [];
  for (const t of state.transfers) {
    if (t.kind === "upload" && t.status === "done" && !seenDoneUploads.has(t.id)) {
      seenDoneUploads.add(t.id);
      toast(`Wysłano: ${t.name}`, "info", 3200);
      if (state.route === "files" && state.path.length && !state.selected.size) {
        openFolder(state.path[state.path.length - 1].id, { push: false });
      }
    }
  }
  renderDock();
  renderTransfersPage();
}

function activeTransfers() {
  return state.transfers.filter((t) => ["queued", "resolving", "active"].includes(t.status));
}

function renderDock() {
  const dock = $("#download-dock");
  const active = activeTransfers();
  const badge = $("#transfer-badge");
  badge.hidden = active.length === 0;
  badge.textContent = active.length;

  if (active.length === 0 && !dock.classList.contains("pinned")) {
    dock.hidden = true;
    return;
  }
  dock.hidden = false;
  $("#dock-title").textContent = `Transfery (${active.length})`;

  const total = active.reduce((s, t) => s + t.speed, 0);
  const bytes = active.reduce((s, t) => s + t.bytes, 0);
  const totals = active.reduce((s, t) => s + (t.total || 0), 0);
  $("#dock-summary").textContent =
    active.length === 0
      ? ""
      : `${fmtSize(bytes)}${totals ? ` z ${fmtSize(totals)}` : ""} · ${fmtSpeed(total)}`;

  const list = $("#dock-list");
  list.textContent = "";
  for (const t of active) {
    const item = el("div", "dock-item");
    const nameBox = el("div");
    const nameLine = el("div", "t-name");
    if (t.kind === "upload") nameLine.appendChild(icon("upload"));
    nameLine.appendChild(el("span", "t-label", t.name));
    nameBox.appendChild(nameLine);
    nameBox.appendChild(
      el(
        "div",
        "t-meta",
        t.status === "queued"
          ? "W kolejce"
          : t.status === "resolving"
            ? "Przygotowywanie…"
            : `${fmtSize(t.bytes)} · ${fmtSpeed(t.speed)}`
      )
    );
    const actions = el("div", "t-actions");
    const cancelBtn = el("button", "icon-btn small");
    cancelBtn.innerHTML = I.x;
    cancelBtn.title = "Anuluj";
    cancelBtn.addEventListener("click", () => window.chomik.downloads.cancel(t.id));
    actions.appendChild(cancelBtn);
    item.appendChild(nameBox);
    item.appendChild(actions);
    const bar = el("div", t.status === "resolving" || !t.total ? "progress indeterminate" : "progress");
    const fill = el("div");
    fill.style.width = t.total ? `${Math.min(100, (t.bytes / t.total) * 100)}%` : "100%";
    bar.appendChild(fill);
    item.appendChild(bar);
    list.appendChild(item);
  }
}

function renderTransfersPage() {
  if (state.route !== "transfers") return;
  const list = $("#transfers-list");
  list.textContent = "";
  if (!state.transfers.length) {
    const empty = el("div", "empty-state");
    empty.appendChild(icon("download"));
    empty.appendChild(el("div", "empty-title", "Brak transferów"));
    list.appendChild(empty);
    return;
  }
  for (const t of state.transfers) {
    const row = el("div", "transfer-row");

    const main = el("div", "t-main");
    const nameLine = el("div", "t-name");
    nameLine.appendChild(icon(t.kind === "upload" ? "upload" : "download"));
    const label = el("span", "t-label", t.name);
    label.title = t.name;
    nameLine.appendChild(label);
    main.appendChild(nameLine);
    const destText = t.dest || t.destPath || "";
    if (destText) main.appendChild(el("div", "t-sub", destText));
    const times = [];
    if (t.startedAt) times.push(`Rozpoczęto: ${fmtTime(t.startedAt)}`);
    if (t.endedAt) times.push(`Zakończono: ${fmtTime(t.endedAt)}`);
    if (times.length) main.appendChild(el("div", "t-times", times.join("   ·   ")));
    row.appendChild(main);

    const statusMap = {
      queued: "W kolejce",
      resolving: "Przygotowywanie…",
      active: "",
      done: "Ukończono",
      error: "Błąd",
      cancelled: "Anulowano",
    };
    const status = el(
      "div",
      `t-status ${t.status}`,
      t.status === "active" && t.total
        ? `${fmtSize(t.bytes)} / ${fmtSize(t.total)} · ${fmtSpeed(t.speed)}`
        : t.status === "done"
          ? t.kind === "upload"
            ? "Wysłano"
            : "Ukończono"
          : statusMap[t.status] || ""
    );
    status.title = t.error || "";

    const side = el("div", "t-side");
    side.appendChild(status);
    const actions = el("div", "t-actions");
    if (t.status === "active" || t.status === "queued" || t.status === "resolving") {
      const cancelBtn = el("button", "icon-btn");
      cancelBtn.innerHTML = I.x;
      cancelBtn.title = "Anuluj";
      cancelBtn.addEventListener("click", () => window.chomik.downloads.cancel(t.id));
      actions.appendChild(cancelBtn);
    }
    if (t.status === "done") {
      if (t.kind === "upload") {
        const goBtn = el("button", "icon-btn");
        goBtn.innerHTML = I.folderOpen;
        goBtn.title = "Przejdź do folderu na chomiku";
        goBtn.addEventListener("click", () =>
          goToRemoteFolder(t.folderId, t.folderName || "")
        );
        actions.appendChild(goBtn);
      } else if (t.destPath) {
        const openBtn = el("button", "icon-btn");
        openBtn.innerHTML = I.folderOpen;
        openBtn.title = "Pokaż w folderze";
        openBtn.addEventListener("click", () => window.chomik.shell.showItem(t.destPath));
        actions.appendChild(openBtn);
      }
    }
    if (["done", "error", "cancelled"].includes(t.status)) {
      const removeBtn = el("button", "icon-btn");
      removeBtn.innerHTML = I.x;
      removeBtn.title = "Usuń z listy";
      removeBtn.addEventListener("click", () => window.chomik.downloads.remove(t.id));
      actions.appendChild(removeBtn);
    }
    side.appendChild(actions);
    row.appendChild(side);

    if (["active", "resolving"].includes(t.status)) {
      const bar = el("div", t.status === "resolving" || !t.total ? "progress indeterminate" : "progress");
      const fill = el("div");
      fill.style.width = t.total ? `${Math.min(100, (t.bytes / t.total) * 100)}%` : "100%";
      bar.appendChild(fill);
      row.appendChild(bar);
    }
    list.appendChild(row);
  }
}

function goToRemoteFolder(folderId, folderName) {
  showRoute("files");
  if (!folderId) {
    goHome();
    return;
  }
  state.path = [
    { id: 0, name: "Mój chomik" },
    { id: folderId, name: folderName || "Folder" },
  ];
  openFolder(folderId, { push: false });
}

/* ================= search ================= */

const runSearch = debounce(async () => {
  const query = $("#search-input").value.trim();
  const box = $("#search-results");
  const status = $("#search-status");
  const moreBtn = $("#btn-search-more");
  if (query.length < 2) {
    renderSearchPlaceholder();
    status.textContent = "";
    moreBtn.hidden = true;
    state.search = { query: "", page: 1, hasNext: false };
    return;
  }
  state.search.query = query;
  state.search.page = 1;
  box.textContent = "";
  status.textContent = "Szukam…";
  moreBtn.hidden = true;
  const res = await window.chomik.files.search(query, 1);
  if (!res.ok) {
    status.textContent = `Błąd: ${res.error}`;
    box.textContent = "";
    return;
  }
  state.search.hasNext = res.data.hasNext;
  appendSearchResults(res.data.results);
  const total = box.querySelectorAll(".file-card").length;
  status.textContent = total
    ? `Znaleziono: ${total}${res.data.hasNext ? " (więcej dostępnych)" : ""}`
    : "Nic nie znaleziono";
  moreBtn.hidden = !res.data.hasNext;
}, 450);

async function loadMoreSearch() {
  const query = state.search.query || $("#search-input").value.trim();
  const next = state.search.page + 1;
  const status = $("#search-status");
  const moreBtn = $("#btn-search-more");
  moreBtn.disabled = true;
  status.textContent = "Wczytywanie kolejnych wyników…";
  const res = await window.chomik.files.search(query, next);
  moreBtn.disabled = false;
  if (!res.ok) {
    status.textContent = `Błąd: ${res.error}`;
    return;
  }
  state.search.page = next;
  state.search.hasNext = res.data.hasNext;
  appendSearchResults(res.data.results);
  const total = $("#search-results").querySelectorAll(".file-card").length;
  status.textContent = `Znaleziono: ${total}${res.data.hasNext ? " (więcej dostępnych)" : ""}`;
  moreBtn.hidden = !res.data.hasNext;
}

function appendSearchResults(results) {
  const box = $("#search-results");
  box.classList.remove("has-empty");
  for (const r of results) {
    const card = el("div", "file-card search-result");
    const thumb = el("span", "file-thumb");
    if (r.thumbnail) {
      const img = document.createElement("img");
      img.src = r.thumbnail;
      img.referrerPolicy = "no-referrer";
      img.onerror = () => {
        thumb.innerHTML = I.file;
      };
      thumb.appendChild(img);
    } else {
      thumb.innerHTML = I.file;
    }
    card.appendChild(thumb);
    card.appendChild(el("div", "file-name", r.name));
    card.appendChild(el("div", "file-sub", `${fmtKB(r.sizeKB)}${r.folderName ? " · " + r.folderName : ""}`));
    card.title = r.folderName
      ? `Dwuklik: przejdź do folderu „${r.folderName}”`
      : "Dwuklik: przejdź do folderu z tym plikiem";
    card.addEventListener("dblclick", () => {
      goToRemoteFolder(r.folderId, r.folderName || "");
    });
    box.appendChild(card);
  }
}

function renderSearchPlaceholder() {
  const box = $("#search-results");
  box.textContent = "";
  box.classList.add("has-empty");
  const empty = el("div", "empty-state");
  empty.appendChild(icon("search"));
  empty.appendChild(el("div", "empty-title", "Wpisz czego szukasz"));
  empty.appendChild(
    el("div", "empty-sub", "Wyszukiwanie obejmuje pliki na całym chomikuj.pl")
  );
  box.appendChild(empty);
}

/* ================= settings ================= */

async function loadSettings() {
  const res = await window.chomik.settings.get();
  if (!res.ok) return;
  state.settings = res.data;
  $("#set-dir").value = res.data.downloadDir;
  $("#set-concurrent").value = res.data.maxConcurrent;
  $("#set-theme").value = res.data.theme;
}

async function saveSettings(values) {
  const res = await window.chomik.settings.set(values);
  if (!res.ok) toast(res.error, "error");
}

/* ================= context menu ================= */

function openCtx(event, entry, node) {
  event.preventDefault();
  if (!state.selected.has(entryKey(entry))) {
    state.selected.clear();
    state.selected.add(entryKey(entry));
    syncSelection();
  }
  const menu = $("#ctx-menu");
  menu.textContent = "";
  const isFolder = entry.fileId === undefined;

  const item = (label, icn, fn) => {
    const btn = el("button", "ctx-item", label);
    if (icn) btn.prepend(icon(icn));
    btn.addEventListener("click", () => {
      hideCtx();
      fn();
    });
    menu.appendChild(btn);
  };

  if (isFolder) {
    item("Otwórz", "folderOpen", () => openFolder(entry.id));
  } else {
    const files = state.entries.filter(
      (e) => e.fileId !== undefined && state.selected.has(entryKey(e))
    );
    item(`Pobierz${files.length > 1 ? ` (${files.length})` : ""}`, "download", () =>
      startDownloads(files.length ? files : [entry])
    );
  }
  menu.appendChild(el("div", "ctx-sep"));
  item("Odśwież", "refresh", () => openFolder(state.path[state.path.length - 1].id, { push: false }));

  const rect = node.getBoundingClientRect();
  menu.hidden = false;
  const mw = menu.offsetWidth;
  const mh = menu.offsetHeight;
  menu.style.left = `${Math.min(rect.left, window.innerWidth - mw - 8)}px`;
  menu.style.top = `${Math.min(rect.bottom, window.innerHeight - mh - 8)}px`;
}

function hideCtx() {
  $("#ctx-menu").hidden = true;
}

/* ================= capture mode (dev) ================= */

let captureStarted = false;

async function captureFlow() {
  if (captureStarted) return;
  captureStarted = true;
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const shot = async (name) => {
    await sleep(700);
    await window.chomik.dev.capture(name);
  };
  try {
    if ($("#main-view").hidden) {
      // still on the login screen — log in with test credentials first
      await shot("00-login");
      const creds = await window.chomik.dev.creds();
      if (!creds.ok || !creds.data) throw new Error("brak danych do testu");
      $("#login-user").value = creds.data.username;
      $("#login-pass").value = creds.data.password;
      await doLogin({ preventDefault() {} });
      await sleep(1400);
    }
    await shot("01-files");
    // selection bar: select a file via its checkbox, verify button enables
    const firstFile = state.entries.find((e) => e.fileId !== undefined);
    if (firstFile) {
      const key = `f:${firstFile.fileId}`;
      const card = document.querySelector(`#files-area [data-key="${key}"]`);
      if (card) {
        card.dispatchEvent(new MouseEvent("click", { bubbles: true }));
        await sleep(250);
        await window.chomik.dev.audit("audit-selection");
        // second click on the selected card should deselect it
        card.dispatchEvent(new MouseEvent("click", { bubbles: true }));
        await sleep(250);
        await window.chomik.dev.audit("audit-deselect");
      }
      clearSelection();
      await sleep(200);
    }
    // single-click folder navigation
    const firstFolder = state.entries.find((e) => e.fileId === undefined);
    if (firstFolder) {
      const node = document.querySelector(`#files-area [data-key="d:${firstFolder.id}"]`);
      if (node) {
        node.dispatchEvent(new MouseEvent("click", { bubbles: true }));
        await sleep(1500);
      }
    }
    await shot("02-folder");
    await window.chomik.dev.audit("audit-files");
    const file = state.entries.find((e) => e.fileId !== undefined);
    if (file) {
      startDownloads([file]);
      const deadline = Date.now() + 30000;
      while (Date.now() < deadline) {
        await sleep(500);
        const t = state.transfers.find((x) => x.name === file.name);
        if (t && ["done", "error", "cancelled"].includes(t.status)) break;
      }
      await shot("03-download");
      await window.chomik.dev.audit("audit-download");
    }
    showRoute("transfers");
    await shot("04-transfers");
    await sleep(400);
    await window.chomik.dev.audit("audit-transfers");
    showRoute("settings");
    await sleep(300);
    await shot("05-settings");
    await saveSettings({ theme: "light" });
    await sleep(500);
    await shot("06-light");
    await saveSettings({ theme: "dark" });
    showRoute("search");
    $("#search-input").value = "jpg";
    $("#search-input").dispatchEvent(new Event("input"));
    await sleep(1100);
    await window.chomik.dev.audit("audit-search-page1");
    const moreBtn = $("#btn-search-more");
    if (!moreBtn.hidden) {
      moreBtn.click();
      await sleep(1400);
    }
    await shot("07-search");
    await window.chomik.dev.audit("audit-search");
    await window.chomik.dev.done();
  } catch (err) {
    console.error("capture error", err);
    await window.chomik.dev.done();
  }
}

/* ================= wire-up ================= */

function applyTheme(theme) {
  document.documentElement.dataset.theme =
    theme === "system"
      ? window.matchMedia("(prefers-color-scheme: light)").matches
        ? "light"
        : "dark"
      : theme;
}

function bind() {
  $("#login-form").addEventListener("submit", doLogin);
  $("#btn-logout").addEventListener("click", async () => {
    await window.chomik.auth.logout();
    localStorage.removeItem("ce.username");
    location.reload();
  });

  for (const item of $$(".nav-item[data-route]")) {
    item.addEventListener("click", () => showRoute(item.dataset.route));
  }

  $("#btn-back").addEventListener("click", goBack);
  $("#btn-up").addEventListener("click", goUp);
  $("#btn-refresh").addEventListener("click", () =>
    openFolder(state.path[state.path.length - 1].id, { push: false })
  );
  $("#btn-load-more").addEventListener("click", loadMore);
  $("#btn-download-selected").addEventListener("click", downloadSelected);
  $("#btn-search-more").addEventListener("click", loadMoreSearch);
  $("#btn-upload").addEventListener("click", async () => {
    const cur = state.path[state.path.length - 1];
    const res = await window.chomik.upload.start(cur.id, cur.name);
    if (!res.ok) toast(res.error, "error");
    else if (!res.data.started) toast("Nie wybrano żadnych plików.", "info", 2500);
    else toast(`Dodano do wysyłania: ${res.data.started}`, "info", 2500);
  });
  $("#filter-input").addEventListener("input", (e) => {
    state.filter = e.target.value;
    renderFiles();
  });
  $("#view-grid").addEventListener("click", () => setView("grid"));
  $("#view-list").addEventListener("click", () => setView("list"));

  $("#dock-head").addEventListener("click", () => {
    $("#dock-list").hidden = !$("#dock-list").hidden;
    $("#dock-expand").innerHTML = $("#dock-list").hidden ? I.chevronUp : I.chevronDown;
    const dock = $("#download-dock");
    dock.classList.toggle("pinned", !$("#dock-list").hidden);
  });
  $("#btn-clear-transfers").addEventListener("click", () => window.chomik.downloads.clear());

  $("#btn-pick-dir").addEventListener("click", async () => {
    const res = await window.chomik.settings.pickDir();
    if (res.ok && res.data) {
      $("#set-dir").value = res.data;
      saveSettings({ downloadDir: res.data });
    }
  });
  $("#set-concurrent").addEventListener("change", (e) => {
    const n = Number(e.target.value);
    const v = Number.isFinite(n) ? Math.max(1, Math.min(6, n)) : 2;
    e.target.value = v;
    saveSettings({ maxConcurrent: v });
  });
  $("#set-theme").addEventListener("change", (e) => {
    applyTheme(e.target.value);
    saveSettings({ theme: e.target.value });
  });
  $("#btn-forget").addEventListener("click", async () => {
    await window.chomik.auth.logout();
    localStorage.removeItem("ce.username");
    location.reload();
  });

  $("#search-input").addEventListener("input", runSearch);

  document.addEventListener("click", (e) => {
    if (!e.target.closest("#ctx-menu")) hideCtx();
  });
  window.addEventListener("resize", hideCtx);
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") {
      hideCtx();
      clearSelection();
    }
    if (e.key === "a" && (e.ctrlKey || e.metaKey) && state.route === "files") {
      e.preventDefault();
      state.selected = new Set(
        state.entries.filter((en) => en.fileId !== undefined).map(entryKey)
      );
      syncSelection();
    }
  });

  window.chomik.on("transfers", transfersChanged);
  window.chomik.on("account", (info) => {
    state.info = info;
    renderAccountInfo(info);
  });

  window.matchMedia("(prefers-color-scheme: light)").addEventListener("change", () => {
    if (state.settings && state.settings.theme === "system") applyTheme("system");
  });
}

function setView(view) {
  state.view = view;
  localStorage.setItem("ce.view", view);
  $("#view-grid").classList.toggle("active", view === "grid");
  $("#view-list").classList.toggle("active", view === "list");
  renderFiles();
}

async function init() {
  for (const node of document.querySelectorAll("[data-icon]")) {
    if (!node.innerHTML.trim() && I[node.dataset.icon]) {
      node.innerHTML = I[node.dataset.icon];
    }
  }
  bind();
  const res = await window.chomik.settings.get();
  if (res.ok) {
    state.settings = res.data;
    applyTheme(res.data.theme);
    setView(state.view);
  } else {
    setView(state.view);
  }
  const transfers = await window.chomik.downloads.list();
  if (transfers.ok) transfersChanged(transfers.data);
  await restoreSession();
  if (window.chomik.isCaptureMode() && $("#main-view").hidden) captureFlow();
}

init();

/* Hooki testowe (tylko tryb testowy, ?test=1) */
if (new URLSearchParams(location.search).has("test")) {
  window.__uploadDone = (name) =>
    state.transfers.some((t) => t.kind === "upload" && t.name === name && t.status === "done");
  window.__uploadError = (name) =>
    state.transfers.some((t) => t.kind === "upload" && t.name === name && t.status === "error");
  window.__uploadStatus = (status) =>
    state.transfers.some((t) => t.kind === "upload" && t.status === status);
  window.__activeCount = () =>
    state.transfers.filter((t) => ["active", "resolving"].includes(t.status)).length;
  window.__anyActiveUpload = () =>
    state.transfers.some(
      (t) => t.kind === "upload" && ["active", "resolving", "queued"].includes(t.status)
    );
  window.__snapshotTransfers = () => state.transfers;
  window.__cancelFirstUpload = () => {
    const t = state.transfers.find(
      (x) => x.kind === "upload" && ["active", "resolving", "queued"].includes(x.status)
    );
    return t ? window.chomik.downloads.cancel(t.id) : false;
  };
  window.__cancelFirstDownload = () => {
    const t = state.transfers.find(
      (x) => x.kind === "download" && ["active", "resolving", "queued"].includes(x.status)
    );
    return t ? window.chomik.downloads.cancel(t.id) : false;
  };
  window.__removeFirstTerminal = () => {
    const t = state.transfers.find((x) =>
      ["done", "error", "cancelled"].includes(x.status)
    );
    return t ? window.chomik.downloads.remove(t.id) : false;
  };
  window.__findGoFolderButton = () =>
    [...document.querySelectorAll("#transfers-list .icon-btn")].some(
      (b) => b.title === "Przejdź do folderu na chomiku"
    );
  window.__clickGoFolderButton = () => {
    const b = [...document.querySelectorAll("#transfers-list .icon-btn")].find(
      (x) => x.title === "Przejdź do folderu na chomiku"
    );
    if (b) {
      b.click();
      return true;
    }
    return false;
  };
}
