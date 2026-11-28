/* ═══════════════════════════════════════════════════════════════════
   ELF Parent Portal — parent/js/data/provider-test.js
   The test data provider: realistic fixtures, completely offline.

   DEVELOPMENT ONLY
   Load this file only in test mode. It contains fake students, fake
   guardians, a test PIN and test tokens. Never ship it in a page that
   runs in live mode, never print its tokens or PIN in application
   output, and delete it when the real data is validated.

   ONE INTERFACE, TWO PROVIDERS
   Same eight methods, arguments and results as provider-live.js, so
   pages cannot tell them apart:

     landing()                      verifyPin(pin)
     years()                        report(academicYear, term)
     details(academicYear, term)    moreInfo()
     requestChange(data)            myRequests()

   Every promise resolves. A result is { state, …backend fields } or
   { error, … }, exactly as described in provider-live.js and
   client.js. Shapes follow contract.js; every reply is checked
   against it before it is returned, so a fixture can never drift
   from the contract unnoticed.

   HOW IT WORKS
   Two layers, so the live path can be reproduced faithfully:
     serve(body)   a small emulator of the real backend. It takes the
                   request body and returns what the Edge Function
                   would: { status, body } (or { network: true }).
     call(...)     what client.js does around a request: add the token
                   and session (from session.js), validate, interpret
                   the reply, hand a new session to session.js, forget
                   a stale one on pin_required.
   No network is used: no fetch, no XMLHttpRequest, no sockets.

   SCENARIOS
   The token in session.js (from ?t=) selects the scenario. The tokens
   are the development-only tokens of the backend contract:

     ELF-TEST-TOKEN-000000000001   normal student
     ELF-TEST-TOKEN-PIN1-0000000001  PIN-protected (PIN 123456)
     ELF-TEST-TOKEN-LOCKED-00000001  QR locked
     ELF-TEST-TOKEN-INACTIVE-000001  inactive student
     ELF-TEST-TOKEN-HIDDEN-0000001   records hidden
     ELF-TEST-TOKEN-REVOKED-000001   not found
     ELF-TEST-TOKEN-GRAD-00000001    graduated, full access
     ELF-TEST-TOKEN-VIS-000000001    one term hidden by class
   Any other token → not_found, like the backend.

   Scenarios with no token (paused, rate_limited, server_error,
   network_error, edge_cases, one_term, no_terms, no_reports,
   too_many_requests, pin_locked) are chosen in code with
   ElfProviderTest.control.setScenario(name). No URL parameter and no
   extra token is added for them. A token is still required, as with
   the real client.

   SIMULATED BACKEND RULES (from backend contract v2)
   PIN: 5 wrong attempts lock for 15 minutes; a correct PIN during a
   lock still returns pin_locked. Session: 30 minutes, then any call
   returns pin_required. Corrections: 5 per student per 24 hours,
   then too_many_requests. Information is masked unless a PIN session
   exists. All state is in memory and disappears with the page. The
   test PIN is never stored and never logged.

   FIXTURE DATA
   The numbers in DATA are fixed constants produced offline: this
   file never calculates a mark, grade, total, average, rank or
   promotion. Differences from the real client: no automatic retries
   or back-off (a failure is returned at once), and a default delay of
   150 ms so loading states can be seen (control.configure).

   LOADING
   Classic script, ES5. Needs contract.js and session.js loaded first
   (window.ElfContract, window.ElfSession). Exposes
   window.ElfProviderTest. Also exports itself with module.exports for
   Node tests.
   ═══════════════════════════════════════════════════════════════════ */
(function (root) {
    'use strict';

    /* ═══════════════════════════════════════════════════════════════
       1. CONSTANTS
       ═══════════════════════════════════════════════════════════════ */

    var TEST_PIN = '123456';

    var LIMITS = {
        PIN_ATTEMPTS: 5,
        LOCK_MINUTES: 15,
        SESSION_MINUTES: 30,
        REQUESTS_PER_DAY: 5
    };

    var MS_MINUTE = 60000;
    var MS_DAY = 86400000;

    /* Development-only tokens (backend contract v2, section 6). */
    var TOKENS = {
        'ELF-TEST-TOKEN-000000000001': 'normal',
        'ELF-TEST-TOKEN-LOCKED-00000001': 'locked',
        'ELF-TEST-TOKEN-INACTIVE-000001': 'inactive',
        'ELF-TEST-TOKEN-HIDDEN-0000001': 'hidden',
        'ELF-TEST-TOKEN-REVOKED-000001': 'revoked',
        'ELF-TEST-TOKEN-GRAD-00000001': 'graduated',
        'ELF-TEST-TOKEN-VIS-000000001': 'term_hidden',
        'ELF-TEST-TOKEN-PIN1-0000000001': 'pin'
    };

    var cfg = { delayMs: 150, now: null, session: null, contract: null };


    /* ═══════════════════════════════════════════════════════════════
       2. FIXTURE DATA (static constants, generated offline)
       SUBJECTS  [id, name, colour]  in the class's subject order
       MARKS     per "year|term": one row per subject
                 [test (of 50), exam (of 50), mark (of 100), grade,
                  test rank, exam rank]; null = no mark
       SUMMARY   per "year|term": the report summary
       ANNUAL    proposed annual report (backend not built yet)
       EDGE_*    edge-case variants for the edge_cases scenario
       ═══════════════════════════════════════════════════════════════ */

var DATA = {
    SUBJECTS: [
        ["sub-math","Mathematics",1],
        ["sub-eng","English",2],
        ["sub-kin","Kinyarwanda",3],
        ["sub-fre","French",4],
        ["sub-set","Science and Elementary Technology",5],
        ["sub-srs","Social and Religious Studies",6],
        ["sub-art","Creative Arts",7],
        ["sub-pes","Physical Education and Sports",8]
    ],
    MARKS: {
        "2025-2026|1": [[36.0,38.5,74.5,"B",12,1],[36.5,35.5,72.0,"B",4,5],[33.0,34.5,67.5,"C",14,11],[21.5,24.0,45.5,"E",14,7],[33.0,32.5,65.5,"C",12,9],[29.0,32.5,61.5,"C",12,11],[39.5,40.5,80.0,"A",6,9],[40.0,42.5,82.5,"A",14,11]],
        "2025-2026|2": [[42.0,41.0,83.0,"A",4,3],[38.5,39.5,78.0,"B",14,11],[35.5,37.0,72.5,"B",14,3],[32.0,30.0,62.0,"C",8,11],[32.5,33.0,65.5,"C",6,11],[34.5,32.0,66.5,"C",8,1],[39.0,39.5,78.5,"B",8,1],[44.0,44.5,88.5,"A",4,1]],
        "2025-2026|3": [[40.5,37.5,78.0,"B",6,9],[36.5,40.0,76.5,"B",2,13],[37.5,37.0,74.5,"B",14,3],[31.5,31.0,62.5,"C",8,13],[34.5,39.0,73.5,"B",12,9],[34.5,35.0,69.5,"C",2,13],[41.5,41.0,82.5,"A",10,11],[41.5,42.0,83.5,"A",8,13]],
        "2026-2027|1": [[37.0,42.0,79.0,"B",8,5],[33.5,36.5,70.0,"B",14,1],[33.5,35.0,68.5,"C",8,3],[30.5,27.5,58.0,"D",8,9],[32.0,33.0,65.0,"C",6,3],[34.5,33.0,67.5,"C",12,3],[40.0,38.0,78.0,"B",14,9],[43.5,39.0,82.5,"A",6,7]]
    },
    SUMMARY: {
        "2025-2026|1": {"total_marks":549.0,"max_marks":800,"average":68.6,"grade":"C","rank":6,"class_size":38},
        "2025-2026|2": {"total_marks":594.5,"max_marks":800,"average":74.3,"grade":"B","rank":5,"class_size":38},
        "2025-2026|3": {"total_marks":600.5,"max_marks":800,"average":75.1,"grade":"B","rank":4,"class_size":38},
        "2026-2027|1": {"total_marks":568.5,"max_marks":800,"average":71.1,"grade":"B","rank":5,"class_size":38}
    },
    ANNUAL: {
        "2025-2026": {
            subjects: [
                {"name":"Mathematics","color":1,"max":100,"t1":{"mark":74.5,"grade":"B"},"t2":{"mark":83.0,"grade":"A"},"t3":{"mark":78.0,"grade":"B"},"annual":{"mark":78.5,"grade":"B"}},
                {"name":"English","color":2,"max":100,"t1":{"mark":72.0,"grade":"B"},"t2":{"mark":78.0,"grade":"B"},"t3":{"mark":76.5,"grade":"B"},"annual":{"mark":75.5,"grade":"B"}},
                {"name":"Kinyarwanda","color":3,"max":100,"t1":{"mark":67.5,"grade":"C"},"t2":{"mark":72.5,"grade":"B"},"t3":{"mark":74.5,"grade":"B"},"annual":{"mark":71.5,"grade":"B"}},
                {"name":"French","color":4,"max":100,"t1":{"mark":45.5,"grade":"E"},"t2":{"mark":62.0,"grade":"C"},"t3":{"mark":62.5,"grade":"C"},"annual":{"mark":56.7,"grade":"D"}},
                {"name":"Science and Elementary Technology","color":5,"max":100,"t1":{"mark":65.5,"grade":"C"},"t2":{"mark":65.5,"grade":"C"},"t3":{"mark":73.5,"grade":"B"},"annual":{"mark":68.2,"grade":"C"}},
                {"name":"Social and Religious Studies","color":6,"max":100,"t1":{"mark":61.5,"grade":"C"},"t2":{"mark":66.5,"grade":"C"},"t3":{"mark":69.5,"grade":"C"},"annual":{"mark":65.8,"grade":"C"}},
                {"name":"Creative Arts","color":7,"max":100,"t1":{"mark":80.0,"grade":"A"},"t2":{"mark":78.5,"grade":"B"},"t3":{"mark":82.5,"grade":"A"},"annual":{"mark":80.3,"grade":"A"}},
                {"name":"Physical Education and Sports","color":8,"max":100,"t1":{"mark":82.5,"grade":"A"},"t2":{"mark":88.5,"grade":"A"},"t3":{"mark":83.5,"grade":"A"},"annual":{"mark":84.8,"grade":"A"}}
            ],
            terms: {"t1":{"total":549.0,"max":800,"average":68.6,"rank":6},"t2":{"total":594.5,"max":800,"average":74.3,"rank":5},"t3":{"total":600.5,"max":800,"average":75.1,"rank":4}},
            promotion: "promoted",
            comment: "A consistent and committed learner. Keep reading every day.",
            headmaster: "NSENGIMANA Eugene",
            summary: {"total_marks":581.3,"max_marks":800,"average":72.7,"grade":"B","rank":4,"class_size":38}
            }
    },
    EDGE_ANNUAL: {
        subjects: [
            {"name":"Mathematics","color":1,"max":100,"t1":{"mark":74.5,"grade":"B"},"t2":{"mark":83.0,"grade":"A"},"t3":{"mark":null,"grade":"—"},"annual":{"mark":null,"grade":"—"}},
            {"name":"English","color":2,"max":100,"t1":{"mark":72.0,"grade":"B"},"t2":{"mark":78.0,"grade":"B"},"t3":{"mark":null,"grade":"—"},"annual":{"mark":null,"grade":"—"}},
            {"name":"Kinyarwanda","color":3,"max":100,"t1":{"mark":67.5,"grade":"C"},"t2":{"mark":72.5,"grade":"B"},"t3":{"mark":null,"grade":"—"},"annual":{"mark":null,"grade":"—"}},
            {"name":"French","color":4,"max":100,"t1":{"mark":45.5,"grade":"E"},"t2":{"mark":62.0,"grade":"C"},"t3":{"mark":null,"grade":"—"},"annual":{"mark":null,"grade":"—"}},
            {"name":"Science and Elementary Technology","color":5,"max":100,"t1":{"mark":65.5,"grade":"C"},"t2":{"mark":65.5,"grade":"C"},"t3":{"mark":null,"grade":"—"},"annual":{"mark":null,"grade":"—"}},
            {"name":"Social and Religious Studies","color":6,"max":100,"t1":{"mark":61.5,"grade":"C"},"t2":{"mark":66.5,"grade":"C"},"t3":{"mark":null,"grade":"—"},"annual":{"mark":null,"grade":"—"}},
            {"name":"Creative Arts","color":7,"max":100,"t1":{"mark":80.0,"grade":"A"},"t2":{"mark":78.5,"grade":"B"},"t3":{"mark":null,"grade":"—"},"annual":{"mark":null,"grade":"—"}},
            {"name":"Physical Education and Sports","color":8,"max":100,"t1":{"mark":82.5,"grade":"A"},"t2":{"mark":88.5,"grade":"A"},"annual":null}
        ],
        terms: {"t1":{"total":549.0,"max":800,"average":68.6,"rank":6},"t2":{"total":594.5,"max":800,"average":74.3,"rank":5},"t3":null},
        promotion: null,
        comment: "",
        headmaster: "",
        summary: {"total_marks":null,"max_marks":null,"average":null,"grade":null,"rank":null,"class_size":38}
    },
    EDGE_T1: {
        rows: [
            [37.0,42.0,79.0,"B",8,5],
            [null,37.5,null,"—",null,3],
            [44.0,null,null,"—",2,null],
            [null,null,null,"—",null,null],
            [32.0,33.0,65.0,"C",6,3],
            [34.5,33.0,67.5,"C",12,3],
            [40.0,38.0,78.0,"B",14,9],
            [43.5,39.0,82.5,"A",6,7]
        ],
        summary: {"total_marks":372.0,"max_marks":500,"average":74.4,"grade":"B","rank":null,"class_size":38}
    }
};


    /* ═══════════════════════════════════════════════════════════════
       3. FIXTURE ASSEMBLY (copying and arranging constants only)
       ═══════════════════════════════════════════════════════════════ */

    var DASH = '\u2014';

    var STUDENTS = {
        normal: { name: 'UWASE Aline Marie', class_name: 'P4A', student_code: 'ELF-2026-0412', status: 'active', gender: 'F', date_of_birth: '2015-03-14', birthplace: 'Rubavu', nationality: 'Rwandan' },
        pin: { name: 'IRADUKUNDA Patrick', class_name: 'P4A', student_code: 'ELF-2026-0377', status: 'active', gender: 'M', date_of_birth: '2015-08-02', birthplace: 'Gisenyi', nationality: 'Rwandan' },
        graduated: { name: 'HABIMANA Eric', class_name: 'P6A', student_code: 'ELF-2021-0098', status: 'graduated', gender: 'M', date_of_birth: '2012-01-27', birthplace: 'Kigali', nationality: 'Rwandan' },
        inactive: { name: 'MUGISHA Olivier', class_name: 'P5B', student_code: 'ELF-2024-0211', status: 'inactive', gender: 'M', date_of_birth: '2014-11-09', birthplace: 'Musanze', nationality: 'Rwandan' },
        edge: { name: 'NIYITEGEKA UWIMBABAZI Marie Claire Immacul\u00e9e Gr\u00e2ce Isimbi', class_name: 'P4A', student_code: 'ELF-2026-0999', status: 'active', gender: 'F', date_of_birth: null, birthplace: null, nationality: null }
    };

    /* Which term data exist, with the date of each term's assessments,
       when it was published, and its verification code. */
    var PERIOD_INFO = {
        '2025-2026|1': { class_name: 'P3A', dates: ['2025-10-10', '2025-11-28'], published_at: '2025-12-12T07:30:00Z', code: 'ELF-25T1-3F9K-7QXM' },
        '2025-2026|2': { class_name: 'P3A', dates: ['2026-02-06', '2026-03-20'], published_at: '2026-04-03T07:30:00Z', code: 'ELF-25T2-8LD2-4RHW' },
        '2025-2026|3': { class_name: 'P3A', dates: ['2026-05-08', '2026-06-19'], published_at: '2026-07-03T07:30:00Z', code: 'ELF-25T3-2VB7-9NCE', comment: 'A steady and capable pupil who has grown in confidence.', headmaster: 'NSENGIMANA Eugene' },
        '2026-2027|1': { class_name: 'P4A', dates: ['2026-10-09', '2026-11-13'], published_at: '2026-11-20T07:30:00Z', code: 'ELF-26T1-5GH6-1TZP' }
    };

    var ANNUAL_INFO = {
        '2025-2026': { class_name: 'P3A', published_at: '2026-07-10T07:30:00Z', code: 'ELF-25AN-6PQ4-2DKX' }
    };

    /* One term report body: the subjects array as the backend sends it. */
    function termSubjects(rows) {
        return DATA.SUBJECTS.map(function (s, i) {
            var r = rows[i];
            return {
                name: s[1], mark: r[2], max: 100, grade: r[3], color: s[2],
                test_mark: r[0], exam_mark: r[1], test_max: 50, exam_max: 50
            };
        });
    }

    /* Assessment rows for one term, from the same constants. */
    function termAssessments(term, dates, rows, subjects) {
        var out = [];
        subjects.forEach(function (s, i) {
            var r = rows[i];
            var subj = { id: s[0], name: s[1], color: s[2], sort_order: i + 1 };
            out.push({ term: term, assessment_name: 'Continuous assessment', assessment_type: 'test', assessment_date: dates[0], score: r[0], max_marks: 50, rank: r[4], class_size: 38, sort_order: i * 2 + 1, subjects: subj });
            out.push({ term: term, assessment_name: 'End of term examination', assessment_type: 'exam', assessment_date: dates[1], score: r[1], max_marks: 50, rank: r[5], class_size: 38, sort_order: i * 2 + 2, subjects: subj });
        });
        return out;
    }

    function buildPeriods(keys, overrides) {
        var periods = {};
        keys.forEach(function (key) {
            var info = PERIOD_INFO[key];
            var ov = (overrides && overrides[key]) || null;
            var rows = ov ? ov.rows : DATA.MARKS[key];
            var subjects = termSubjects(rows);
            if (ov && ov.longSubjectIndex !== undefined) {
                subjects[ov.longSubjectIndex].name = 'Science and Elementary Technology with Laboratory Practice and Environmental Studies';
            }
            var term = key.split('|')[1];
            var report = { subjects: subjects };
            if (info.comment) { report.comment = info.comment; report.headmaster = info.headmaster; }
            var subjList = DATA.SUBJECTS.map(function (s, i) {
                return [s[0], (ov && ov.longSubjectIndex === i) ? subjects[i].name : s[1], s[2]];
            });
            periods[key] = {
                class_name: info.class_name,
                report: report,
                summary: ov ? ov.summary : DATA.SUMMARY[key],
                published_at: info.published_at,
                verification_code: info.code,
                assessments: termAssessments(term, info.dates, rows, subjList)
            };
        });
        return periods;
    }

    var GUARDIANS_FULL = [
        { id: 'g-1', type: 'mother', name: 'MUKAMANA Beatrice', is_primary: true, national_id: '1198070012345678', phone: '0788123456', email: 'beatrice.mukamana@example.rw' },
        { id: 'g-2', type: 'father', name: 'NSHIMIYIMANA Jean Paul', is_primary: false, national_id: '1197580098765432', phone: '0722987654', email: null },
        { id: 'g-3', type: 'guardian', name: 'UWIMANA Claudine', is_primary: false, national_id: null, phone: null, email: 'claudine.uwimana@example.rw' }
    ];

    /* The server masks: ID and insurance keep the last 3 characters,
       phones keep the first 3 and the last 3. These are fixtures of
       that server output; nothing is masked here at run time. */
    var GUARDIANS_MASKED = [
        { id: 'g-1', type: 'mother', name: 'MUKAMANA Beatrice', is_primary: true, national_id: '\u2022\u2022\u2022\u2022\u2022\u2022\u2022\u2022\u2022\u2022\u2022\u2022\u2022678', phone: '078\u2022\u2022\u2022\u2022456', email: 'beatrice.mukamana@example.rw' },
        { id: 'g-2', type: 'father', name: 'NSHIMIYIMANA Jean Paul', is_primary: false, national_id: '\u2022\u2022\u2022\u2022\u2022\u2022\u2022\u2022\u2022\u2022\u2022\u2022\u2022432', phone: '072\u2022\u2022\u2022\u2022654', email: null },
        { id: 'g-3', type: 'guardian', name: 'UWIMANA Claudine', is_primary: false, national_id: null, phone: null, email: 'claudine.uwimana@example.rw' }
    ];

    var ADDRESS = { address: 'KG 123 St', province: 'Western', district: 'Rubavu', sector: 'Gisenyi', cell: 'Umuganda', village: 'Rugerero' };

    var MORE_INFO = {
        masked: { masked: true, address: ADDRESS, medical_insurance: '\u2022\u2022\u2022\u2022\u2022\u2022\u2022\u2022\u2022\u2022\u2022\u2022\u2022789', guardians: GUARDIANS_MASKED },
        full: { masked: false, address: ADDRESS, medical_insurance: 'RSSB-2019-0456789', guardians: GUARDIANS_FULL },
        /* edge: no address, no insurance, a long name, mixed contact details */
        edge: {
            masked: false, address: null, medical_insurance: null,
            guardians: [
                { id: 'g-9', type: 'mother', name: 'MUKAMANA Beatrice Immacul\u00e9e Uwase', is_primary: true, national_id: null, phone: '0788123456', email: null },
                { id: 'g-10', type: 'guardian', name: 'NTAWUKURIRYAYO Jean de Dieu', is_primary: false, national_id: '1196580011122233', phone: null, email: 'jean.de.dieu.ntawukuriryayo@example.rw' }
            ]
        }
    };

    /* Correction history: all four statuses, newest first. */
    var REQUEST_HISTORY = [
        { id: 1041, field: 'student_name', requested_value: 'UWASE Aline Marie Claire', status: 'pending', review_note: null, created_at: '2026-11-20T10:15:00Z', reviewed_at: null },
        { id: 1038, field: 'guardian_phone', requested_value: '0788555000', status: 'approved', review_note: 'Updated in the school records.', created_at: '2026-11-02T08:40:00Z', reviewed_at: '2026-11-03T09:05:00Z' },
        { id: 1033, field: 'date_of_birth', requested_value: '2015-03-12', status: 'rejected', review_note: 'Please bring the birth certificate to the school office.', created_at: '2026-10-21T14:20:00Z', reviewed_at: '2026-10-22T07:55:00Z' },
        { id: 1029, field: 'address', requested_value: 'KG 456 St, Gisenyi', status: 'cancelled', review_note: null, created_at: '2026-10-14T16:00:00Z', reviewed_at: null }
    ];

    var DATASETS = {
        standard: {
            periods: buildPeriods(['2025-2026|1', '2025-2026|2', '2025-2026|3', '2026-2027|1']),
            annual: { '2025-2026': DATA.ANNUAL['2025-2026'] },
            requests: REQUEST_HISTORY
        },
        edge: {
            periods: buildPeriods(['2025-2026|1', '2025-2026|2', '2026-2027|1'], {
                '2026-2027|1': { rows: DATA.EDGE_T1.rows, summary: DATA.EDGE_T1.summary, longSubjectIndex: 4 }
            }),
            annual: { '2025-2026': DATA.EDGE_ANNUAL },
            requests: []
        }
    };

    /* Which terms are published, per scenario. 1 = available. */
    function yearsOf(rows) {
        return rows.map(function (y) {
            return {
                academic_year: y[0],
                terms: ['1', '2', '3', 'annual'].map(function (t) { return { term: t, available: y[1][t] === 1 }; })
            };
        });
    }
    var T_ALL = { '1': 1, '2': 1, '3': 1, annual: 1 };
    var T_NONE = { '1': 0, '2': 0, '3': 0, annual: 0 };
    var T_FIRST = { '1': 1, '2': 0, '3': 0, annual: 0 };

    var YEARS = {
        standard: yearsOf([['2026-2027', T_FIRST], ['2025-2026', T_ALL]]),
        allHidden: yearsOf([['2026-2027', T_NONE], ['2025-2026', T_NONE]]),
        termHidden: yearsOf([['2026-2027', T_FIRST], ['2025-2026', { '1': 1, '2': 0, '3': 1, annual: 1 }]]),
        oneTerm: yearsOf([['2026-2027', T_FIRST]]),
        noTerms: [],
        noReports: yearsOf([['2026-2027', T_NONE]]),
        edge: yearsOf([['2026-2027', T_FIRST], ['2025-2026', { '1': 1, '2': 1, '3': 0, annual: 1 }]])
    };

    var PAUSED_MESSAGE = {
        en: 'The school has temporarily paused access to student records. Please try again later.',
        fr: 'L\u2019\u00e9cole a temporairement suspendu l\u2019acc\u00e8s aux dossiers des \u00e9l\u00e8ves. Veuillez r\u00e9essayer plus tard.',
        rw: 'Ikigo cyahagaritse by\u2019agateganyo kureba amakuru y\u2019abanyeshuri. Mwongere mugerageze nyuma.'
    };

    /* Scenario table. Every key is optional:
         blocked   one state returned for every action
         http      an HTTP status the backend would answer with
         network   the request never reaches the server
         inactive  landing returns the limited student only
         pin       PIN-protected student
         pinLocked verifyPin always answers pin_locked
         tooMany   request_change always answers too_many_requests
         records   landing records_available
         masked    more_info masked (true) or unmasked (false)
         dataset, student, years, requests: which fixtures to use */
    var SCENARIOS = {
        normal: { about: 'Normal student, no PIN. Year 2026-2027 has only term 1 published; 2025-2026 is complete with an annual report. Information is masked.', dataset: 'standard', student: 'normal', years: 'standard', masked: true },
        no_pin: { about: 'Same as normal: verifyPin answers no_pin because the student has no PIN.', dataset: 'standard', student: 'normal', years: 'standard', masked: true },
        pin: { about: 'PIN-protected student. PIN 123456. Information is unmasked after a PIN session.', dataset: 'standard', student: 'pin', years: 'standard', pin: true },
        pin_locked: { about: 'PIN-protected student whose PIN entry is locked for 15 minutes.', dataset: 'standard', student: 'pin', years: 'standard', pin: true, pinLocked: true },
        graduated: { about: 'Graduated student with full access.', dataset: 'standard', student: 'graduated', years: 'standard', masked: true },
        inactive: { about: 'Inactive student: landing returns the limited student fields only.', student: 'inactive', inactive: true },
        hidden: { about: 'Records hidden: records_available false and every term unavailable.', dataset: 'standard', student: 'normal', years: 'allHidden', masked: true, records: false },
        term_hidden: { about: 'Term 2 of 2025-2026 is hidden by the class.', dataset: 'standard', student: 'normal', years: 'termHidden', masked: true },
        one_term: { about: 'Only one term is available (the page can open it directly).', dataset: 'standard', student: 'normal', years: 'oneTerm', masked: true },
        no_terms: { about: 'The student has no academic years at all.', dataset: 'standard', student: 'normal', years: 'noTerms', masked: true },
        no_reports: { about: 'A year exists but no term is published.', dataset: 'standard', student: 'normal', years: 'noReports', masked: true },
        edge_cases: { about: 'Long names, null marks (test, exam, whole subject), null rank, null address, missing comments, missing term, null promotion, unmasked information, empty request history.', dataset: 'edge', student: 'edge', years: 'edge', masked: false },
        too_many_requests: { about: 'Normal student; every correction request answers too_many_requests.', dataset: 'standard', student: 'normal', years: 'standard', masked: true, tooMany: true },
        locked: { about: 'QR locked by the school.', blocked: { state: 'locked' } },
        revoked: { about: 'Unknown or revoked link.', blocked: { state: 'not_found' } },
        paused: { about: 'School paused all QR codes, with a message in three languages.', blocked: { state: 'paused', message: PAUSED_MESSAGE } },
        paused_no_message: { about: 'School paused all QR codes, with an empty message.', blocked: { state: 'paused', message: {} } },
        rate_limited: { about: 'HTTP 429: too many failures from this visitor.', http: 429 },
        server_error: { about: 'HTTP 500 from the backend.', http: 500 },
        network_error: { about: 'The request cannot reach the server.', network: true }
    };


    /* ═══════════════════════════════════════════════════════════════
       4. IN-MEMORY STATE (never persisted)
       ═══════════════════════════════════════════════════════════════ */

    var forcedScenario = null;
    var pinState = {};       /* token → { attempts, lockedUntil } */
    var sessions = {};       /* token → { session, expiresAt } */
    var sessionCounter = 0;
    var submitted = {};      /* token → [ request, … ] newest first */
    var submittedAt = {};    /* token → [ ms, … ] when each was submitted (24 h window) */
    var nextRequestId = 2001;

    function reset() {
        forcedScenario = null;
        pinState = {};
        sessions = {};
        sessionCounter = 0;
        submitted = {};
        submittedAt = {};
        nextRequestId = 2001;
    }

    function now() { return cfg.now ? cfg.now() : Date.now(); }

    function clone(v) { return v === undefined ? v : JSON.parse(JSON.stringify(v)); }

    function has(list, v) { return list.indexOf(v) !== -1; }
    function isObj(v) { return v !== null && typeof v === 'object' && !Array.isArray(v); }
    function isNonEmptyStr(v) { return typeof v === 'string' && v.length > 0; }

    function getContract() {
        if (cfg.contract) return cfg.contract;
        if (root.ElfContract) return root.ElfContract;
        if (typeof require === 'function') { try { return require('./contract.js'); } catch (e) { /* not available */ } }
        return null;
    }

    function getSessionApi() {
        if (cfg.session) return cfg.session;
        if (root.ElfSession) return root.ElfSession;
        if (typeof require === 'function') { try { return require('../session.js'); } catch (e) { /* not available */ } }
        return null;
    }

    function scenarioFor(token) {
        if (forcedScenario) return SCENARIOS[forcedScenario];
        return TOKENS.hasOwnProperty(token) ? SCENARIOS[TOKENS[token]] : null;
    }


    /* ═══════════════════════════════════════════════════════════════
       5. BACKEND EMULATOR
       serve(body) → { status, body } | { network: true }
       Mirrors the replies of the real parent API (contract v2).
       ═══════════════════════════════════════════════════════════════ */

    function reply(body) { return { status: 200, body: body }; }

    function sessionIsValid(token, session) {
        var s = sessions[token];
        return !!(s && isNonEmptyStr(session) && session === s.session && now() < s.expiresAt);
    }

    function availableTerm(sc, year, term) {
        var list = YEARS[sc.years] || [];
        for (var i = 0; i < list.length; i++) {
            if (list[i].academic_year !== year) continue;
            for (var j = 0; j < list[i].terms.length; j++) {
                if (list[i].terms[j].term === term) return list[i].terms[j].available;
            }
        }
        return false;
    }

    function serve(body) {
        var C = getContract();
        if (!isObj(body)) return { status: 400, body: { error: 'bad_request' } };
        if (!C.isKnownAction(body.action)) return { status: 400, body: { error: 'unknown_action' } };
        var check = C.validateRequest(body);
        if (!check.valid) return { status: 400, body: { error: 'invalid_request' } };

        var sc = scenarioFor(body.token);
        if (sc === null) return reply({ state: 'not_found' });
        if (sc.network) return { network: true };
        if (sc.http === 429) return { status: 429, body: { error: 'rate_limited' } };
        if (sc.http) return { status: sc.http, body: { error: 'server_error' } };
        if (sc.blocked) return reply(clone(sc.blocked));

        var action = body.action;
        var token = body.token;
        var ds = DATASETS[sc.dataset] || null;
        var student = STUDENTS[sc.student];

        if (sc.inactive) {
            if (action === 'landing') {
                return reply({ state: 'inactive', student: { name: student.name, class_name: student.class_name, student_code: student.student_code, status: student.status } });
            }
            return reply({ state: 'inactive' });
        }

        /* PIN: the only action open without a session is verify_pin. */
        var hasSession = sessionIsValid(token, body.session);
        if (sc.pin && action !== 'verify_pin' && !hasSession) return reply({ state: 'pin_required' });

        switch (action) {
            case 'landing':
                return reply({
                    state: 'ok',
                    pin_enabled: !!sc.pin,
                    records_available: sc.records !== false,
                    student: clone(student)
                });

            case 'verify_pin':
                return reply(serveVerifyPin(sc, token, body.pin));

            case 'years':
                return reply({ state: 'ok', years: clone(YEARS[sc.years]) });

            case 'report':
                return reply(serveReport(sc, ds, student, body.academic_year, body.term));

            case 'details':
                return reply(serveDetails(sc, ds, body.academic_year, body.term));

            case 'more_info':
                return reply(serveMoreInfo(sc, hasSession));

            case 'request_change':
                return reply(serveRequestChange(sc, ds, token, body));

            case 'my_requests':
                return reply({ state: 'ok', requests: clone(requestsOf(sc, ds, token)) });
        }
        return { status: 400, body: { error: 'unknown_action' } };
    }

    function serveVerifyPin(sc, token, pin) {
        if (!sc.pin) return { state: 'no_pin' };
        var st = pinState[token] || (pinState[token] = { attempts: 0, lockedUntil: 0 });
        var t = now();
        if (st.lockedUntil && t >= st.lockedUntil) { st.lockedUntil = 0; st.attempts = 0; }
        if (sc.pinLocked || (st.lockedUntil && t < st.lockedUntil)) return { state: 'pin_locked' };
        if (pin === TEST_PIN) {
            st.attempts = 0;
            sessionCounter += 1;
            var session = 'TEST-SESSION-' + sessionCounter;
            sessions[token] = { session: session, expiresAt: t + LIMITS.SESSION_MINUTES * MS_MINUTE };
            return { state: 'ok', session: session, expires_minutes: LIMITS.SESSION_MINUTES };
        }
        st.attempts += 1;
        if (st.attempts >= LIMITS.PIN_ATTEMPTS) {
            st.lockedUntil = t + LIMITS.LOCK_MINUTES * MS_MINUTE;
            return { state: 'pin_locked' };
        }
        return { state: 'pin_wrong', attempts_left: LIMITS.PIN_ATTEMPTS - st.attempts };
    }

    function serveReport(sc, ds, student, year, term) {
        if (!ds || !availableTerm(sc, year, term)) return { state: 'unavailable' };
        if (term === 'annual') {
            var a = ds.annual[year];
            var info = ANNUAL_INFO[year];
            if (!a || !info) return { state: 'unavailable' };
            return {
                state: 'ok', academic_year: year, term: term, class_name: info.class_name,
                student: { name: student.name, student_code: student.student_code },
                report: clone({ subjects: a.subjects, terms: a.terms, promotion: a.promotion, comment: a.comment, headmaster: a.headmaster }),
                summary: clone(a.summary), published_at: info.published_at, verification_code: info.code
            };
        }
        var p = ds.periods[year + '|' + term];
        if (!p) return { state: 'unavailable' };
        return {
            state: 'ok', academic_year: year, term: term, class_name: p.class_name,
            student: { name: student.name, student_code: student.student_code },
            report: clone(p.report), summary: clone(p.summary),
            published_at: p.published_at, verification_code: p.verification_code
        };
    }

    function serveDetails(sc, ds, year, term) {
        if (!ds) return { state: 'unavailable' };
        var terms = term === 'annual' ? ['1', '2', '3'] : [term];
        var rows = [];
        terms.forEach(function (t) {
            if (!availableTerm(sc, year, t)) return;
            var p = ds.periods[year + '|' + t];
            if (p) rows = rows.concat(clone(p.assessments));
        });
        if (!rows.length) return { state: 'unavailable' };
        return { state: 'ok', academic_year: year, assessments: rows };
    }

    function serveMoreInfo(sc, hasSession) {
        var variant = sc.dataset === 'edge' ? MORE_INFO.edge
            : (sc.pin ? (hasSession ? MORE_INFO.full : MORE_INFO.masked)
                : (sc.masked === false ? MORE_INFO.full : MORE_INFO.masked));
        var out = clone(variant);
        out.state = 'ok';
        return out;
    }

    function requestsOf(sc, ds, token) {
        var base = (ds && !sc.noRequests) ? ds.requests : [];
        return (submitted[token] || []).concat(base);
    }

    function serveRequestChange(sc, ds, token, body) {
        if (sc.tooMany) return { state: 'too_many_requests' };
        var t = now();
        var recent = (submittedAt[token] || []).filter(function (at) { return t - at < MS_DAY; });
        if (recent.length >= LIMITS.REQUESTS_PER_DAY) return { state: 'too_many_requests' };
        var record = { id: nextRequestId, field: body.field, requested_value: body.requested_value, status: 'pending', review_note: null, created_at: new Date(t).toISOString(), reviewed_at: null };
        nextRequestId += 1;
        submitted[token] = [record].concat(submitted[token] || []);
        submittedAt[token] = [t].concat(submittedAt[token] || []);
        return { state: 'ok' };
    }


    /* ═══════════════════════════════════════════════════════════════
       6. CLIENT BEHAVIOUR (what client.js does around a request)
       ═══════════════════════════════════════════════════════════════ */

    function failure(code, extra) {
        var r = { error: code };
        if (extra) Object.keys(extra).forEach(function (k) { r[k] = extra[k]; });
        return r;
    }

    function exec(action, fields) {
        var C = getContract();
        if (!C) return failure('client_not_configured', { missing: ['contract'] });
        if (!C.isKnownAction(action)) return failure('unknown_action', { source: 'client' });

        var S = getSessionApi();
        if (!S || typeof S.getToken !== 'function' || typeof S.getSession !== 'function' || typeof S.setSession !== 'function') {
            return failure('client_not_configured', { missing: ['session'] });
        }
        var token = S.getToken();
        if (!isNonEmptyStr(token)) return failure('missing_token');

        var rules = C.REQUEST_FIELDS_BY_ACTION[action];
        var clean = {};
        var f = isObj(fields) ? fields : {};
        var reserved = false;
        Object.keys(f).forEach(function (k) {
            if (k === 'action' || k === 'token' || k === 'session') { reserved = true; return; }
            if (f[k] === undefined) return;
            if (f[k] === null && has(rules.optional, k)) return;
            clean[k] = f[k];
        });
        if (reserved) {
            return failure('invalid_request', { source: 'client', details: [{ path: '(fields)', code: 'reserved_field', message: 'fields may not set action, token or session' }] });
        }

        var session = S.getSession();
        var sentSession = isNonEmptyStr(session);
        var body = {};
        Object.keys(clean).forEach(function (k) { body[k] = clean[k]; });
        body.action = action;
        body.token = token;
        if (sentSession) body.session = session;

        var check = C.validateRequest(body);
        if (!check.valid) return failure('invalid_request', { source: 'client', details: check.errors });

        var raw = serve(body);
        var result = interpret(C, action, clean, raw);
        return afterResult(C, S, action, sentSession, result);
    }

    function interpret(C, action, requestFields, raw) {
        if (raw.network) return C.makeState(C.STATES.NETWORK_ERROR);
        var c = C.classifyHttp(raw.status, raw.body);
        if (c.kind === 'state') return C.makeState(c.state);
        if (c.kind === 'developer_error') {
            if (c.code === null) return failure('unexpected_http', { status: raw.status, source: 'server' });
            return failure(c.code, { status: raw.status, source: 'server' });
        }
        if (c.kind !== 'response') return failure('unexpected_http', { status: raw.status, source: 'server' });
        var v = C.validateResponse(action, raw.body, requestFields);
        if (!v.valid) return failure('invalid_response', { details: v.errors });
        return clone(raw.body);
    }

    function afterResult(C, S, action, sentSession, result) {
        if (!isObj(result)) return result;
        if (action === C.ACTIONS.VERIFY_PIN && result.state === C.STATES.OK) {
            S.setSession(result.session, result.expires_minutes);
            var safe = {};
            Object.keys(result).forEach(function (k) { if (k !== 'session') safe[k] = result[k]; });
            return safe;
        }
        if (result.state === C.STATES.PIN_REQUIRED && sentSession && typeof S.clearSession === 'function') {
            S.clearSession();
        }
        return result;
    }

    function call(action, fields) {
        return new Promise(function (resolve) {
            function run() {
                try { resolve(exec(action, fields)); } catch (e) { resolve(failure('provider_failure')); }
            }
            if (cfg.delayMs > 0) setTimeout(run, cfg.delayMs); else run();
        });
    }


    /* ═══════════════════════════════════════════════════════════════
       7. PUBLIC INTERFACE (identical to provider-live.js)
       ═══════════════════════════════════════════════════════════════ */

    function landing() { return call('landing', {}); }
    function verifyPin(pin) { return call('verify_pin', { pin: pin }); }
    function years() { return call('years', {}); }
    function report(academicYear, term) { return call('report', { academic_year: academicYear, term: term }); }
    function details(academicYear, term) { return call('details', { academic_year: academicYear, term: term }); }
    function moreInfo() { return call('more_info', {}); }
    function requestChange(data) {
        var d = isObj(data) ? data : {};
        return call('request_change', { field: d.field, requested_value: d.requested_value, note: d.note, guardian_id: d.guardian_id });
    }
    function myRequests() { return call('my_requests', {}); }


    /* ═══════════════════════════════════════════════════════════════
       8. DEVELOPMENT CONTROLS (not part of the shared interface)
       ═══════════════════════════════════════════════════════════════ */

    var control = Object.freeze({
        /* configure({ delayMs, now, session, contract }) */
        configure: function (opts) {
            opts = opts || {};
            if (opts.hasOwnProperty('delayMs')) cfg.delayMs = (typeof opts.delayMs === 'number' && opts.delayMs >= 0) ? opts.delayMs : 150;
            if (opts.hasOwnProperty('now')) cfg.now = opts.now || null;
            if (opts.hasOwnProperty('session')) cfg.session = opts.session || null;
            if (opts.hasOwnProperty('contract')) cfg.contract = opts.contract || null;
        },
        /* setScenario(name) → true, or false for an unknown name.
           setScenario(null) goes back to token-based selection. */
        setScenario: function (name) {
            if (name === null || name === undefined) { forcedScenario = null; return true; }
            if (!SCENARIOS.hasOwnProperty(name)) return false;
            forcedScenario = name;
            return true;
        },
        getScenario: function () { return forcedScenario; },
        /* → [{ id, token, about }] */
        scenarios: function () {
            return Object.keys(SCENARIOS).map(function (id) {
                var token = null;
                Object.keys(TOKENS).forEach(function (t) { if (TOKENS[t] === id) token = t; });
                return { id: id, token: token, about: SCENARIOS[id].about };
            });
        },
        TOKENS: TOKENS,
        PIN: TEST_PIN,
        LIMITS: LIMITS,
        /* Forgets PIN attempts, test sessions, submitted corrections and
           the forced scenario. Does not touch session.js. */
        reset: reset,
        /* The backend emulator, for tools and tests: serve(body) →
           { status, body } | { network: true }. */
        serve: function (body) { return clone(serve(body)); }
    });

    var api = Object.freeze({
        kind: 'test',
        landing: landing,
        verifyPin: verifyPin,
        years: years,
        report: report,
        details: details,
        moreInfo: moreInfo,
        requestChange: requestChange,
        myRequests: myRequests,
        control: control
    });

    if (typeof module !== 'undefined' && module.exports) {
        module.exports = api;
    } else {
        root.ElfProviderTest = api;
    }
})(typeof window !== 'undefined' ? window : this);
