#!/usr/bin/env python3
"""
ELF local sync tool: school system  ->  parent portal.
Runs ONLY on Nat's PC. The main database key never goes into a web page.

Needs (as environment variables, never written in this file):
  ELF_MAIN_KEY   service key of the MAIN school system project (read only is enough)
  ELF_SYNC_KEY   the SYNC_API_KEY secret of the portal project
Optional: ELF_MAIN_URL, ELF_PORTAL_URL (defaults are the current projects)

Commands:
  python elf_sync.py selftest
  python elf_sync.py details [--dry-run]           daily: classes, subjects, students, guardians (use --dry-run first)
  python elf_sync.py status                        immediate: every student's status
  python elf_sync.py results --year 2026-2027 --term 1 [--class "PRIMARY 4"] [--yes]
       Calculates the end-of-term reports exactly like the school system, shows a preview,
       asks you to confirm, then sends them to the portal as UNPUBLISHED drafts.
  python elf_sync.py annual --year 2026-2027 [--class "PRIMARY 4"] [--noncore "Reading,Sports"] [--yes]
       The annual report (sum of the three terms, annual position) sent as UNPUBLISHED drafts.
"""
import argparse, json, os, re, sys, urllib.error, urllib.parse, urllib.request
from types import SimpleNamespace

MAIN_URL = os.environ.get("ELF_MAIN_URL", "https://hejdppzparottbcnycjo.supabase.co").rstrip("/")
MAIN_KEY = os.environ.get("ELF_MAIN_KEY", "")
PORTAL = os.environ.get("ELF_PORTAL_URL", "https://jofgxbfhvfsninkzcaob.supabase.co").rstrip("/") + "/functions/v1/portal-sync"
SYNC_KEY = os.environ.get("ELF_SYNC_KEY", "")
UA = "elf-sync/1.0"
EXAMS = ("Exam", "Final Exam")


# ───────────────────────── talking to the two databases ─────────────────────────
def main_get(table, params=None):
    if not MAIN_KEY:
        sys.exit("Set ELF_MAIN_KEY first (see the top of this file).")
    rows, off = [], 0
    while True:
        q = dict(params or {})
        q.update({"select": "*", "limit": "1000", "offset": str(off), "order": "id.asc"})
        req = urllib.request.Request(f"{MAIN_URL}/rest/v1/{table}?{urllib.parse.urlencode(q)}",
                                     headers={"apikey": MAIN_KEY, "Authorization": "Bearer " + MAIN_KEY, "User-Agent": UA})
        try:
            with urllib.request.urlopen(req, timeout=60) as r:
                batch = json.load(r)
        except urllib.error.HTTPError as e:
            sys.exit(f"Main database error on {table}: {e.code} {e.read().decode()[:200]}")
        rows += batch
        if len(batch) < 1000:
            return rows
        off += 1000


def in_chunks(table, column, ids, extra=None, size=100):
    out = []
    for i in range(0, len(ids), size):
        p = dict(extra or {})
        p[column] = "in.(" + ",".join(str(x) for x in ids[i:i + size]) + ")"
        out += main_get(table, p)
    return out


def portal(payload):
    if not SYNC_KEY:
        sys.exit("Set ELF_SYNC_KEY first (see the top of this file).")
    req = urllib.request.Request(PORTAL, data=json.dumps(payload).encode("utf-8"), method="POST",
                                 headers={"Content-Type": "application/json", "x-sync-key": SYNC_KEY, "User-Agent": UA})
    try:
        with urllib.request.urlopen(req, timeout=180) as r:
            return json.load(r)
    except urllib.error.HTTPError as e:
        return {"ok": False, "http_status": e.code, "body": e.read().decode()[:400]}


# ───────────────────────── the school system's own maths ─────────────────────────
def get_grade(pct, scale):
    """Same as getGrade() in the school system."""
    if pct is None:
        return "—"
    for g in sorted(scale, key=lambda g: -g["min_percentage"]):
        if pct >= g["min_percentage"]:
            return g["grade"]
    return "F"


def avg_scaled(assess, marks, sid, target):
    """average raw / average max * target, only over marks that exist (None if no marks)."""
    raw = mx = 0.0
    n = 0
    for a in assess:
        s = marks.get((a["id"], sid))
        if s is not None:
            raw += float(s)
            mx += float(a["max_marks"])
            n += 1
    if n == 0:
        return None
    ar, am = raw / n, mx / n
    return (ar / am) * target if am > 0 else 0.0


def subject_scores(subject, sub_assess, marks, sid):
    mg_max = subject.get("mg_max") or 50
    ex_max = subject.get("ex_max") or 50
    mg = avg_scaled([a for a in sub_assess if a.get("assessment_type") not in EXAMS], marks, sid, mg_max)
    ex = avg_scaled([a for a in sub_assess if a.get("assessment_type") in EXAMS], marks, sid, ex_max)
    if subject.get("appears_only_post_midterm") and mg is None and ex is not None:
        mg = ex
    total = None if (mg is None and ex is None) else (mg or 0) + (ex or 0)
    return mg, ex, total, mg_max, ex_max


def competition_ranks(scored):
    """scored: list of (key, value or None). Highest first, ties share a rank, None gets no rank
    (same rule as calculateStudentRankFull: rank = position when the value drops)."""
    order = sorted(scored, key=lambda kv: (kv[1] is None, -(kv[1] or 0)))
    ranks, rank, prev = {}, 1, None
    for i, (key, val) in enumerate(order):
        if prev is not None and val is not None and val != prev:
            rank = i + 1
        ranks[key] = rank if val is not None else None
        prev = val
    return ranks


def round1(x):
    return None if x is None else round(x + 1e-9, 1)


def compute_class(cls, assessments, marks, students, subjects, scale):
    """Returns the list of portal 'results' entries for one class and one term."""
    level = (cls.get("level") or "").lower()
    subs = sorted([s for s in subjects if (s.get("level") or "").lower() == level and s.get("is_active") is not False],
                  key=lambda s: s.get("sort_order") or 99)
    roster = [s for s in students if s["class_id"] == cls["id"] and s.get("status") == "Active" and not s.get("is_deleted")]
    by_subject = {s["id"]: [a for a in assessments if a["subject_id"] == s["id"]] for s in subs}

    # rank score (calculateStudentRankFull): only subjects that have marks count
    rank_scored = []
    for st in roster:
        tot = mx = 0.0
        for s in subs:
            _, _, total, mgm, exm = subject_scores(s, by_subject[s["id"]], marks, st["id"])
            if total is not None:
                tot += total
                mx += mgm + exm
        rank_scored.append((st["id"], (tot / mx) * 100 if mx > 0 else None))
    term_rank = competition_ranks(rank_scored)

    # per assessment ranks (portal only)
    a_rank = {}
    for a in assessments:
        sc = [(st["id"], float(marks[(a["id"], st["id"])])) for st in roster if marks.get((a["id"], st["id"])) is not None]
        a_rank[a["id"]] = (competition_ranks(sc), len(sc))

    out = []
    for st in roster:
        rows, total_score, total_max, any_marks = [], 0.0, 0.0, False
        for i, s in enumerate(subs):
            mg, ex, total, mgm, exm = subject_scores(s, by_subject[s["id"]], marks, st["id"])
            max_total = mgm + exm
            pct = (total / max_total) * 100 if (total is not None and max_total > 0) else None
            total_score += total or 0
            total_max += max_total
            any_marks = any_marks or total is not None
            rows.append({"name": s["name"], "mark": round1(total), "max": max_total, "percentage": round1(pct), "grade": get_grade(pct, scale),
                         "color": i % 8 + 1, "test_mark": round1(mg), "exam_mark": round1(ex),
                         "test_max": mgm, "exam_max": exm})
        if not any_marks:
            continue
        overall = (total_score / total_max) * 100 if total_max > 0 else 0
        assess_rows = []
        for a in assessments:
            sc = marks.get((a["id"], st["id"]))
            if sc is None:
                continue
            ranks, n = a_rank[a["id"]]
            assess_rows.append({"subject_id": a["subject_id"], "assessment_name": a["assessment_name"],
                                "assessment_type": a.get("assessment_type"),
                                "assessment_date": a.get("due_date") or a.get("date") or a.get("recorded_at"),
                                "score": float(sc), "max_marks": float(a["max_marks"]),
                                "rank": ranks.get(st["id"]), "class_size": n})
        out.append({"student_code": st["student_code"], "class_id": cls["id"], "class_name": cls["name"],
                    "report": {"subjects": rows}, "total_marks": round1(total_score), "max_marks": total_max,
                    "average": round1(overall), "grade": get_grade(overall, scale),
                    "rank": term_rank.get(st["id"]), "class_size": len(roster), "assessments": assess_rows})
    return out


def term_number(term, year_terms):
    if term.get("term_number") in (1, 2, 3):
        return str(term["term_number"])
    n = (term.get("name") or "").lower()
    for word, num in (("first", "1"), ("second", "2"), ("third", "3")):
        if word in n:
            return num
    m = re.search(r"\b([123])\b", n)
    if m:
        return m.group(1)
    ordered = sorted(year_terms, key=lambda t: (t.get("start_date") or "", t["id"]))
    return str(ordered.index(term) + 1)


# ───────────────────────── commands ─────────────────────────
def build_details_from(raw):
    """Map the school system's tables to the portal's. raw = dict of lists: classes, subjects, students, guardians, student_guardians."""
    classes, subjects = raw["classes"], raw["subjects"]
    students = [s for s in raw["students"] if not s.get("is_deleted")]
    guardians = {g["id"]: g for g in raw["guardians"]}
    by_student = {}                                   # student id -> {guardian id: (guardian, link)}
    for l in raw.get("student_guardians", []):
        g = guardians.get(l.get("guardian_id"))
        if g and l.get("student_id") is not None:
            by_student.setdefault(l["student_id"], {})[g["id"]] = (g, l)
    code_to_id = {s["student_code"]: s["id"] for s in students}
    for g in guardians.values():                      # guardians also carry the student code: use it as a fallback link
        sid = code_to_id.get(g.get("student_code"))
        if sid is not None:
            by_student.setdefault(sid, {}).setdefault(g["id"], (g, {}))
    pay = {"classes": [{"id": c["id"], "name": c["name"], "level": c.get("level"), "sort_order": c.get("sort_order") or 0} for c in classes
                       if c.get("is_active") is not False],
           "subjects": [{"id": s["id"], "name": s["name"], "level": s.get("level"), "mg_max": s.get("mg_max") or 50,
                         "ex_max": s.get("ex_max") or 50, "sort_order": s.get("sort_order") or 0}
                        for s in subjects if s.get("is_active") is not False]}
    known_classes = {c["id"] for c in pay["classes"]}
    rows = []
    for s in students:
        links = sorted(by_student.get(s["id"], {}).values(), key=lambda gl: (not gl[0].get("is_primary"), gl[0]["id"]))
        pg = links[0][0] if links else {}
        gname = f"{pg.get('first_name', '')} {pg.get('last_name', '')}".strip() or None
        rows.append({
            "student": {"student_code": s["student_code"], "first_name": s["first_name"], "last_name": s["last_name"],
                        "gender": s.get("gender"), "class_id": s.get("class_id") if s.get("class_id") in known_classes else None,
                        "guardian_name": gname, "status": s.get("status"),
                        "date_of_birth": s.get("date_of_birth"), "birthplace": s.get("birthplace"), "nationality": s.get("nationality")},
            "private": {"student_code": s["student_code"], "address": s.get("address"),
                        "province": s.get("province") or pg.get("province"), "district": s.get("district") or pg.get("district"),
                        "sector": s.get("sector") or pg.get("sector"), "cell": s.get("cell") or pg.get("cell"),
                        "village": s.get("village") or pg.get("village"), "medical_insurance": s.get("medical_insurance")},
            "guardians": [{"id": g["id"] * 100000 + s["id"], "student_code": s["student_code"],
                           "guardian_type": g.get("guardian_type") or l.get("relationship") or "Guardian",
                           "first_name": g["first_name"], "last_name": g["last_name"], "national_id": g.get("national_id"),
                           "phone": g.get("phone"), "email": g.get("email"), "is_primary": bool(g.get("is_primary")),
                           "is_active": g.get("is_active") is not False} for g, l in links]})
    return pay, rows


def build_details():
    raw = {t: main_get(t) for t in ("classes", "subjects", "students", "guardians")}
    try:
        raw["student_guardians"] = main_get("student_guardians")
    except SystemExit as exc:
        if "student_guardians" in str(exc) and "404" in str(exc):
            raw["student_guardians"] = []
        else:
            raise
    return build_details_from(raw)


def details_report(pay, rows):
    """Plain-language preview of what a details sync would send (nothing is sent)."""
    cls = {c["id"]: c["name"] for c in pay["classes"]}
    print(f"\n{len(pay['classes'])} classes, {len(pay['subjects'])} active subjects, {len(rows)} students\n")
    per, status = {}, {}
    for r in rows:
        s = r["student"]
        per[cls.get(s["class_id"], "NO CLASS")] = per.get(cls.get(s["class_id"], "NO CLASS"), 0) + 1
        status[s["status"]] = status.get(s["status"], 0) + 1
    for k in sorted(per):
        print(f"  {k:<22}{per[k]:>4} students")
    print("\n  Statuses:", ", ".join(f"{k}: {v}" for k, v in sorted(status.items(), key=lambda kv: str(kv[0]))))
    bad = [k for k in status if k not in ("Active", "Inactive", "Transferred", "Graduated")]
    if bad:
        print(f"  WARNING: these statuses are not accepted by the portal and those students will be SKIPPED: {bad}")
    codes = [r["student"]["student_code"] for r in rows]
    dup = {c for c in codes if codes.count(c) > 1}
    checks = [("no guardian linked", sum(1 for r in rows if not r["guardians"])),
              ("no date of birth", sum(1 for r in rows if not r["student"]["date_of_birth"])),
              ("no gender", sum(1 for r in rows if not r["student"]["gender"])),
              ("no class", sum(1 for r in rows if r["student"]["class_id"] not in cls)),
              ("duplicate student codes", len(dup))]
    print("\n  Data quality:")
    for label, n in checks:
        print(f"    {label:<26}{n:>4}" + ("   <- check these" if n else ""))


def cmd_details(args):
    pay, rows = build_details()
    details_report(pay, rows)
    if args.dry_run:
        print("\nDRY RUN: nothing was sent. Run again without --dry-run to send.")
        return
    first = True
    for i in range(0, len(rows), 60):
        part = rows[i:i + 60]
        body = {"action": "sync_details", "requested_by": "elf_sync.py",
                "classes": pay["classes"] if first else [], "subjects": pay["subjects"] if first else [],
                "students": [r["student"] for r in part], "private_info": [r["private"] for r in part],
                "guardians": [g for r in part for g in r["guardians"]]}
        first = False
        res = portal(body)
        print(f"  students {i + 1}-{i + len(part)}:", json.dumps(res.get("counts", res)), res.get("errors") or "")
    print("\nDone. Every student now has a secure QR link prepared in the portal.")


def cmd_status(args):
    items = [{"student_code": s["student_code"], "status": s["status"]} for s in main_get("students")
             if not s.get("is_deleted") and s.get("status") in ("Active", "Inactive", "Transferred", "Graduated")]
    print("Sending status of", len(items), "students ...")
    print(json.dumps(portal({"action": "set_status", "requested_by": "elf_sync.py", "items": items})))


def cmd_results(args):
    years = [y for y in main_get("academic_years") if y["name"] == args.year]
    if not years:
        sys.exit("Academic year not found. Known years: " + ", ".join(y["name"] for y in main_get("academic_years")))
    year = years[0]
    terms = [t for t in main_get("terms") if t["academic_year_id"] == year["id"]]
    term = next((t for t in terms if term_number(t, terms) == str(args.term)), None)
    if not term:
        sys.exit("Term not found. Terms of that year: " + ", ".join(t["name"] for t in terms))
    print(f"Year {year['name']}, term {args.term} = '{term['name']}' (id {term['id']})")
    classes = main_get("classes")
    if args.cls:
        classes = [c for c in classes if c["name"].lower() == args.cls.lower()]
        if not classes:
            sys.exit("Class not found.")
    subjects = main_get("subjects")
    scale = main_get("grading_scale")
    students = [s for s in main_get("students") if not s.get("is_deleted")]
    assess_all = main_get("assessments", {"term_id": f"eq.{term['id']}"})
    marks = {}
    for m in in_chunks("marks", "assessment_id", [a["id"] for a in assess_all]):
        marks[(m["assessment_id"], m["student_id"])] = m["score"]

    jobs = []
    for c in sorted(classes, key=lambda c: c.get("sort_order") or 0):
        a = [x for x in assess_all if x["class_id"] == c["id"]]
        if not a:
            continue
        res = compute_class(c, a, marks, students, subjects, scale)
        if res:
            jobs.append((c, res))
    if not jobs:
        sys.exit("Nothing to send: no marks found for that term.")
    print("\nPREVIEW")
    for c, res in jobs:
        print(f"  {c['name']:<14} {len(res):>3} reports, {sum(len(r['assessments']) for r in res):>5} assessment rows")
    s0 = jobs[0][1][0]
    print("\nSample:", s0["student_code"], "| total", s0["total_marks"], "/", s0["max_marks"], "| average", s0["average"],
          "| grade", s0["grade"], "| rank", s0["rank"], "of", s0["class_size"])
    if not args.yes and input("\nSend these as UNPUBLISHED drafts to the portal? Type yes: ").strip().lower() != "yes":
        sys.exit("Cancelled, nothing sent.")
    for c, res in jobs:
        base = {"action": "sync_term_results", "requested_by": "elf_sync.py", "academic_year": year["name"],
                "term": str(args.term), "results": res}
        dry = portal({**base, "dry_run": True})
        out = portal(base)
        print(f"  {c['name']}: new {dry.get('summary', {}).get('new')}, updated {dry.get('summary', {}).get('updated')},",
              f"flagged changed {dry.get('summary', {}).get('flagged_changed_since_published')}, saved:", out.get("ok"), out.get("errors") or "")


# ───────────────────────── annual report ─────────────────────────
def rank_map(roster, subs, assessments, marks):
    """Position of every roster student over the given assessments (same rule as calculateStudentRankFull)."""
    by_subject = {s["id"]: [a for a in assessments if a["subject_id"] == s["id"]] for s in subs}
    scored = []
    for st in roster:
        tot = mx = 0.0
        for s in subs:
            _, _, total, mgm, exm = subject_scores(s, by_subject[s["id"]], marks, st["id"])
            if total is not None:
                tot += total
                mx += mgm + exm
        scored.append((st["id"], (tot / mx) * 100 if mx > 0 else None))
    return competition_ranks(scored)


def compute_annual_class(cls, term_assessments, marks, students, subjects, scale, noncore=()):
    """term_assessments: {'1': [...], '2': [...], '3': [...]} for this class.
    Annual totals are the SUM of the term totals (like the school system); the annual position uses the combined
    assessments of the year (like calculateStudentRankFull). Returns portal 'results' entries for term 'annual'."""
    level = (cls.get("level") or "").lower()
    subs = sorted([s for s in subjects if (s.get("level") or "").lower() == level and s.get("is_active") is not False],
                  key=lambda s: s.get("sort_order") or 99)
    roster = [s for s in students if s["class_id"] == cls["id"] and s.get("status") == "Active" and not s.get("is_deleted")]
    all_assess = [a for lst in term_assessments.values() for a in lst]
    annual_rank = rank_map(roster, subs, all_assess, marks)
    term_rank = {n: rank_map(roster, subs, lst, marks) for n, lst in term_assessments.items()}
    out = []
    for st in roster:
        rows, any_marks = [], False
        term_tot = {n: [0.0, 0.0] for n in term_assessments}
        for i, s in enumerate(subs):
            per, sum_t, sum_e, sum_tot, sum_max = {}, 0.0, 0.0, 0.0, 0.0
            mgm = s.get("mg_max") or 50
            exm = s.get("ex_max") or 50
            for n, lst in term_assessments.items():
                sub_a = [a for a in lst if a["subject_id"] == s["id"]]
                mg, ex, total, _, _ = subject_scores(s, sub_a, marks, st["id"])
                pct = (total / (mgm + exm)) * 100 if total is not None else None
                per[n] = {"test": round1(mg), "exam": round1(ex), "total": round1(total), "percentage": round1(pct), "grade": get_grade(pct, scale)}
                sum_t += mg or 0
                sum_e += ex or 0
                sum_tot += total or 0
                sum_max += mgm + exm
                term_tot[n][0] += total or 0
                term_tot[n][1] += mgm + exm
                any_marks = any_marks or total is not None
            ap = (sum_tot / sum_max) * 100 if sum_max > 0 else None
            rows.append({"name": s["name"], "group": "non_core" if s["name"].strip().lower() in noncore else "core",
                         "color": i % 8 + 1, "max": {"test": mgm, "exam": exm, "total": mgm + exm}, "terms": per,
                         "annual": {"test": round1(sum_t), "exam": round1(sum_e), "total": round1(sum_tot), "max": sum_max,
                                    "percentage": round1(ap), "grade": get_grade(ap, scale)}})
        if not any_marks:
            continue
        a_score = sum(v[0] for v in term_tot.values())
        a_max = sum(v[1] for v in term_tot.values())
        a_pct = (a_score / a_max) * 100 if a_max > 0 else 0
        terms = {n: {"total": round1(v[0]), "max": v[1], "percentage": round1((v[0] / v[1]) * 100) if v[1] > 0 else None,
                     "rank": term_rank[n].get(st["id"]), "class_size": len(roster)} for n, v in term_tot.items()}
        out.append({"student_code": st["student_code"], "class_id": cls["id"], "class_name": cls["name"],
                    "report": {"subjects": rows, "terms": terms,
                               "annual": {"total": round1(a_score), "max": a_max, "percentage": round1(a_pct),
                                          "grade": get_grade(a_pct, scale), "rank": annual_rank.get(st["id"]), "class_size": len(roster)},
                               "conduct": None, "second_sitting": None, "decisions": {"first": None, "final": None}},
                    "total_marks": round1(a_score), "max_marks": a_max, "average": round1(a_pct), "grade": get_grade(a_pct, scale),
                    "rank": annual_rank.get(st["id"]), "class_size": len(roster), "assessments": []})
    return out


def send_jobs(year_name, term_code, jobs, yes):
    print("\nPREVIEW")
    for c, res in jobs:
        print(f"  {c['name']:<14} {len(res):>3} reports")
    s0 = jobs[0][1][0]
    print("\nSample:", s0["student_code"], "| total", s0["total_marks"], "/", s0["max_marks"], "| average", s0["average"],
          "| grade", s0["grade"], "| rank", s0["rank"], "of", s0["class_size"])
    if not yes and input("\nSend these as UNPUBLISHED drafts to the portal? Type yes: ").strip().lower() != "yes":
        sys.exit("Cancelled, nothing sent.")
    for c, res in jobs:
        base = {"action": "sync_term_results", "requested_by": "elf_sync.py", "academic_year": year_name,
                "term": term_code, "results": res}
        dry = portal({**base, "dry_run": True}).get("summary", {})
        out = portal(base)
        print(f"  {c['name']}: new {dry.get('new')}, updated {dry.get('updated')}, flagged changed "
              f"{dry.get('flagged_changed_since_published')}, saved: {out.get('ok')}", out.get("errors") or "")


def cmd_annual(args):
    years = [y for y in main_get("academic_years") if y["name"] == args.year]
    if not years:
        sys.exit("Academic year not found.")
    year = years[0]
    terms = [t for t in main_get("terms") if t["academic_year_id"] == year["id"]]
    numbered = {term_number(t, terms): t for t in terms}
    print(f"Year {year['name']}: terms found = {', '.join(sorted(numbered))}")
    if set(numbered) != {"1", "2", "3"}:
        print("WARNING: the school system sums ALL terms of the year, so the annual percentage may look low until all three terms have marks.")
    noncore_extra = {n.strip().lower() for n in (args.noncore or "").split(",") if n.strip()}
    classes = main_get("classes")
    if args.cls:
        classes = [c for c in classes if c["name"].lower() == args.cls.lower()]
        if not classes:
            sys.exit("Class not found.")
    subjects, scale = main_get("subjects"), main_get("grading_scale")
    noncore = {s["name"].strip().lower() for s in subjects if s.get("is_core") is False} | noncore_extra   # is_core comes from the school system
    students = [s for s in main_get("students") if not s.get("is_deleted")]
    assess_all = in_chunks("assessments", "term_id", [t["id"] for t in terms])
    marks = {}
    for m in in_chunks("marks", "assessment_id", [a["id"] for a in assess_all]):
        marks[(m["assessment_id"], m["student_id"])] = m["score"]
    jobs = []
    for c in sorted(classes, key=lambda c: c.get("sort_order") or 0):
        ta = {n: [a for a in assess_all if a["class_id"] == c["id"] and a["term_id"] == t["id"]] for n, t in numbered.items()}
        if not any(ta.values()):
            continue
        for n, lst in ta.items():
            if not lst:
                print(f"  note: {c['name']} has no assessments in term {n}")
        res = compute_annual_class(c, ta, marks, students, subjects, scale, noncore)
        if res:
            jobs.append((c, res))
    if not jobs:
        sys.exit("Nothing to send: no marks found for that year.")
    send_jobs(year["name"], "annual", jobs, args.yes)


def selftest():
    cls = {"id": 1, "name": "TEST", "level": "Primary"}
    subj = [{"id": 1, "name": "Maths", "level": "Primary", "mg_max": 50, "ex_max": 50, "sort_order": 1}]
    stu = [{"id": i, "student_code": c, "class_id": 1, "status": "Active"} for i, c in ((1, "A"), (2, "B"), (3, "C"))]
    ass = [{"id": 1, "subject_id": 1, "assessment_type": "Quiz", "assessment_name": "Q1", "max_marks": 10},
           {"id": 2, "subject_id": 1, "assessment_type": "Quiz", "assessment_name": "Q2", "max_marks": 10},
           {"id": 3, "subject_id": 1, "assessment_type": "Exam", "assessment_name": "Exam", "max_marks": 50}]
    marks = {(1, 1): 8, (2, 1): 9, (3, 1): 40, (1, 2): 8, (2, 2): 9, (3, 2): 40, (1, 3): 5, (2, 3): 5, (3, 3): 20}
    scale = [{"grade": "A", "min_percentage": 80}, {"grade": "B", "min_percentage": 60}, {"grade": "C", "min_percentage": 40}]
    res = {r["student_code"]: r for r in compute_class(cls, ass, marks, stu, subj, scale)}
    a = res["A"]
    assert a["report"]["subjects"][0]["test_mark"] == 42.5, a   # (8+9)/2 / 10 * 50
    assert a["report"]["subjects"][0]["exam_mark"] == 40.0, a   # 40/50 * 50
    assert a["total_marks"] == 82.5 and a["grade"] == "A", a
    assert res["A"]["rank"] == 1 and res["B"]["rank"] == 1 and res["C"]["rank"] == 3, [r["rank"] for r in res.values()]
    assert res["C"]["total_marks"] == 45.0 and res["C"]["grade"] == "C"
    assert res["A"]["assessments"][2]["rank"] == 1 and res["C"]["assessments"][0]["rank"] == 3
    # annual: the same marks in three terms (term 3 empty) -> sums of term totals, tied annual ranks
    ass2 = [dict(a, id=a["id"] + 10) for a in ass]
    marks2 = {(k[0] + 10, k[1]): v for k, v in marks.items()}
    marks.update(marks2)
    ann = {r["student_code"]: r for r in compute_annual_class(cls, {"1": ass, "2": ass2, "3": []}, marks, stu, subj, scale)}
    rep = ann["A"]["report"]
    assert rep["subjects"][0]["terms"]["1"]["total"] == 82.5 and rep["subjects"][0]["terms"]["3"]["total"] is None, rep
    assert rep["subjects"][0]["annual"]["total"] == 165.0 and rep["subjects"][0]["annual"]["max"] == 300, rep
    assert rep["terms"]["1"]["rank"] == 1 and ann["C"]["report"]["terms"]["1"]["rank"] == 3
    assert rep["annual"]["total"] == 165.0 and rep["annual"]["max"] == 300 and rep["annual"]["percentage"] == 55.0, rep["annual"]
    assert ann["A"]["rank"] == 1 and ann["B"]["rank"] == 1 and ann["C"]["rank"] == 3
    # details mapping with the real schema (guardians linked through student_guardians; address and insurance on the student)
    raw = {"classes": [{"id": 1, "name": "PRIMARY 1", "level": "Primary", "sort_order": 4, "is_active": True}],
           "subjects": [{"id": 1, "name": "Mathematics", "level": "Primary", "mg_max": 50, "ex_max": 50, "sort_order": 1, "is_active": True, "is_core": True}],
           "students": [{"id": 7, "student_code": "ELF-0007", "first_name": "Aline", "last_name": "Uwase", "gender": "F", "class_id": 1,
                         "status": "Active", "date_of_birth": "2016-03-02", "birthplace": "Rubavu", "nationality": "Rwandan",
                         "address": "Rugerero", "province": "Western", "medical_insurance": "MUT123456", "is_deleted": False},
                        {"id": 8, "student_code": "ELF-0008", "first_name": "Gone", "last_name": "Deleted", "class_id": 1, "status": "Active", "is_deleted": True}],
           "guardians": [{"id": 3, "guardian_type": "Mother", "first_name": "Marie", "last_name": "Uwase", "phone": "0788000000", "is_primary": False, "is_active": True, "student_code": "ELF-0007"},
                         {"id": 4, "guardian_type": "Father", "first_name": "Jean", "last_name": "Habimana", "phone": "0788111111", "is_primary": True, "is_active": True}],
           "student_guardians": [{"student_id": 7, "guardian_id": 3, "relationship": "Mother"}, {"student_id": 7, "guardian_id": 4, "relationship": "Father"}]}
    pay, rows = build_details_from(raw)
    assert len(rows) == 1 and rows[0]["student"]["guardian_name"] == "Jean Habimana", rows        # primary guardian first, deleted student skipped
    assert sorted(g["id"] for g in rows[0]["guardians"]) == [3 * 100000 + 7, 4 * 100000 + 7]       # one row per guardian and student, no duplicates
    assert rows[0]["private"]["medical_insurance"] == "MUT123456" and rows[0]["private"]["address"] == "Rugerero"
    assert rows[0]["student"]["birthplace"] == "Rubavu" and pay["classes"][0]["name"] == "PRIMARY 1"
    assert term_number({"term_number": 2, "name": "x"}, []) == "2"
    print("selftest OK: term marks, totals, grades, tied ranks (1, 1, 3), annual sums and the details mapping behave as expected")


if __name__ == "__main__":
    ap = argparse.ArgumentParser(description="ELF school system -> portal sync")
    sub = ap.add_subparsers(dest="cmd", required=True)
    sub.add_parser("selftest")
    dt = sub.add_parser("details")
    dt.add_argument("--dry-run", action="store_true", help="show what would be sent, send nothing")
    sub.add_parser("status")
    r = sub.add_parser("results")
    r.add_argument("--year", required=True)
    r.add_argument("--term", required=True, choices=["1", "2", "3"])
    r.add_argument("--class", dest="cls")
    r.add_argument("--yes", action="store_true")
    an = sub.add_parser("annual")
    an.add_argument("--year", required=True)
    an.add_argument("--class", dest="cls")
    an.add_argument("--noncore", help="comma separated subject names shown as total-only (example: Reading,Creative Arts,Sports)")
    an.add_argument("--yes", action="store_true")
    a = ap.parse_args()
    {"selftest": lambda x: selftest(), "details": cmd_details, "status": cmd_status, "results": cmd_results,
     "annual": cmd_annual}[a.cmd](a)
