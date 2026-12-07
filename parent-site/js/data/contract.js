/* ═══════════════════════════════════════════════════════════════════
   ELF Parent Portal — parent/js/data/contract.js
   The frontend data contract for the parent API.

   SOURCE OF TRUTH
   ELF Parent Portal: backend contract v2 (24 November 2026). The
   backend is live and authoritative. This file records what it
   sends and expects; it never decides anything the backend decides
   (token validity, PIN checks, locks, masking, availability, ranks,
   authorisation).

   WHAT IS HERE            actions, state codes, HTTP classification,
                           request rules, response shapes (term and
                           annual report), pure validators.
   WHAT IS NOT HERE        HTTP calls (client.js), live and test
                           providers, session handling (session.js),
                           the endpoint URL (config.js), translations.

   LOADING
   Classic script, like mock.js. Exposes window.ElfContract (frozen).
   Also exports itself with module.exports so the contract can be
   tested in Node. ES5 only: basic Android WebViews are a target.

   RULES FOR EVERYONE WHO USES THIS FILE
   - Validators are pure. They never change the response, never fill
     in missing values and never convert an unexpected reply into a
     success. null and optional values are legitimate and preserved.
   - Validation messages never contain request or response values.
     In particular the token, session and PIN can never end up in a
     log through this file. Use redactRequest() before logging a
     request.
   - Response objects may carry extra properties. They are ignored,
     not rejected, so a backend that adds a field does not break the
     portal.
   - There is no fallback from live to test data anywhere in here.
   ═══════════════════════════════════════════════════════════════════ */
(function (root) {
    'use strict';

    /* ── Helpers (internal) ───────────────────────────────────────── */

    function freeze(o) {
        Object.freeze(o);
        Object.keys(o).forEach(function (k) {
            var v = o[k];
            if (v && typeof v === 'object' && !Object.isFrozen(v)) freeze(v);
        });
        return o;
    }

    function has(list, value) { return list.indexOf(value) !== -1; }
    function isObj(v) { return v !== null && typeof v === 'object' && !Array.isArray(v); }
    function isNum(v) { return typeof v === 'number' && isFinite(v); }
    function isInt(v) { return isNum(v) && Math.floor(v) === v; }
    function isStr(v) { return typeof v === 'string'; }
    function isNonEmptyStr(v) { return isStr(v) && v.length > 0; }


    /* ═══════════════════════════════════════════════════════════════
       1. CONTRACT INFO
       ═══════════════════════════════════════════════════════════════ */

    var INFO = freeze({
        name: 'ELF Parent Portal backend contract',
        version: 'v2',
        date: '2026-11-24',
        /* The endpoint URL is NOT here. It comes from parent/config.js. */
        method: 'POST',
        contentType: 'application/json'
    });


    /* ═══════════════════════════════════════════════════════════════
       2. API ACTIONS
       ═══════════════════════════════════════════════════════════════ */

    var ACTIONS = freeze({
        LANDING: 'landing',
        VERIFY_PIN: 'verify_pin',
        YEARS: 'years',
        REPORT: 'report',
        DETAILS: 'details',
        MORE_INFO: 'more_info',
        REQUEST_CHANGE: 'request_change',
        MY_REQUESTS: 'my_requests'
    });

    var ACTION_LIST = freeze(Object.keys(ACTIONS).map(function (k) { return ACTIONS[k]; }));

    /* Request body = { action, token, session?, ...fields }.
       token is required on every call. session is sent only when the
       student has a PIN and a session exists. */
    var ENVELOPE = freeze({ required: ['action', 'token'], optional: ['session'] });

    /* Extra fields per action. Anything not listed here is rejected by
       validateRequest(), so a PIN can never be attached to the wrong
       call by accident. */
    var REQUEST_FIELDS_BY_ACTION = freeze({
        landing: { required: [], optional: [] },
        verify_pin: { required: ['pin'], optional: [] },
        years: { required: [], optional: [] },
        report: { required: ['academic_year', 'term'], optional: [] },
        details: { required: ['academic_year', 'term'], optional: [] },
        more_info: { required: [], optional: [] },
        request_change: { required: ['field', 'requested_value'], optional: ['note', 'guardian_id'] },
        my_requests: { required: [], optional: [] }
    });

    /* Academic term values, always strings. 'annual' on details returns
       terms 1 to 3 that are available. */
    var TERMS = freeze(['1', '2', '3', 'annual', 'mid1', 'mid2', 'mid3']);

    /* request_change.field */
    var REQUEST_FIELDS = freeze([
        'student_name', 'date_of_birth', 'birthplace', 'nationality',
        'guardian_name', 'guardian_phone', 'guardian_email', 'guardian_national_id',
        'address', 'medical_insurance', 'other'
    ]);

    /* These need guardian_id. */
    var GUARDIAN_FIELDS = freeze([
        'guardian_name', 'guardian_phone', 'guardian_email', 'guardian_national_id'
    ]);

    var REQUEST_STATUSES = freeze(['pending', 'approved', 'rejected', 'cancelled']);

    var LANGS = freeze(['en', 'fr', 'rw']);

    /* Subject colour palette index: --subj-1 … --subj-8 in tokens.css. */
    var SUBJECT_COLOR = freeze({ MIN: 1, MAX: 8 });

    var PROMOTION = freeze({ PROMOTED: 'promoted', REPEAT: 'repeat' }); /* or null */


    /* ═══════════════════════════════════════════════════════════════
       3. STATE CODES
       ═══════════════════════════════════════════════════════════════ */

    var STATES = freeze({
        OK: 'ok',
        PAUSED: 'paused',
        NOT_FOUND: 'not_found',
        LOCKED: 'locked',
        INACTIVE: 'inactive',
        PIN_REQUIRED: 'pin_required',
        PIN_WRONG: 'pin_wrong',
        PIN_LOCKED: 'pin_locked',
        NO_PIN: 'no_pin',
        UNAVAILABLE: 'unavailable',
        RATE_LIMITED: 'rate_limited',
        SERVER_ERROR: 'server_error',
        TOO_MANY_REQUESTS: 'too_many_requests',
        /* Made by the frontend, never sent by the backend. */
        NETWORK_ERROR: 'network_error'
    });

    var STATE_LIST = freeze(Object.keys(STATES).map(function (k) { return STATES[k]; }));

    var FRONTEND_STATES = freeze([STATES.NETWORK_ERROR]);

    /* States any action may return. */
    var COMMON_STATES = [
        STATES.OK, STATES.PAUSED, STATES.NOT_FOUND, STATES.LOCKED, STATES.INACTIVE,
        STATES.PIN_REQUIRED, STATES.RATE_LIMITED, STATES.SERVER_ERROR, STATES.NETWORK_ERROR
    ];

    /* States documented per action. */
    var STATES_BY_ACTION = freeze({
        landing: COMMON_STATES,
        verify_pin: COMMON_STATES.concat([STATES.PIN_WRONG, STATES.PIN_LOCKED, STATES.NO_PIN]),
        years: COMMON_STATES,
        report: COMMON_STATES.concat([STATES.UNAVAILABLE]),
        details: COMMON_STATES.concat([STATES.UNAVAILABLE]),
        more_info: COMMON_STATES,
        request_change: COMMON_STATES.concat([STATES.TOO_MANY_REQUESTS]),
        my_requests: COMMON_STATES
    });

    /* States answered inside the page that made the call. They are not
       full-screen states. */
    var INLINE_STATES = freeze([
        STATES.PIN_WRONG, STATES.PIN_LOCKED, STATES.NO_PIN, STATES.TOO_MANY_REQUESTS
    ]);

    /* Which screen the backend contract assigns to each state. */
    var SCREENS = freeze({
        NORMAL: 'normal',
        BLOCKED: 'blocked',
        INACTIVE: 'inactive',
        PIN: 'pin',
        UNAVAILABLE: 'unavailable',
        ERROR: 'error'
    });

    var SCREEN_BY_STATE = freeze({
        ok: SCREENS.NORMAL,
        paused: SCREENS.BLOCKED,
        not_found: SCREENS.BLOCKED,
        locked: SCREENS.BLOCKED,
        rate_limited: SCREENS.BLOCKED,
        inactive: SCREENS.INACTIVE,
        pin_required: SCREENS.PIN,
        unavailable: SCREENS.UNAVAILABLE,
        server_error: SCREENS.ERROR,
        network_error: SCREENS.ERROR
    });

    /* Error screens offer a retry. */
    var RETRYABLE_STATES = freeze([STATES.SERVER_ERROR, STATES.NETWORK_ERROR]);


    /* ═══════════════════════════════════════════════════════════════
       4. HTTP AND ERRORS
       Application states and HTTP errors are different things.
       ═══════════════════════════════════════════════════════════════ */

    var HTTP = freeze({ TOO_MANY_REQUESTS: 429, BAD_REQUEST: 400 });

    /* HTTP 400 bodies: { error: ... }. These are frontend bugs
       (integration errors), not user-facing states. */
    var DEV_ERRORS = freeze({
        BAD_REQUEST: 'bad_request',
        UNKNOWN_ACTION: 'unknown_action',
        INVALID_REQUEST: 'invalid_request'
    });

    /* Made by this contract layer, never sent by the backend. They mean
       "do not trust this reply" and must never be shown as success. */
    var FRONTEND_ERRORS = freeze({
        INVALID_RESPONSE: 'invalid_response',
        UNEXPECTED_HTTP: 'unexpected_http'
    });


    /* ═══════════════════════════════════════════════════════════════
       5. SESSION AND SECURITY BOUNDARIES (documentation as data)
       Behaviour lives in session.js and client.js.
       ═══════════════════════════════════════════════════════════════ */

    var SESSION = freeze({
        TOKEN_QUERY_PARAM: 't',            /* ?t=… is read once, then removed from the URL */
        STORAGE: 'sessionStorage',         /* token and session: never localStorage */
        LIFETIME_MINUTES: 30,              /* informational: use the backend's expires_minutes */
        REDACTED_FIELDS: ['token', 'session', 'pin']
    });


    /* ═══════════════════════════════════════════════════════════════
       6. SCHEMA DESCRIPTORS
       Small declarative shapes used by the validators. Extra
       properties on an object are always allowed.

       opts: nullable (null allowed), optional (key may be absent),
             nonEmpty, oneOf, min, max, warn (problems are reported as
             warnings, not errors).
       ═══════════════════════════════════════════════════════════════ */

    function spec(t, opts, extra) {
        var s = { t: t };
        var k;
        opts = opts || {};
        for (k in opts) if (opts.hasOwnProperty(k)) s[k] = opts[k];
        if (extra) for (k in extra) if (extra.hasOwnProperty(k)) s[k] = extra[k];
        return s;
    }
    function str(o) { return spec('string', o); }
    function num(o) { return spec('number', o); }
    function int(o) { return spec('int', o); }
    function bool(o) { return spec('bool', o); }
    function any(o) { return spec('any', o); }
    function id(o) { return spec('id', o); }
    function obj(props, o) { return spec('object', o, { props: props }); }
    function arr(items, o) { return spec('array', o, { items: items }); }
    function custom(fn, o) { return spec('custom', o, { fn: fn }); }

    var COLOR = int({ min: SUBJECT_COLOR.MIN, max: SUBJECT_COLOR.MAX });

    /* Assessment rows come from the subjects table, where the colour can
       be null (no colour set) or arrive as the text "6". Both are real
       backend replies and both are accepted; pages turn them into a
       colour with subjectColorToken(), which gives null when there is
       none. */
    var COLOR_LOOSE = custom(function (v) {
        if (isInt(v) && v >= SUBJECT_COLOR.MIN && v <= SUBJECT_COLOR.MAX) return null;
        if (isStr(v) && /^[1-8]$/.test(v)) return null;
        return 'expected a colour index 1 to 8, as a number or as text';
    }, { nullable: true });

    /* Term inside an assessment row: the contract says "terms 1 to 3"
       without fixing the JSON type, so '1' and 1 are both accepted. */
    var ASSESSMENT_TERM = custom(function (v) {
        var s = String(v);
        return ((isStr(v) || isInt(v)) && (s === '1' || s === '2' || s === '3')) ? null : 'expected term 1, 2 or 3';
    });

    /* ── Student (landing) ────────────────────────────────────────── */
    var STUDENT_FULL = obj({
        name: str(),
        class_name: str(),
        student_code: str(),
        status: str(),
        gender: str({ nullable: true, optional: true }),
        date_of_birth: str({ nullable: true, optional: true }),
        birthplace: str({ nullable: true, optional: true }),
        nationality: str({ nullable: true, optional: true })
    });

    /* inactive students: name, class_name, student_code, status only. */
    var STUDENT_INACTIVE = obj({
        name: str(), class_name: str(), student_code: str(), status: str()
    });

    /* ── Summary (term and annual) ────────────────────────────────────
       Numbers come rounded from the backend. rank may be null. The
       contract only promises rank can be null; the other values are
       also allowed to be null so a missing value is preserved. */
    var SUMMARY = obj({
        total_marks: num({ nullable: true }),
        max_marks: num({ nullable: true }),
        average: num({ nullable: true }),
        grade: str({ nullable: true }),
        rank: int({ nullable: true }),
        class_size: int({ nullable: true })
    });

    /* ── Term report ──────────────────────────────────────────────── */
    var TERM_SUBJECT = obj({
        name: str(),
        mark: num({ nullable: true }),         /* null stays null: show an em dash */
        max: num(),
        grade: str({ nullable: true }),
        color: COLOR,
        test_mark: num({ nullable: true, optional: true }),
        exam_mark: num({ nullable: true, optional: true }),
        test_max: num({ nullable: true, optional: true }),
        exam_max: num({ nullable: true, optional: true })
    });

    var TERM_REPORT = obj({
        subjects: arr(TERM_SUBJECT),           /* order is the class's subject order: never re-sort */
        comment: str({ nullable: true, optional: true }),      /* not supplied yet: hide when missing */
        headmaster: str({ nullable: true, optional: true })
    });

    /* ── Annual report: LIVE shape ────────────────────────────────────
       Produced by `elf_sync.py annual`. Annual totals are the SUM of the
       three term totals (the school system's own rule). A term without
       marks has null cells, a term may be missing entirely, and the
       conduct, second sitting and decision fields are not supplied by
       the school system yet (null). Terms are keyed '1', '2', '3'. */
    var ANNUAL_CELL = obj({
        test: num({ nullable: true, optional: true }),
        exam: num({ nullable: true, optional: true }),
        total: num({ nullable: true, optional: true }),
        percentage: num({ nullable: true, optional: true }),
        grade: str({ nullable: true, optional: true })
    }, { nullable: true, optional: true });

    var ANNUAL_SUBJECT = obj({
        name: str(),
        group: str({ nullable: true, optional: true, oneOf: ['core', 'non_core'] }),
        color: COLOR,
        max: obj({
            test: num({ nullable: true, optional: true }),
            exam: num({ nullable: true, optional: true }),
            total: num()
        }),
        terms: obj({
            '1': ANNUAL_CELL,
            '2': ANNUAL_CELL,
            '3': ANNUAL_CELL
        }),
        annual: obj({
            test: num({ nullable: true, optional: true }),
            exam: num({ nullable: true, optional: true }),
            total: num({ nullable: true }),
            max: num({ nullable: true, optional: true }),
            percentage: num({ nullable: true, optional: true }),
            grade: str({ nullable: true, optional: true })
        })
    });

    var ANNUAL_TERM_SUMMARY = obj({
        total: num({ nullable: true }),
        max: num({ nullable: true }),
        percentage: num({ nullable: true }),
        rank: int({ nullable: true }),
        class_size: int({ nullable: true, optional: true })
    }, { nullable: true, optional: true });

    var ANNUAL_TOTALS = obj({
        total: num({ nullable: true }),
        max: num({ nullable: true }),
        percentage: num({ nullable: true }),
        grade: str({ nullable: true, optional: true }),
        rank: int({ nullable: true }),
        class_size: int({ nullable: true, optional: true })
    }, { nullable: true, optional: true });

    var ANNUAL_REPORT = obj({
        subjects: arr(ANNUAL_SUBJECT),
        terms: obj({
            '1': ANNUAL_TERM_SUMMARY,
            '2': ANNUAL_TERM_SUMMARY,
            '3': ANNUAL_TERM_SUMMARY
        }, { optional: true }),
        annual: ANNUAL_TOTALS,
        conduct: any({ nullable: true, optional: true }),
        second_sitting: any({ nullable: true, optional: true }),
        decisions: obj({
            first: any({ nullable: true, optional: true }),
            final: any({ nullable: true, optional: true })
        }, { nullable: true, optional: true }),
        promotion: str({ nullable: true, optional: true, oneOf: [PROMOTION.PROMOTED, PROMOTION.REPEAT] }),
        comment: str({ nullable: true, optional: true }),
        headmaster: str({ nullable: true, optional: true })
    });

    var ANNUAL_REPORT_STATUS = freeze({
        status: 'live',
        liveInBackend: true,
        note: 'Produced by elf_sync.py annual (see ELF_Backend_Contract_v2.md section 4).'
    });

    /* ── Details ──────────────────────────────────────────────────── */
    var ASSESSMENT = obj({
        term: ASSESSMENT_TERM,
        assessment_name: str(),
        assessment_type: str(),
        assessment_date: str({ nullable: true }),
        score: num({ nullable: true }),
        max_marks: num({ nullable: true }),
        rank: int({ nullable: true }),
        class_size: int({ nullable: true }),
        sort_order: num({ nullable: true }),
        /* One subject per assessment, as the contract writes it. */
        subjects: obj({
            id: id(),
            name: str(),
            color: COLOR_LOOSE,
            sort_order: num({ nullable: true, optional: true })
        }, { nullable: true })
    });

    /* ── More information ─────────────────────────────────────────── */
    var ADDRESS = obj({
        address: str({ nullable: true, optional: true }),
        province: str({ nullable: true, optional: true }),
        district: str({ nullable: true, optional: true }),
        sector: str({ nullable: true, optional: true }),
        cell: str({ nullable: true, optional: true }),
        village: str({ nullable: true, optional: true })
    }, { nullable: true });

    var GUARDIAN = obj({
        id: id(),
        type: str({ nullable: true, optional: true }),
        name: str({ nullable: true }),
        is_primary: bool({ optional: true }),
        /* The server masks these. The browser never does. */
        national_id: str({ nullable: true, optional: true }),
        phone: str({ nullable: true, optional: true }),
        email: str({ nullable: true, optional: true })
    });

    /* ── My requests ──────────────────────────────────────────────── */
    var CHANGE_REQUEST = obj({
        id: id(),
        field: str(),
        requested_value: str({ nullable: true }),
        status: str({ oneOf: REQUEST_STATUSES.slice() }),
        review_note: str({ nullable: true }),
        created_at: str(),
        reviewed_at: str({ nullable: true })
    });


    /* ═══════════════════════════════════════════════════════════════
       7. RESPONSE SPECS (state → shape), per action
       ═══════════════════════════════════════════════════════════════ */

    var STATE_OK = str({ oneOf: [STATES.OK] });

    var OK_SPECS = {
        landing: obj({
            state: STATE_OK,
            pin_enabled: bool(),
            records_available: bool(),
            student: STUDENT_FULL
        }),
        verify_pin: obj({
            state: STATE_OK,
            session: str({ nonEmpty: true }),
            expires_minutes: int({ min: 1 })
        }),
        years: obj({
            state: STATE_OK,
            years: arr(obj({
                academic_year: str({ nonEmpty: true }),
                terms: arr(obj({
                    term: str({ oneOf: TERMS.slice() }),
                    available: bool()
                }))
            }))
        }),
        /* The `report` property is checked separately: its shape depends
           on the term (see validateResponse). */
        report: obj({
            state: STATE_OK,
            academic_year: str({ nonEmpty: true }),
            term: str({ oneOf: TERMS.slice() }),
            class_name: str(),
            student: obj({ name: str(), student_code: str() }),
            report: obj({}),
            summary: SUMMARY,
            published_at: str({ nullable: true }),
            verification_code: str({ nullable: true })
        }),
        details: obj({
            state: STATE_OK,
            academic_year: str({ nonEmpty: true }),
            assessments: arr(ASSESSMENT)
        }),
        more_info: obj({
            state: STATE_OK,
            masked: bool(),
            address: ADDRESS,
            /* Type not fixed by the contract: passed through untouched. */
            medical_insurance: any({ nullable: true, optional: true }),
            guardians: arr(GUARDIAN)
        }),
        request_change: obj({ state: STATE_OK }),
        my_requests: obj({
            state: STATE_OK,
            requests: arr(CHANGE_REQUEST)
        })
    };

    /* Non-ok states that carry data. */
    var PAUSED_SPEC = obj({
        /* May be absent or {}. Problems here only warn: the screen can
           still be shown without a message. */
        message: obj({
            en: str({ optional: true, nullable: true }),
            fr: str({ optional: true, nullable: true }),
            rw: str({ optional: true, nullable: true })
        }, { optional: true, nullable: true, warn: true })
    });

    var PIN_WRONG_SPEC = obj({
        attempts_left: int({ min: 0, warn: true })
    });


    /* ═══════════════════════════════════════════════════════════════
       8. VALIDATION ENGINE (internal)
       ═══════════════════════════════════════════════════════════════ */

    var MAX_PROBLEMS = 50;

    function problem(path, code, message) { return { path: path, code: code, message: message }; }

    function join(path, key) { return path ? path + '.' + key : key; }

    /* Pure: reports problems, never changes the value. The messages
       never contain the value itself. */
    function check(value, s, path, errs, warns, inheritedWarn) {
        var asWarning = inheritedWarn || s.warn === true;
        var bucket = asWarning ? warns : errs;
        function add(code, message) {
            if (bucket.length < MAX_PROBLEMS) bucket.push(problem(path || '(root)', code, message));
        }
        var i, k;

        if (value === undefined) {
            if (!s.optional) add('missing', 'required property is missing');
            return;
        }
        if (value === null) {
            if (!s.nullable) add('null', 'value must not be null');
            return;
        }

        switch (s.t) {
            case 'string':
                if (!isStr(value)) { add('type', 'expected a string'); return; }
                if (s.nonEmpty && value.length === 0) add('empty', 'string must not be empty');
                if (s.oneOf && !has(s.oneOf, value)) add('enum', 'value is not one of the allowed values');
                return;
            case 'number':
                if (!isNum(value)) { add('type', 'expected a number'); return; }
                if (s.min !== undefined && value < s.min) add('range', 'number is below the allowed minimum');
                if (s.max !== undefined && value > s.max) add('range', 'number is above the allowed maximum');
                return;
            case 'int':
                if (!isInt(value)) { add('type', 'expected an integer'); return; }
                if (s.min !== undefined && value < s.min) add('range', 'number is below the allowed minimum');
                if (s.max !== undefined && value > s.max) add('range', 'number is above the allowed maximum');
                return;
            case 'bool':
                if (typeof value !== 'boolean') add('type', 'expected true or false');
                return;
            case 'id':
                if (!(isNonEmptyStr(value) || isNum(value))) add('type', 'expected an id (string or number)');
                return;
            case 'any':
                return;
            case 'custom':
                var msg = s.fn(value);
                if (msg) add('invalid', msg);
                return;
            case 'object':
                if (!isObj(value)) { add('type', 'expected an object'); return; }
                for (k in s.props) {
                    if (s.props.hasOwnProperty(k)) {
                        check(value[k], s.props[k], join(path, k), errs, warns, asWarning);
                    }
                }
                return;
            case 'array':
                if (!Array.isArray(value)) { add('type', 'expected an array'); return; }
                for (i = 0; i < value.length; i++) {
                    check(value[i], s.items, (path || '') + '[' + i + ']', errs, warns, asWarning);
                    if (errs.length >= MAX_PROBLEMS) return;
                }
                return;
        }
    }


    /* ═══════════════════════════════════════════════════════════════
       9. PUBLIC HELPERS
       ═══════════════════════════════════════════════════════════════ */

    function isKnownAction(a) { return isStr(a) && has(ACTION_LIST, a); }
    function isKnownState(s) { return isStr(s) && has(STATE_LIST, s); }
    function isTerm(t) { return isStr(t) && has(TERMS, t); }
    function isRequestField(f) { return isStr(f) && has(REQUEST_FIELDS, f); }
    function isGuardianField(f) { return isStr(f) && has(GUARDIAN_FIELDS, f); }
    function isRequestStatus(s) { return isStr(s) && has(REQUEST_STATUSES, s); }
    function isSubjectColor(n) { return isInt(n) && n >= SUBJECT_COLOR.MIN && n <= SUBJECT_COLOR.MAX; }

    /* 3 or "3" → '--subj-3', or null when the index is not 1 to 8 (or is null). The page
       decides how to use the token; nothing is invented for bad input. */
    function subjectColorToken(n) {
        if (isStr(n) && /^[1-8]$/.test(n)) n = parseInt(n, 10);
        return isSubjectColor(n) ? '--subj-' + n : null;
    }

    function isRetryable(state) { return has(RETRYABLE_STATES, state); }
    function isInlineState(state) { return has(INLINE_STATES, state); }

    /* The screen the contract assigns to a state, or null for states
       answered inside the calling page (pin_wrong, pin_locked, no_pin,
       too_many_requests) and for unknown values. */
    function screenForState(state) {
        return SCREEN_BY_STATE.hasOwnProperty(state) ? SCREEN_BY_STATE[state] : null;
    }

    /* Builds the plain { state } object providers return for states the
       frontend itself produces (network_error) or derives from HTTP. */
    function makeState(state) {
        if (!isKnownState(state)) throw new Error('contract: unknown state');
        return { state: state };
    }

    /* The message for a paused school, in one language, or null.
       No other language is substituted: the contract only says to show
       message[lang] when present. */
    function pausedMessage(response, lang) {
        var m = response && response.message;
        if (!isObj(m) || !has(LANGS, lang)) return null;
        return isNonEmptyStr(m[lang]) ? m[lang] : null;
    }

    /* A copy that is safe to log: token, session and PIN are replaced. */
    function redactRequest(body) {
        var out = {};
        if (!isObj(body)) return out;
        Object.keys(body).forEach(function (k) {
            out[k] = has(SESSION.REDACTED_FIELDS, k) ? '[redacted]' : body[k];
        });
        return out;
    }

    /* Decides what an HTTP reply is. The result is one of:
         { kind: 'response' }                              parse and validate the body
         { kind: 'state', state }                          rate_limited or server_error
         { kind: 'developer_error', code }                 HTTP 400 (code may be null if unrecognised)
         { kind: 'unexpected_http', status }               anything else: never a success */
    function classifyHttp(status, body) {
        var err = (isObj(body) && isStr(body.error)) ? body.error : null;
        if (!isInt(status)) return { kind: FRONTEND_ERRORS.UNEXPECTED_HTTP, status: null };
        if (status === HTTP.TOO_MANY_REQUESTS) return { kind: 'state', state: STATES.RATE_LIMITED };
        if (status >= 500 && status <= 599) return { kind: 'state', state: STATES.SERVER_ERROR };
        if (err === STATES.SERVER_ERROR) return { kind: 'state', state: STATES.SERVER_ERROR };
        if (status === HTTP.BAD_REQUEST) {
            var known = false;
            Object.keys(DEV_ERRORS).forEach(function (k) { if (DEV_ERRORS[k] === err) known = true; });
            return { kind: 'developer_error', code: known ? err : null };
        }
        if (status >= 200 && status <= 299) return { kind: 'response' };
        return { kind: FRONTEND_ERRORS.UNEXPECTED_HTTP, status: status };
    }


    /* ═══════════════════════════════════════════════════════════════
       10. REQUEST VALIDATION
       validateRequest(body) → { valid, errors }
       Run it before sending. It checks the shape the backend expects.
       It does not judge whether a token or PIN is correct: only the
       backend can.
       ═══════════════════════════════════════════════════════════════ */

    function validateRequest(body) {
        var errors = [];
        function add(path, code, message) {
            if (errors.length < MAX_PROBLEMS) errors.push(problem(path, code, message));
        }
        if (!isObj(body)) {
            add('(root)', 'type', 'request must be an object');
            return { valid: false, errors: errors };
        }
        if (!isKnownAction(body.action)) {
            add('action', 'unknown_action', 'action is missing or not a known action');
            return { valid: false, errors: errors };
        }

        var rules = REQUEST_FIELDS_BY_ACTION[body.action];
        var allowed = ENVELOPE.required.concat(ENVELOPE.optional, rules.required, rules.optional);

        Object.keys(body).forEach(function (k) {
            if (!has(allowed, k)) add(k, 'unexpected_field', 'field is not part of this action');
        });

        if (!isNonEmptyStr(body.token)) add('token', 'invalid', 'token must be a non-empty string');
        if (body.hasOwnProperty('session') && !isNonEmptyStr(body.session)) {
            add('session', 'invalid', 'session must be a non-empty string; omit it when there is none');
        }

        rules.required.forEach(function (k) {
            if (body[k] === undefined || body[k] === null) add(k, 'missing', 'required field is missing');
        });

        if (body.pin !== undefined && !isNonEmptyStr(body.pin)) add('pin', 'invalid', 'pin must be a non-empty string');
        if (body.academic_year !== undefined && !isNonEmptyStr(body.academic_year)) {
            add('academic_year', 'invalid', 'academic_year must be a non-empty string');
        }
        if (body.term !== undefined && !isTerm(body.term)) {
            add('term', 'invalid', 'term must be the string 1, 2, 3 or annual');
        }
        if (body.field !== undefined && !isRequestField(body.field)) {
            add('field', 'invalid', 'field is not a supported change-request field');
        }
        if (body.requested_value !== undefined && !isNonEmptyStr(body.requested_value)) {
            add('requested_value', 'invalid', 'requested_value must be a non-empty string');
        }
        if (body.note !== undefined && !isStr(body.note)) {
            add('note', 'invalid', 'note must be a string; omit it when there is none');
        }
        if (body.guardian_id !== undefined && !(isNonEmptyStr(body.guardian_id) || isNum(body.guardian_id))) {
            add('guardian_id', 'invalid', 'guardian_id must be a string or number');
        }
        if (body.action === ACTIONS.REQUEST_CHANGE && isGuardianField(body.field) &&
            (body.guardian_id === undefined || body.guardian_id === null)) {
            add('guardian_id', 'missing', 'guardian_id is required for guardian fields');
        }

        return { valid: errors.length === 0, errors: errors };
    }


    /* ═══════════════════════════════════════════════════════════════
       11. RESPONSE VALIDATION
       validateResponse(action, response, request?) →
         { valid, state, errors, warnings }

       - errors:   the reply does not match the contract. Do not show
                   it as a success. Treat as invalid_response.
       - warnings: the reply is usable but unusual (for example a state
                   the contract does not list for that action, or the
                   annual report, whose shape is only proposed).
       - Pass the request as the third argument to confirm that a
         report or details reply is for the year and term that was
         asked for.
       ═══════════════════════════════════════════════════════════════ */

    function validateResponse(action, response, request) {
        var errors = [];
        var warnings = [];
        var state = null;

        function fail(path, code, message) { errors.push(problem(path, code, message)); }
        function finish() { return { valid: errors.length === 0, state: state, errors: errors, warnings: warnings }; }

        if (!isKnownAction(action)) { fail('(action)', 'unknown_action', 'action is not a known action'); return finish(); }
        if (!isObj(response)) { fail('(root)', 'type', 'response must be an object'); return finish(); }
        if (!isStr(response.state)) { fail('state', 'missing', 'state is missing or not a string'); return finish(); }
        if (!isKnownState(response.state)) { fail('state', 'unknown_state', 'state is not a known state code'); return finish(); }

        state = response.state;

        if (!has(STATES_BY_ACTION[action], state)) {
            warnings.push(problem('state', 'undocumented_state', 'this state is not listed for this action in the contract'));
        }

        /* Shape of the state's data */
        if (state === STATES.OK) {
            check(response, OK_SPECS[action], '', errors, warnings, false);
        } else if (state === STATES.PAUSED) {
            check(response, PAUSED_SPEC, '', errors, warnings, false);
        } else if (state === STATES.PIN_WRONG) {
            check(response, PIN_WRONG_SPEC, '', errors, warnings, false);
        } else if (state === STATES.INACTIVE && action === ACTIONS.LANDING) {
            check(response.student, STUDENT_INACTIVE, 'student', errors, warnings, false);
        } else if (state === STATES.PIN_REQUIRED && response.student !== undefined) {
            warnings.push(problem('student', 'unexpected_data',
                'pin_required must carry no student details: ignore them, show nothing'));
        }

        /* Report: the shape of `report` depends on the term */
        if (action === ACTIONS.REPORT && state === STATES.OK && isObj(response.report)) {
            if (response.term === 'annual') {
                check(response.report, ANNUAL_REPORT, 'report', errors, warnings, false);
            } else if (isTerm(response.term)) {
                check(response.report, TERM_REPORT, 'report', errors, warnings, false);
            }
        }

        /* The reply must be for what was asked */
        if (isObj(request) && state === STATES.OK &&
            (action === ACTIONS.REPORT || action === ACTIONS.DETAILS)) {
            if (request.academic_year !== undefined && response.academic_year !== request.academic_year) {
                fail('academic_year', 'echo_mismatch', 'reply is for a different academic year than requested');
            }
            if (action === ACTIONS.REPORT && request.term !== undefined && response.term !== request.term) {
                fail('term', 'echo_mismatch', 'reply is for a different term than requested');
            }
        }

        return finish();
    }


    /* ═══════════════════════════════════════════════════════════════
       12. PUBLIC API
       ═══════════════════════════════════════════════════════════════ */

    var api = freeze({
        INFO: INFO,

        /* definitions */
        ACTIONS: ACTIONS,
        ACTION_LIST: ACTION_LIST,
        ENVELOPE: ENVELOPE,
        REQUEST_FIELDS_BY_ACTION: REQUEST_FIELDS_BY_ACTION,
        TERMS: TERMS,
        REQUEST_FIELDS: REQUEST_FIELDS,
        GUARDIAN_FIELDS: GUARDIAN_FIELDS,
        REQUEST_STATUSES: REQUEST_STATUSES,
        LANGS: LANGS,
        SUBJECT_COLOR: SUBJECT_COLOR,
        PROMOTION: PROMOTION,
        ANNUAL_REPORT_STATUS: ANNUAL_REPORT_STATUS,

        /* states, screens, errors */
        STATES: STATES,
        STATE_LIST: STATE_LIST,
        FRONTEND_STATES: FRONTEND_STATES,
        STATES_BY_ACTION: STATES_BY_ACTION,
        INLINE_STATES: INLINE_STATES,
        RETRYABLE_STATES: RETRYABLE_STATES,
        SCREENS: SCREENS,
        SCREEN_BY_STATE: SCREEN_BY_STATE,
        HTTP: HTTP,
        DEV_ERRORS: DEV_ERRORS,
        FRONTEND_ERRORS: FRONTEND_ERRORS,
        SESSION: SESSION
    });

    /* Functions are attached after freezing the data above. */
    var exported = {};
    Object.keys(api).forEach(function (k) { exported[k] = api[k]; });
    exported.isKnownAction = isKnownAction;
    exported.isKnownState = isKnownState;
    exported.isTerm = isTerm;
    exported.isRequestField = isRequestField;
    exported.isGuardianField = isGuardianField;
    exported.isRequestStatus = isRequestStatus;
    exported.isSubjectColor = isSubjectColor;
    exported.subjectColorToken = subjectColorToken;
    exported.isRetryable = isRetryable;
    exported.isInlineState = isInlineState;
    exported.screenForState = screenForState;
    exported.makeState = makeState;
    exported.pausedMessage = pausedMessage;
    exported.redactRequest = redactRequest;
    exported.classifyHttp = classifyHttp;
    exported.validateRequest = validateRequest;
    exported.validateResponse = validateResponse;
    Object.freeze(exported);

    if (typeof module !== 'undefined' && module.exports) {
        module.exports = exported;
    } else {
        root.ElfContract = exported;
    }
})(typeof window !== 'undefined' ? window : this);
