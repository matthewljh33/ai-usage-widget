'use strict';

(function () {
  const { logoSvg } = window.Logos;
  const F = window.Fmt;
  const app = document.getElementById('app');
  let state = null;
  let expanded = false;
  let opensUp = false;
  let opensLeft = false;

  // Width shared by the detail card and, when it is open, the widget itself (see widget.css --pw).
  const PW = 480;
  const CARD_GAP = 14;
  document.documentElement.style.setProperty('--pw', PW + 'px');

  // ---------- data ----------

  function left(used) {
    return used == null ? null : Math.max(0, Math.min(100, 100 - used));
  }

  function views() {
    if (!state) return [];
    const enabled = state.accounts.filter((a) => a.enabled);
    const perService = {};
    enabled.forEach((a) => { perService[a.service] = (perService[a.service] || 0) + 1; });
    return enabled
      .map((a) => {
        const s = state.usage[a.id] || { status: 'idle' };
        const u = s.usage || null;
        return {
          id: a.id,
          name: a.providerName,
          label: a.label,
          // Two accounts of one service look the same in the small layouts; the first
          // letter of each name tells them apart there.
          initial: perService[a.service] > 1 && a.label ? Array.from(a.label.trim())[0].toUpperCase() : '',
          logo: a.logo,
          local: a.providerKind === 'local',
          plan: (u && u.plan) || a.plan,
          status: s.status,
          error: s.error,
          updatedAt: s.updatedAt,
          usage: u,
          stale: Boolean(u) && (s.status === 'error' || s.status === 'login'),
          // Everything on screen is the amount LEFT: 100% = untouched, full gauge.
          five: u && u.fiveHour ? left(u.fiveHour.usedPercent) : null,
          week: u && u.weekly ? left(u.weekly.usedPercent) : null,
          fiveReset: u && u.fiveHour ? u.fiveHour.resetsAt : null,
          weekReset: u && u.weekly ? u.weekly.resetsAt : null,
          extras: ((u && u.extras) || []).map((e) => Object.assign({}, e, { left: left(e.usedPercent) }))
        };
      });
  }

  // ---------- small pieces ----------

  // The TO ME mark (four rising bars) doubles as the drag handle in every layout.
  const grip = (cls) => '<div class="grip drag' + (cls ? ' ' + cls : '') + '" title="끌어서 이동"><span class="mark"><i></i><i></i><i></i><i></i></span></div>';

  // data-g / data-v mark a gauge and its value, so a drop can be animated after render.
  const gk = (key, p) => (key && p != null ? ' data-g="' + key + '" data-v="' + p + '"' : '');

  function tickRow(p, n, cls, key) {
    const t = F.ticks(p == null ? 0 : p, n);
    return '<span class="' + cls + '"' + gk(key, p) + '>' + t.map((c) => '<i style="background:' + c + '"></i>').join('') + '</span>';
  }

  function line(p, width, cls, key) {
    const w = p == null ? 0 : Math.min(100, p);
    return '<span class="line ' + (cls || '') + '" style="width:' + width + '"' + gk(key, p) + '><i style="width:' + w + '%;background:' + F.fillColor(p || 0) + '"></i></span>';
  }

  function pctText(p, key) {
    return '<span style="color:' + (p == null ? 'var(--muted)' : F.textColor(p)) + '"' + (key && p != null ? ' data-n="' + key + '" data-v="' + p + '"' : '') + '>' + F.round(p) + '<small class="pc">%</small></span>';
  }

  function statusChip(v) {
    if (v.status === 'login') return '<button class="chip nodrag" data-action="login" data-id="' + v.id + '"' + (v.local ? ' title="CLI에서 로그인하는 방법 보기"' : '') + '>' + (v.local ? '로그인 방법' : '로그인') + '</button>';
    if (v.status === 'error') return '<button class="chip err nodrag" data-action="settings" title="' + F.esc(v.error) + '">오류</button>';
    return '<span class="pct muted">…</span>';
  }

  // Logo plus, when needed, the name's first letter (small layouts).
  function mark(v, size) {
    return logoSvg(v.logo, size) + (v.initial ? '<span class="ini">' + F.esc(v.initial) + '</span>' : '');
  }

  function who(v, size) {
    return logoSvg(v.logo, size) + '<span>' + F.esc(v.name) + '</span>' + (v.label ? '<span class="muted" style="font-weight:400">' + F.esc(v.label) + '</span>' : '');
  }

  // ---------- detail panel (shared by the slim layouts) ----------

  function panel(vs, now) {
    const rows = vs.map((v) => {
      if (!v.usage) {
        const msg = v.status === 'login' ? '로그인이 필요합니다' : v.status === 'error' ? F.esc(v.error) : '불러오는 중…';
        const btn = v.status === 'login' ? '<button class="link" data-action="login" data-id="' + v.id + '">' + (v.local ? '로그인 방법' : '로그인') + '</button>' : '';
        return '<div class="row msgrow"><div class="who">' + who(v, 14) + '<span class="msg">' + msg + '</span></div>' + btn + '</div>';
      }
      const extras = v.extras.map((e) => '<div class="extra"><span>' + F.esc(e.label) + ' ' + pctText(e.left) + '</span><span>' + (F.weekday(e.resetsAt, now) || '—') + ' 초기화</span></div>').join('');
      const staleNote = v.stale ? '<span class="sub" style="color:var(--warn)">' + (v.status === 'login' ? '로그인 필요' : '갱신 실패') + '</span>' : '';
      return '<div class="row' + (v.stale ? ' stale' : '') + '">' +
        '<div style="display:flex;flex-direction:column;gap:6px;min-width:0">' +
          '<div class="who">' + who(v, 14) + '</div>' +
          '<span class="big" style="color:' + (v.five == null ? 'var(--muted)' : F.textColor(v.five)) + '"' + (v.five != null ? ' data-n="' + v.id + ':p5n" data-v="' + v.five + '"' : '') + '>' + F.round(v.five) + '<small>%<span class="left">남음</span></small></span>' +
          (v.plan ? '<span class="sub plan">' + F.esc(String(v.plan).toUpperCase()) + '</span>' : '') + staleNote +
        '</div>' +
        '<div class="meterbox">' +
          '<div style="display:flex;flex-direction:column;gap:6px"><div class="meterhead"><span>5H</span><span>' + (F.clock(v.fiveReset, now) || '—') + ' 초기화</span></div>' + tickRow(v.five, 20, 'wide', v.id + ':p5') + '</div>' +
          '<div style="display:flex;flex-direction:column;gap:6px"><div class="meterhead"><span>WEEK ' + pctText(v.week, v.id + ':pwn') + '</span><span>' + (F.weekday(v.weekReset, now) || '—') + ' 초기화</span></div>' + line(v.week, '100%', 'thick', v.id + ':pw') + '</div>' +
          extras +
        '</div></div>';
    }).join('');
    return '<div class="panel surface">' +
      '<div class="phead"><span class="wordmark"><b>TO ME</b><span>Token Meter</span></span><button class="link" data-action="settings">설정</button></div>' +
      (rows || '<div class="row"><div class="msg">추가된 계정이 없습니다</div><div></div></div>') +
      '</div>';
  }

  // ---------- layouts ----------

  function emptyBar() {
    return '<div class="bar surface">' + grip() + '<button class="add nodrag" data-action="settings">+ 계정 추가</button></div>';
  }

  function barLayout(vs, now) {
    if (!vs.length) return emptyBar();
    const items = vs.map((v) => {
      if (!v.usage) return '<span class="item">' + mark(v, 15) + statusChip(v) + '</span>';
      return '<span class="item' + (v.stale ? ' stale' : '') + '" title="' + F.esc(v.name + ' ' + (v.label || '')) + '">' + mark(v, 15) +
        '<span class="meters">' + tickRow(v.five, 10, 'ticks', v.id + ':b5') + line(v.week, '68px', '', v.id + ':bw') + '</span>' +
        '<span class="pct">' + pctText(v.five, v.id + ':b5n') + '</span></span>';
    }).join('');
    return '<div class="bar surface">' + grip() +
      '<div class="bar-hit hit nodrag" role="button" tabindex="0" aria-expanded="' + expanded + '" data-action="toggle">' + items + '</div></div>' +
      (expanded ? panel(vs, now) : '');
  }

  function iconsLayout(vs, now) {
    if (!vs.length) return emptyBar();
    const tiles = vs.map((v) => {
      // Two rings: inner = 5-hour limit, outer = weekly limit.
      const ring = (x, size, rx, pct, key) => {
        const color = v.usage ? F.fillColor(pct || 0) : (v.status === 'login' ? 'var(--warn)' : 'var(--off)');
        const dash = v.usage ? (pct || 0) + ' 100' : (v.status === 'login' ? '3 3' : '0 100');
        return '<rect x="' + x + '" y="' + x + '" width="' + size + '" height="' + size + '" rx="' + rx + '" fill="none" stroke="rgba(255,255,255,0.10)" stroke-width="2"/>' +
          '<rect x="' + x + '" y="' + x + '" width="' + size + '" height="' + size + '" rx="' + rx + '" fill="none" stroke="' + color + '" stroke-width="2" stroke-linecap="round" pathLength="100" stroke-dasharray="' + dash + '"' + (v.usage ? gk(key, pct || 0) : '') + '/>';
      };
      return '<span class="tile' + (v.stale ? ' stale' : '') + '" title="' + F.esc(v.name + ' ' + (v.label || '') + ' 남은 한도 5시간 ' + F.round(v.five) + '% · 주간 ' + F.round(v.week) + '%') + '">' +
        '<svg class="frame" width="38" height="38" viewBox="0 0 38 38"><rect x="1" y="1" width="36" height="36" rx="11" fill="#161617"/>' +
          ring(1, 36, 11, v.week, v.id + ':iw') + ring(5, 28, 8, v.five, v.id + ':i5') + '</svg>' +
        '<span class="logo">' + logoSvg(v.logo, 14) + '</span>' + (v.initial ? '<span class="ini badge">' + F.esc(v.initial) + '</span>' : '') + '</span>';
    }).join('');
    return '<div class="pill surface">' + grip() + '<div class="nodrag hit" style="display:flex;gap:8px;cursor:pointer" role="button" tabindex="0" data-action="toggle">' + tiles + '</div></div>' +
      (expanded ? panel(vs, now) : '');
  }

  function numbersLayout(vs, now) {
    if (!vs.length) return emptyBar();
    const items = vs.map((v) => '<span class="n" title="' + F.esc(v.name + ' ' + (v.label || '')) + '">' + mark(v, 12) + pctText(v.five, v.id + ':n5') + '<span style="color:#5A5A5F">/</span>' + pctText(v.week, v.id + ':nw') + '</span>').join('<span class="nsep"></span>');
    return '<div class="numbers surface">' + grip() + '<div class="nodrag hit" style="display:flex;align-items:center;gap:12px;cursor:pointer" role="button" tabindex="0" data-action="toggle">' + items + '</div></div>' +
      (expanded ? panel(vs, now) : '');
  }

  function compactLayout(vs, now) {
    const rows = vs.map((v) => {
      if (!v.usage) return '<div class="crow"><div class="top">' + who(v, 14) + '<span class="nums">' + statusChip(v) + '</span></div></div>';
      return '<div class="crow' + (v.stale ? ' stale' : '') + '"><div class="top">' + who(v, 14) +
        '<span class="nums">' + pctText(v.five, v.id + ':c5n') + ' / ' + pctText(v.week, v.id + ':cwn') + '</span></div>' +
        tickRow(v.five, 20, 'wide', v.id + ':c5') + line(v.week, '100%', '', v.id + ':cw') + '</div>';
    }).join('');
    return '<div class="compact surface"><div class="head">' + grip('wide-grip') + '<button class="link nodrag" data-action="settings">설정</button></div>' +
      (rows || '<button class="add nodrag" data-action="settings">+ 계정 추가</button>') + '</div>';
  }

  function cardLayout(vs, now) {
    const cols = Math.min(2, Math.max(1, vs.length));
    const cw = Math.floor((PW - CARD_GAP * (cols - 1)) / cols);
    const cards = vs.map((v) => {
      const p = v.week || 0;
      // The 10-tick meter belongs to the 5-hour number, so it sits right under it.
      // The weekly figure sits at the bottom, next to the border that is its gauge.
      const inner = v.usage
        ? '<span class="big" style="color:' + F.textColor(v.five || 0) + '" data-n="' + v.id + ':k5n" data-v="' + (v.five || 0) + '">' + F.round(v.five) + '<small>%</small></span>' +
          tickRow(v.five, 10, 'wide', v.id + ':k5') +
          '<span class="sub">5H · ' + (F.clock(v.fiveReset, now) || '—') + ' 초기화</span>' +
          '<span class="sub week">WEEK ' + pctText(v.week, v.id + ':kwn') + ' · ' + (F.weekday(v.weekReset, now, true) || '—') + '</span>'
        : '<div style="margin-top:auto">' + statusChip(v) + '</div>';
      return '<div class="card nodrag' + (v.stale ? ' stale' : '') + '" role="button" tabindex="0" data-action="toggle">' +
        '<svg class="frame" width="' + cw + '" height="200" viewBox="0 0 ' + cw + ' 200"><rect x="1.5" y="1.5" width="' + (cw - 3) + '" height="197" rx="24" fill="#0E0E0F" stroke="rgba(255,255,255,0.10)" stroke-width="3"/>' +
        '<rect x="1.5" y="1.5" width="' + (cw - 3) + '" height="197" rx="24" fill="none" stroke="' + F.fillColor(p) + '" stroke-width="3" stroke-linecap="round" pathLength="100" stroke-dasharray="' + (v.usage ? p : 0) + ' 100"' + (v.usage ? gk(v.id + ':kw', p) : '') + '/></svg>' +
        '<div class="in"><div class="who">' + who(v, 14) + '</div>' + inner + '</div></div>';
    }).join('');
    if (!cards) return '<div class="bar surface">' + grip() + '<button class="add nodrag" data-action="settings">+ 계정 추가</button></div>';
    return '<div class="cards" style="grid-template-columns:repeat(' + cols + ',' + cw + 'px)">' + cards + grip('card-grip') + '</div>' +
      (expanded ? panel(vs, now) : '');
  }

  function verticalLayout(vs, now) {
    const cols = vs.map((v) => {
      const five = F.ticks(v.five || 0, 10).map((c) => '<i style="background:' + c + '"></i>').join('');
      const week = F.ticks(v.week || 0, 10).map((c) => '<i style="background:' + c + '"></i>').join('');
      return '<button class="dcol nodrag' + (v.stale ? ' stale' : '') + '" data-action="toggle" title="' + F.esc(v.name + ' ' + (v.label || '') + ' 남은 한도 5시간 ' + F.round(v.five) + '% · 주간 ' + F.round(v.week) + '%') + '">' +
        '<span class="dlogo">' + mark(v, 14) + '</span><span class="vt"><span' + gk(v.id + ':d5', v.five) + '>' + five + '</span><span' + gk(v.id + ':dw', v.week) + '>' + week + '</span></span>' +
        (v.usage ? '<span class="vnums"><span>' + pctText(v.five, v.id + ':d5n') + '</span><span>' + pctText(v.week, v.id + ':dwn') + '</span></span>' : statusChip(v)) + '</button>';
    }).join('');
    return '<div class="dock surface">' + grip('dock-grip') + (cols || '<button class="add nodrag" data-action="settings">+</button>') + '</div>' +
      (expanded ? panel(vs, now) : '');
  }

  const LAYOUTS = { bar: barLayout, icons: iconsLayout, numbers: numbersLayout, compact: compactLayout, card: cardLayout, vertical: verticalLayout };


  // ---------- "grinding" motion ----------
  // When a figure drops on refresh, the part of the gauge that was used up crumbles away
  // and throws a little dust, like tokens being ground down. Cheap: a handful of short CSS
  // animations per drop, nothing runs while values stay the same.

  const fxLayer = document.getElementById('fx');
  const reduceMotion = window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : { matches: false };
  let last = {};
  let dustCount = 0;
  const MAX_DUST = 140;

  function motionOn() {
    return state && state.settings.ui.motion !== false && !reduceMotion.matches;
  }

  function dust(x, y, color, n) {
    for (let i = 0; i < n && dustCount < MAX_DUST; i++) {
      const d = document.createElement('i');
      d.className = 'dust';
      const size = Math.random() < 0.35 ? 1.5 : 2.2;
      d.style.cssText = 'left:' + (x + (Math.random() - 0.5) * 3) + 'px;top:' + (y + (Math.random() - 0.5) * 3) + 'px;width:' + size + 'px;height:' + size + 'px;background:' + color +
        ';--dx:' + ((Math.random() - 0.5) * 26).toFixed(1) + 'px;--dy:' + (6 + Math.random() * 20).toFixed(1) + 'px;--up:' + (-2 - Math.random() * 6).toFixed(1) + 'px;--r:' + Math.round((Math.random() - 0.5) * 360) + 'deg' +
        ';animation-duration:' + Math.round(520 + Math.random() * 380) + 'ms;animation-delay:' + Math.round(Math.random() * 60) + 'ms';
      dustCount++;
      d.addEventListener('animationend', () => { d.remove(); dustCount--; }, { once: true });
      fxLayer.appendChild(d);
    }
  }

  function center(el) {
    const r = el.getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
  }

  // Tick meters (horizontal rows and the dock's vertical columns): the ticks that went out
  // light up once more, then crumble one after another from the far end.
  function grindTicks(el, from, to) {
    const ticks = [...el.children];
    const n = ticks.length;
    const lit = (p) => ticks.filter((_, i) => (i + 0.5) * (100 / n) <= p).length;
    const a = lit(to);
    const b = lit(from);
    const color = F.fillColor(from);
    for (let i = b - 1, k = 0; i >= a; i--, k++) {
      const t = ticks[i];
      const off = t.style.background;
      t.style.background = color;
      t.style.animationDelay = k * 70 + 'ms';
      t.classList.add('crumble');
      setTimeout(() => { const c = center(t); dust(c.x, c.y, color, 6); }, k * 70 + 120);
      t.addEventListener('animationend', () => { t.classList.remove('crumble'); t.style.background = off; t.style.animationDelay = ''; }, { once: true });
    }
    // A small drop often stays inside one tick (the bar's ticks are 10% each, the detail's 5%),
    // so no tick goes out. Still grind: the last lit tick gets nibbled and sheds a little dust,
    // so every drop shows in every gauge, not only the ones that happen to cross a tick edge.
    if (a === b) {
      const t = ticks[Math.max(0, a - 1)];
      if (!t) return;
      t.classList.add('nibble');
      const c = center(t);
      setTimeout(() => dust(c.x, c.y, color, 5), 60);
      t.addEventListener('animationend', () => t.classList.remove('nibble'), { once: true });
    }
  }

  // Lines: the used-up stretch stays for a moment and is ground down toward the new end,
  // throwing dust from its edge as it goes.
  function grindLine(el, from, to) {
    const ghost = document.createElement('b');
    ghost.className = 'ghost';
    const color = F.fillColor(from);
    ghost.style.cssText = 'left:' + to + '%;width:' + (from - to) + '%;background:' + color;
    el.appendChild(ghost);
    const r = el.getBoundingClientRect();
    const steps = Math.max(3, Math.min(8, Math.round((from - to) / 4)));
    for (let k = 0; k <= steps; k++) {
      setTimeout(() => {
        const p = from - (from - to) * (k / steps);
        dust(r.left + r.width * p / 100, r.top + r.height / 2, color, 3);
      }, 60 + k * (640 / steps));
    }
    ghost.addEventListener('animationend', () => ghost.remove(), { once: true });
  }

  // Rings and the card border: the stroke winds back to the new value with dust at its tip.
  function grindStroke(el, from, to) {
    const color = F.fillColor(from);
    el.style.transition = 'none';
    el.setAttribute('stroke-dasharray', from + ' 100');
    el.getBoundingClientRect();
    el.style.transition = 'stroke-dasharray 760ms cubic-bezier(.5,0,.75,0)';
    requestAnimationFrame(() => el.setAttribute('stroke-dasharray', to + ' 100'));
    const len = el.getTotalLength();
    const m = el.getScreenCTM();
    if (!m) return;
    const steps = 6;
    for (let k = 0; k <= steps; k++) {
      setTimeout(() => {
        const p = from - (from - to) * (k / steps);
        const pt = el.getPointAtLength(len * p / 100);
        dust(m.a * pt.x + m.c * pt.y + m.e, m.b * pt.x + m.d * pt.y + m.f, color, 3);
      }, 40 + k * 120);
    }
  }

  // Numbers count down instead of jumping.
  function countDown(el, from, to) {
    const node = el.firstChild;
    if (!node || node.nodeType !== 3) return;
    const t0 = performance.now();
    const step = (t) => {
      const k = Math.min(1, (t - t0) / 700);
      node.nodeValue = String(Math.round(from + (to - from) * (1 - Math.pow(1 - k, 3))));
      if (k < 1) requestAnimationFrame(step);
    };
    node.nodeValue = String(Math.round(from));
    requestAnimationFrame(step);
  }

  let shown = {};
  // Until when a grind is still playing. A re-render replaces every gauge, which would cut
  // a running animation off, so state updates wait for it to finish.
  let animUntil = 0;
  let renderTimer = null;

  // The main process sends one update per account as each refresh lands (and a last one when
  // all are done), often a few milliseconds apart. Gather them into one render, and hold that
  // render while a grind is playing.
  function scheduleRender() {
    clearTimeout(renderTimer);
    const wait = Math.max(60, animUntil - performance.now());
    renderTimer = setTimeout(() => { renderTimer = null; render(); }, wait);
  }

  function animateDrops() {
    const seen = {};
    const on = motionOn();
    app.querySelectorAll('[data-g],[data-n]').forEach((el) => {
      const key = el.dataset.g || el.dataset.n;
      const v = Number(el.dataset.v);
      seen[key] = v;
      const before = last[key];
      // Only gauges that were on screen in the previous render animate. A detail panel that
      // was closed keeps old values, and opening it later must not replay drops it missed.
      if (!on || before == null || !shown[key] || !(v < before - 0.4)) return;
      animUntil = Math.max(animUntil, performance.now() + 1000);
      if (el.dataset.n) countDown(el, before, v);
      else if (el.tagName.toLowerCase() === 'rect') grindStroke(el, before, v);
      else if (el.classList.contains('line')) grindLine(el, before, v);
      else grindTicks(el, before, v);
    });
    last = Object.assign(last, seen);
    shown = seen;
  }

  // ---------- render ----------

  function render() {
    if (!state) return;
    const layout = state.settings.ui.layout;
    const fn = LAYOUTS[layout] || barLayout;
    const now = Date.now();
    app.className = 'app' + (layout === 'vertical' || layout === 'card' ? ' left' : '') + (layout === 'vertical' ? ' side' : '') + (expanded && layout !== 'vertical' && layout !== 'card' && layout !== 'compact' ? ' match' : '') +
      (opensUp ? ' up' : '') + (opensLeft ? ' toleft' : '');
    app.innerHTML = fn(views(), now);
    animateDrops();
  }

  function reportSize() {
    const r = app.getBoundingClientRect();
    // How much of the height is the detail panel (plus the gap above it), so the
    // main process can keep the bar where it is when the panel opens upward.
    // In the vertical dock the panel sits beside the dock instead, so report its width.
    const p = app.querySelector('.panel');
    const side = app.classList.contains('side');
    const cs = getComputedStyle(app);
    const pr = p ? p.getBoundingClientRect() : null;
    const panel = pr && !side ? Math.ceil(pr.height + (parseFloat(cs.rowGap) || 0)) : 0;
    const panelWidth = pr && side ? Math.ceil(pr.width + (parseFloat(cs.columnGap) || 0)) : 0;
    window.api.resize({ width: Math.ceil(r.width), height: Math.ceil(r.height), panel, panelWidth });
  }

  new ResizeObserver(reportSize).observe(app);

  app.addEventListener('click', (e) => {
    const el = e.target.closest('[data-action]');
    if (!el) return;
    const action = el.dataset.action;
    if (action === 'toggle') {
      expanded = !expanded;
      window.api.setExpanded(expanded);
      render();
    } else if (action === 'login') {
      window.api.loginAccount(el.dataset.id);
    } else if (action === 'settings') {
      window.api.openSettings();
    }
  });

  app.addEventListener('keydown', (e) => {
    if ((e.key === 'Enter' || e.key === ' ') && e.target.matches('[role="button"][data-action]')) {
      e.preventDefault();
      e.target.click();
    }
  });

  window.addEventListener('contextmenu', (e) => {
    e.preventDefault();
    window.api.showMenu();
  });

  window.api.onPlacement((p) => {
    opensUp = Boolean(p && p.up);
    opensLeft = Boolean(p && p.left);
    app.classList.toggle('up', opensUp);
    app.classList.toggle('toleft', opensLeft);
  });

  window.api.onState((s) => {
    state = s;
    scheduleRender();
  });

  window.api.getState().then((s) => {
    state = s;
    expanded = Boolean(s.settings.ui.expanded);
    render();
  });

  // Countdowns and "n minutes ago" move without new data.
  setInterval(scheduleRender, 30 * 1000);
})();
