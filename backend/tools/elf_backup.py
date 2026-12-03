#!/usr/bin/env python3
"""
ELF portal backup. Runs ONLY on Nat's PC.

  python elf_backup.py backup [--exclude-sensitive]     saves every portal table as JSON in backups/<date-time>/
  python elf_backup.py verify backups/<folder>          checks the files against the manifest (sha256)
  python elf_backup.py restore backups/<folder> --table access_controls [--yes]
        puts one table back (only tables with a natural key: classes, subjects, students, access_controls,
        student_private_info, term_visibility, portal_settings). Results, assessments and logs are not restored
        here: results come back by running elf_sync.py again, and the publish state is re-applied in the admin pages.

Needs ELF_PORTAL_SERVICE_KEY (the secret/service key of the ELF Parent Portal project) as an environment variable.
The backup contains personal data of children and families (and PIN hashes): keep the folder on an encrypted or locked
drive, never upload it, never send it in a chat. Run it weekly and before any big change.
"""
import os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import elf_env  # loads backend/tools/.env if it exists (see .env.example)
import argparse, hashlib, json, os, sys, urllib.error, urllib.parse, urllib.request
from datetime import datetime
from pathlib import Path

URL = os.environ.get("ELF_PORTAL_URL", "https://jofgxbfhvfsninkzcaob.supabase.co").rstrip("/")
KEY = os.environ.get("ELF_PORTAL_SERVICE_KEY", "")
UA = "elf-backup/1.0"
PK = {"classes": "id", "subjects": "id", "students": "student_code", "access_controls": "student_code",
      "term_results": "id", "assessment_results": "id", "term_visibility": "id", "portal_settings": "id",
      "sync_log": "id", "admin_users": "user_id", "admin_log": "id", "scan_log": "id", "publication_events": "id",
      "student_private_info": "student_code", "guardian_contacts": "id", "change_requests": "id"}
SENSITIVE = {"student_private_info", "guardian_contacts", "access_controls", "change_requests", "admin_users"}
RESTORABLE = {"classes", "subjects", "students", "access_controls", "student_private_info", "term_visibility", "portal_settings"}
ON_CONFLICT = {"classes": "id", "subjects": "id", "students": "student_code", "access_controls": "student_code",
               "student_private_info": "student_code", "term_visibility": "academic_year,term,class_id", "portal_settings": "id"}


def call(method, path, params=None, body=None, extra=None):
    if not KEY:
        sys.exit("Set ELF_PORTAL_SERVICE_KEY first (see the top of this file).")
    q = ("?" + urllib.parse.urlencode(params)) if params else ""
    headers = {"apikey": KEY, "Authorization": "Bearer " + KEY, "User-Agent": UA, "Content-Type": "application/json"}
    headers.update(extra or {})
    req = urllib.request.Request(f"{URL}/rest/v1/{path}{q}", method=method, headers=headers,
                                 data=json.dumps(body).encode() if body is not None else None)
    try:
        with urllib.request.urlopen(req, timeout=120) as r:
            raw = r.read()
            return json.loads(raw) if raw else None
    except urllib.error.HTTPError as e:
        sys.exit(f"Portal error on {path}: {e.code} {e.read().decode()[:200]}")


def fetch_all(table):
    rows, off = [], 0
    while True:
        batch = call("GET", table, {"select": "*", "order": PK[table], "limit": "1000", "offset": str(off)})
        rows += batch
        if len(batch) < 1000:
            return rows
        off += 1000


def sha(path: Path) -> str:
    return hashlib.sha256(path.read_bytes()).hexdigest()


def cmd_backup(a):
    out = Path("backups") / datetime.now().strftime("%Y-%m-%d_%H%M")
    out.mkdir(parents=True, exist_ok=True)
    manifest = {"created": datetime.now().isoformat(timespec="seconds"), "tables": {}}
    for t in PK:
        if a.exclude_sensitive and t in SENSITIVE:
            continue
        rows = fetch_all(t)
        f = out / f"{t}.json"
        f.write_text(json.dumps(rows, ensure_ascii=False), encoding="utf-8")
        manifest["tables"][t] = {"rows": len(rows), "sha256": sha(f)}
        print(f"  {t:<22} {len(rows):>7} rows")
    (out / "manifest.json").write_text(json.dumps(manifest, indent=2), encoding="utf-8")
    print(f"\nBackup saved in {out.resolve()}\nKeep it on a locked or encrypted drive. It contains personal data.")


def cmd_verify(a):
    d = Path(a.folder)
    m = json.loads((d / "manifest.json").read_text(encoding="utf-8"))
    bad = 0
    for t, info in m["tables"].items():
        ok = (d / f"{t}.json").exists() and sha(d / f"{t}.json") == info["sha256"]
        bad += not ok
        print(f"  {t:<22} {'OK' if ok else 'DAMAGED OR MISSING'}")
    sys.exit(1 if bad else 0)


def cmd_restore(a):
    if a.table not in RESTORABLE:
        sys.exit("That table cannot be restored with this tool. Restorable: " + ", ".join(sorted(RESTORABLE)))
    rows = json.loads((Path(a.folder) / f"{a.table}.json").read_text(encoding="utf-8"))
    print(f"{len(rows)} rows of '{a.table}' would be written back (existing rows with the same key are overwritten).")
    if not a.yes and input("Type yes to continue: ").strip().lower() != "yes":
        sys.exit("Cancelled.")
    for i in range(0, len(rows), 200):
        part = [{k: v for k, v in r.items() if not (a.table == "term_visibility" and k == "id")} for r in rows[i:i + 200]]
        call("POST", a.table, {"on_conflict": ON_CONFLICT[a.table]}, part,
             {"Prefer": "resolution=merge-duplicates,return=minimal"})
    print("Done.")


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    sub = ap.add_subparsers(dest="cmd", required=True)
    b = sub.add_parser("backup"); b.add_argument("--exclude-sensitive", action="store_true")
    v = sub.add_parser("verify"); v.add_argument("folder")
    r = sub.add_parser("restore"); r.add_argument("folder"); r.add_argument("--table", required=True); r.add_argument("--yes", action="store_true")
    a = ap.parse_args()
    {"backup": cmd_backup, "verify": cmd_verify, "restore": cmd_restore}[a.cmd](a)
