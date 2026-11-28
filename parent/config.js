/* ═══════════════════════════════════════════════════════════════════
   ELF Parent Portal — parent/config.js
   The single source of truth for frontend settings.
   Configuration only: no logic. Nothing here is a secret. The parent
   site needs no API key, and everything in this file is visible to
   anyone who opens the page. Never put a password, a service key or
   student data in it. Visual design (colours, fonts, spacing) lives in
   shared/css/tokens.css, not here.

   PROVIDER MODE
   'live'   the real Parent API, through client.js. This is the
            production setting.
   'test'   sample data from provider-test.js. The portal shows a TEST
            banner and "[TEST]" in the page title.
   Only this file decides. Nothing in the address bar can change it.
   There is no fallback in either direction: an unreachable live
   backend shows an error, never sample data, and test mode never
   contacts the backend. A missing or invalid MODE stops the portal
   with a clear error screen.

   TO WORK WITH SAMPLE DATA     change MODE to 'test'.
   BEFORE DEPLOYING             MODE must be 'live', and
   parent/js/data/provider-test.js must not be on the server (it holds
   fake students, a test PIN and test tokens).

   READ BY
   client.js   PARENT_API_URL, REQUEST_TIMEOUT_MS
   i18n.js     LANGUAGES, PATHS.I18N, APP.BUILD
   shell.js    MODE, SCHOOL, PATHS, DIAGNOSTICS
   ═══════════════════════════════════════════════════════════════════ */
window.ELF_CONFIG = Object.freeze({

    /* 'live' | 'test' */
    MODE: 'live',

    /* Parent API (Supabase Edge Function): POST, JSON, no key or login
       header. */
    PARENT_API_URL: 'https://jofgxbfhvfsninkzcaob.supabase.co/functions/v1/portal-api',

    /* How long one API call may take before it counts as a network error. */
    REQUEST_TIMEOUT_MS: 20000,

    /* School identity, as verified. Do not change the spelling. */
    SCHOOL: Object.freeze({
        NAME: 'ECOLE LA FONTAINE',
        MOTTO: 'We excel',
        PLACE: 'Rubavu, Rwanda',
        WEBSITE: 'https://ecoleslafontaine.com',
        PHONE: '+250 788 534 320',
        SOCIAL_HANDLE: 'ecoleslafontaine'
    }),

    /* Languages: English, French and Kinyarwanda.
       DEFAULT   used when the visitor has not chosen one and the
                 browser's language is none of the three.
       FALLBACK  language shown when a line is missing in the chosen one. */
    LANGUAGES: Object.freeze({
        DEFAULT: 'en',
        FALLBACK: 'en',
        SUPPORTED: Object.freeze(['en', 'fr', 'rw']),
        NAMES: Object.freeze({ en: 'English', fr: 'Fran\u00e7ais', rw: 'Kinyarwanda' })
    }),

    /* Paths, relative to the pages in /parent/. */
    PATHS: Object.freeze({
        LOGO: '../shared/assets/logo.png',
        HOME: 'index.html',
        HELP: 'help.html',
        I18N: 'i18n/',
        TEST_PROVIDER: 'js/data/provider-test.js'
    }),

    APP: Object.freeze({
        NAME: 'Parent Portal',
        /* Change on every deploy (for example '2026-12-01') so browsers
           fetch fresh translation files. null = off. */
        BUILD: null
    }),

    /* Developer aids. Keep every switch false in production; they also
       do nothing unless MODE is 'test'. */
    DIAGNOSTICS: Object.freeze({
        /* List translation keys that no language file has, in the TEST
           banner. */
        MISSING_TRANSLATIONS: false
    })
});
