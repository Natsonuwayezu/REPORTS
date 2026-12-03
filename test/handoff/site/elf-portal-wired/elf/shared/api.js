/* ELF shared/api.js: the only file that talks to the backend. Design files are untouched. */
(function () {
    'use strict';
    var API = 'https://jofgxbfhvfsninkzcaob.supabase.co/functions/v1/portal-api';
    var K = 'elf-token', S = 'elf-session';
    function get(k) { try { return sessionStorage.getItem(k); } catch (e) { return null; } }
    function set(k, v) { try { v == null ? sessionStorage.removeItem(k) : sessionStorage.setItem(k, v); } catch (e) { } }
    var q = new URLSearchParams(location.search);
    if (q.get('t')) {            // a new QR scan: keep the token in this tab only, start without a PIN session
        set(K, q.get('t')); set(S, null);
        try { history.replaceState(null, '', location.pathname); } catch (e) { }
    }
    function call(action, extra) {
        var body = Object.assign({ action: action, token: get(K) || '', session: get(S) || undefined }, extra || {});
        return fetch(API, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
            .then(function (r) { return r.json().then(function (j) { return r.status >= 500 ? { state: 'server_error' } : j; }); })
            .catch(function () { return { state: 'network_error' }; });
    }
    window.ELF = { call: call, setSession: function (s) { set(S, s); } };
})();
