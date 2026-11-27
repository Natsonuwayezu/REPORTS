/* ═══════════════════════════════════════════════════════════════════
   ELF Parent Portal — parent/js/session.js
   Browser-side lifecycle of the QR token and the PIN session.

   THE BACKEND DECIDES, THIS FILE REMEMBERS
   The backend decides whether a token or a session is valid. This file
   only keeps them for the current tab, forgets them when it should, and
   hands them to client.js. The expiry check here is a convenience: a
   session may be withdrawn by the backend earlier (pause, lock), and
   the backend's answer always wins.

   WHAT IT OWNS
   Reading ?t= from the address, removing it from the visible URL,
   keeping the token, keeping the session and its expiry, forgetting
   either one.

   WHAT IT NEVER DOES
   Make requests, check PINs, count attempts, apply lock-outs, draw
   screens, translate, store student data, store the PIN, or use
   localStorage, cookies, IndexedDB or any storage that outlives the tab.
   It never logs. No function throws; none returns, or puts into an
   error, a token or session value.

   STORAGE (sessionStorage only, scoped to this tab)
     elf.parent.token    the QR token, as received. Stored once.
     elf.parent.session  JSON { v, s, i, e, k }
                           v  record version (1)
                           s  the backend session string
                           i  time it was stored (ms)
                           e  expiry (ms) = i + expires_minutes × 60 000
                           k  non-secret fingerprint of the token it
                              belongs to (the token itself is not
                              copied)
   If sessionStorage is unavailable (some private modes, blocked by
   policy) the values are held in memory for this page only. That is
   reported by getStatus().persistent === false: the visitor would need
   to open the link again on every page, so the app should say so.

   INTERFACE USED BY client.js (window.ElfSession)
     getToken()  getSession()  setSession(session, expiresMinutes)
     clearSession()
   Everything else below is for pages and the shell.

   LOADING
   Classic script, ES5. Exposes window.ElfSession. In a browser it runs
   init() as soon as it loads, so the token leaves the address bar
   before any other script can read or copy it. Also exports itself with
   module.exports for Node tests.
   ═══════════════════════════════════════════════════════════════════ */
(function (root) {
    'use strict';

    /* ── Constants ────────────────────────────────────────────────── */
    var KEYS = Object.freeze({
        TOKEN: 'elf.parent.token',
        SESSION: 'elf.parent.session'
    });
    var PROBE_KEY = 'elf.parent.probe';
    var RECORD_VERSION = 1;
    var TOKEN_PARAM = 't';
    var MS_PER_MINUTE = 60000;

    /* How the token was found by init(). */
    var STATUS = Object.freeze({
        FROM_URL: 'from_url',          /* ?t= was present and valid */
        FROM_STORAGE: 'from_storage',  /* no ?t=, token kept from earlier in this tab */
        MISSING: 'missing',            /* no token anywhere */
        INVALID: 'invalid_token'       /* ?t= was present but unusable; everything cleared */
    });

    /* Error codes returned in { ok: false, error } objects. */
    var ERRORS = Object.freeze({
        MISSING_TOKEN: 'missing_token',
        INVALID_TOKEN: 'invalid_token',
        INVALID_SESSION: 'invalid_session',
        INVALID_EXPIRY: 'invalid_expiry',
        STORAGE_UNAVAILABLE: 'storage_unavailable',
        HISTORY_FAILED: 'history_update_failed'
    });

    /* ── Environment (replaceable for tests) ──────────────────────── */
    var env = { location: null, history: null, sessionStorage: undefined, now: null };

    function getLocation() { return env.location || (typeof root.location !== 'undefined' ? root.location : null); }
    function getHistory() { return env.history || (typeof root.history !== 'undefined' ? root.history : null); }
    function now() { return env.now ? env.now() : Date.now(); }

    var mem = {};                 /* in-memory fallback, this page only */
    var storageState = null;      /* { persistent, store } once probed */
    var initResult = null;        /* result of the first init() */
    var initialised = false;

    /* Test hook: swap location, history, sessionStorage or the clock,
       and reset every internal cache. Not for pages. */
    function configure(overrides) {
        overrides = overrides || {};
        env.location = overrides.location || null;
        env.history = overrides.history || null;
        env.sessionStorage = overrides.hasOwnProperty('sessionStorage') ? overrides.sessionStorage : undefined;
        env.now = overrides.now || null;
        mem = {};
        storageState = null;
        initResult = null;
        initialised = false;
    }

    /* ── Storage layer: sessionStorage, or memory when unusable ───── */
    function rawSessionStorage() {
        try {
            return env.sessionStorage !== undefined ? env.sessionStorage : root.sessionStorage;
        } catch (e) {
            return null;      /* access itself can throw (blocked storage) */
        }
    }

    function probe() {
        if (storageState !== null) return storageState;
        var s = rawSessionStorage();
        var ok = false;
        if (s) {
            try {
                s.setItem(PROBE_KEY, '1');
                ok = s.getItem(PROBE_KEY) === '1';
                s.removeItem(PROBE_KEY);
            } catch (e) {
                ok = false;
            }
        }
        storageState = { persistent: ok, store: ok ? s : null };
        return storageState;
    }

    function sGet(key) {
        var st = probe();
        if (st.persistent) {
            try { return st.store.getItem(key); } catch (e) { return null; }
        }
        return mem.hasOwnProperty(key) ? mem[key] : null;
    }

    /* Returns false only when real storage refuses the write and the
       value could not be kept anywhere. A refused write degrades to
       memory so the page keeps working, and getStatus() says so. */
    function sSet(key, value) {
        var st = probe();
        if (st.persistent) {
            try { st.store.setItem(key, value); return true; } catch (e) {
                degradeToMemory(st);
            }
        }
        mem[key] = value;
        return true;
    }

    /* Real storage started refusing writes. Carry what it already holds
       into memory first, so a token saved earlier is not lost. */
    function degradeToMemory(st) {
        var store = st.store;
        st.persistent = false;
        st.store = null;
        [KEYS.TOKEN, KEYS.SESSION].forEach(function (k) {
            try {
                var v = store.getItem(k);
                if (v !== null && !mem.hasOwnProperty(k)) mem[k] = v;
            } catch (e) { /* unreadable: nothing to carry */ }
        });
    }

    function sRemove(key) {
        var st = probe();
        if (st.persistent) {
            try { st.store.removeItem(key); } catch (e) { /* ignore */ }
        }
        delete mem[key];
    }

    function sHas(key) { return sGet(key) !== null; }

    /* ── Validation (shape only: the backend owns real validity) ──── */
    function isNonEmptyStr(v) { return typeof v === 'string' && v.length > 0; }

    /* Any non-blank string. No format, no length: the backend decides. */
    function isValidToken(v) { return typeof v === 'string' && v.replace(/\s/g, '').length > 0; }

    function isPositiveFinite(v) { return typeof v === 'number' && isFinite(v) && v > 0; }

    /* A short, non-secret FNV-1a fingerprint. It only lets a stored
       session recognise that the token it was issued for is gone. It
       is not a security measure and does not reveal the token. */
    function fingerprint(token) {
        var h = 0x811c9dc5;
        for (var i = 0; i < token.length; i++) {
            h = (h ^ token.charCodeAt(i)) >>> 0;
            h = (h + ((h << 1) + (h << 4) + (h << 7) + (h << 8) + (h << 24))) >>> 0;
        }
        return h.toString(16) + ':' + token.length;
    }

    /* ── Token ────────────────────────────────────────────────────── */
    function readStoredToken() {
        var v = sGet(KEYS.TOKEN);
        if (v === null) return null;
        if (!isValidToken(v)) { sRemove(KEYS.TOKEN); return null; }
        return v;
    }

    /* Finds the t parameter and rebuilds the query without it, keeping
       every other parameter exactly as written.
       → { count, value, valid, rest } */
    function parseSearch(search) {
        var s = (typeof search === 'string' && search.charAt(0) === '?') ? search.slice(1) : (search || '');
        var kept = [];
        var tvals = [];
        if (s !== '') {
            s.split('&').forEach(function (part) {
                if (part === '') return;
                var eq = part.indexOf('=');
                var rawKey = eq < 0 ? part : part.slice(0, eq);
                var key;
                try { key = decodeURIComponent(rawKey); } catch (e) { key = rawKey; }
                if (key === TOKEN_PARAM) tvals.push(eq < 0 ? '' : part.slice(eq + 1));
                else kept.push(part);
            });
        }
        var out = { count: tvals.length, value: null, valid: false, rest: kept.length ? '?' + kept.join('&') : '' };
        if (tvals.length === 1) {
            try { out.value = decodeURIComponent(tvals[0]); out.valid = true; } catch (e) { out.valid = false; }
        }
        return out;
    }

    /* Replaces the current history entry so the token is not in the
       address bar, the back stack or a copied link. Query parameters
       other than t and the #hash are kept. */
    function cleanUrl(rest) {
        var loc = getLocation();
        var hist = getHistory();
        if (!loc || !hist || typeof hist.replaceState !== 'function') return false;
        try {
            hist.replaceState(hist.state, '', loc.pathname + rest + (loc.hash || ''));
            return true;
        } catch (e) {
            return false;
        }
    }

    function currentToken() { return readStoredToken(); }

    /* ── Session record ───────────────────────────────────────────── */
    function readSessionRecord() {
        var raw = sGet(KEYS.SESSION);
        if (raw === null) return null;
        var rec = null;
        try { rec = JSON.parse(raw); } catch (e) { rec = null; }
        var ok = rec !== null && typeof rec === 'object' && !Array.isArray(rec) &&
            rec.v === RECORD_VERSION && isNonEmptyStr(rec.s) && isNonEmptyStr(rec.k) &&
            typeof rec.i === 'number' && isFinite(rec.i) && typeof rec.e === 'number' && isFinite(rec.e);
        if (!ok) { sRemove(KEYS.SESSION); return null; }     /* malformed: forget it */
        return rec;
    }


    /* ═══════════════════════════════════════════════════════════════
       PUBLIC INTERFACE
       ═══════════════════════════════════════════════════════════════ */

    /* init() → { status, hasToken, urlCleaned, replaced, persistent, error }
       Reads ?t=, stores the token, removes it from the visible URL.
       Runs automatically when the script loads; calling it again is
       harmless and returns the result of the first run when the URL has
       no token. The result never contains the token.
         status      one of STATUS
         urlCleaned  true when a ?t= was removed from the address bar
         replaced    true when a different token replaced an earlier one
         error       null, or ERRORS.HISTORY_FAILED / STORAGE_UNAVAILABLE */
    function init() {
        var loc = getLocation();
        var parsed = parseSearch(loc ? loc.search : '');

        if (parsed.count === 0 && initialised && initResult) {
            return snapshot(initResult);
        }

        var result = { status: STATUS.MISSING, urlCleaned: false, replaced: false, error: null };

        if (parsed.count === 0) {
            result.status = readStoredToken() ? STATUS.FROM_STORAGE : STATUS.MISSING;
        } else {
            var supplied = (parsed.count === 1 && parsed.valid && isValidToken(parsed.value)) ? parsed.value : null;
            if (supplied === null) {
                /* Present but unusable (empty, repeated, bad encoding):
                   fail closed, keep nothing. */
                sRemove(KEYS.TOKEN);
                sRemove(KEYS.SESSION);
                result.status = STATUS.INVALID;
                result.error = ERRORS.INVALID_TOKEN;
            } else {
                var previous = readStoredToken();
                if (previous !== supplied) {
                    sRemove(KEYS.SESSION);            /* a new token never inherits a session */
                    result.replaced = previous !== null;
                }
                sSet(KEYS.TOKEN, supplied);
                result.status = STATUS.FROM_URL;
            }
            result.urlCleaned = cleanUrl(parsed.rest);
            if (!result.urlCleaned && result.error === null) result.error = ERRORS.HISTORY_FAILED;
        }

        if (!probe().persistent && result.error === null && result.status !== STATUS.MISSING) {
            result.error = ERRORS.STORAGE_UNAVAILABLE;
        }

        initialised = true;
        initResult = result;
        return snapshot(result);
    }

    function snapshot(r) {
        return {
            status: r.status,
            hasToken: readStoredToken() !== null,
            urlCleaned: r.urlCleaned,
            replaced: r.replaced,
            persistent: probe().persistent,
            error: r.error
        };
    }

    function ensureInit() { if (!initialised) init(); }

    /* getStatus() → same shape as init(), reflecting the current state. */
    function getStatus() {
        ensureInit();
        return snapshot(initResult);
    }

    /* getToken() → the token string, or null. */
    function getToken() { ensureInit(); return currentToken(); }

    /* hasToken() → boolean. */
    function hasToken() { return getToken() !== null; }

    /* setToken(token) → { ok, replaced } | { ok: false, error }
       Stores a token supplied some other way. A different token clears
       the existing session. */
    function setToken(token) {
        ensureInit();
        if (!isValidToken(token)) return { ok: false, error: ERRORS.INVALID_TOKEN };
        var previous = readStoredToken();
        var replaced = previous !== null && previous !== token;
        if (previous !== token) sRemove(KEYS.SESSION);
        sSet(KEYS.TOKEN, token);
        return { ok: true, replaced: replaced };
    }

    /* getSession() → the session string, or null.
       Returns null (and clears the stored record) when there is none,
       it is malformed, it belongs to another token, it has expired,
       or the device clock moved back past the time it was stored. */
    function getSession() {
        ensureInit();
        var rec = readSessionRecord();
        if (rec === null) return null;
        var token = currentToken();
        if (token === null || rec.k !== fingerprint(token)) { sRemove(KEYS.SESSION); return null; }
        var t = now();
        if (t >= rec.e || t < rec.i) { sRemove(KEYS.SESSION); return null; }
        return rec.s;
    }

    /* hasValidSession() → boolean. */
    function hasValidSession() { return getSession() !== null; }

    /* getSessionExpiry() → expiry as milliseconds since 1970, or null
       when there is no valid session. Contains no credential. */
    function getSessionExpiry() {
        if (getSession() === null) return null;
        var rec = readSessionRecord();
        return rec ? rec.e : null;
    }

    /* setSession(session, expiresMinutes) → { ok, expiresAt } | { ok: false, error }
       Stores a session issued by the backend, bound to the current
       token, replacing any earlier one. The lifetime is the backend's
       expires_minutes: nothing is assumed when it is missing or
       unusable, and then no session is stored. */
    function setSession(session, expiresMinutes) {
        ensureInit();
        var token = currentToken();
        if (token === null) return { ok: false, error: ERRORS.MISSING_TOKEN };
        if (!isNonEmptyStr(session)) return { ok: false, error: ERRORS.INVALID_SESSION };
        if (!isPositiveFinite(expiresMinutes)) return { ok: false, error: ERRORS.INVALID_EXPIRY };

        var issued = now();
        var expires = issued + expiresMinutes * MS_PER_MINUTE;
        if (!isFinite(issued) || !isFinite(expires)) return { ok: false, error: ERRORS.INVALID_EXPIRY };

        sRemove(KEYS.SESSION);                              /* replaced, never merged */
        var record = JSON.stringify({ v: RECORD_VERSION, s: session, i: issued, e: expires, k: fingerprint(token) });
        if (!sSet(KEYS.SESSION, record)) return { ok: false, error: ERRORS.STORAGE_UNAVAILABLE };
        return { ok: true, expiresAt: expires };
    }

    /* clearSession() → true when a stored session was removed.
       The token stays, so the visitor can enter the PIN again with the
       same link. */
    function clearSession() {
        ensureInit();
        var had = sHas(KEYS.SESSION);
        sRemove(KEYS.SESSION);
        return had;
    }

    /* clearAll() → undefined. Forgets the token and the session. */
    function clearAll() {
        ensureInit();
        sRemove(KEYS.SESSION);
        sRemove(KEYS.TOKEN);
    }

    /* handleBackendState(state) → true when a session was cleared.
       Call it with the state of every backend reply. 'pin_required'
       means the backend no longer accepts the session (expired or
       withdrawn): forget it, keep the token. Other states change
       nothing here; the app decides what to show. It never redirects
       or draws anything. */
    function handleBackendState(state) {
        if (state === 'pin_required') return clearSession();
        return false;
    }

    /* isStoragePersistent() → true when real sessionStorage is in use. */
    function isStoragePersistent() { return probe().persistent; }

    var api = Object.freeze({
        init: init,
        getStatus: getStatus,
        getToken: getToken,
        hasToken: hasToken,
        setToken: setToken,
        getSession: getSession,
        hasValidSession: hasValidSession,
        getSessionExpiry: getSessionExpiry,
        setSession: setSession,
        clearSession: clearSession,
        clearAll: clearAll,
        handleBackendState: handleBackendState,
        isStoragePersistent: isStoragePersistent,
        configure: configure,
        KEYS: KEYS,
        STATUS: STATUS,
        ERRORS: ERRORS
    });

    if (typeof module !== 'undefined' && module.exports) {
        module.exports = api;
    } else {
        root.ElfSession = api;
        /* Take the token out of the address bar as early as possible. */
        if (typeof root.location !== 'undefined') init();
    }
})(typeof window !== 'undefined' ? window : this);
