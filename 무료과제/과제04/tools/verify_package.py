"""ALEPH T04 공개 패키지 확인: 파일별 바이트 수·SHA-256을 asset-manifest.json과,
fixture 정규화 JSON 해시를 fixture-manifest.json과 대조한다.

사용: py tools/verify_package.py [패키지 폴더]   (기본값: assets/t04-public)
"""
import hashlib
import json
import os
import sys

root = sys.argv[1] if len(sys.argv) > 1 else os.path.join("assets", "t04-public")


def read(rel):
    with open(os.path.join(root, *rel.split("/")), "rb") as f:
        return f.read()


manifest = json.loads(read("asset-manifest.json").decode("utf-8"))
contract = json.loads(read("public-contract.json").decode("utf-8"))
print("package_id (asset-manifest): ", manifest["package_id"])
print("package_id (public-contract):", contract["package_id"], "| contract", contract["contract_version"])

ok_all = True
listed = set()
for entry in manifest["files"]:
    data = read(entry["path"])
    ok = len(data) == entry["bytes"] and hashlib.sha256(data).hexdigest() == entry["sha256"]
    ok_all = ok_all and ok
    listed.add(entry["path"])
    print(("OK  " if ok else "BAD ") + entry["path"], len(data), hashlib.sha256(data).hexdigest())

present = set()
for dirpath, _, names in os.walk(root):
    for name in names:
        present.add(os.path.relpath(os.path.join(dirpath, name), root).replace("\\", "/"))
extra = sorted(present - listed - {manifest.get("self_excluded", "asset-manifest.json")})
missing = sorted(listed - present)
print("listed files:", len(listed), "| all match:", ok_all, "| not listed:", extra or "none", "| missing:", missing or "none")

fixture_manifest = json.loads(read("fixture-manifest.json").decode("utf-8"))
fx_ok = True
for entry in fixture_manifest["fixtures"]:
    obj = json.loads(read("fixtures/" + entry["file"]).decode("utf-8"))
    canon = json.dumps(obj, sort_keys=True, separators=(",", ":"), ensure_ascii=False).encode("utf-8")
    ok = "sha256-" + hashlib.sha256(canon).hexdigest() == entry["canonical_sha256"] and obj.get("fixture_id") == entry["fixture_id"]
    fx_ok = fx_ok and ok
    print(("OK  " if ok else "BAD ") + "fixture " + entry["fixture_id"])
print("fixture canonical hashes match:", fx_ok)
sys.exit(0 if ok_all and fx_ok and not extra and not missing else 1)
