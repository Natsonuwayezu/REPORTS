/* ═══════════════════════════════════════════════════════════════════
   ELF Parent Portal — parent/js/shell.js
   The page shell: starts the portal, chooses the data provider from
   config.js, draws the top bar and footer, handles theme, and gives
   pages small reusable UI helpers (loading, error, retry, empty,
   success, screen-reader announcements).

   WHAT IT DOES NOT DO
   Student requests, PIN checks, tokens, sessions, report content or
   page workflows. Those belong to client.js, session.js, the providers
   and the pages. The shell never decides who may see what.

   STARTING A PAGE
   Plain <script src> tags, in this order:
     config.js  data/contract.js  session.js  data/client.js
     data/provider-live.js  i18n.js  shell.js
   (shell.js and config.js may sit in <head> so the theme is applied
   before the page paints.) The shell starts itself when the page is
   ready. A page waits for it:

     ElfShell.ready.then(function (app) {
         if (!app.ok) return;               // the shell has already
                                            // shown the error screen
         app.data.landing().then(render);   // same code in live and
     });                                    // test mode

   app = { ok, reason, mode, data, lang, i18n, warnings }.
   app.data is the provider chosen by config.js MODE: ElfProviderLive
   for 'live', ElfProviderTest for 'test' (loaded on demand, never in
   live mode). Pages never choose or load a provider themselves.
   If config.js is missing or invalid, or the provider cannot be set up,
   the shell shows an error screen with a short code and starts nothing
   else. It never guesses a mode and never falls back to test data.

   MARKUP THE SHELL FILLS
     <div data-elf-topbar data-subtitle="landing.subtitle"
          data-back="select.html" data-help="help.html"></div>
     <footer class="elf-footer" data-elf-footer></footer>
     <nav data-elf-nav><a href="index.html">…</a></nav>     (optional)
     <body data-page="select">                             (optional)
   The page name is data-page, or the file name without its extension
   ("index" for the site root). In a [data-elf-nav] element the link to
   the current page gets aria-current="page".

   KEYS USED (put them in every parent/i18n/*.json; English is built in
   as a fallback)
     shell.back  shell.help  shell.language  shell.theme_to_dark
     shell.theme_to_light  shell.test_banner  shell.toast_close
     shell.footer ({year} {name} {place})  shell.diagnostics ({count})
     shell.error.title  shell.error.body  shell.error.code ({code})
     common.loading  common.error  common.retry

   UI HELPERS (ElfShell.ui)
     showLoading(region, message?)   spinner and text, aria-busy set
     showError(region, { message?, onRetry? })
     showEmpty(region, { title?, body? })
     clear(region)                   empties it, clears aria-busy
     announce(text)                  read out by screen readers
     ElfShell.toast(text, 'ok'|'err')
   region is an element or a CSS selector. Text is always written as
   text. Pass your own translated message: never a raw backend message
   or private data. showError offers a retry button but never retries
   by itself, so a PIN or a correction request is only ever repeated
   when the visitor chooses to.

   THEME  light or dark: the visitor's last choice (kept on this device
   in localStorage under "elf-theme", a preference and never a
   credential) → the device setting → light. Applied the moment this
   script runs.

   EXISTING CLASSES USED (none added)
     components.css  elf-alert elf-btn elf-empty elf-spinner elf-toast
     layout.css      elf-topbar … elf-lang elf-theme-toggle elf-state
                     elf-footer
   No inline styles. The top bar needs no icon font: its icons are small
   inline SVG.

   LOADING
   Classic script, ES5, window.ElfShell. Needs window.ELF_CONFIG and
   window.ElfI18n.
   ═══════════════════════════════════════════════════════════════════ */
(function (root) {
    'use strict';

    var THEME_KEY = 'elf-theme';
    var SVG_NS = 'http://www.w3.org/2000/svg';
    var MODES = ['test', 'live'];
    var MAX_TOASTS = 3;

    /* English text used until (or unless) the JSON files provide it. */
    var FALLBACK = {
        'shell.back': 'Back',
        'shell.help': 'Help',
        'shell.language': 'Language',
        'shell.theme_to_dark': 'Switch to dark theme',
        'shell.theme_to_light': 'Switch to light theme',
        'shell.test_banner': 'TEST MODE: this page shows sample data, not real student records.',
        'shell.toast_close': 'Dismiss message',
        'shell.footer': '\u00a9 {year} {name} \u00b7 {place}',
        'shell.diagnostics': 'Missing translations: {count}',
        'shell.error.title': 'This page cannot be shown',
        'shell.error.body': 'The portal is not set up correctly. Please contact the school.',
        'shell.error.code': 'Code: {code}',
        'common.loading': 'Loading\u2026',
        'common.error': 'Something went wrong. Please try again.',
        'common.retry': 'Try again'
    };

    var state = { booted: false, data: null, mode: null, topbar: null, page: null, announcer: null };
    var resolveReady;
    var ready = new Promise(function (resolve) { resolveReady = resolve; });
    var memTheme = null;


    /* ═══════════════════════════════════════════════════════════════
       1. SMALL HELPERS
       ═══════════════════════════════════════════════════════════════ */

    function I18N() { return root.ElfI18n || null; }
    function cfg() { return root.ELF_CONFIG || null; }
    function school() { var c = cfg(); return (c && c.SCHOOL) || {}; }
    function paths() { var c = cfg(); return (c && c.PATHS) || {}; }

    function fillPlain(text, params) {
        if (!params) return text;
        return text.replace(/\{([A-Za-z0-9_]+)\}/g, function (m, k) { return Object.prototype.hasOwnProperty.call(params, k) ? String(params[k]) : m; });
    }

    function tx(key, params) {
        var i = I18N();
        return i ? i.t(key, params, FALLBACK[key]) : fillPlain(FALLBACK[key] || key, params);
    }

    /* Builds an element. Text only: nothing here can create markup. */
    function el(tag, attrs, children) {
        var node = document.createElement(tag);
        if (attrs) Object.keys(attrs).forEach(function (k) {
            if (attrs[k] === null || attrs[k] === undefined) return;
            if (k === 'text') node.textContent = attrs[k]; else node.setAttribute(k, attrs[k]);
        });
        (children || []).forEach(function (c) { if (c) node.appendChild(c); });
        return node;
    }

    function empty(node) { while (node.firstChild) node.removeChild(node.firstChild); }

    var ICONS = {
        back: [['path', { d: 'M19 12H5M12 19l-7-7 7-7' }]],
        help: [['circle', { cx: 12, cy: 12, r: 10 }], ['path', { d: 'M9.1 9a3 3 0 0 1 5.8 1c0 2-3 3-3 3' }], ['path', { d: 'M12 17h.01' }]],
        moon: [['path', { d: 'M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z' }]],
        sun: [['circle', { cx: 12, cy: 12, r: 4 }], ['path', { d: 'M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4' }]],
        close: [['path', { d: 'M18 6 6 18M6 6l12 12' }]]
    };

    function icon(name) {
        var svg = document.createElementNS(SVG_NS, 'svg');
        svg.setAttribute('viewBox', '0 0 24 24');
        svg.setAttribute('width', '18');
        svg.setAttribute('height', '18');
        svg.setAttribute('fill', 'none');
        svg.setAttribute('stroke', 'currentColor');
        svg.setAttribute('stroke-width', '2');
        svg.setAttribute('stroke-linecap', 'round');
        svg.setAttribute('stroke-linejoin', 'round');
        svg.setAttribute('aria-hidden', 'true');
        svg.setAttribute('focusable', 'false');
        ICONS[name].forEach(function (part) {
            var node = document.createElementNS(SVG_NS, part[0]);
            Object.keys(part[1]).forEach(function (k) { node.setAttribute(k, part[1][k]); });
            svg.appendChild(node);
        });
        return svg;
    }

    /* Only same-site relative links are accepted from markup. */
    function safeHref(href, fallback) {
        if (typeof href !== 'string' || href === '') return fallback;
        if (/^[a-z][a-z0-9+.-]*:/i.test(href) || href.indexOf('//') === 0) return fallback;
        return href;
    }

    function region(r) {
        if (typeof r === 'string') return document.querySelector(r);
        return r && r.nodeType === 1 ? r : null;
    }


    /* ═══════════════════════════════════════════════════════════════
       2. THEME
       ═══════════════════════════════════════════════════════════════ */

    function readThemePref() {
        var v = null;
        try { v = root.localStorage.getItem(THEME_KEY); } catch (e) { v = null; }
        if (v === null) v = memTheme;
        return (v === 'light' || v === 'dark') ? v : null;
    }

    function systemTheme() {
        try { return (root.matchMedia && root.matchMedia('(prefers-color-scheme: dark)').matches) ? 'dark' : 'light'; } catch (e) { return 'light'; }
    }

    function getTheme() {
        var cur = document.documentElement.getAttribute('data-theme');
        return (cur === 'light' || cur === 'dark') ? cur : (readThemePref() || systemTheme());
    }

    function paintTheme(theme) {
        document.documentElement.setAttribute('data-theme', theme);
        updateThemeButton();
    }

    /* setTheme('light' | 'dark') → the theme in use. Anything else
       changes nothing. */
    function setTheme(theme) {
        if (theme !== 'light' && theme !== 'dark') return getTheme();
        memTheme = theme;
        try { root.localStorage.setItem(THEME_KEY, theme); } catch (e) { /* kept for this page */ }
        paintTheme(theme);
        return theme;
    }

    function toggleTheme() { return setTheme(getTheme() === 'dark' ? 'light' : 'dark'); }


    /* ═══════════════════════════════════════════════════════════════
       3. PAGE, NAVIGATION, FOOTER
       ═══════════════════════════════════════════════════════════════ */

    function fileName(href) {
        var clean = String(href).split('#')[0].split('?')[0];
        var last = clean.split('/').pop();
        return last === '' ? 'index' : last.replace(/\.[a-z0-9]+$/i, '');
    }

    function pageName() {
        if (state.page) return state.page;
        var fromBody = document.body && document.body.getAttribute('data-page');
        state.page = fromBody || fileName(root.location ? root.location.pathname : '');
        if (document.body && !fromBody) document.body.setAttribute('data-page', state.page);
        return state.page;
    }

    /* Marks the link to the current page in every [data-elf-nav]. */
    function markActiveNav(scope) {
        var page = pageName();
        var links = (scope || document).querySelectorAll('[data-elf-nav] a[href]');
        for (var i = 0; i < links.length; i++) {
            if (fileName(links[i].getAttribute('href')) === page) links[i].setAttribute('aria-current', 'page');
            else links[i].removeAttribute('aria-current');
        }
    }

    function renderFooter() {
        var f = document.querySelector('[data-elf-footer], [data-i18n="shell.footer"]');
        if (!f) return;
        f.textContent = tx('shell.footer', { year: new Date().getFullYear(), name: school().NAME || '', place: school().PLACE || '' });
    }


    /* ═══════════════════════════════════════════════════════════════
       4. TOP BAR
       ═══════════════════════════════════════════════════════════════ */

    function renderTopbar(slot) {
        var i = I18N();
        var logo = paths().LOGO;
        var refs = { slot: slot };
        var children = [];

        var backHref = safeHref(slot.getAttribute('data-back'), null);
        if (backHref) {
            refs.back = el('a', { 'class': 'elf-btn elf-btn--subtle elf-btn--icon', href: backHref }, [icon('back')]);
            children.push(refs.back);
        }

        var img = el('img', { src: typeof logo === 'string' ? logo : null, alt: '' });
        img.addEventListener('error', function () { img.setAttribute('hidden', ''); });
        refs.sub = el('span', { 'class': 'elf-topbar__sub' });
        children.push(el('a', { 'class': 'elf-topbar__logo', href: safeHref(slot.getAttribute('data-home'), safeHref(paths().HOME, 'index.html')) }, [
            el('span', { 'class': 'elf-logo-mark' }, [img]),
            el('span', null, [el('span', { 'class': 'elf-topbar__title', text: school().NAME || '' }), refs.sub])
        ]));
        children.push(el('div', { 'class': 'elf-topbar__spacer' }));

        var actions = [];
        refs.langGroup = el('div', { 'class': 'elf-lang', role: 'group' });
        refs.langBtns = {};
        (i ? i.languages() : ['en', 'fr', 'rw']).forEach(function (lang) {
            var b = el('button', { type: 'button', 'class': 'elf-lang__btn', lang: lang, 'aria-label': i ? i.languageName(lang) : lang, text: lang.toUpperCase() });
            b.addEventListener('click', function () { if (i) i.setLang(lang); });
            refs.langBtns[lang] = b;
            refs.langGroup.appendChild(b);
        });
        actions.push(refs.langGroup);

        refs.theme = el('button', { type: 'button', 'class': 'elf-theme-toggle' });
        refs.theme.addEventListener('click', toggleTheme);
        actions.push(refs.theme);

        var helpHref = safeHref(slot.getAttribute('data-help'), null);
        if (helpHref) {
            refs.help = el('a', { 'class': 'elf-btn elf-btn--subtle elf-btn--icon', href: helpHref }, [icon('help')]);
            actions.push(refs.help);
        }
        children.push(el('div', { 'class': 'elf-topbar__actions' }, actions));

        empty(slot);
        slot.appendChild(el('div', { 'class': 'elf-topbar' }, children));
        state.topbar = refs;
        updateChrome();
    }

    function updateThemeButton() {
        var b = state.topbar && state.topbar.theme;
        if (!b) return;
        var dark = getTheme() === 'dark';
        empty(b);
        b.appendChild(icon(dark ? 'sun' : 'moon'));
        b.setAttribute('aria-label', tx(dark ? 'shell.theme_to_light' : 'shell.theme_to_dark'));
        b.setAttribute('aria-pressed', dark ? 'true' : 'false');
    }

    /* Updates the bar and footer in place, so a keyboard user keeps
       their focus when the language changes. */
    function updateChrome() {
        var r = state.topbar;
        if (r) {
            var i = I18N();
            var lang = i ? i.getLang() : 'en';
            var subKey = r.slot.getAttribute('data-subtitle');
            r.sub.textContent = subKey ? tx(subKey) : '';
            if (r.back) r.back.setAttribute('aria-label', tx('shell.back'));
            if (r.help) r.help.setAttribute('aria-label', tx('shell.help'));
            r.langGroup.setAttribute('aria-label', tx('shell.language'));
            Object.keys(r.langBtns).forEach(function (l) { r.langBtns[l].setAttribute('aria-pressed', l === lang ? 'true' : 'false'); });
            updateThemeButton();
        }
        renderFooter();
        updateDiagnostics();
    }


    /* ═══════════════════════════════════════════════════════════════
       5. UI HELPERS
       ═══════════════════════════════════════════════════════════════ */

    function clear(r) {
        var node = region(r);
        if (!node) return null;
        empty(node);
        node.removeAttribute('aria-busy');
        return node;
    }

    function showLoading(r, message) {
        var node = clear(r);
        if (!node) return null;
        node.setAttribute('aria-busy', 'true');
        var box = el('div', { 'class': 'elf-state', role: 'status' }, [
            el('div', { 'class': 'elf-spinner', 'aria-hidden': 'true' }),
            el('p', { 'class': 'elf-state__body', text: typeof message === 'string' ? message : tx('common.loading') })
        ]);
        node.appendChild(box);
        return box;
    }

    function showError(r, opts) {
        var node = clear(r);
        if (!node) return null;
        opts = opts || {};
        var parts = [el('p', { text: typeof opts.message === 'string' ? opts.message : tx('common.error') })];
        if (typeof opts.onRetry === 'function') {
            var retry = el('button', { type: 'button', 'class': 'elf-btn elf-btn--secondary elf-btn--sm', text: tx('common.retry') });
            var used = false;
            retry.addEventListener('click', function () {
                if (used) return;                       /* one click, one retry */
                used = true;
                retry.setAttribute('disabled', '');
                retry.setAttribute('aria-busy', 'true');
                opts.onRetry();
            });
            parts.push(retry);
        }
        var box = el('div', { 'class': 'elf-alert elf-alert--err', role: 'alert' }, [el('div', { 'class': 'elf-alert__body' }, parts)]);
        node.appendChild(box);
        return box;
    }

    function showEmpty(r, opts) {
        var node = clear(r);
        if (!node) return null;
        opts = opts || {};
        var kids = [];
        if (typeof opts.title === 'string') kids.push(el('h2', { 'class': 'elf-empty__title', text: opts.title }));
        if (typeof opts.body === 'string') kids.push(el('p', { 'class': 'elf-empty__sub', text: opts.body }));
        var box = el('div', { 'class': 'elf-empty' }, kids);
        node.appendChild(box);
        return box;
    }

    /* Screen readers announce this text politely. */
    function announce(text) {
        if (!state.announcer) {
            state.announcer = el('div', { 'class': 'elf-sr', role: 'status', 'aria-live': 'polite' });
            document.body.appendChild(state.announcer);
        }
        var node = state.announcer;
        node.textContent = '';
        setTimeout(function () { node.textContent = String(text); }, 30);
    }

    function toastBox() {
        var box = document.querySelector('.elf-toasts');
        if (!box) {
            box = el('div', { 'class': 'elf-toasts', 'aria-live': 'polite' });
            document.body.appendChild(box);
        }
        return box;
    }

    /* toast(message, type?) shows a short message. type: 'ok' or 'err'
       (anything else is neutral). Errors stay a little longer. */
    function toast(message, type) {
        var box = toastBox();
        var node = el('div', { 'class': 'elf-toast' + (type === 'ok' || type === 'err' ? ' elf-toast--' + type : ''), role: type === 'err' ? 'alert' : 'status' });
        node.appendChild(el('span', { text: String(message) }));
        var close = el('button', { type: 'button', 'class': 'elf-btn elf-btn--subtle elf-btn--icon', 'aria-label': tx('shell.toast_close') }, [icon('close')]);
        node.appendChild(close);
        function remove() { if (node.parentNode) node.parentNode.removeChild(node); }
        close.addEventListener('click', remove);
        box.appendChild(node);
        while (box.children.length > MAX_TOASTS) box.removeChild(box.firstChild);
        setTimeout(remove, type === 'err' ? 7000 : 4500);
        return node;
    }

    var ui = Object.freeze({
        showLoading: showLoading,
        showError: showError,
        showEmpty: showEmpty,
        clear: clear,
        announce: announce
    });


    /* ═══════════════════════════════════════════════════════════════
       6. START-UP
       ═══════════════════════════════════════════════════════════════ */

    function validateConfig(c) {
        if (!c || typeof c !== 'object') return 'config_missing';
        if (MODES.indexOf(c.MODE) === -1) return 'config_invalid_mode';
        if (c.MODE === 'live') {
            /* Same rule as client.js: https, or plain http for a backend on
               this computer (localhost / 127.0.0.1) during development. */
            var u = c.PARENT_API_URL;
            var okUrl = typeof u === 'string' && !/REPLACE/i.test(u) &&
                (/^https:\/\/[^\s\/]+/i.test(u) || /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?(\/|$)/i.test(u));
            if (!okUrl) return 'config_invalid_url';
        }
        return null;
    }

    function mainRegion() {
        return document.getElementById('main') || document.querySelector('.elf-app__main') || document.body;
    }

    function showFatal(reason) {
        var main = mainRegion();
        empty(main);
        main.appendChild(el('section', { 'class': 'elf-state', role: 'alert' }, [
            el('h1', { 'class': 'elf-h3 elf-state__title', text: tx('shell.error.title') }),
            el('p', { 'class': 'elf-state__body', text: tx('shell.error.body') }),
            el('p', { 'class': 'elf-muted', text: tx('shell.error.code', { code: reason }) })
        ]));
    }

    function showTestBanner() {
        var main = mainRegion();
        var banner = el('div', { 'class': 'elf-alert elf-alert--warn', role: 'status', 'data-elf-test-banner': '' }, [
            el('div', { 'class': 'elf-alert__body', text: tx('shell.test_banner') })
        ]);
        main.insertBefore(banner, main.firstChild);
        if (document.title.indexOf('[TEST]') !== 0) document.title = '[TEST] ' + document.title;
    }

    /* Developer aid, test mode only: lists translation keys no file has. */
    function updateDiagnostics() {
        var c = cfg();
        var i = I18N();
        if (!c || c.MODE !== 'test' || !c.DIAGNOSTICS || c.DIAGNOSTICS.MISSING_TRANSLATIONS !== true || !i) return;
        var banner = document.querySelector('[data-elf-test-banner]');
        if (!banner) return;
        var list = i.missing();
        var node = banner.querySelector('[data-elf-diagnostics]');
        if (!list.length) { if (node) node.parentNode.removeChild(node); return; }
        if (!node) {
            node = el('p', { 'data-elf-diagnostics': '' });
            banner.querySelector('.elf-alert__body').appendChild(node);
        }
        node.textContent = tx('shell.diagnostics', { count: list.length }) + ': ' + list.join(', ');
    }

    function loadScript(src) {
        return new Promise(function (resolve, reject) {
            var s = document.createElement('script');
            s.async = true;
            s.onload = function () { resolve(); };
            s.onerror = function () { reject(new Error('load')); };
            s.src = src;
            document.head.appendChild(s);
        });
    }

    function finish(result) { resolveReady(result); return result; }

    function fail(reason, lang) {
        showFatal(reason);
        return finish({ ok: false, reason: reason, mode: state.mode, data: null, lang: lang || null, i18n: false, warnings: [] });
    }

    /* boot() → the same promise as ElfShell.ready. Safe to call any
       number of times: the work is done once. */
    function boot() {
        if (state.booted) return ready;
        state.booted = true;

        var i = I18N();
        var start = i ? i.init() : Promise.resolve({ lang: 'en', ok: false });

        start.then(function (lg) {
            var c = cfg();
            var bad = validateConfig(c);
            if (bad) return fail(bad, lg.lang);

            state.mode = c.MODE;
            pageName();

            var slot = document.querySelector('[data-elf-topbar]');
            if (slot) renderTopbar(slot);
            markActiveNav();
            if (i) i.onChange(updateChrome);
            renderFooter();

            var warnings = [];
            var providerReady;

            if (c.MODE === 'live') {
                if (root.ElfProviderTest) warnings.push('test_provider_present_in_live_mode');
                state.data = root.ElfProviderLive || null;
                providerReady = Promise.resolve(state.data ? null : 'provider_missing');
            } else {
                var src = typeof paths().TEST_PROVIDER === 'string' ? paths().TEST_PROVIDER : 'js/data/provider-test.js';
                providerReady = (root.ElfProviderTest ? Promise.resolve() : loadScript(src)).then(function () {
                    state.data = root.ElfProviderTest || null;
                    return state.data ? null : 'provider_missing';
                }, function () { return 'provider_load_failed'; });
            }

            return providerReady.then(function (problem) {
                if (problem) return fail(problem, lg.lang);
                if (c.MODE === 'test') showTestBanner();
                if (i) i.apply();
                updateDiagnostics();
                return finish({ ok: true, reason: null, mode: c.MODE, data: state.data, lang: lg.lang, i18n: lg.ok, warnings: warnings });
            });
        }).then(null, function () {
            fail('boot_failed', null);
        });

        return ready;
    }


    /* ═══════════════════════════════════════════════════════════════
       7. PUBLIC INTERFACE
       ═══════════════════════════════════════════════════════════════ */

    root.ElfShell = Object.freeze({
        ready: ready,
        boot: boot,
        getMode: function () { return state.mode; },
        getData: function () { return state.data; },
        getPage: pageName,
        markActiveNav: markActiveNav,
        ui: ui,
        toast: toast,
        getTheme: getTheme,
        setTheme: setTheme,
        toggleTheme: toggleTheme
    });

    /* Theme first (no flash), everything else when the page is ready. */
    paintTheme(readThemePref() || systemTheme());

    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
    else boot();
})(window);
