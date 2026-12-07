/* ═══════════════════════════════════════════════════════════════════
   ELF Parent Portal — parent/js/page.js
   The shared page kit used by every parent page.

   WHAT IT GIVES A PAGE
     ElfPage.start(fn)            run fn(app, ElfPage) once the shell is
                                  ready; a crash shows a calm error
                                  screen instead of a blank page
     ElfPage.mount(region, node)  swap a region's content and announce it
     ElfPage.stateScreen(code, o) the luxury state card (see below)
     ElfPage.skeleton()           loading card in the same shape
     ElfPage.crest()              the seal / school name / motto block
     ElfPage.contact()            call and website links from config.js
     ElfPage.classify(result)     what a provider result means
     ElfPage.go(page, params)     safe navigation between pages
     ElfPage.url(page, params)    the same, returning the address
     ElfPage.h(tag, attrs, kids)  build an element (text only)
     ElfPage.icon(name, size)     thin-line inline SVG icons

   STATE SCREENS  stateScreen(code, options)
     codes: paused  not_found  locked  inactive  rate_limited
            network_error  server_error  protected
     options: { message }        text to show instead of the default body
                                 (the paused message from the backend)
              { student }        limited student shown on 'inactive'
              { onRetry }        adds a retry button (network/server)
              { onEnterPin }     button on 'protected'
     Every screen shows the school's call and website links when
     config.js has them. Wording is neutral: it never says why.

   ROUTING  (one rule for all pages)
     A page that receives a provider result calls classify(result):
       { kind: 'ok' }
       { kind: 'pin' }                     → go('pin', { next: page })
       { kind: 'state', state }            → show the state screen
       { kind: 'error' }                   → state screen 'server_error'
                                              (never shows details)
     A missing link (error 'missing_token') is shown as not_found.

   SAFETY
   Everything is written with textContent or setAttribute, never as
   HTML. go() accepts only the known page names; the only query values
   it will write are short, plain tokens. No token, PIN, session or
   student data is ever put in an address.

   LOADING
   Classic script, ES5, window.ElfPage. Load after shell.js and i18n.js.
   ═══════════════════════════════════════════════════════════════════ */
(function (root) {
    'use strict';

    var PAGES = ['index', 'landing', 'pin', 'select', 'report-term', 'report-midterm', 'report-annual', 'details-term',
        'details-annual', 'more-info', 'request-change', 'my-requests', 'blocked', 'help'];
    var SVG_NS = 'http://www.w3.org/2000/svg';
    var PLAIN = /^[A-Za-z0-9_-]{1,32}$/;

    /* ── helpers ─────────────────────────────────────────────────── */
    function cfg() { return root.ELF_CONFIG || {}; }
    function school() { return cfg().SCHOOL || {}; }
    function i18n() { return root.ElfI18n || null; }
    function tx(key, params) { var i = i18n(); return i ? i.t(key, params) : key; }

    function h(tag, attrs, kids) {
        var node = document.createElement(tag);
        if (attrs) Object.keys(attrs).forEach(function (k) {
            var v = attrs[k];
            if (v === null || v === undefined || v === false) return;
            if (k === 'text') node.textContent = v;
            else if (k === 'cls') node.className = v;
            else if (typeof v === 'function' && k.indexOf('on') === 0) node.addEventListener(k.slice(2), v);
            else node.setAttribute(k, v === true ? '' : v);
        });
        (kids || []).forEach(function (c) { if (c) node.appendChild(c); });
        return node;
    }

    /* ── thin-line icons (24 × 24, 1.5 stroke) ───────────────────── */
    var ICONS = {
        lock: [['rect', { x: 5, y: 11, width: 14, height: 9, rx: 1.5 }], ['path', { d: 'M8 11V8a4 4 0 0 1 8 0v3' }], ['path', { d: 'M12 15v2' }]],
        pause: [['circle', { cx: 12, cy: 12, r: 9 }], ['path', { d: 'M10 9v6M14 9v6' }]],
        link: [['path', { d: 'M10 14a4 4 0 0 0 5.7.3l2-2a4 4 0 0 0-5.7-5.7l-.8.8' }], ['path', { d: 'M14 10a4 4 0 0 0-5.7-.3l-2 2a4 4 0 0 0 5.7 5.7l.8-.8' }], ['path', { d: 'M4 4l16 16' }]],
        shield: [['path', { d: 'M12 3l7 3v5.5c0 4.7-3.2 8-7 9.5-3.8-1.5-7-4.8-7-9.5V6z' }], ['path', { d: 'M9 12.2l2.2 2.2L15.2 10' }]],
        archive: [['rect', { x: 3, y: 4, width: 18, height: 4, rx: 1 }], ['path', { d: 'M5 8v11h14V8M10 12h4' }]],
        clock: [['circle', { cx: 12, cy: 12, r: 9 }], ['path', { d: 'M12 7v5l3 2' }]],
        wifioff: [['path', { d: 'M3 3l18 18' }], ['path', { d: 'M5.6 11.4A10 10 0 0 1 10 9.3M14 9.4a10 10 0 0 1 4.4 2M8.5 15.3a5.5 5.5 0 0 1 4.5-1.1M16 14.4' }], ['path', { d: 'M12 19h.01' }]],
        alert: [['path', { d: 'M12 3.5l9.5 16.5h-19z' }], ['path', { d: 'M12 10v4.5M12 17.5h.01' }]],
        arrow: [['path', { d: 'M5 12h14M13 6l6 6-6 6' }]],
        phone: [['path', { d: 'M5 4h3.5l1.8 4.6-2.2 1.4a11 11 0 0 0 5.9 5.9l1.4-2.2L20 15.5V19a2 2 0 0 1-2 2A15.5 15.5 0 0 1 3 6a2 2 0 0 1 2-2z' }]],
        globe: [['circle', { cx: 12, cy: 12, r: 9 }], ['path', { d: 'M3 12h18M12 3c2.5 2.6 3.8 5.6 3.8 9s-1.3 6.4-3.8 9c-2.5-2.6-3.8-5.6-3.8-9S9.5 5.6 12 3z' }]],
        keyhole: [['rect', { x: 5, y: 10.5, width: 14, height: 10, rx: 1.5 }], ['path', { d: 'M8 10.5V8a4 4 0 0 1 8 0v2.5' }], ['circle', { cx: 12, cy: 15.2, r: 1.2 }]]
    };

    function icon(name, size) {
        var s = String(size || 20);
        var svg = document.createElementNS(SVG_NS, 'svg');
        svg.setAttribute('viewBox', '0 0 24 24');
        svg.setAttribute('width', s);
        svg.setAttribute('height', s);
        svg.setAttribute('fill', 'none');
        svg.setAttribute('stroke', 'currentColor');
        svg.setAttribute('stroke-width', '1.5');
        svg.setAttribute('stroke-linecap', 'round');
        svg.setAttribute('stroke-linejoin', 'round');
        svg.setAttribute('aria-hidden', 'true');
        svg.setAttribute('focusable', 'false');
        (ICONS[name] || []).forEach(function (part) {
            var node = document.createElementNS(SVG_NS, part[0]);
            Object.keys(part[1]).forEach(function (k) { node.setAttribute(k, part[1][k]); });
            svg.appendChild(node);
        });
        return svg;
    }

    /* ── routing ─────────────────────────────────────────────────── */
    function url(page, params) {
        if (PAGES.indexOf(page) === -1) return null;
        var q = [];
        var p = params || {};
        var ok = true;
        Object.keys(p).forEach(function (k) {
            if (p[k] === undefined || p[k] === null) return;
            var v = String(p[k]);
            if (!PLAIN.test(k) || !PLAIN.test(v)) { ok = false; return; }
            q.push(encodeURIComponent(k) + '=' + encodeURIComponent(v));
        });
        if (!ok) return null;
        return page + '.html' + (q.length ? '?' + q.join('&') : '');
    }

    /* go(page, params) → true when it navigated. Unknown pages and
       unsafe values are refused. */
    function go(page, params) {
        var u = url(page, params);
        if (!u) return false;
        root.location.assign(u);
        return true;
    }

    /* classify(result) → { kind: 'ok' | 'pin' | 'state' | 'error', state? } */
    function classify(result) {
        if (!result || typeof result !== 'object') return { kind: 'error' };
        if (typeof result.error === 'string') {
            return result.error === 'missing_token' ? { kind: 'state', state: 'not_found' } : { kind: 'error' };
        }
        var s = result.state;
        if (s === 'ok') return { kind: 'ok' };
        if (s === 'pin_required') return { kind: 'pin' };
        if (['paused', 'not_found', 'locked', 'inactive', 'rate_limited', 'network_error', 'server_error'].indexOf(s) !== -1) {
            return { kind: 'state', state: s };
        }
        return { kind: 'error' };
    }

    /* ── crest, frame, contact ───────────────────────────────────── */
    function initials(name) {
        var words = String(name || '').split(/\s+/).filter(function (w) { return w.length > 0; });
        return words.map(function (w) { return w.charAt(0); }).join('').slice(0, 3).toUpperCase();
    }

    function frame() {
        return [h('div', { cls: 'pp-frame', 'aria-hidden': 'true' }), h('div', { cls: 'pp-scan', 'aria-hidden': 'true' })];
    }

    function crest() {
        var s = school();
        var logo = (cfg().PATHS || {}).LOGO;
        var seal = h('div', { cls: 'pp-seal', 'aria-hidden': 'true' }, [h('span', { cls: 'pp-seal__mono', text: initials(s.NAME) })]);
        if (typeof logo === 'string' && logo) {
            var img = h('img', { src: logo, alt: '' });
            img.addEventListener('error', function () { img.setAttribute('hidden', ''); });
            seal.appendChild(img);
        }
        return h('header', { cls: 'pp-crest' }, [
            seal,
            h('p', { cls: 'pp-school', text: s.NAME || '' }),
            s.MOTTO ? h('p', { cls: 'pp-motto', text: s.MOTTO }) : null,
            h('p', { cls: 'pp-eyebrow', text: tx('portal.subtitle') })
        ]);
    }

    /* Call and website links, only for what config.js provides. */
    function contact() {
        var s = school();
        var links = [];
        if (typeof s.PHONE === 'string' && /\d/.test(s.PHONE)) {
            links.push(h('a', { cls: 'pp-link', href: 'tel:' + s.PHONE.replace(/[^\d+]/g, '') }, [
                icon('phone', 20),
                h('span', null, [document.createTextNode(tx('common.call_office') + ' · ' + s.PHONE)])
            ]));
        }
        if (typeof s.WEBSITE === 'string' && /^https:\/\//i.test(s.WEBSITE)) {
            links.push(h('a', { cls: 'pp-link', href: s.WEBSITE, target: '_blank', rel: 'noopener noreferrer' }, [
                icon('globe', 20),
                h('span', { text: tx('common.visit_website') + ' · ' + s.WEBSITE.replace(/^https:\/\//i, '').replace(/\/$/, '') })
            ]));
        }
        return links.length ? h('nav', { cls: 'pp-contact', 'aria-label': tx('common.contact_office') }, links) : null;
    }

    /* ── state screens ───────────────────────────────────────────── */
    var STATE_VIEW = {
        paused: { icon: 'pause', title: 'state.paused.title', body: 'state.paused.body' },
        not_found: { icon: 'link', title: 'state.not_found.title', body: 'state.not_found.body' },
        locked: { icon: 'shield', title: 'state.locked.title', body: 'state.locked.body' },
        inactive: { icon: 'archive', title: 'state.inactive.title', body: 'state.inactive.body' },
        rate_limited: { icon: 'clock', title: 'state.rate_limited.title', body: 'state.rate_limited.body' },
        network_error: { icon: 'wifioff', title: 'state.network_error.title', body: 'state.network_error.body' },
        server_error: { icon: 'alert', title: 'state.server_error.title', body: 'state.server_error.body' },
        protected: { icon: 'keyhole', title: 'landing.protected_title', body: 'landing.protected_body' }
    };

    /* A small read-only block for the limited student shown on 'inactive'. */
    function miniStudent(st) {
        var rows = [];
        function row(labelKey, value, mono) {
            if (typeof value !== 'string' || !value) return;
            rows.push(h('div', { cls: 'pp-row' }, [
                h('dt', { cls: 'pp-label', text: tx(labelKey) }),
                h('dd', { cls: 'pp-value' + (mono ? ' pp-value--mono' : ''), text: value })
            ]));
        }
        row('landing.student', st.name);
        row('landing.class', st.class_name);
        row('landing.student_code', st.student_code, true);
        return rows.length ? h('dl', { cls: 'pp-sub' }, rows) : null;
    }

    function stateScreen(code, o) {
        o = o || {};
        var v = STATE_VIEW[code] || STATE_VIEW.server_error;
        var body = typeof o.message === 'string' && o.message ? o.message : tx(v.body);
        var titleId = 'pp-title-' + code;
        var actions = [];

        if (code === 'protected' && typeof o.onEnterPin === 'function') {
            var pin = h('button', { type: 'button', cls: 'elf-btn elf-btn--primary elf-btn--lg elf-btn--full pp-cta' }, [
                h('span', { text: tx('state.pin_required.action') }), icon('arrow', 18)
            ]);
            pin.addEventListener('click', o.onEnterPin);
            actions.push(pin);
        }
        if (typeof o.onRetry === 'function') {
            var retry = h('button', { type: 'button', cls: 'elf-btn elf-btn--primary elf-btn--lg elf-btn--full pp-cta' }, [h('span', { text: tx('common.retry') })]);
            var used = false;
            retry.addEventListener('click', function () {
                if (used) return;
                used = true;
                retry.setAttribute('disabled', '');
                retry.setAttribute('aria-busy', 'true');
                o.onRetry();
            });
            actions.push(retry);
        }

        var kids = [
            h('div', { cls: 'pp-emblem', 'aria-hidden': 'true' }, [icon(v.icon, 30)]),
            h('h1', { cls: 'pp-title', id: titleId, text: tx(v.title) }),
            h('p', { cls: 'pp-text', text: body })
        ];
        if (code === 'inactive' && o.student) kids.push(miniStudent(o.student));

        return h('section', { cls: 'pp pp--state', 'aria-labelledby': titleId, 'data-state': code }, frame().concat([
            crest(),
            h('div', { cls: 'pp-rule' }),
            h('div', { cls: 'pp-body' }, kids),
            actions.length ? h('div', { cls: 'pp-actions' }, actions) : null,
            contact()
        ]));
    }

    /* A loading card in the card's own shape: no layout jump later. */
    function skeleton() {
        var rows = [];
        for (var i = 0; i < 5; i++) {
            rows.push(h('div', { cls: 'pp-skel-row' }, [h('div', { cls: 'elf-skel pp-skel-line' }), h('div', { cls: 'elf-skel pp-skel-line' })]));
        }
        return h('section', { cls: 'pp pp--skeleton', 'aria-hidden': 'true' }, [
            h('div', { cls: 'pp-frame' }),
            h('header', { cls: 'pp-crest' }, [
                h('div', { cls: 'pp-seal' }),
                h('div', { cls: 'elf-skel pp-skel-line', style: null }),
            ]),
            h('div', { cls: 'pp-rule' }),
            h('div', { cls: 'pp-body' }, [h('div', { cls: 'elf-skel pp-skel-line' }), h('div', { cls: 'elf-skel pp-skel-name' }), h('div', { cls: 'pp-list' }, rows)]),
            h('div', { cls: 'pp-actions' }, [h('div', { cls: 'elf-skel pp-skel-btn' })])
        ]);
    }

    /* ── mounting and starting ───────────────────────────────────── */
    function mount(region, node) {
        var r = typeof region === 'string' ? document.querySelector(region) : region;
        if (!r) return null;
        while (r.firstChild) r.removeChild(r.firstChild);
        if (node) r.appendChild(node);
        r.removeAttribute('aria-busy');
        var title = node && node.querySelector ? node.querySelector('h1') : null;
        if (title && root.ElfShell) root.ElfShell.ui.announce(title.textContent);
        return node;
    }

    function start(fn) {
        if (!root.ElfShell) return;
        root.ElfShell.ready.then(function (app) {
            if (!app || !app.ok) return;
            try { fn(app, api); } catch (e) {
                var r = document.getElementById('main');
                if (r) mount(r, stateScreen('server_error'));
            }
        });
    }

    var api = Object.freeze({
        start: start,
        mount: mount,
        stateScreen: stateScreen,
        skeleton: skeleton,
        crest: crest,
        frame: frame,
        contact: contact,
        classify: classify,
        go: go,
        url: url,
        h: h,
        icon: icon,
        PAGES: PAGES.slice()
    });
    root.ElfPage = api;
})(window);
