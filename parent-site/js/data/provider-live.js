/* ═══════════════════════════════════════════════════════════════════
   ELF Parent Portal — parent/js/data/provider-live.js
   The live data provider: the real Parent API, through client.js.

   ONE INTERFACE, TWO PROVIDERS
   provider-live.js and provider-test.js expose exactly the same eight
   methods with the same arguments and the same results, so no page
   needs to know which one is active:

     landing()                      → Promise<result>
     verifyPin(pin)                 → Promise<result>
     years()                        → Promise<result>
     report(academicYear, term)     → Promise<result>
     details(academicYear, term)    → Promise<result>
     moreInfo()                     → Promise<result>
     requestChange(data)            → Promise<result>
          data = { field, requested_value, note?, guardian_id? }
     myRequests()                   → Promise<result>

   Every promise resolves; none rejects. A result is either
     { state: '…', …backend fields }   an application state, exactly as
                                       the backend sent it, or one made
                                       from HTTP (rate_limited,
                                       server_error, network_error)
     { error: '…', … }                 a failure that is not a visitor
                                       state (see client.js)
   Shapes follow contract.js. verifyPin never returns the session: it
   is handed to the session module on the way (client.js does that).

   WHAT THIS FILE DOES
   Hands each call to the matching client.js method, unchanged, and
   returns what comes back, untouched.

   WHAT THIS FILE DOES NOT DO
   No fetch, no URL, no token or session handling (client.js and
   session.js own those), no calculation, no masking, no fallback to
   fake data, no storage, no logging. If client.js is missing the
   result is { error: 'client_not_configured' }, never invented data.
   There are no test tokens, test PINs or fixtures in this file.

   PROVIDER SELECTION
   Not done here. Whatever chooses between the live and the test
   provider (a future config.js mode) must pick one explicitly:
   there is no automatic fallback from live to test.

   LOADING
   Classic script, ES5. Needs client.js loaded first (window.ElfClient).
   Exposes window.ElfProviderLive. Also exports itself with
   module.exports for Node tests.
   ═══════════════════════════════════════════════════════════════════ */
(function (root) {
    'use strict';

    var injectedClient = null;

    /* Test hook: use another client object with the same eight
       methods. Pages never call this. */
    function configure(opts) {
        opts = opts || {};
        injectedClient = opts.client || null;
    }

    function getClient() {
        if (injectedClient) return injectedClient;
        if (root.ElfClient) return root.ElfClient;
        if (typeof require === 'function') {
            try { return require('./client.js'); } catch (e) { /* not available */ }
        }
        return null;
    }

    /* Calls client[method](args…). Always resolves. A missing client
       or an unexpected exception becomes an { error } result, never
       data and never a rejection. */
    function delegate(method, args) {
        return Promise.resolve().then(function () {
            var client = getClient();
            if (!client || typeof client[method] !== 'function') {
                return { error: 'client_not_configured', missing: ['client'] };
            }
            return client[method].apply(client, args);
        }).then(null, function () {
            return { error: 'client_failure' };
        });
    }

    function landing() { return delegate('landing', []); }
    function verifyPin(pin) { return delegate('verifyPin', [pin]); }
    function years() { return delegate('years', []); }
    function report(academicYear, term) { return delegate('report', [academicYear, term]); }
    function details(academicYear, term) { return delegate('details', [academicYear, term]); }
    function moreInfo() { return delegate('moreInfo', []); }
    function requestChange(data) { return delegate('requestChange', [data]); }
    function myRequests() { return delegate('myRequests', []); }

    var api = Object.freeze({
        kind: 'live',
        landing: landing,
        verifyPin: verifyPin,
        years: years,
        report: report,
        details: details,
        moreInfo: moreInfo,
        requestChange: requestChange,
        myRequests: myRequests,
        configure: configure
    });

    if (typeof module !== 'undefined' && module.exports) {
        module.exports = api;
    } else {
        root.ElfProviderLive = api;
    }
})(typeof window !== 'undefined' ? window : this);
