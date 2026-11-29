#!/usr/bin/env python3
"""Probe chomikuj.pl Mobile API (api/v3) - verification only."""
import hashlib
import json
import ssl
import urllib.parse
import urllib.request
import uuid

API = "https://mobile.chomikuj.pl/"
SALT = "wzrwYua$.DSe8suk!`'2"


def token(endpoint: str, params: dict | None = None, body: str | None = None) -> str:
    s = endpoint
    if params is not None:
        s += "?" + urllib.parse.urlencode(params)
    if body is not None:
        s += body
    s += SALT
    return hashlib.md5(s.encode("utf-8")).hexdigest()


def request(method: str, endpoint: str, *, params=None, body_str=None, api_key="0"):
    url = API + endpoint
    if params:
        url += "?" + urllib.parse.urlencode(params)
    data = body_str.encode("utf-8") if body_str is not None else None
    headers = {
        "User-Agent": f"android/3.8.4 ({uuid.uuid4()}; Google Pixel 6)",
        "api-key": api_key,
        "Token": token(endpoint, params=params, body=body_str),
        "Accept": "application/json",
        "Content-Type": "application/json",
    }
    req = urllib.request.Request(url, data=data, headers=headers, method=method)
    ctx = ssl.create_default_context()
    try:
        with urllib.request.urlopen(req, timeout=20, context=ctx) as resp:
            raw = resp.read()
            return resp.status, raw
    except urllib.error.HTTPError as e:
        raw = e.read()
        print("HTTP", e.code, raw.decode(errors="replace")[:500])
        raise


def main():
    with open("Chomikuj.postman_collection.json", encoding="utf-8") as f:
        col = json.load(f)
    login = next(
        kv for item in col["item"] if item["name"] == "Logowanie"
        for it in item["item"]
        for kv in it["request"]["body"]["urlencoded"]
        if kv["key"] == "Login"
    )
    password = next(
        kv for item in col["item"] if item["name"] == "Logowanie"
        for it in item["item"]
        for kv in it["request"]["body"]["urlencoded"]
        if kv["key"] == "Password"
    )
    body = '{"AccountName":"' + login["value"] + '","Password":"' + password["value"] + '"}'
    status, raw = request("POST", "api/v3/account/login", body_str=body)
    print("login:", status, raw.decode()[:200])
    data = json.loads(raw)
    api_key = data.get("ApiKey") or ""
    print("api_key len:", len(api_key), "account:", data.get("AccountName"), data.get("AccountId"))

    status, raw = request("GET", "api/v3/account/info", api_key=api_key)
    print("info:", status, raw.decode()[:400])

    status, raw = request("GET", "api/v3/folders", params={"Parent": "0", "page": "1"}, api_key=api_key)
    print("folders:", status, raw.decode()[:2000])

    for fid in ("7", "2"):
        status, raw = request(
            "GET", "api/v3/folders",
            params={"Parent": fid, "page": "1"}, api_key=api_key,
        )
        data = json.loads(raw)
        files = data.get("Files", [])
        print(f"folder {fid}:", status, "subfolders:", len(data.get("Folders", [])), "files:", len(files))
        for f in files[:3]:
            print("  file:", f.get("FileName"), f.get("FileType"), f.get("Size"), "KB id=", f.get("FileId"))
        if files:
            file_id = files[0]["FileId"]
            status, raw = request(
                "GET", "api/v3/files/download",
                params={"FileId": str(file_id)}, api_key=api_key,
            )
            print("download-url:", status, raw.decode()[:300])
            url = json.loads(raw).get("FileUrl")
            if url:
                req = urllib.request.Request(url, headers={
                    "User-Agent": f"android/3.8.4 ({uuid.uuid4()}; Google Pixel 6)",
                    "Range": "bytes=0-0",
                })
                try:
                    with urllib.request.urlopen(req, timeout=20, context=ssl.create_default_context()) as r:
                        print("file GET:", r.status, r.headers.get("Content-Type"), r.headers.get("Content-Range"), r.read(16))
                except urllib.error.HTTPError as e:
                    print("file GET HTTP", e.code, e.headers.get("Location"), e.read(120))
            break

    # Password-protected folder flow (wrong password -> expect 401 JSON)
    body = '{"AccountId":"11255561","FolderId":"3","Password":"zle-haslo"}'
    try:
        status, raw = request("POST", "api/v3/folders/password", body_str=body, api_key=api_key)
        print("password(bad):", status, raw.decode()[:200])
    except urllib.error.HTTPError as e:
        print("password(bad): HTTP", e.code, e.read().decode(errors="replace")[:200])

    # Search
    try:
        status, raw = request(
            "GET", "api/v3/files/search",
            params={"Query": "jpg", "PageNumber": "1", "MediaType": "All"},
            api_key=api_key,
        )
        data = json.loads(raw)
        print("search keys:", sorted(data.keys()))
        print("search count:", len(data.get("Results", [])))
        print("search next-flag:", {k: v for k, v in data.items() if "next" in k.lower() or "page" in k.lower()})
        status2, raw2 = request(
            "GET", "api/v3/files/search",
            params={"Query": "jpg", "PageNumber": "2", "MediaType": "All"},
            api_key=api_key,
        )
        data2 = json.loads(raw2)
        print("search page2 count:", len(data2.get("Results", [])))
    except urllib.error.HTTPError as e:
        print("search: HTTP", e.code, e.read().decode(errors="replace")[:200])


if __name__ == "__main__":
    main()
