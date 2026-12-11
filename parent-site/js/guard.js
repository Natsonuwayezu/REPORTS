/* DevTools guard (deterrent). It cannot stop a determined person; real protection is the PIN and the server checks.
   Why the old one only fired after "Resume": a `debugger` statement on the page freezes the whole page, so the
   code that should react was frozen too. Now the `debugger` runs inside a background worker, which only freezes
   the worker. The page keeps running and notices the worker's heartbeat has stopped. Desktop only. */
(function () {
    if (/warn\.html$/.test(location.pathname)) return;
    var coarse = window.matchMedia && matchMedia('(pointer:coarse)').matches;
    if (coarse || /Android|iPhone|iPad|Mobile/i.test(navigator.userAgent)) return;

    var tripped = false, started = Date.now(), beat = Date.now(), hits = 0, worker = null;

    function trip() {
        if (tripped) return; tripped = true;
        try { sessionStorage.clear(); localStorage.clear(); } catch (e) {}
        try { if (worker) worker.terminate(); } catch (e) {}
        location.replace('warn.html');
    }

    /* 1. Worker heartbeat: paused worker = DevTools open with the debugger active */
    try {
        var src = 'setInterval(function(){postMessage(1)},250);' +
                  'setInterval(function(){(function(){debugger})()},400);';
        worker = new Worker(URL.createObjectURL(new Blob([src], { type: 'application/javascript' })));
        worker.onmessage = function () { beat = Date.now(); };
    } catch (e) { worker = null; }

    /* 2. Window-size gap (docked DevTools) */
    function sized() {
        return (window.outerWidth - window.innerWidth) > 160 || (window.outerHeight - window.innerHeight) > 160;
    }

    /* 3. Console probe: Chrome reads this getter only when the console is open */
    var probeSeen = false, probe = new Image();
    Object.defineProperty(probe, 'id', { get: function () { probeSeen = true; return ''; } });

    /* 4. Timing fallback when workers are not available */
    function slowDebugger() {
        var t = performance.now(); (function () { debugger; })();
        return performance.now() - t > 100;
    }

    function check() {
        if (tripped || Date.now() - started < 1500) return;
        var open = false;
        if (document.visibilityState === 'visible') {
            if (worker && Date.now() - beat > 1500) open = true;
            if (!worker && slowDebugger()) open = true;
        }
        if (sized()) open = true;
        probeSeen = false; console.debug(probe); console.clear();
        if (probeSeen) open = true;
        hits = open ? hits + 1 : 0;
        if (hits >= 2) trip();
    }
    setInterval(check, 500);
    /* a hidden or sleeping tab must not look like a paused worker */
    document.addEventListener('visibilitychange', function () { beat = Date.now(); hits = 0; });

    /* 5. Block the usual shortcuts and the right-click menu (not on form fields) */
    document.addEventListener('keydown', function (e) {
        var k = (e.key || '').toLowerCase(), c = e.ctrlKey || e.metaKey;
        if (e.key === 'F12' || (c && e.shiftKey && 'ijc'.indexOf(k) > -1) || (c && (k === 'u' || k === 's')) || (e.metaKey && e.altKey && 'iuj'.indexOf(k) > -1)) {
            e.preventDefault(); e.stopPropagation();
        }
    }, true);
    document.addEventListener('contextmenu', function (e) {
        if (!/^(INPUT|TEXTAREA)$/.test((e.target && e.target.tagName) || '')) e.preventDefault();
    }, true);
})();
