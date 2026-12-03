"""
Test the ELF portal-sync function with FAKE data only.
The key is read from an environment variable and is never stored in this file.

Windows PowerShell:   $env:ELF_SYNC_KEY="paste-your-sync-key-here"
Windows cmd:          set ELF_SYNC_KEY=paste-your-sync-key-here
Then run:             python test_sync.py
"""
import os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import elf_env  # loads backend/tools/.env if it exists (see .env.example)
import json
import os
import sys
import urllib.error
import urllib.request

URL = "https://jofgxbfhvfsninkzcaob.supabase.co/functions/v1/portal-sync"
KEY = os.environ.get("ELF_SYNC_KEY")
if not KEY:
    sys.exit("Set the ELF_SYNC_KEY environment variable first (see the top of this file).")


def call(payload):
    req = urllib.request.Request(
        URL,
        data=json.dumps(payload).encode("utf-8"),
        headers={"Content-Type": "application/json", "x-sync-key": KEY, "User-Agent": "elf-sync-test/1.0"},
        method="POST",
    )
    try:
        with urllib.request.urlopen(req) as r:
            return json.load(r)
    except urllib.error.HTTPError as e:
        return {"http_status": e.code, "body": e.read().decode("utf-8")}


def show(title, result):
    print("\n=== " + title + " ===")
    print(json.dumps(result, indent=2))


# 1. Daily details sync: class, subjects, two fake students, one guardian
show("1. sync_details", call({
    "action": "sync_details",
    "requested_by": "test script",
    "classes": [{"id": 9001, "name": "TEST Primary 4", "level": "Primary", "sort_order": 999}],
    "subjects": [
        {"id": 9001, "name": "Mathematics", "level": "Primary", "mg_max": 50, "ex_max": 50, "sort_order": 1},
        {"id": 9002, "name": "English", "level": "Primary", "mg_max": 50, "ex_max": 50, "sort_order": 2},
    ],
    "students": [
        {"student_code": "ELF-TEST-002", "first_name": "Second", "last_name": "Tester", "gender": "M",
         "class_id": 9001, "guardian_name": "Fake Guardian", "status": "Active",
         "date_of_birth": "2016-08-12", "birthplace": "Rubavu", "nationality": "Rwandan"},
        {"student_code": "ELF-TEST-003", "first_name": "Third", "last_name": "Tester", "gender": "F",
         "class_id": 9001, "guardian_name": "Fake Guardian", "status": "Active"},
    ],
    "guardians": [
        {"id": 900002, "student_code": "ELF-TEST-002", "guardian_type": "Mother", "first_name": "Fake",
         "last_name": "Guardian", "national_id": "1198570012345678", "phone": "0788000111", "is_primary": True},
    ],
}))

# 2. Term results: preview first (dry run), then the real send
results = [
    {
        "student_code": "ELF-TEST-002", "class_id": 9001, "class_name": "TEST Primary 4",
        "report": {"subjects": [{"name": "Mathematics", "mark": 81, "max": 100, "grade": "A"},
                                {"name": "English", "mark": 70, "max": 100, "grade": "B"}]},
        "total_marks": 151, "max_marks": 200, "average": 75.5, "grade": "B", "rank": 3, "class_size": 38,
        "assessments": [
            {"subject_id": 9001, "assessment_name": "Quiz 1", "assessment_type": "Quiz", "assessment_date": "2027-01-20",
             "score": 40, "max_marks": 50, "rank": 2, "class_size": 38, "sort_order": 1},
            {"subject_id": 9002, "assessment_name": "Quiz 1", "assessment_type": "Quiz", "assessment_date": "2027-01-21",
             "score": 35, "max_marks": 50, "rank": 5, "class_size": 38, "sort_order": 1},
        ],
    },
]
term = {"academic_year": "2026-2027", "term": "2", "results": results, "requested_by": "test script"}
show("2a. sync_term_results (dry run, nothing saved)", call({"action": "sync_term_results", "dry_run": True, **term}))
show("2b. sync_term_results (real, arrives UNPUBLISHED)", call({"action": "sync_term_results", **term}))

# 3. Immediate status change
show("3. set_status", call({"action": "set_status", "requested_by": "test script",
                            "items": [{"student_code": "ELF-TEST-003", "status": "Inactive"}]}))

# 4. A wrong key must be refused
KEY = "wrong-key-wrong-key-wrong-key-wrong-key-0000"
show("4. wrong key (must say unauthorized)", call({"action": "sync_details"}))
