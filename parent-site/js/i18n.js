/* ═══════════════════════════════════════════════════════════════════
   ELF Parent Portal — parent/js/i18n.js
   Language, translations and number/date formatting.

   LANGUAGES    English (en), French (fr), Kinyarwanda (rw): the
                SUPPORTED list in config.js.
   DICTIONARIES parent/i18n/<lang>.json. Nested objects or flat dotted
                keys both work; they are flattened when loaded:
                  { "common": { "loading": "Loading…" } }
                  → t('common.loading')
                No translation text lives in this file.
   FALLBACK     chosen language → FALLBACK language from config.js
                (English) → the key itself, so a gap is visible, never
                blank. missing() lists the keys the pages asked for
                that the CURRENT language file lacks (shown in English
                or as the key), for the translators. A language file
                that fails to load never breaks the page.
   TEXT ONLY    Translations are plain text, written with textContent
                or setAttribute, never as HTML.

   MARKUP
     <h1 data-i18n="landing.title">…</h1>
     <input data-i18n-placeholder="form.name"
            data-i18n-aria-label="form.name">
     <button data-i18n-title="common.help">…</button>
   apply(root) fills them in; call it again after adding elements.
   Elements that hold user input (input, textarea, select) are never
   given translated text, so what a visitor typed is never lost.

   CODE
     await ElfI18n.init()                  once per page (the shell does)
     ElfI18n.t('welcome', { name: 'Jean' })      "Welcome, {name}"
     ElfI18n.tn('results', 3)                    results.one / .other
     ElfI18n.setLang('fr')   ElfI18n.getLang()
     var off = ElfI18n.onChange(function (lang) { … });  off() to stop
     ElfI18n.formatNumber(82.5)   formatNumber(null) → "—"
     ElfI18n.formatDate('2026-11-20')  formatDateTime('…Z')

   LANGUAGE CHOICE
   What the visitor picked (kept on this device in localStorage under
   "elf-lang": a preference, never a credential) → the browser's
   language → DEFAULT from config.js → English. Nothing else is ever
   stored by this file.

   LOADING
   Classic script, ES5, reads window.ELF_CONFIG, exposes
   window.ElfI18n. Also exports itself with module.exports for Node.
   ═══════════════════════════════════════════════════════════════════ */
(function (root) {
    'use strict';

    var BUILT_IN = ['en', 'fr', 'rw'];
    var BUILT_IN_NAMES = { en: 'English', fr: 'Fran\u00e7ais', rw: 'Kinyarwanda' };
    var PREF_KEY = 'elf-lang';
    var DASH = '\u2014';
    var KIGALI = 'Africa/Kigali';
    var MAX_DEPTH = 8;
    var hasOwn = Object.prototype.hasOwnProperty;

    var env = { fetchImpl: null, storage: undefined, navigator: undefined, document: undefined };
    var dicts = {};            /* lang → flat { 'a.b.c': text } */
    var loading = {};          /* lang → Promise<boolean> */
    var current = 'en';
    var gaps = {};             /* lang → { key: true } asked for, absent in that language */
    var memoryPref = null;
    var initPromise = null;
    var listeners = [];

    /* Test hook: replace fetch, storage, navigator or document. */
    function configure(o) {
        o = o || {};
        env.fetchImpl = o.fetchImpl || null;
        env.storage = hasOwn.call(o, 'storage') ? o.storage : undefined;
        env.navigator = hasOwn.call(o, 'navigator') ? o.navigator : undefined;
        env.document = hasOwn.call(o, 'document') ? o.document : undefined;
        dicts = {}; loading = {}; current = 'en'; gaps = {}; memoryPref = null; initPromise = null; listeners = [];
    }

    function cfg() { return root.ELF_CONFIG || {}; }
    function langCfg() { return cfg().LANGUAGES || {}; }
    function doc() { return env.document !== undefined ? env.document : (typeof document !== 'undefined' ? document : null); }
    function nav() { return env.navigator !== undefined ? env.navigator : (typeof navigator !== 'undefined' ? navigator : null); }

    /* ── Which languages ──────────────────────────────────────────── */
    function languages() {
        var s = langCfg().SUPPORTED;
        var list = [];
        if (Array.isArray(s)) s.forEach(function (l) { if (BUILT_IN.indexOf(l) !== -1 && list.indexOf(l) === -1) list.push(l); });
        return list.length ? list : BUILT_IN.slice();
    }
    function isLang(l) { return typeof l === 'string' && languages().indexOf(l) !== -1; }
    function fallbackLang() { var f = langCfg().FALLBACK; return isLang(f) ? f : (isLang('en') ? 'en' : languages()[0]); }
    function languageName(l) {
        var n = langCfg().NAMES;
        if (n && typeof n[l] === 'string') return n[l];
        return BUILT_IN_NAMES[l] || String(l);
    }

    /* ── Stored preference ────────────────────────────────────────── */
    function store() {
        try { return env.storage !== undefined ? env.storage : root.localStorage; } catch (e) { return null; }
    }
    function readPref() {
        var s = store(), v = null;
        if (s) { try { v = s.getItem(PREF_KEY); } catch (e) { v = null; } }
        if (v === null) v = memoryPref;
        return isLang(v) ? v : null;
    }
    function writePref(lang) {
        memoryPref = lang;
        var s = store();
        if (s) { try { s.setItem(PREF_KEY, lang); } catch (e) { /* kept in memory */ } }
    }

    function fromBrowser() {
        var n = nav();
        var list = [];
        if (n) {
            if (n.languages && n.languages.length) list = [].slice.call(n.languages);
            else if (n.language) list = [n.language];
        }
        for (var i = 0; i < list.length; i++) {
            var code = String(list[i]).toLowerCase().split('-')[0];
            if (code === 'kin') code = 'rw';
            if (isLang(code)) return code;
        }
        return null;
    }

    function detect() {
        var d = langCfg().DEFAULT;
        return readPref() || fromBrowser() || (isLang(d) ? d : fallbackLang());
    }

    /* ── Loading dictionaries ─────────────────────────────────────── */
    function dictUrl(lang) {
        var c = cfg();
        var base = (c.PATHS && typeof c.PATHS.I18N === 'string') ? c.PATHS.I18N : 'i18n/';
        if (base !== '' && base.charAt(base.length - 1) !== '/') base += '/';
        var build = c.APP && c.APP.BUILD;
        return base + lang + '.json' + (build ? '?v=' + encodeURIComponent(String(build)) : '');
    }

    function getFetch() {
        if (env.fetchImpl) return env.fetchImpl;
        if (typeof fetch === 'function') return function () { return fetch.apply(root, arguments); };
        return null;
    }

    /* Nested objects become dotted keys. Only text is kept. */
    function flatten(obj, prefix, out, depth) {
        Object.keys(obj).forEach(function (k) {
            var v = obj[k];
            var key = prefix ? prefix + '.' + k : k;
            if (typeof v === 'string') out[key] = v;
            else if (v !== null && typeof v === 'object' && !Array.isArray(v) && depth < MAX_DEPTH) flatten(v, key, out, depth + 1);
        });
    }

    /* load(lang) → Promise<boolean>. Never rejects. Concurrent calls
       for the same language share one request. */
    function load(lang) {
        if (!isLang(lang)) return Promise.resolve(false);
        if (dicts[lang]) return Promise.resolve(true);
        if (loading[lang]) return loading[lang];
        var f = getFetch();
        if (!f) return Promise.resolve(false);
        loading[lang] = new Promise(function (resolve) {
            var p;
            try { p = f(dictUrl(lang), { credentials: 'same-origin' }); } catch (e) { resolve(false); return; }
            p.then(function (res) {
                if (!res || !res.ok) { resolve(false); return; }
                return res.text().then(function (text) {
                    var data = null;
                    try { data = JSON.parse(text); } catch (e) { data = null; }
                    if (data === null || typeof data !== 'object' || Array.isArray(data)) { resolve(false); return; }
                    var flat = Object.create(null);
                    flatten(data, '', flat, 0);
                    dicts[lang] = flat;
                    resolve(true);
                });
            }).then(null, function () { resolve(false); });
        }).then(function (ok) { delete loading[lang]; return ok; });
        return loading[lang];
    }

    /* ── Translating ──────────────────────────────────────────────── */
    function lookup(key) {
        var d = dicts[current];
        if (d && key in d) return d[key];
        d = dicts[fallbackLang()];
        if (d && key in d) return d[key];
        return null;
    }

    function fill(text, params) {
        if (!params || typeof params !== 'object') return text;
        return text.replace(/\{([A-Za-z0-9_]+)\}/g, function (m, name) {
            return hasOwn.call(params, name) && params[name] !== null && params[name] !== undefined ? String(params[name]) : m;
        });
    }

    /* t(key, params?, fallback?) → text. A key found nowhere gives the
       fallback if one is passed, else the key itself. */
    function t(key, params, fallback) {
        if (typeof params === 'string') { fallback = params; params = null; }   /* t('key', 'English text') */
        var d = dicts[current];
        if (!(d && key in d)) (gaps[current] || (gaps[current] = {}))[key] = true;
        var v = lookup(key);
        if (v === null) v = typeof fallback === 'string' ? fallback : String(key);
        return fill(v, params);
    }

    function has(key) { return lookup(key) !== null; }

    /* tn(key, n, params?) → key.one when n is 1, else key.other. */
    function tn(key, n, params) {
        var p = {};
        if (params) Object.keys(params).forEach(function (k) { p[k] = params[k]; });
        p.n = n;
        var k = key + (n === 1 ? '.one' : '.other');
        return t(has(k) ? k : key, p);
    }

    /* missing() → keys asked for that the current language lacks. */
    function missing() { return Object.keys(gaps[current] || {}).sort(); }

    /* ── Writing into the page ────────────────────────────────────── */
    var ATTRS = [['data-i18n-placeholder', 'placeholder'], ['data-i18n-title', 'title'], ['data-i18n-aria-label', 'aria-label']];

    function apply(rootEl) {
        var d = doc();
        if (!d) return;
        var scope = rootEl || d;
        var list, i, el, tag;

        d.documentElement.setAttribute('lang', current);

        list = scope.querySelectorAll('[data-i18n]');
        for (i = 0; i < list.length; i++) {
            el = list[i];
            tag = String(el.tagName || '').toUpperCase();
            if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') continue;   /* never touch user input */
            if (el.getAttribute('data-i18n') === 'shell.footer') continue;   /* the shell fills the footer ({year} {name} {place}) */
            el.textContent = t(el.getAttribute('data-i18n'));
        }

        ATTRS.forEach(function (pair) {
            var found = scope.querySelectorAll('[' + pair[0] + ']');
            for (var j = 0; j < found.length; j++) found[j].setAttribute(pair[1], t(found[j].getAttribute(pair[0])));
        });
    }

    /* ── Language ─────────────────────────────────────────────────── */
    function getLang() { return current; }

    /* onChange(fn) → unsubscribe(). fn(lang) runs after the language is
       first set and after every change. The same function is added only
       once. */
    function onChange(fn) {
        if (typeof fn !== 'function') return function () { };
        if (listeners.indexOf(fn) === -1) listeners.push(fn);
        return function () { var i = listeners.indexOf(fn); if (i !== -1) listeners.splice(i, 1); };
    }

    function notify(lang) {
        listeners.slice().forEach(function (fn) { try { fn(lang); } catch (e) { /* one listener cannot break the others */ } });
    }

    /* init() → Promise<{ lang, ok }>. Safe to call more than once: the
       same promise is returned. Loads the fallback and the chosen
       language, then fills the page. ok is false when a dictionary
       could not be loaded (the page still works). */
    function init() {
        if (initPromise) return initPromise;
        var lang = detect();
        var fb = fallbackLang();
        initPromise = Promise.all([load(fb), lang === fb ? true : load(lang)]).then(function (r) {
            current = lang;
            apply();
            notify(lang);
            return { lang: lang, ok: r[0] === true && r[1] === true };
        });
        return initPromise;
    }

    /* setLang(lang) → Promise<{ lang, ok }>. Remembers the choice on
       this device. A language that is not supported changes nothing. */
    function setLang(lang) {
        if (!isLang(lang)) return Promise.resolve({ lang: current, ok: false });
        return load(lang).then(function (ok) {
            current = lang;
            writePref(lang);
            apply();
            notify(lang);
            return { lang: lang, ok: ok === true };
        });
    }

    /* ── Formatting ───────────────────────────────────────────────── */
    function locale() {
        try {
            if (typeof Intl !== 'undefined' && Intl.NumberFormat && Intl.NumberFormat.supportedLocalesOf([current]).length) return current;
        } catch (e) { /* fall through */ }
        return 'en';
    }

    /* formatNumber(value, { min, max }) → text. null, undefined, NaN or
       a non-number gives an em dash: a missing mark is never shown as 0.
       Default: up to one decimal (82.5, 70). */
    function formatNumber(value, o) {
        if (typeof value !== 'number' || !isFinite(value)) return DASH;
        o = o || {};
        var min = typeof o.min === 'number' ? o.min : 0;
        var max = typeof o.max === 'number' ? o.max : 1;
        try {
            return new Intl.NumberFormat(locale(), { minimumFractionDigits: min, maximumFractionDigits: Math.max(min, max) }).format(value);
        } catch (e) {
            return String(Math.round(value * Math.pow(10, max)) / Math.pow(10, max));
        }
    }

    function formatWith(value, opts) {
        try { return new Intl.DateTimeFormat(locale(), opts).format(value); } catch (e) { return null; }
    }

    /* formatDate(text) → "20 November 2026". Accepts "2026-11-20" (a
       calendar date, not shifted by any time zone) or a full ISO time
       (shown in Kigali time). Anything else gives an em dash. */
    function formatDate(text) {
        if (typeof text !== 'string') return DASH;
        var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(text);
        var date, out;
        if (m) {
            date = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
            if (isNaN(date.getTime()) || date.getUTCMonth() !== +m[2] - 1) return DASH;
            out = formatWith(date, { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
            return out === null ? text : out;
        }
        date = new Date(text);
        if (isNaN(date.getTime())) return DASH;
        out = formatWith(date, { day: 'numeric', month: 'long', year: 'numeric', timeZone: KIGALI });
        return out === null ? DASH : out;
    }

    /* formatDateTime(text) → date and time in Kigali time. */
    function formatDateTime(text) {
        if (typeof text !== 'string') return DASH;
        var date = new Date(text);
        if (isNaN(date.getTime()) || /^\d{4}-\d{2}-\d{2}$/.test(text)) return formatDate(text);
        var out = formatWith(date, { day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false, timeZone: KIGALI });
        return out === null ? DASH : out;
    }

    var api = Object.freeze({
        init: init,
        setLang: setLang,
        getLang: getLang,
        languages: languages,
        languageName: languageName,
        onChange: onChange,
        load: load,
        t: t,
        tn: tn,
        has: has,
        missing: missing,
        apply: apply,
        formatNumber: formatNumber,
        formatDate: formatDate,
        formatDateTime: formatDateTime,
        configure: configure,
        DASH: DASH
    });

    if (typeof module !== 'undefined' && module.exports) {
        module.exports = api;
    } else {
        root.ElfI18n = api;
    }
})(typeof window !== 'undefined' ? window : this);
