"use strict";

const crypto = require("node:crypto");

const BASE_URL = "https://mobile.chomikuj.pl";
const SECRET = "wzrwYua$.DSe8suk!`'2";
const CLIENT_VERSION = "3.8.4";

class ApiError extends Error {
  constructor(message, { status = 0, code = 0, kind = "api" } = {}) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
    this.kind = kind;
  }
}

function md5(text) {
  return crypto.createHash("md5").update(text, "utf8").digest("hex");
}

function makeDeviceId() {
  return crypto.randomUUID();
}

function sign(path, query, body) {
  // Wire format: md5( (path + ["?" + query] + body + SECRET) minus first char )
  let raw = path.startsWith("/") ? path.slice(1) : path;
  if (query) raw += "?" + query;
  if (body != null) raw += body;
  raw += SECRET;
  return md5(raw);
}

class ChomikujClient {
  constructor({ logger = () => {} } = {}) {
    this.log = logger;
    this.deviceId = makeDeviceId();
    this.apiKey = null;
    this.account = null;
    this.simulateOffline = false;
  }

  headers({ body } = {}) {
    const h = {
      "User-Agent": `android/${CLIENT_VERSION} (${this.deviceId}; Google Pixel 6)`,
      Accept: "application/json",
    };
    if (body != null) h["Content-Type"] = "application/json; charset=utf-8";
    if (this.apiKey) h["Api-Key"] = this.apiKey;
    return h;
  }

  async request(method, path, { query = null, body = null, retries = 2 } = {}) {
    if (this.simulateOffline) {
      throw new ApiError("Brak połączenia z serwerem chomikuj.pl.", {
        kind: "network",
      });
    }
    const queryString = query ? new URLSearchParams(query).toString() : null;
    const bodyString = body != null ? JSON.stringify(body) : null;
    const token = sign(path, queryString, bodyString);
    const url = BASE_URL + path + (queryString ? `?${queryString}` : "");

    let attempt = 0;
    for (;;) {
      attempt += 1;
      let res;
      try {
        res = await fetch(url, {
          method,
          headers: { ...this.headers({ body: bodyString }), Token: token },
          body: bodyString,
        });
      } catch (err) {
        if (attempt <= retries) {
          await sleep(500 * 2 ** (attempt - 1));
          continue;
        }
        throw new ApiError("Brak połączenia z serwerem chomikuj.pl.", {
          kind: "network",
        });
      }

      if ((res.status === 429 || res.status >= 500) && attempt <= retries) {
        await sleep(500 * 2 ** attempt);
        continue;
      }

      const text = await res.text();
      let data = null;
      try {
        data = text ? JSON.parse(text) : null;
      } catch {
        data = null;
      }

      if (res.status === 401) {
        throw new ApiError(
          (data && data.Message) || "Folder chroniony hasłem lub sesja wygasła.",
          { status: 401, code: (data && data.Code) || 0, kind: "auth" }
        );
      }
      if (res.status === 403) {
        throw new ApiError(
          (data && data.Message) || "Odmowa dostępu. Zaloguj się ponownie.",
          { status: 403, code: (data && data.Code) || 0, kind: "auth" }
        );
      }
      if (!res.ok) {
        throw new ApiError(
          (data && data.Message) || `Błąd serwera (HTTP ${res.status}).`,
          { status: res.status, code: (data && data.Code) || 0 }
        );
      }
      return data;
    }
  }

  async login(username, password) {
    this.apiKey = null;
    const data = await this.request("POST", "/api/v3/account/login", {
      body: { AccountName: username, Password: password },
      retries: 1,
    });
    if (!data || !data.ApiKey) {
      throw new ApiError(
        "Nie udało się zalogować — sprawdź login i hasło.",
        { kind: "auth" }
      );
    }
    this.apiKey = data.ApiKey;
    this.account = {
      name: data.AccountName || username,
      accountId: data.AccountId,
      avatarUrl: data.AvatarUrl || null,
    };
    return this.account;
  }

  async accountInfo() {
    const data = await this.request("GET", "/api/v3/account/info");
    if (!data) return null;
    return {
      transfer: Number(data.Transfer) || 0,
      hasUnlimitedTransfer: Boolean(data.HasUnlimitedTransfer),
      points: Number(data.Points) || 0,
      pointsAvailable: Boolean(data.PointsAvailable),
      balanceInfo: data.BalanceInfo || "",
      pointsInfo: data.PointsInfo || "",
      avatarUrl: data.AvatarUrl || (this.account && this.account.avatarUrl),
    };
  }

  // own folders: query Parent + page; foreign account: + AccountId
  async listFolder(parentId, page = 1, accountId = null) {
    const query = { Parent: String(parentId), page: String(page) };
    if (accountId != null) query.AccountId = String(accountId);
    const data = await this.request("GET", "/api/v3/folders", { query });
    if (!data) return { folders: [], files: [], hasNext: false };
    return {
      folders: (data.Folders || []).map((f) => ({
        id: f.Id,
        parentId: f.ParentId,
        accountId: f.AccountId,
        name: f.Name || "",
        isHidden: Boolean(f.IsHidden),
        hasPassword: Boolean(f.HasPassword),
        isAdult: Boolean(f.IsAdult),
      })),
      files: (data.Files || []).map((f) => ({
        fileId: f.FileId,
        name: joinName(f.FileName, f.FileType),
        baseName: f.FileName || "",
        type: f.FileType || "",
        sizeKB: Number(f.Size) || 0,
        mediaType: f.MediaType || "",
        isHidden: Boolean(f.IsHidden),
        isFreeForUser: Boolean(f.IsFileFreeForUser),
      })),
      hasNext: Boolean(data.IsNextPageAvailable),
      owner: data.Owner
        ? { id: data.Owner.Id, name: data.Owner.Name, avatarUrl: data.Owner.AvatarUrl }
        : null,
    };
  }

  async unlockFolder(accountId, folderId, password) {
    // 401 = wrong password, 200 = unlocked
    return this.request("POST", "/api/v3/folders/password", {
      body: {
        AccountId: String(accountId),
        FolderId: String(folderId),
        Password: password,
      },
    });
  }

  async getDownloadUrl(fileId) {
    const data = await this.request("GET", "/api/v3/files/download", {
      query: { FileId: String(fileId) },
    });
    if (!data || !data.FileUrl) {
      if (data && data.Code === 605) {
        throw new ApiError(
          "Brak dostępnego transferu do pobrania tego pliku.",
          { code: 605, kind: "transfer" }
        );
      }
      if (data && data.Code === 604) {
        throw new ApiError("Wskazany element to folder, nie plik.", {
          code: 604,
        });
      }
      throw new ApiError("Nie udało się uzyskać adresu pobierania.", {
        status: 404,
      });
    }
    return {
      url: data.FileUrl,
      balance: data.AccountBalance
        ? {
            quotaPeriodical: Number(data.AccountBalance.QuotaPeriodical) || 0,
            quotaLeft: Number(data.AccountBalance.QuotaLeft) || 0,
            quotaAdditional: Number(data.AccountBalance.QuotaAdditional) || 0,
            hasUnlimited: Boolean(data.AccountBalance.HasUnlimited),
          }
        : null,
    };
  }

  async search(queryText, page = 1, mediaType = "All") {
    const query = {
      Query: queryText,
      PageNumber: String(page),
      MediaType: mediaType,
    };
    const data = await this.request("GET", "/api/v3/files/search", { query });
    return {
      results: (data.Results || []).map((r) => ({
        fileId: r.FileId,
        folderId: r.FolderId,
        folderName: r.FolderName,
        name: joinName(r.FileName, r.FileType),
        type: r.FileType || "",
        sizeKB: Number(r.Size) || 0,
        mediaType: r.MediaType || "",
        thumbnail: r.SmallThumbnailImg || null,
        isFreeForUser: Boolean(r.IsFileFreeForUser),
      })),
      hasNext: Boolean(data.IsNextPageAvailable),
    };
  }

  // Upload negotiation: returns the signed upload endpoint and resume offset.
  async partialUpload(folderId, name, size, crcHex) {
    const body = { Name: name, Size: size, FolderId: Number(folderId), Hash: crcHex };
    const data = await this.request("POST", "/api/v3/files/upload/partialUpload", {
      body,
    });
    if (!data) throw new ApiError("Serwer nie zwrócił danych sesji uploadu.");
    return {
      url: data.Url || null,
      chunk: Number(data.Chunk) || 0,
      completed: Boolean(data.UploadCompleted),
    };
  }

  async deleteItems(fileIds = [], folderIds = []) {
    const data = await this.request("POST", "/api/v3/files/delete", {
      body: { Files: fileIds, Folders: folderIds },
    });
    if (data && data.Code === 400) {
      throw new ApiError("Nie udało się usunąć elementów.", { code: 400 });
    }
    return true;
  }
}

function joinName(base, ext) {
  if (!ext) return base || "";
  const suffix = "." + ext;
  if (base && base.toLowerCase().endsWith(suffix.toLowerCase())) return base;
  return (base || "") + suffix;
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

module.exports = { ChomikujClient, ApiError, sign };
