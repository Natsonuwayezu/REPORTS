/* Light DevTools guard. Deterrent only: it cannot truly stop a determined user.
   Desktop only (phones/tablets skipped to avoid false alarms); needs 2 hits in a row. */
(function () {
    if (/warn\.html$/.test(location.pathname)) return;
    var coarse = window.matchMedia && matchMedia('(pointer:coarse)').matches;
    if (coarse || /Android|iPhone|iPad|Mobile/i.test(navigator.userAgent)) return;
    var hits = 0, tripped = false;
    function trip() {
        if (tripped) return; tripped = true;
        try { sessionStorage.clear(); localStorage.clear(); } catch (e) {}
        location.replace('warn.html');
    }
    function check() {
        var open = false;
        var dw = window.outerWidth - window.innerWidth, dh = window.outerHeight - window.innerHeight;
        if (dw > 160 || dh > 160) open = true;
        var t = performance.now(); (function () { debugger; })();
        if (performance.now() - t > 100) open = true;
        hits = open ? hits + 1 : 0;
        if (hits >= 2) trip();
    }
    setTimeout(check, 500);
    setInterval(check, 1000);
})();
