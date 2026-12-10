"""Writes qr_tokens_data.sql for the SCHOOL database (student_qr_tokens table).

Uses the SAME code as elf_qr.py, so the tokens equal the ones printed on the QR cards.
Before writing anything it checks every token against the portal (portal-verify).
Needs the same environment variables you already use for elf_qr.py:
  ELF_TOKEN_MASTER_SECRET, ELF_SYNC_KEY (and the elf_sync settings).
Run:  python export_tokens_sql.py
"""
import sys
import elf_qr, elf_sync

if len(elf_qr.MASTER) < 32:
    sys.exit("Set ELF_TOKEN_MASTER_SECRET first (value only, no quotes).")

studs = [s for s in elf_sync.main_get("students") if not s.get("is_deleted") and s.get("student_code")]
rows = [(s["student_code"], elf_qr.derive_token(elf_qr.MASTER, s["student_code"])) for s in studs]
print(f"{len(rows)} students. Checking every token against the portal ...")
problems = elf_qr.verify_with_portal([{"student_code": c, "token_hash": elf_qr.token_hash(t)} for c, t in rows])
bad = {p["student_code"] for p in problems}
for p in problems[:30]:
    print("  PROBLEM:", p["student_code"], p["problem"])
if len(bad) == len(rows):
    sys.exit("NONE of the tokens match the portal. The ELF_TOKEN_MASTER_SECRET value is wrong. Nothing written.")
good = [(c, t) for c, t in rows if c not in bad]
q = lambda x: "'" + x.replace("'", "''") + "'"
with open("qr_tokens_data.sql", "w", encoding="utf-8") as f:
    f.write("delete from student_qr_tokens;\ninsert into student_qr_tokens (student_code, token) values\n")
    f.write(",\n".join(f"({q(c)}, {q(t)})" for c, t in good))
    f.write(";\nselect count(*) n, min(length(token)) minl, max(length(token)) maxl from student_qr_tokens;\n")
print(f"OK: {len(good)} tokens match the portal; {len(bad)} skipped (not in portal). Written: qr_tokens_data.sql")
