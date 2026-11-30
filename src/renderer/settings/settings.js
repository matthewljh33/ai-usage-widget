'use strict';

(function () {
  const { logoSvg } = window.Logos;
  const F = window.Fmt;
  const $ = (id) => document.getElementById(id);
  let state = null;
  let pendingDelete = null;

  function statusText(a) {
    const s = state.usage[a.id];
    if (!a.enabled) return { text: '꺼짐', cls: '' };
    if (!s || s.status === 'idle' || s.status === 'loading') return { text: '불러오는 중…', cls: '' };
    if (s.status === 'login') return { text: s.error || '로그인이 필요합니다', cls: 'warn' };
    if (s.status === 'error') return { text: '오류: ' + (s.error || '알 수 없음'), cls: 'err' };
    const u = s.usage;
    const five = u.fiveHour ? F.round(u.fiveHour.usedPercent) + '%' : '–';
    const week = u.weekly ? F.round(u.weekly.usedPercent) + '%' : '–';
    return { text: `5시간 ${five} · 주간 ${week} · ${F.agoKo(s.updatedAt, Date.now())}`, cls: '' };
  }

  function renderAccounts() {
    const list = $('accounts');
    if (list.contains(document.activeElement) && document.activeElement.tagName === 'INPUT') return;
    list.innerHTML = state.accounts.map((a, i) => {
      const st = statusText(a);
      const plan = a.plan ? ` · ${F.esc(a.plan)}` : '';
      const kind = a.providerKind === 'local' ? ' · 이 PC 로그인' : '';
      const loginBtn = a.providerKind === 'web' ? `<button type="button" class="btn small" data-act="login" data-id="${a.id}">로그인</button>` : '';
      const del = pendingDelete === a.id ? '정말 삭제' : '삭제';
      return `<li class="acc${a.enabled ? '' : ' off'}">
        ${logoSvg(a.logo, 18)}
        <div class="meta">
          <div class="name">${F.esc(a.providerName)}
            <input aria-label="계정 이름" data-act="label" data-id="${a.id}" value="${F.esc(a.label)}" placeholder="이름 없음" maxlength="40">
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

  function renderProviders() {
    const sel = $('add-provider');
    const current = sel.value;
    sel.innerHTML = state.providers.map((p) => {
      const suffix = p.kind === 'local' ? (p.available ? ' (이 PC에서 찾음)' : ' (이 PC에 없음)') : '';
      return `<option value="${p.id}" ${p.available ? '' : 'disabled'}>${F.esc(p.name)} · ${F.esc(p.description)}${suffix}</option>`;
    }).join('');
    if (current) sel.value = current;
    updateHint();
  }

  function updateHint() {
    const p = state.providers.find((x) => x.id === $('add-provider').value);
    $('provider-hint').textContent = !p ? '' : p.kind === 'web'
      ? '추가하면 로그인 창이 열립니다. 로그인이 끝나면 창이 저절로 닫히고 사용량을 불러옵니다.'
      : '이 PC에 저장된 CLI 로그인을 그대로 읽습니다. 별도 로그인은 필요 없습니다.';
  }

  function renderDisplay() {
    const s = state.settings;
    $('layout').innerHTML = state.choices.layouts.map((l) => `<option value="${l.id}" ${l.id === s.ui.layout ? 'selected' : ''}>${F.esc(l.label)}</option>`).join('');
    $('size').innerHTML = state.choices.sizes.map((z) => `<button type="button" data-size="${z.id}" aria-pressed="${z.id === s.ui.size}">${F.esc(z.label)}</button>`).join('');
    $('ontop').checked = s.ui.alwaysOnTop;
    $('refresh-min').innerHTML = state.choices.refresh.map((m) => `<option value="${m}" ${m === s.refreshMinutes ? 'selected' : ''}>${m}분마다</option>`).join('');
    if (document.activeElement !== $('thresholds')) $('thresholds').value = s.alerts.thresholds.join(', ');
    $('alerts').checked = s.alerts.enabled;
    $('login-start').checked = s.launchAtLogin;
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

  $('accounts').addEventListener('change', (e) => {
    const input = e.target.closest('input[data-act="label"]');
    if (input) window.api.updateAccount({ id: input.dataset.id, label: input.value });
  });

  $('accounts').addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && e.target.matches('input[data-act="label"]')) e.target.blur();
  });

  $('add-provider').addEventListener('change', updateHint);

  $('add').addEventListener('submit', async (e) => {
    e.preventDefault();
    const provider = $('add-provider').value;
    if (!provider) return;
    await window.api.addAccount({ provider, label: $('add-label').value });
    $('add-label').value = '';
  });

  $('layout').addEventListener('change', (e) => window.api.updateSettings({ ui: { layout: e.target.value } }));
  $('size').addEventListener('click', (e) => {
    const b = e.target.closest('button[data-size]');
    if (b) window.api.updateSettings({ ui: { size: b.dataset.size } });
  });
  $('ontop').addEventListener('change', (e) => window.api.updateSettings({ ui: { alwaysOnTop: e.target.checked } }));
  $('refresh-min').addEventListener('change', (e) => window.api.updateSettings({ refreshMinutes: Number(e.target.value) }));
  $('alerts').addEventListener('change', (e) => window.api.updateSettings({ alerts: { enabled: e.target.checked } }));
  $('thresholds').addEventListener('change', (e) => {
    const nums = e.target.value.split(/[,\s]+/).map(Number).filter((n) => n > 0 && n <= 100);
    window.api.updateSettings({ alerts: { thresholds: nums.length ? nums : [80, 95] } });
  });
  $('login-start').addEventListener('change', (e) => window.api.updateSettings({ launchAtLogin: e.target.checked }));
  $('refresh').addEventListener('click', () => window.api.refresh());

  window.api.onState((s) => { state = s; render(); });
  window.api.getState().then((s) => { state = s; render(); });
  setInterval(() => { if (state) renderAccounts(); }, 30 * 1000);
})();
