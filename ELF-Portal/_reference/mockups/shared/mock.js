/* ═══════════════════════════════════════════════════════════════════
   ELF — shared/mock.js
   Mockup behaviour: theme, language, topbar renderer, sidebar
   drawer, toasts. No API calls. Safe to swap for real logic later.
   ═══════════════════════════════════════════════════════════════════ */
(function () {
    'use strict';

    /* ── Theme ─────────────────────────────────────────────────── */
    var THEME_KEY = 'elf-theme';

    function getTheme() {
        var stored = null;
        try { stored = sessionStorage.getItem(THEME_KEY); } catch (e) { }
        if (stored === 'light' || stored === 'dark') return stored;
        return window.matchMedia &&
            window.matchMedia('(prefers-color-scheme: dark)').matches
            ? 'dark' : 'light';
    }

    function applyTheme(theme) {
        document.documentElement.setAttribute('data-theme', theme);
        try { sessionStorage.setItem(THEME_KEY, theme); } catch (e) { }
        document.querySelectorAll('[data-toggle-theme]').forEach(function (btn) {
            btn.innerHTML = theme === 'dark'
                ? '<i class="fa-solid fa-sun" aria-hidden="true"></i>'
                : '<i class="fa-solid fa-moon" aria-hidden="true"></i>';
            btn.setAttribute('aria-label',
                theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme');
            btn.setAttribute('aria-pressed',
                theme === 'dark' ? 'true' : 'false');
        });
    }

    window.elfToggleTheme = function () {
        var current = document.documentElement.getAttribute('data-theme') || 'light';
        applyTheme(current === 'dark' ? 'light' : 'dark');
    };

    /* ── Language ──────────────────────────────────────────────── */
    var LANG_KEY = 'elf-lang';
    var LANGS = ['en', 'fr', 'rw'];
    var LABELS = { en: 'EN', fr: 'FR', rw: 'RW' };

    function getLang() {
        var stored = null;
        try { stored = sessionStorage.getItem(LANG_KEY); } catch (e) { }
        return LANGS.indexOf(stored) >= 0 ? stored : 'en';
    }

    function applyLang(lang) {
        if (LANGS.indexOf(lang) < 0) lang = 'en';
        document.documentElement.setAttribute('lang', lang);
        try { sessionStorage.setItem(LANG_KEY, lang); } catch (e) { }

        document.querySelectorAll('.elf-lang__btn').forEach(function (btn) {
            var isActive = btn.dataset.setLang === lang;
            btn.setAttribute('aria-pressed', isActive ? 'true' : 'false');
        });

        document.querySelectorAll('[data-lang]').forEach(function (el) {
            el.hidden = el.dataset.lang !== lang;
        });

        window.dispatchEvent(new CustomEvent('elf:lang', { detail: { lang: lang } }));
    }

    window.elfSetLang = applyLang;
    window.elfGetLang = getLang;

    /* ── Sidebar drawer (admin) ────────────────────────────────── */
    function setSidebarOpen(open) {
        var sidebar = document.getElementById('admin-sidebar');
        var toggle = document.querySelector('.elf-sidebar-toggle');
        if (!sidebar) return;
        sidebar.setAttribute('data-open', open ? 'true' : 'false');
        if (toggle) toggle.setAttribute('aria-expanded', open ? 'true' : 'false');
        document.body.style.overflow = open ? 'hidden' : '';
    }

    window.elfToggleSidebar = function () {
        var sidebar = document.getElementById('admin-sidebar');
        if (!sidebar) return;
        var isOpen = sidebar.getAttribute('data-open') === 'true';
        setSidebarOpen(!isOpen);
    };

    /* Global click + escape handlers for the sidebar drawer.
       Only attached once. */
    function initSidebarInteractions() {
        if (window.__elfSidebarInit) return;
        window.__elfSidebarInit = true;

        document.addEventListener('click', function (e) {
            var sidebar = document.getElementById('admin-sidebar');
            if (!sidebar || sidebar.getAttribute('data-open') !== 'true') return;
            var toggle = e.target.closest('.elf-sidebar-toggle');
            var inside = e.target.closest('#admin-sidebar');
            if (!inside && !toggle) setSidebarOpen(false);
        });

        document.addEventListener('keydown', function (e) {
            if (e.key !== 'Escape') return;
            var sidebar = document.getElementById('admin-sidebar');
            if (!sidebar || sidebar.getAttribute('data-open') !== 'true') return;
            setSidebarOpen(false);
            var toggle = document.querySelector('.elf-sidebar-toggle');
            if (toggle) toggle.focus();
        });
    }

    /* ── Topbar renderer ───────────────────────────────────────── */
    var _topbarOptions = {};

    window.elfTopbar = {
        render: function (selector, opts) {
            opts = opts || {};
            _topbarOptions[selector] = opts;

            var el = document.querySelector(selector);
            if (!el) return;

            var logoSrc = opts.logoSrc || '../shared/assets/logo.png';
            var logoHref = opts.logoHref || 'index.html';
            var title = opts.title || 'Ecole La Fontaine';
            var subEn = opts.subEn || 'Portal';
            var subFr = opts.subFr || subEn;
            var subRw = opts.subRw || subEn;
            var backHref = opts.backHref || null;
            var helpHref = opts.helpHref || null;
            var isAdmin = opts.admin === true || el.dataset.admin === 'true';
            var showLang = opts.showLang !== false;
            var showTheme = opts.showTheme !== false;
            var showHelp = opts.showHelp !== false;

            var currentLang = getLang();
            function subSpan(langCode, text) {
                return '<span class="elf-topbar__sub" data-lang="' + langCode + '"'
                    + (currentLang === langCode ? '' : ' hidden')
                    + '>' + text + '</span>';
            }

            var backBlock = backHref
                ? '<a class="elf-btn elf-btn--subtle elf-btn--icon" href="' + backHref + '" aria-label="Back">'
                + '<i class="fa-solid fa-arrow-left" aria-hidden="true"></i></a>'
                : '';

            var adminToggleBlock = isAdmin
                ? '<button type="button" class="elf-sidebar-toggle" '
                + 'aria-label="Open menu" aria-expanded="false" aria-controls="admin-sidebar" '
                + 'onclick="elfToggleSidebar()">'
                + '<i class="fa-solid fa-bars" aria-hidden="true"></i></button>'
                : '';

            var langBlock = showLang
                ? '<div class="elf-lang" role="group" aria-label="Language">'
                + LANGS.map(function (l) {
                    return '<button type="button" class="elf-lang__btn" data-set-lang="' + l
                        + '" aria-pressed="' + (currentLang === l ? 'true' : 'false')
                        + '" onclick="elfSetLang(\'' + l + '\')">'
                        + LABELS[l] + '</button>';
                }).join('')
                + '</div>'
                : '';

            var themeBlock = showTheme
                ? '<button type="button" class="elf-theme-toggle" data-toggle-theme '
                + 'aria-label="Toggle theme" onclick="elfToggleTheme()"></button>'
                : '';

            var helpBlock = showHelp && helpHref
                ? '<a class="elf-btn elf-btn--subtle elf-btn--icon" href="' + helpHref + '" aria-label="Help">'
                + '<i class="fa-regular fa-circle-question" aria-hidden="true"></i></a>'
                : '';

            el.innerHTML =
                '<div class="elf-topbar">'
                + adminToggleBlock
                + backBlock
                + '<a class="elf-topbar__logo" href="' + logoHref + '">'
                + '<span class="elf-logo-mark">'
                + '<img src="' + logoSrc + '" alt="" onerror="this.style.display=\'none\'">'
                + '</span>'
                + '<span>'
                + '<span class="elf-topbar__title">' + title + '</span>'
                + subSpan('en', subEn)
                + subSpan('fr', subFr)
                + subSpan('rw', subRw)
                + '</span>'
                + '</a>'
                + '<div class="elf-topbar__spacer"></div>'
                + '<div class="elf-topbar__actions">'
                + langBlock + themeBlock + helpBlock
                + '</div>'
                + '</div>';

            applyTheme(getTheme());
            applyLang(currentLang);

            if (isAdmin) initSidebarInteractions();
        },

        refresh: function (selector) {
            var opts = _topbarOptions[selector];
            if (!opts) return;
            this.render(selector, opts);
        }
    };

    /* ── Toast helper ──────────────────────────────────────────── */
    window.elfToast = function (msg, type) {
        var container = document.querySelector('.elf-toasts');
        if (!container) {
            container = document.createElement('div');
            container.className = 'elf-toasts';
            document.body.appendChild(container);
        }
        var toast = document.createElement('div');
        toast.className = 'elf-toast' + (type ? ' elf-toast--' + type : '');
        toast.setAttribute('role', 'status');
        toast.textContent = msg;
        container.appendChild(toast);
        setTimeout(function () {
            toast.style.opacity = '0';
            toast.style.transition = 'opacity 200ms';
            setTimeout(function () { toast.remove(); }, 220);
        }, 3200);
    };

    /* ── Init ──────────────────────────────────────────────────── */
    function init() {
        applyTheme(getTheme());
        applyLang(getLang());

        var slot = document.querySelector('[data-elf-topbar]');
        if (slot && !slot.firstChild) {
            window.elfTopbar.render('[data-elf-topbar]', {
                title: slot.dataset.title || 'Ecole La Fontaine',
                subEn: slot.dataset.subEn || 'Portal',
                subFr: slot.dataset.subFr || slot.dataset.subEn || 'Portail',
                subRw: slot.dataset.subRw || slot.dataset.subEn || 'Urubuga',
                logoSrc: slot.dataset.logo || '../shared/assets/logo.png',
                logoHref: slot.dataset.logoHref || 'index.html',
                backHref: slot.dataset.back || null,
                helpHref: slot.dataset.help || null,
                admin: slot.dataset.admin === 'true'
            });
        }
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', init);
    } else {
        init();
    }
})();