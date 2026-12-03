'use strict';

(function () {
  const { logoSvg } = window.Logos;
  const F = window.Fmt;
  const $ = (id) => document.getElementById(id);
  let state = null;
  let pendingDelete = null;
  let service = 'claude';
  let noticeTimer = null;
  const isMac = window.api.platform === 'darwin';
  const here = isMac ? '이 Mac' : '이 PC';
  const hereShort = isMac ? 'Mac' : 'PC';

  /** Words that differ between Windows and macOS. */
  function applyPlatformText() {
    const words = {
      here,
      'here-short': hereShort,
      notify: isMac ? '알림' : 'Windows 알림',
      autostart: isMac ? 'Mac에 로그인하면 자동 실행' : 'Windows 시작 시 자동 실행'
    };
    document.querySelectorAll('[data-text]').forEach((el) => { el.textContent = words[el.dataset.text]; });
    document.querySelectorAll('[data-os]').forEach((el) => { el.hidden = el.dataset.os !== window.api.platform; });
    if (isMac) {
      $('move-hint').textContent = '위젯 왼쪽 손잡이를 끌어 옮길 수 있고, 메뉴 막대 바로 아래에 가까이 가면 붙습니다. 메뉴 막대의 TO ME 아이콘을 누르면 위젯을 숨기거나 다시 보이고, 오른쪽 클릭하면 메뉴가 열립니다. 위젯을 오른쪽 클릭하면 레이아웃과 크기를 바로 바꿀 수 있습니다.';
    }
  }
  applyPlatformText();

  function errText(err) {
    return String((err && err.message) || err).replace(/^Error invoking remote method '[^']+': (Error: )?/, '');
  }

  /** A short message under the add form (name taken, same account added twice …). */
  function showNotice(text, isErr) {
    const el = $('provider-hint');
    el.textContent = text;
    el.classList.toggle('err', Boolean(isErr));
    el.classList.add('notice');
    clearTimeout(noticeTimer);
    noticeTimer = setTimeout(() => { el.classList.remove('notice'); updateHint(); }, 8000);
  }

  function retryClock(ms) {
    const d = new Date(ms);
    return String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0');
  }

  function statusText(a) {
    const s = state.usage[a.id];
    if (!a.enabled) return { text: '꺼짐', cls: '' };
    if (!s || s.status === 'idle' || s.status === 'loading') return { text: '불러오는 중…', cls: '' };
    if (s.status === 'login') return { text: s.error || '로그인이 필요합니다', cls: 'warn' };
    if (s.status === 'error') {
      const retry = s.retryAt ? ` · ${retryClock(s.retryAt)}에 다시 시도` : '';
      return { text: (s.error || '알 수 없는 오류') + retry, cls: 'err' };
    }
    const u = s.usage;
    const left = (w) => (w ? F.round(Math.max(0, 100 - w.usedPercent)) + '%' : '–');
    return { text: `남은 한도 5시간 ${left(u.fiveHour)} · 주간 ${left(u.weekly)}`, cls: '' };
  }

  function renderAccounts() {
    const list = $('accounts');
    if (list.contains(document.activeElement) && document.activeElement.tagName === 'INPUT') return;
    list.innerHTML = state.accounts.map((a, i) => {
      const st = statusText(a);
      const plan = a.plan ? ` · ${F.esc(a.plan)}` : '';
      const kind = a.providerKind === 'local' ? ` · ${hereShort}에서 가져옴` : '';
      const loginBtn = `<button type="button" class="btn small" data-act="login" data-id="${a.id}">${a.providerKind === 'web' ? '로그인' : '로그인 방법'}</button>`;
      const del = pendingDelete === a.id ? '정말 삭제' : '삭제';
      return `<li class="acc${a.enabled ? '' : ' off'}">
        ${logoSvg(a.logo, 18)}
        <div class="meta">
          <div class="name">${F.esc(a.providerName)}
            <input aria-label="계정 이름" data-act="label" data-id="${a.id}" value="${F.esc(a.label)}" placeholder="${F.esc(a.email ? a.email.split('@')[0] : '이름 없음')}" maxlength="40">
          </div>
          <div class="status ${st.cls}" title="${F.esc(st.text)}">${F.esc(st.text)}${plan}${kind}</div>
        </div>
        <div class="btns">
          ${loginBtn}
          <button type="button" class="btn small" data-act="toggle" data-id="${a.id}">${a.enabled ? '끄기' : '켜기'}</button>
          <button type="button" class="btn small icon-btn" data-act="up" data-id="${a.id}" aria-label="위로" ${i === 0 ? 'disabled' : ''}>↑</button>
          <button type="button" class="btn small icon-btn" data-act="down" data-id="${a.id}" aria-label="아래로" ${i === state.accounts.length - 1 ? 'disabled' : ''}>↓</button>
          <button type="button" class="btn small danger" data-act="remove" data-id="${a.id}">${del}</button>
        </div>
      </li>`;
    }).join('');
  }

  function webProvider() {
    return state.providers.find((p) => p.service === service && p.kind === 'web');
  }

  function importProvider() {
    return state.providers.find((p) => p.service === service && p.kind === 'local');
  }

  function renderProviders() {
    const services = state.services || [];
    if (!services.some((x) => x.id === service) && services[0]) service = services[0].id;
    $('add-service').innerHTML = services.map((x) =>
      `<button type="button" role="radio" data-service="${x.id}" aria-pressed="${x.id === service}" aria-checked="${x.id === service}">${logoSvg(x.logo, 16)}<span>${F.esc(x.name)}</span></button>`
    ).join('');
    const imp = importProvider();
    const btn = $('add-import');
    if (!imp) {
      btn.hidden = true;
    } else {
      btn.hidden = false;
      btn.disabled = !imp.available;
      btn.textContent = imp.importLabel + (imp.available ? '' : ` (${here}에서 찾지 못함)`);
      btn.title = imp.available ? '' : `${here}에서 ${imp.id === 'codex-cli' ? 'codex login' : 'claude 실행 후 /login'}으로 먼저 로그인해 주세요`;
    }
    updateHint();
  }

  function updateHint() {
    const el = $('provider-hint');
    if (el.classList.contains('notice')) return;
    el.classList.remove('err');
    const p = webProvider();
    el.textContent = !p ? '' : `추가하면 ${p.name} 로그인 창이 열립니다. 로그인이 끝나면 창이 저절로 닫히고 사용량을 불러옵니다. 다른 계정도 같은 방법으로 더 추가할 수 있습니다.`;
  }

  /** Runs an add/rename call and handles "name taken" by offering the next free name. */
  function handleResult(res, input) {
    if (res && res.ok === false) {
      showNotice(res.notice + (res.suggestion ? ` "${res.suggestion}"(으)로 바꿔 두었어요.` : ''), true);
      if (input && res.suggestion) {
        input.value = res.suggestion;
        input.focus();
        input.select();
      }
      return false;
    }
    return true;
  }

  async function add(providerId, label, input) {
    try {
      const res = await window.api.addAccount({ provider: providerId, label });
      if (handleResult(res, input) && input) input.value = '';
    } catch (err) {
      showNotice(errText(err) + ' · 일반 › 로그 폴더 열기에서 main.log를 확인해 주세요.', true);
    }
  }

  function renderDisplay() {
    const s = state.settings;
    $('layout').innerHTML = state.choices.layouts.map((l) => `<option value="${l.id}" ${l.id === s.ui.layout ? 'selected' : ''}>${F.esc(l.label)}</option>`).join('');
    $('size').innerHTML = state.choices.sizes.map((z) => `<button type="button" data-size="${z.id}" aria-pressed="${z.id === s.ui.size}">${F.esc(z.label)}</button>`).join('');
    $('ontop').checked = s.ui.alwaysOnTop;
    if (document.activeElement !== $('thresholds')) $('thresholds').value = s.alerts.thresholds.map((t) => 100 - t).sort((a, b) => b - a).join(', ');
    $('motion').checked = s.ui.motion !== false;
    $('alerts').checked = s.alerts.enabled;
    $('login-start').checked = s.launchAtLogin;
    $('menubar-percent').checked = s.ui.menuBarPercent !== false;
    $('version').textContent = state.version ? 'v' + state.version : '';
    $('update').hidden = !state.update;
    if (state.update) $('update-ver').textContent = 'v' + state.update.version;
    if (document.activeElement !== $('refresh')) {
      $('refresh').innerHTML = state.choices.refresh.map((m) => `<option value="${m}" ${m === s.refreshMinutes ? 'selected' : ''}>${m}분마다${m === 5 ? ' (추천)' : ''}</option>`).join('');
    }
  }

  function render() {
    renderAccounts();
    renderProviders();
    renderDisplay();
  }

  // ---------- events ----------

  $('accounts').addEventListener('click', async (e) => {
    const b = e.target.closest('button[data-act]');
    if (!b) return;
    const id = b.dataset.id;
    const acc = state.accounts.find((a) => a.id === id);
    if (b.dataset.act === 'login') await window.api.loginAccount(id);
    if (b.dataset.act === 'toggle' && acc) await window.api.updateAccount({ id, enabled: !acc.enabled });
    if (b.dataset.act === 'up') await window.api.moveAccount({ id, dir: -1 });
    if (b.dataset.act === 'down') await window.api.moveAccount({ id, dir: 1 });
    if (b.dataset.act === 'remove') {
      if (pendingDelete === id) {
        pendingDelete = null;
        await window.api.removeAccount(id);
      } else {
        pendingDelete = id;
        renderAccounts();
        setTimeout(() => { if (pendingDelete === id) { pendingDelete = null; renderAccounts(); } }, 4000);
      }
    }
  });

  $('accounts').addEventListener('change', async (e) => {
    const input = e.target.closest('input[data-act="label"]');
    if (!input) return;
    const res = await window.api.updateAccount({ id: input.dataset.id, label: input.value });
    if (res && res.ok === false) {
      // Put the old name back; the notice offers the free one.
      const acc = state.accounts.find((a) => a.id === input.dataset.id);
      input.value = acc ? acc.label : '';
      showNotice(res.notice + (res.suggestion ? ` 예: "${res.suggestion}"` : ''), true);
    }
  });

  $('accounts').addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && e.target.matches('input[data-act="label"]')) e.target.blur();
  });

  $('add-service').addEventListener('click', (e) => {
    const b = e.target.closest('button[data-service]');
    if (!b) return;
    service = b.dataset.service;
    renderProviders();
  });

  $('add').addEventListener('submit', (e) => {
    e.preventDefault();
    const p = webProvider();
    if (p) add(p.id, $('add-label').value, $('add-label'));
  });

  $('add-import').addEventListener('click', () => {
    const p = importProvider();
    if (p && p.available) add(p.id, $('add-label').value, $('add-label'));
  });

  $('refresh').addEventListener('change', (e) => window.api.updateSettings({ refreshMinutes: Number(e.target.value) }));
  window.api.onNotice((text) => showNotice(text, false));

  $('layout').addEventListener('change', (e) => window.api.updateSettings({ ui: { layout: e.target.value } }));
  $('size').addEventListener('click', (e) => {
    const b = e.target.closest('button[data-size]');
    if (b) window.api.updateSettings({ ui: { size: b.dataset.size } });
  });
  $('ontop').addEventListener('change', (e) => window.api.updateSettings({ ui: { alwaysOnTop: e.target.checked } }));
  $('motion').addEventListener('change', (e) => window.api.updateSettings({ ui: { motion: e.target.checked } }));
  $('alerts').addEventListener('change', (e) => window.api.updateSettings({ alerts: { enabled: e.target.checked } }));
  $('thresholds').addEventListener('change', (e) => {
    // Shown as remaining %, stored as used % (alerts fire when usage passes them).
    const nums = e.target.value.split(/[,\s]+/).map(Number).filter((n) => n >= 0 && n < 100).map((n) => 100 - n);
    window.api.updateSettings({ alerts: { thresholds: nums.length ? nums : [80, 95] } });
  });
  $('open-logs').addEventListener('click', () => window.api.openLogs());
  $('update-open').addEventListener('click', () => window.api.openUpdate());
  $('menubar-percent').addEventListener('change', (e) => window.api.updateSettings({ ui: { menuBarPercent: e.target.checked } }));
  $('login-start').addEventListener('change', (e) => window.api.updateSettings({ launchAtLogin: e.target.checked }));

  window.api.onState((s) => { state = s; render(); });
  window.api.getState().then((s) => { state = s; render(); });
  setInterval(() => { if (state) renderAccounts(); }, 30 * 1000);
})();
