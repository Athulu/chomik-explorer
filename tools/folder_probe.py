import json
import sys

sys.path.insert(0, ".")
from tools.api_probe import request


def main():
    with open("Chomikuj.postman_collection.json", encoding="utf-8") as f:
        col = json.load(f)
    kv = [
        k
        for item in col["item"]
        if item["name"] == "Logowanie"
        for it in item["item"]
        for k in it["request"]["body"]["urlencoded"]
    ]
    u = next(k["value"] for k in kv if k["key"] == "Login")
    p = next(k["value"] for k in kv if k["key"] == "Password")
    body = '{"AccountName":"' + u + '","Password":"' + p + '"}'
    _, raw = request("POST", "api/v3/account/login", body_str=body)
    key = json.loads(raw)["ApiKey"]
    _, raw = request(
        "GET", "api/v3/folders",
        params={"Parent": sys.argv[1] if len(sys.argv) > 1 else "4", "page": "1"},
        api_key=key,
    )
    d = json.loads(raw)
    print("folders:", [f["Name"] for f in d.get("Folders", [])])
    print(
        "files:",
        [
            (f["FileId"], f["FileName"], f.get("FileType", ""), f["Size"])
            for f in d.get("Files", [])
        ],
    )


if __name__ == "__main__":
    main()
