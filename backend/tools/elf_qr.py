#!/usr/bin/env python3
"""
ELF QR generator. Runs ONLY on Nat's PC.

For every student it derives the secret QR link, CHECKS it against the portal (so a QR that would not work
is never produced), then saves a sharp QR image (PNG and SVG) in one folder per class.

Environment variables (never write them in this file):
  ELF_TOKEN_MASTER_SECRET   the same TOKEN_MASTER_SECRET that is stored in the portal project
  ELF_QR_BASE               the address parents will open, for example https://portal.yourschool.rw
                            (the QR link is  <ELF_QR_BASE>/?t=<token>  and it is fixed forever once printed)
  ELF_MAIN_KEY, ELF_SYNC_KEY   as for elf_sync.py

Commands:
  python elf_qr.py selftest
  python elf_qr.py make --class "PRIMARY 4"          one class
  python elf_qr.py make --student ELF-0001           one student (do this first and scan it with a phone)
  python elf_qr.py make --all                        whole school
Run  python elf_sync.py details  first, so the students exist in the portal.
"""
import os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import elf_env  # loads backend/tools/.env if it exists (see .env.example)
import argparse, base64, hashlib, hmac, json, os, re, sys, tempfile, unicodedata
import urllib.error, urllib.request
from pathlib import Path

import qrcode

MASTER = os.environ.get("ELF_TOKEN_MASTER_SECRET", "")
QR_BASE = os.environ.get("ELF_QR_BASE", "").rstrip("/")
PORTAL_BASE = os.environ.get("ELF_PORTAL_URL", "https://jofgxbfhvfsninkzcaob.supabase.co").rstrip("/")
SYNC_KEY = os.environ.get("ELF_SYNC_KEY", "")


def b64u(raw: bytes) -> str:
    return base64.urlsafe_b64encode(raw).decode().rstrip("=")


def derive_token(master: str, code: str, version: int = 1) -> str:
    """Same rule as the portal: base64url( HMAC_SHA256(master, 'qr:' + code + ':' + version) )."""
    return b64u(hmac.new(master.encode("utf-8"), f"qr:{code}:{version}".encode("utf-8"), hashlib.sha256).digest())


def token_hash(token: str) -> str:
    return hashlib.sha256(token.encode("utf-8")).hexdigest()


def qr_matrix(url: str):
    q = qrcode.QRCode(error_correction=qrcode.constants.ERROR_CORRECT_M, border=0, box_size=1)
    q.add_data(url)
    q.make(fit=True)
    return q.get_matrix()


def write_svg(path: Path, matrix, quiet=4):
    n = len(matrix)
    total = n + 2 * quiet
    rects = "".join(f'<rect x="{x + quiet}" y="{y + quiet}" width="1" height="1"/>'
                    for y, row in enumerate(matrix) for x, v in enumerate(row) if v)
    path.write_text(f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {total} {total}" shape-rendering="crispEdges">'
                    f'<rect width="{total}" height="{total}" fill="#fff"/><g fill="#000">{rects}</g></svg>', encoding="utf-8")


def write_png(path: Path, matrix, quiet=4, px=1000):
    from PIL import Image
    n = len(matrix)
    total = n + 2 * quiet
    cell = max(1, px // total)
    size = cell * total
    img = Image.new("1", (size, size), 1)
    pix = img.load()
    for y, row in enumerate(matrix):
        for x, v in enumerate(row):
            if v:
                for dy in range(cell):
                    for dx in range(cell):
                        pix[(x + quiet) * cell + dx, (y + quiet) * cell + dy] = 0
    img.save(path, dpi=(300, 300))


def safe(s: str) -> str:
    s = unicodedata.normalize("NFKD", s or "").encode("ascii", "ignore").decode()
    return re.sub(r"[^A-Za-z0-9._-]+", "_", s).strip("_") or "x"


def verify_with_portal(items):
    """items: [{student_code, token_hash}]. Returns list of problems (empty = all good)."""
    if not SYNC_KEY:
        sys.exit("Set ELF_SYNC_KEY first.")
    problems = []
    for i in range(0, len(items), 300):
        req = urllib.request.Request(PORTAL_BASE + "/functions/v1/portal-verify",
                                     data=json.dumps({"items": items[i:i + 300]}).encode(), method="POST",
                                     headers={"Content-Type": "application/json", "x-sync-key": SYNC_KEY, "User-Agent": "elf-qr/1.0"})
        try:
            with urllib.request.urlopen(req, timeout=120) as r:
                problems += json.load(r).get("problems", [])
        except urllib.error.HTTPError as e:
            sys.exit(f"Portal check failed: {e.code} {e.read().decode()[:200]}")
    return problems


def cmd_make(a):
    if len(MASTER) < 32:
        sys.exit("Set ELF_TOKEN_MASTER_SECRET first (the same value as in the portal project).")
    if not QR_BASE.startswith("https://"):
        sys.exit("Set ELF_QR_BASE to the https address parents will open (it is printed into every QR for good).")
    import elf_sync
    classes = {c["id"]: c for c in elf_sync.main_get("classes")}
    studs = [s for s in elf_sync.main_get("students") if not s.get("is_deleted")]
    if a.student:
        studs = [s for s in studs if s["student_code"].lower() == a.student.lower()]
    elif a.cls:
        studs = [s for s in studs if (classes.get(s.get("class_id")) or {}).get("name", "").lower() == a.cls.lower()]
    elif not a.all:
        sys.exit("Choose --student CODE, --class NAME or --all.")
    if not a.include_inactive:
        studs = [s for s in studs if s.get("status") == "Active"]
    if not studs:
        sys.exit("No students matched.")
    jobs = [(s, derive_token(MASTER, s["student_code"])) for s in studs]
    print(f"{len(jobs)} students. Checking every QR against the portal ...")
    problems = verify_with_portal([{"student_code": s["student_code"], "token_hash": token_hash(t)} for s, t in jobs])
    bad = {p["student_code"] for p in problems}
    for p in problems[:30]:
        print("  PROBLEM:", p["student_code"], p["problem"])
    if bad:
        print(f"{len(bad)} students cannot get a working QR yet and are skipped (see above).")
    out = Path(a.out)
    made = 0
    for s, t in jobs:
        if s["student_code"] in bad:
            continue
        cname = (classes.get(s.get("class_id")) or {}).get("name", "NO CLASS")
        d = out / safe(cname)
        d.mkdir(parents=True, exist_ok=True)
        base = f"{safe(s['student_code'])}_{safe(s['last_name'])}_{safe(s['first_name'])}"
        m = qr_matrix(f"{QR_BASE}/?t={t}")
        write_png(d / (base + ".png"), m)
        write_svg(d / (base + ".svg"), m)
        made += 1
    print(f"Done: {made} QR codes saved in {out.resolve()} (one folder per class, PNG + SVG).")
    print("NEXT: scan one printed QR with a phone before printing any more.")


def selftest():
    t = derive_token("x" * 40, "ELF-0001")
    assert len(t) == 43 and t == derive_token("x" * 40, "ELF-0001") and t != derive_token("x" * 40, "ELF-0001", 2)
    assert len(token_hash(t)) == 64
    m = qr_matrix("https://portal.example.rw/?t=" + t)
    d = Path(tempfile.mkdtemp())
    write_png(d / "a.png", m)
    write_svg(d / "a.svg", m)
    try:
        import cv2
        img = cv2.imread(str(d / "a.png"))
        val, _, _ = cv2.QRCodeDetector().detectAndDecode(img)
        assert val == "https://portal.example.rw/?t=" + t, val
        print("selftest OK: token rule, QR files, and the PNG decodes back to the exact link")
    except ImportError:
        print("selftest OK: token rule and QR files (install opencv-python-headless to also test decoding)")


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    sub = ap.add_subparsers(dest="cmd", required=True)
    sub.add_parser("selftest")
    mk = sub.add_parser("make")
    mk.add_argument("--student")
    mk.add_argument("--class", dest="cls")
    mk.add_argument("--all", action="store_true")
    mk.add_argument("--include-inactive", action="store_true")
    mk.add_argument("--out", default="qr_exports")
    args = ap.parse_args()
    selftest() if args.cmd == "selftest" else cmd_make(args)
