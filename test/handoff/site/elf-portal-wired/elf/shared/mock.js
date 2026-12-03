/* ═══════════════════════════════════════════════════════════════════
   ELF — shared/mock.js
   Mockup behaviour: theme, language, topbar renderer, toasts.
   No API calls. Safe to swap for real logic later.
   ═══════════════════════════════════════════════════════════════════ */
(function () {
    'use strict';

    /* ── Theme ─────────────────────────────────────────────────── */
    var THEME_KEY = 'elf-theme';
    function getTheme() {
        var stored = null;
        try { stored = sessionStorage.getItem(THEME_KEY); } catch (e) { }
        if (stored === 'light' || stored === 'dark') return stored;
        return window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches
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
            btn.setAttribute('aria-pressed', btn.dataset.setLang === lang ? 'true' : 'false');
        });
        document.querySelectorAll('[data-lang]').forEach(function (el) {
            el.hidden = el.dataset.lang !== lang;
        });
        window.dispatchEvent(new CustomEvent('elf:lang', { detail: { lang: lang } }));
    }
    window.elfSetLang = applyLang;
    window.elfGetLang = getLang;

    /* ── Topbar renderer ───────────────────────────────────────── */
    window.elfTopbar = {
        render: function (selector, opts) {
            opts = opts || {};
            var el = document.querySelector(selector);
            if (!el) return;
            var logoSrc = opts.logoSrc || '../shared/assets/logo.png';
            var title = opts.title || 'Ecole La Fontaine';
            var subEn = opts.subEn || 'Portal';
            var subFr = opts.subFr || subEn;
            var subRw = opts.subRw || subEn;
            var backHref = opts.backHref || null;
            var helpHref = opts.helpHref || null;
            var showLang = opts.showLang !== false;
            var showTheme = opts.showTheme !== false;
            var showHelp = opts.showHelp !== false;

            var backBlock = backHref
                ? '<a class="elf-btn elf-btn--subtle elf-btn--icon" href="' + backHref + '" aria-label="Back">'
                + '<i class="fa-solid fa-arrow-left" aria-hidden="true"></i></a>'
                : '';

            var langBlock = showLang
                ? '<div class="elf-lang" role="group" aria-label="Language">'
                + LANGS.map(function (l) {
                    return '<button type="button" class="elf-lang__btn" data-set-lang="' + l
                        + '" aria-pressed="false" onclick="elfSetLang(\'' + l + '\')">'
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
                + backBlock
                + '<a class="elf-topbar__logo" href="index.html">'
                + '<span class="elf-logo-mark">'
                + '<img src="' + logoSrc + '" alt="" onerror="this.style.display=\'none\'">'
                + '</span>'
                + '<span>'
                + '<span class="elf-topbar__title">' + title + '</span>'
                + '<span class="elf-topbar__sub" data-lang="en">' + subEn + '</span>'
                + '<span class="elf-topbar__sub" data-lang="fr" hidden>' + subFr + '</span>'
                + '<span class="elf-topbar__sub" data-lang="rw" hidden>' + subRw + '</span>'
                + '</span>'
                + '</a>'
                + '<div class="elf-topbar__spacer"></div>'
                + '<div class="elf-topbar__actions">'
                + langBlock + themeBlock + helpBlock
                + '</div>'
                + '</div>';

            applyTheme(getTheme());
            applyLang(getLang());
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
                backHref: slot.dataset.back || null,
                helpHref: slot.dataset.help || null
            });
        }
    }
    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', init);
    } else {
        init();
    }
})();