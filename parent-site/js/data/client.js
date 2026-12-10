/* ═══════════════════════════════════════════════════════════════════
   ELF Parent Portal — parent/js/data/client.js
   Parent API communication layer.

   WHAT IT DOES
   Sends one POST to the parent API per call, adds the QR token and
   the current session, and turns every outcome into ONE of two kinds
   of result. It never rejects its promise.

     { state: '…', …backend fields }   an application state
                                       (ok, paused, locked, pin_wrong…),
                                       exactly as the backend sent it,
                                       or one the frontend makes from
                                       HTTP: rate_limited, server_error,
                                       network_error.

     { error: '…', … }                 a failure that is NOT a visitor
                                       state: a bug, a bad setup, or a
                                       reply that cannot be trusted.
                                       Pages show a technical-error
                                       screen, never a student screen.

   FAILURE CODES (result.error)
     bad_request | unknown_action | invalid_request   backend HTTP 400
                                                      (source: 'server')
     invalid_request | unknown_action                 caught before
                                                      sending
                                                      (source: 'client')
     invalid_response   reply unreadable or not matching the contract
                        (details lists paths and codes, never values)
     unexpected_http    any other HTTP status (status is included)
     missing_token      no QR token is available
     client_not_configured   endpoint, session module or contract
                        missing (missing lists what)

   WHAT IT DOES NOT DO
   Page rendering, translations, notifications, session storage,
   PIN rules, lock-outs, masking, fake data or any fallback to it.
   It never logs, never caches records, never stores a PIN.

   DEPENDENCIES (loaded before this file)
   contract.js  → window.ElfContract
   config.js    → window.ELF_CONFIG   needs: PARENT_API_URL (https)
                                      optional: REQUEST_TIMEOUT_MS
   session.js   → window.ElfSession   needs:
                    getToken()                  string | null
                    getSession()                string | null (not expired)
                    setSession(session, expiresMinutes)
                    clearSession()
   These names are the only assumption in this file. They live in
   BINDINGS below, so matching a different name is a one-line change.
   Everything can also be passed in with ElfClient.configure().

   LOADING
   Classic script, ES5 syntax, window.ElfClient. Also exports itself
   with module.exports for Node tests.
   ═══════════════════════════════════════════════════════════════════ */
(function (root) {
    'use strict';

    /* ── Where the dependencies are looked up ─────────────────────── */
    var BINDINGS = {
        configGlobal: 'ELF_CONFIG',
        endpointKey: 'PARENT_API_URL',
        timeoutKey: 'REQUEST_TIMEOUT_MS',
        sessionGlobal: 'ElfSession',
        contractGlobal: 'ElfContract'
    };

    /* ── Behaviour limits ─────────────────────────────────────────── */
    var DEFAULT_TIMEOUT_MS = 20000;   /* slow 2G/3G: generous, but never endless */
    var MIN_TIMEOUT_MS = 1000;
    var MAX_TIMEOUT_MS = 60000;
    var DEFAULT_RETRIES = 2;          /* extra attempts, so at most 3 in total */
    var MAX_RETRIES = 3;
    var BACKOFF_MS = [600, 1500, 3000];

    /* Only these actions only READ, so repeating them is safe.
       verify_pin (counts attempts) and request_change (creates a
       request) are NEVER repeated automatically. */
    var READ_ACTIONS = ['landing', 'years', 'report', 'details', 'more_info', 'my_requests'];

    var RESERVED_KEYS = ['action', 'token', 'session'];

    var ERRORS = Object.freeze({
        BAD_REQUEST: 'bad_request',
        UNKNOWN_ACTION: 'unknown_action',
        INVALID_REQUEST: 'invalid_request',
        INVALID_RESPONSE: 'invalid_response',
        UNEXPECTED_HTTP: 'unexpected_http',
        MISSING_TOKEN: 'missing_token',
        NOT_CONFIGURED: 'client_not_configured'
    });

    /* ── Injected overrides (tests, or a page that wires things itself) ── */
    var injected = {
        endpoint: null,
        timeoutMs: null,
        retries: null,
        session: null,
        contract: null,
        fetchImpl: null
    };

    function configure(opts) {
        opts = opts || {};
        Object.keys(injected).forEach(function (k) {
            if (opts.hasOwnProperty(k)) injected[k] = opts[k];
        });
    }

    /* ── Small helpers ────────────────────────────────────────────── */
    function isObj(v) { return v !== null && typeof v === 'object' && !Array.isArray(v); }
    function isNonEmptyStr(v) { return typeof v === 'string' && v.length > 0; }
    function has(list, v) { return list.indexOf(v) !== -1; }

    function failure(code, extra) {
        var r = { error: code };
        if (extra) Object.keys(extra).forEach(function (k) { r[k] = extra[k]; });
        return r;
    }

    function sleep(ms) {
        return new Promise(function (resolve) { setTimeout(resolve, ms); });
    }

    /* ── Dependency resolution (at call time, so load order is free) ── */
    function getContract() {
        if (injected.contract) return injected.contract;
        if (root[BINDINGS.contractGlobal]) return root[BINDINGS.contractGlobal];
        if (typeof require === 'function') {
            try { return require('./contract.js'); } catch (e) { /* not available */ }
        }
        return null;
    }

    function getSessionApi() {
        return injected.session || root[BINDINGS.sessionGlobal] || null;
    }

    function getEndpoint() {
        var cfg = root[BINDINGS.configGlobal];
        var url = injected.endpoint || (cfg && cfg[BINDINGS.endpointKey]) || null;
        return isAllowedEndpoint(url) ? url : null;
    }

    /* https only. Plain http is accepted for local development hosts. */
    function isAllowedEndpoint(url) {
        if (!isNonEmptyStr(url)) return false;
        return /^https:\/\/[^\s\/]+/i.test(url) ||
            /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?(\/|$)/i.test(url);
    }

    function getTimeout() {
        var cfg = root[BINDINGS.configGlobal];
        var v = injected.timeoutMs !== null ? injected.timeoutMs : (cfg && cfg[BINDINGS.timeoutKey]);
        if (typeof v !== 'number' || !isFinite(v)) return DEFAULT_TIMEOUT_MS;
        return Math.min(MAX_TIMEOUT_MS, Math.max(MIN_TIMEOUT_MS, v));
    }

    function getRetries(action) {
        if (!has(READ_ACTIONS, action)) return 0;
        var v = injected.retries !== null ? injected.retries : DEFAULT_RETRIES;
        if (typeof v !== 'number' || !isFinite(v)) return DEFAULT_RETRIES;
        return Math.min(MAX_RETRIES, Math.max(0, Math.floor(v)));
    }

    function getFetch() {
        if (injected.fetchImpl) return injected.fetchImpl;
        if (typeof fetch === 'function') return function () { return fetch.apply(root, arguments); };
        return null;
    }

    /* ── One HTTP exchange, with a single deadline for headers AND body.
       Resolves { status, text } or rejects { transport: true }. ── */
    function exchange(fetchFn, url, init, timeoutMs) {
        return new Promise(function (resolve, reject) {
            var finished = false;
            var controller = (typeof AbortController === 'function') ? new AbortController() : null;
            if (controller) init.signal = controller.signal;

            function done(fn, value) {
                if (finished) return;
                finished = true;
                clearTimeout(timer);
                fn(value);
            }
            var timer = setTimeout(function () {
                if (controller) { try { controller.abort(); } catch (e) { /* ignore */ } }
                done(reject, { transport: true, timeout: true });
            }, timeoutMs);

            var p;
            try { p = fetchFn(url, init); } catch (e) { done(reject, { transport: true }); return; }

            p.then(function (res) {
                return res.text().then(function (text) {
                    done(resolve, { status: res.status, text: text });
                });
            }).then(null, function () {
                done(reject, { transport: true });
            });
        });
    }

    function parseJson(text) {
        try { return { ok: true, value: JSON.parse(text) }; } catch (e) { return { ok: false }; }
    }

    /* ── Turn one HTTP exchange into a result ─────────────────────── */
    function interpret(C, action, requestFields, ex) {
        var parsed = parseJson(ex.text);
        var body = parsed.ok ? parsed.value : null;
        var c = C.classifyHttp(ex.status, body);
        if (ex.status < 200 || ex.status >= 300) { try { window.__elfDiag = action + ': server replied HTTP ' + ex.status; } catch (e) { } }

        if (c.kind === 'state') return C.makeState(c.state);

        if (c.kind === 'developer_error') {
            /* HTTP 400: a frontend bug. If the body names none of the three
               known codes, it is just an unexpected reply. */
            if (c.code === null) return failure(ERRORS.UNEXPECTED_HTTP, { status: ex.status, source: 'server' });
            return failure(c.code, { status: ex.status, source: 'server' });
        }

        if (c.kind !== 'response') {
            return failure(ERRORS.UNEXPECTED_HTTP, { status: c.status === undefined ? null : c.status, source: 'server' });
        }

        /* 2xx: the body must be JSON and must match the contract. */
        if (!parsed.ok) {
            return failure(ERRORS.INVALID_RESPONSE, {
                details: [{ path: '(body)', code: 'unreadable', message: 'response body is not valid JSON' }]
            });
        }
        var v = C.validateResponse(action, body, requestFields);
        if (!v.valid) { try { window.__elfDiag = action + ': reply did not match the contract' + (v.errors && v.errors[0] ? ' (' + v.errors[0].path + ': ' + v.errors[0].message + ')' : ''); } catch (e) { } return failure(ERRORS.INVALID_RESPONSE, { details: v.errors }); }
        return body;   /* untouched: extra backend properties are kept */
    }

    /* ── The one public workhorse ─────────────────────────────────────
       call(action, fields) → Promise<result>. Never rejects. */
    function call(action, fields) {
        var C = getContract();
        if (!C) return Promise.resolve(failure(ERRORS.NOT_CONFIGURED, { missing: ['contract'] }));

        if (!C.isKnownAction(action)) {
            return Promise.resolve(failure(ERRORS.UNKNOWN_ACTION, { source: 'client' }));
        }

        var endpoint = getEndpoint();
        var fetchFn = getFetch();
        var S = getSessionApi();
        var missing = [];
        if (!endpoint) missing.push('endpoint');
        if (!fetchFn) missing.push('fetch');
        if (!S || typeof S.getToken !== 'function' || typeof S.getSession !== 'function') missing.push('session');
        if (action === C.ACTIONS.VERIFY_PIN && (!S || typeof S.setSession !== 'function')) missing.push('session.setSession');
        if (missing.length) return Promise.resolve(failure(ERRORS.NOT_CONFIGURED, { missing: missing }));

        var token = S.getToken();
        if (!isNonEmptyStr(token)) return Promise.resolve(failure(ERRORS.MISSING_TOKEN));

        /* Fields: skip undefined; skip null for optional fields; refuse
           to let a field overwrite action, token or session. */
        var rules = C.REQUEST_FIELDS_BY_ACTION[action];
        var clean = {};
        var f = isObj(fields) ? fields : {};
        var k, reserved = false;
        for (k in f) {
            if (!f.hasOwnProperty(k)) continue;
            if (has(RESERVED_KEYS, k)) { reserved = true; continue; }
            if (f[k] === undefined) continue;
            if (f[k] === null && has(rules.optional, k)) continue;
            clean[k] = f[k];
        }
        if (reserved) {
            return Promise.resolve(failure(ERRORS.INVALID_REQUEST, {
                source: 'client',
                details: [{ path: '(fields)', code: 'reserved_field', message: 'fields may not set action, token or session' }]
            }));
        }

        var session = S.getSession();
        var body = {};
        for (k in clean) if (clean.hasOwnProperty(k)) body[k] = clean[k];
        body.action = action;
        body.token = token;
        if (isNonEmptyStr(session)) body.session = session;

        var check = C.validateRequest(body);
        if (!check.valid) {
            return Promise.resolve(failure(ERRORS.INVALID_REQUEST, { source: 'client', details: check.errors }));
        }

        var sentSession = isNonEmptyStr(session);
        var payload = JSON.stringify(body);
        var timeoutMs = getTimeout();
        var maxAttempts = 1 + getRetries(action);

        function init() {
            /* Headers are exactly what the backend contract names: no key,
               no login header. Nothing is sent as a URL parameter. */
            return {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: payload,
                mode: 'cors',
                credentials: 'omit',
                cache: 'no-store',
                referrerPolicy: 'no-referrer'
            };
        }

        function once() {
            return exchange(fetchFn, endpoint, init(), timeoutMs).then(
                function (ex) { return interpret(C, action, clean, ex); },
                function (err) {
                    try { window.__elfDiag = action + ': ' + (err && err.timeout ? 'no reply from the server in time' : 'request failed or was blocked (server crashed, CORS or no internet)'); } catch (e) { }
                    return C.makeState(C.STATES.NETWORK_ERROR);
                }
            );
        }

        function retryable(result) {
            return isObj(result) && (result.state === C.STATES.NETWORK_ERROR || result.state === C.STATES.SERVER_ERROR);
        }

        function run(attempt) {
            return once().then(function (result) {
                if (retryable(result) && attempt < maxAttempts) {
                    return sleep(BACKOFF_MS[Math.min(attempt - 1, BACKOFF_MS.length - 1)]).then(function () {
                        return run(attempt + 1);
                    });
                }
                return result;
            });
        }

        return run(1).then(function (result) {
            return afterResult(C, S, action, sentSession, result);
        });
    }

    /* ── Session side effects (the session module owns storage) ──────── */
    function afterResult(C, S, action, sentSession, result) {
        if (!isObj(result)) return result;

        /* PIN accepted: hand the session to the session module and do not
           pass it on to the page. */
        if (action === C.ACTIONS.VERIFY_PIN && result.state === C.STATES.OK) {
            S.setSession(result.session, result.expires_minutes);
            var safe = {};
            Object.keys(result).forEach(function (k) { if (k !== 'session') safe[k] = result[k]; });
            return safe;
        }

        /* The backend no longer accepts the session we sent (expired or
           withdrawn): tell the session module to forget it. */
        if (result.state === C.STATES.PIN_REQUIRED && sentSession && typeof S.clearSession === 'function') {
            S.clearSession();
        }
        return result;
    }

    /* ── One method per backend action ────────────────────────────────── */
    function landing() { return call('landing', {}); }
    function verifyPin(pin) { return call('verify_pin', { pin: pin }); }
    function years() { return call('years', {}); }
    function report(academicYear, term) { return call('report', { academic_year: academicYear, term: term }); }
    function details(academicYear, term) { return call('details', { academic_year: academicYear, term: term }); }
    function moreInfo() { return call('more_info', {}); }
    /* fields: { field, requested_value, note?, guardian_id? } (contract names) */
    function requestChange(fields) {
        var f = isObj(fields) ? fields : {};
        return call('request_change', {
            field: f.field,
            requested_value: f.requested_value,
            note: f.note,
            guardian_id: f.guardian_id
        });
    }
    function myRequests() { return call('my_requests', {}); }

    /* True for { error: … } results (bugs and untrusted replies). */
    function isFailure(result) { return isObj(result) && typeof result.error === 'string'; }

    var api = Object.freeze({
        call: call,
        landing: landing,
        verifyPin: verifyPin,
        years: years,
        report: report,
        details: details,
        moreInfo: moreInfo,
        requestChange: requestChange,
        myRequests: myRequests,
        isFailure: isFailure,
        configure: configure,
        ERRORS: ERRORS,
        READ_ACTIONS: Object.freeze(READ_ACTIONS.slice()),
        LIMITS: Object.freeze({
            DEFAULT_TIMEOUT_MS: DEFAULT_TIMEOUT_MS,
            DEFAULT_RETRIES: DEFAULT_RETRIES,
            MAX_RETRIES: MAX_RETRIES
        })
    });

    if (typeof module !== 'undefined' && module.exports) {
        module.exports = api;
    } else {
        root.ElfClient = api;
    }
})(typeof window !== 'undefined' ? window : this);
