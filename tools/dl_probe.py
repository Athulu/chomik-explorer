import json
import sys
import urllib.error

sys.path.insert(0, ".")
from tools.api_probe import request


def main():
    with open("Chomikuj.postman_collection.json", encoding="utf-8") as f:
        col = json.load(f)
    login = next(
        kv
        for item in col["item"]
        if item["name"] == "Logowanie"
        for it in item["item"]
        for kv in it["request"]["body"]["urlencoded"]
        if kv["key"] == "Login"
    )
    password = next(
        kv
        for item in col["item"]
        if item["name"] == "Logowanie"
        for it in item["item"]
        for kv in it["request"]["body"]["urlencoded"]
        if kv["key"] == "Password"
    )
    body = '{"AccountName":"' + login["value"] + '","Password":"' + password["value"] + '"}'
    status, raw = request("POST", "api/v3/account/login", body_str=body)
    print("login:", status)
    api_key = json.loads(raw).get("ApiKey")
    try:
        status, raw = request(
            "GET", "api/v3/files/download",
            params={"FileId": "10856068977"}, api_key=api_key,
        )
        print("download:", status, raw.decode()[:300])
    except urllib.error.HTTPError as e:
        print("download HTTP", e.code, e.read().decode(errors="replace")[:300])


if __name__ == "__main__":
    main()
