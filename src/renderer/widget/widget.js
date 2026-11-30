'use strict';

(function () {
  const { logoSvg } = window.Logos;
  const F = window.Fmt;
  const app = document.getElementById('app');
  let state = null;
  let expanded = false;
  let opensUp = false;
  let opensLeft = false;

  // ---------- data ----------

  function views() {
    if (!state) return [];
    return state.accounts
      .filter((a) => a.enabled)
      .map((a) => {
        const s = state.usage[a.id] || { status: 'idle' };
        const u = s.usage || null;
        return {
          id: a.id,
          name: a.providerName,
          label: a.label,
          logo: a.logo,
          plan: (u && u.plan) || a.plan,
          status: s.status,
          error: s.error,
          updatedAt: s.updatedAt,
          usage: u,
          stale: Boolean(u) && (s.status === 'error' || s.status === 'login'),
          five: u && u.fiveHour ? u.fiveHour.usedPercent : null,
          week: u && u.weekly ? u.weekly.usedPercent : null,
          fiveReset: u && u.fiveHour ? u.fiveHour.resetsAt : null,
          weekReset: u && u.weekly ? u.weekly.resetsAt : null,
          extras: (u && u.extras) || []
        };
      });
  }

  function newest(vs) {
    return vs.reduce((m, v) => Math.max(m, v.updatedAt || 0), 0) || null;
  }

  // ---------- small pieces ----------

  const grip = () => '<div class="grip drag" title="끌어서 이동"><span></span><span></span></div>';

  function tickRow(p, n, cls) {
    const t = F.ticks(p == null ? 0 : p, n);
    return '<span class="' + cls + '">' + t.map((c) => '<i style="background:' + c + '"></i>').join('') + '</span>';
  }

  function line(p, width, cls) {
    const w = p == null ? 0 : Math.min(100, p);
    return '<span class="line ' + (cls || '') + '" style="width:' + width + '"><i style="width:' + w + '%;background:' + F.fillColor(p || 0) + '"></i></span>';
  }

  function pctText(p) {
    return '<span style="color:' + (p == null ? 'var(--muted)' : F.textColor(p)) + '">' + F.round(p) + '</span>';
  }

  function statusChip(v) {
    if (v.status === 'login') return '<button class="chip nodrag" data-action="login" data-id="' + v.id + '">로그인</button>';
    if (v.status === 'error') return '<button class="chip err nodrag" data-action="settings" title="' + F.esc(v.error) + '">오류</button>';
    return '<span class="pct muted">…</span>';
  }

  function who(v, size) {
    return logoSvg(v.logo, size) + '<span>' + F.esc(v.name) + '</span>' + (v.label ? '<span class="muted" style="font-weight:400">' + F.esc(v.label) + '</span>' : '');
  }

  // ---------- detail panel (shared by the slim layouts) ----------

  function panel(vs, now) {
    const rows = vs.map((v) => {
      if (!v.usage) {
        const msg = v.status === 'login' ? '로그인이 필요합니다' : v.status === 'error' ? F.esc(v.error) : '불러오는 중…';
        const btn = v.status === 'login' ? '<button class="link" data-action="login" data-id="' + v.id + '">로그인</button>' : '';
        return '<div class="row msgrow"><div class="who">' + who(v, 14) + '<span class="msg">' + msg + '</span></div>' + btn + '</div>';
      }
      const extras = v.extras.map((e) => '<div class="extra"><span>' + F.esc(e.label) + '</span><span>' + pctText(e.usedPercent) + '% · ' + F.dateShort(e.resetsAt) + '</span></div>').join('');
      const staleNote = v.stale ? '<span class="sub" style="color:var(--warn)">' + (v.status === 'login' ? '로그인 필요' : '갱신 실패') + '</span>' : '';
      return '<div class="row' + (v.stale ? ' stale' : '') + '">' +
        '<div style="display:flex;flex-direction:column;gap:6px;min-width:0">' +
          '<div class="who">' + logoSvg(v.logo, 14) + '<span>' + F.esc(v.name) + '</span></div>' +
          '<span class="big" style="color:' + (v.five == null ? 'var(--muted)' : F.textColor(v.five)) + '">' + F.round(v.five) + '<small>%</small></span>' +
          '<span class="sub">' + F.esc([v.label, v.plan].filter(Boolean).join(' · ').toUpperCase()) + '</span>' + staleNote +
        '</div>' +
        '<div class="meterbox">' +
          '<div style="display:flex;flex-direction:column;gap:6px"><div class="meterhead"><span>5H</span><span>RESET ' + (F.untilShort(v.fiveReset, now) || '—') + '</span></div>' + tickRow(v.five, 20, 'wide') + '</div>' +
          '<div style="display:flex;flex-direction:column;gap:6px"><div class="meterhead"><span>WEEK ' + pctText(v.week) + '%</span><span>RESET ' + (F.dateShort(v.weekReset) || '—') + '</span></div>' + line(v.week, '100%', 'thick') + '</div>' +
          extras +
        '</div></div>';
    }).join('');
    return '<div class="panel surface">' +
      (rows || '<div class="row"><div class="msg">추가된 계정이 없습니다</div><div></div></div>') +
      '<div class="foot"><span>' + F.agoKo(newest(vs), now) + '</span><span class="actions">' +
        '<button class="link" data-action="refresh">새로고침</button>' +
        '<button class="link" data-action="settings">설정</button>' +
      '</span></div></div>';
  }

  // ---------- layouts ----------

  function emptyBar() {
    return '<div class="bar surface">' + grip() + '<button class="add nodrag" data-action="settings">+ 계정 추가</button></div>';
  }

  function barLayout(vs, now) {
    if (!vs.length) return emptyBar();
    const items = vs.map((v) => {
      if (!v.usage) return '<span class="item">' + logoSvg(v.logo, 15) + statusChip(v) + '</span>';
      return '<span class="item' + (v.stale ? ' stale' : '') + '" title="' + F.esc(v.name + ' ' + (v.label || '')) + '">' + logoSvg(v.logo, 15) +
        '<span class="meters">' + tickRow(v.five, 10, 'ticks') + line(v.week, '68px') + '</span>' +
        '<span class="pct" style="color:' + F.textColor(v.five || 0) + '">' + F.round(v.five) + '%</span></span>';
    }).join('');
    return '<div class="bar surface">' + grip() +
      '<div class="bar-hit nodrag" role="button" tabindex="0" aria-expanded="' + expanded + '" data-action="toggle">' + items +
      '<span class="age">' + F.ago(newest(vs), now) + '</span></div></div>' +
      (expanded ? panel(vs, now) : '');
  }

  function iconsLayout(vs, now) {
    if (!vs.length) return emptyBar();
    const tiles = vs.map((v) => {
      // Two rings: inner = 5-hour limit, outer = weekly limit.
      const ring = (x, size, rx, pct) => {
        const color = v.usage ? F.fillColor(pct || 0) : (v.status === 'login' ? 'var(--warn)' : 'var(--off)');
        const dash = v.usage ? (pct || 0) + ' 100' : (v.status === 'login' ? '3 3' : '0 100');
        return '<rect x="' + x + '" y="' + x + '" width="' + size + '" height="' + size + '" rx="' + rx + '" fill="none" stroke="rgba(255,255,255,0.10)" stroke-width="2"/>' +
          '<rect x="' + x + '" y="' + x + '" width="' + size + '" height="' + size + '" rx="' + rx + '" fill="none" stroke="' + color + '" stroke-width="2" stroke-linecap="round" pathLength="100" stroke-dasharray="' + dash + '"/>';
      };
      return '<span class="tile' + (v.stale ? ' stale' : '') + '" title="' + F.esc(v.name + ' ' + (v.label || '') + ' 5시간 ' + F.round(v.five) + '% · 주간 ' + F.round(v.week) + '%') + '">' +
        '<svg class="frame" width="38" height="38" viewBox="0 0 38 38"><rect x="1" y="1" width="36" height="36" rx="11" fill="#161617"/>' +
          ring(1, 36, 11, v.week) + ring(5, 28, 8, v.five) + '</svg>' +
        '<span class="logo">' + logoSvg(v.logo, 14) + '</span></span>';
    }).join('');
    return '<div class="pill surface">' + grip() + '<div class="nodrag" style="display:flex;gap:8px;cursor:pointer" role="button" tabindex="0" data-action="toggle">' + tiles + '</div></div>' +
      (expanded ? panel(vs, now) : '');
  }

  function numbersLayout(vs, now) {
    if (!vs.length) return emptyBar();
    const items = vs.map((v) => '<span class="n">' + logoSvg(v.logo, 12) + pctText(v.five) + '<span style="color:#5A5A5F">/</span>' + pctText(v.week) + '</span>').join('');
    return '<div class="numbers surface">' + grip() + '<div class="nodrag" style="display:flex;gap:14px;cursor:pointer" role="button" tabindex="0" data-action="toggle">' + items + '</div></div>' +
      (expanded ? panel(vs, now) : '');
  }

  function compactLayout(vs, now) {
    const rows = vs.map((v) => {
      if (!v.usage) return '<div class="crow"><div class="top">' + who(v, 14) + '<span class="nums">' + statusChip(v) + '</span></div></div>';
      return '<div class="crow' + (v.stale ? ' stale' : '') + '"><div class="top">' + who(v, 14) +
        '<span class="nums">' + pctText(v.five) + ' / ' + pctText(v.week) + '</span></div>' +
        tickRow(v.five, 20, 'wide') + line(v.week, '100%') + '</div>';
    }).join('');
    return '<div class="compact surface"><div class="head"><span class="drag" style="flex:1;align-self:stretch;display:flex;align-items:center">AI USAGE · ' + F.ago(newest(vs), now) + ' AGO</span>' +
      '<button class="link nodrag" data-action="refresh">새로고침</button><button class="link nodrag" data-action="settings">설정</button></div>' +
      (rows || '<button class="add nodrag" data-action="settings">+ 계정 추가</button>') + '</div>';
  }

  function cardLayout(vs, now) {
    const cols = Math.min(2, Math.max(1, vs.length));
    const cards = vs.map((v) => {
      const p = v.week || 0;
      const inner = v.usage
        ? '<span class="big" style="color:' + F.textColor(v.five || 0) + '">' + F.round(v.five) + '<small>%</small></span>' +
          '<span class="sub">5H · RESET ' + (F.untilShort(v.fiveReset, now) || '—') + '</span>' +
          tickRow(v.five, 10, 'wide') +
          '<span class="sub">WEEK ' + pctText(v.week) + '% · ' + (F.dateShort(v.weekReset) || '—') + '</span>'
        : '<div style="margin-top:auto">' + statusChip(v) + '</div>';
      return '<div class="card' + (v.stale ? ' stale' : '') + '">' +
        '<svg class="frame" width="200" height="200" viewBox="0 0 200 200"><rect x="1.5" y="1.5" width="197" height="197" rx="24" fill="#0E0E0F" stroke="rgba(255,255,255,0.10)" stroke-width="3"/>' +
        '<rect x="1.5" y="1.5" width="197" height="197" rx="24" fill="none" stroke="' + F.fillColor(p) + '" stroke-width="3" stroke-linecap="round" pathLength="100" stroke-dasharray="' + (v.usage ? p : 0) + ' 100"/></svg>' +
        '<div class="in"><div class="who">' + who(v, 14) + '</div>' + inner + '</div></div>';
    }).join('');
    return '<div class="cardbar surface drag"><span class="mono muted" style="font-size:11px">AI USAGE · ' + F.ago(newest(vs), now) + '</span>' +
      '<button class="link nodrag" data-action="settings">설정</button></div>' +
      (cards ? '<div class="cards" style="grid-template-columns:repeat(' + cols + ',200px)">' + cards + '</div>' : '<button class="add nodrag" data-action="settings">+ 계정 추가</button>');
  }

  function verticalLayout(vs, now) {
    const cols = vs.map((v) => {
      const five = F.ticks(v.five || 0, 10).map((c) => '<i style="background:' + c + '"></i>').join('');
      const week = F.ticks(v.week || 0, 10).map((c) => '<i style="background:' + c + '"></i>').join('');
      return '<button class="dcol nodrag' + (v.stale ? ' stale' : '') + '" data-action="toggle" title="' + F.esc(v.name + ' ' + (v.label || '') + ' 5시간 ' + F.round(v.five) + '% · 주간 ' + F.round(v.week) + '%') + '">' +
        logoSvg(v.logo, 14) + '<span class="vt"><span>' + five + '</span><span>' + week + '</span></span>' +
        '<span class="mono" style="font-size:11px">' + (v.usage ? pctText(v.five) : statusChip(v)) + '</span></button>';
    }).join('');
    return '<div class="dock surface">' + grip() + (cols || '<button class="add nodrag" data-action="settings">+</button>') + '</div>' +
      (expanded ? panel(vs, now) : '');
  }

  const LAYOUTS = { bar: barLayout, icons: iconsLayout, numbers: numbersLayout, compact: compactLayout, card: cardLayout, vertical: verticalLayout };

  // ---------- render ----------

  function render() {
    if (!state) return;
    const layout = state.settings.ui.layout;
    const fn = LAYOUTS[layout] || barLayout;
    const now = Date.now();
    app.className = 'app' + (layout === 'vertical' || layout === 'card' ? ' left' : '') + (layout === 'vertical' ? ' side' : '') +
      (opensUp ? ' up' : '') + (opensLeft ? ' toleft' : '');
    app.innerHTML = fn(views(), now);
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
    } else if (action === 'refresh') {
      window.api.refresh();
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
    render();
  });

  window.api.getState().then((s) => {
    state = s;
    expanded = Boolean(s.settings.ui.expanded);
    render();
  });

  // Countdowns and "n minutes ago" move without new data.
  setInterval(render, 30 * 1000);
})();
