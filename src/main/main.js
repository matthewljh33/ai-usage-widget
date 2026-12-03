'use strict';

const path = require('path');
const os = require('os');
const crypto = require('crypto');
const { app, BrowserWindow, Tray, Menu, ipcMain, screen, session, nativeImage, Notification, shell, dialog, clipboard } = require('electron');
const { Store, LAYOUTS, SIZES, REFRESH_CHOICES } = require('./store');
const { UsageManager } = require('./usage');
const { getProvider, describeProviders, serviceOf, SERVICES } = require('./providers');
const { cleanLabel, labelTaken, freeLabel, labelFromEmail, sameLogin } = require('./accounts');
const { chromeUserAgent } = require('./providers/http');
const { placeWidget, anchorFromBounds } = require('./placement');
const log = require('./log');

const ROOT = path.join(__dirname, '..', '..');
const APP_NAME = 'TO ME';

// The app was called "AI Usage Widget" before 1.1.0. Keep its data folder so
// settings and account logins carry over. Must run before the single-instance lock.
app.setPath('userData', path.join(app.getPath('appData'), 'AI Usage Widget'));
log.init(path.join(app.getPath('userData'), 'logs'));
process.on('uncaughtException', (err) => log.error('uncaughtException', err));
process.on('unhandledRejection', (err) => log.error('unhandledRejection', err));
const ASSETS = path.join(ROOT, 'assets');
const ZOOM = { s: 0.85, m: 1, l: 1.2 };
const SNAP_PX = 24;
const LAYOUT_LABELS = {
  bar: '상단 바',
  icons: '아이콘만',
  numbers: '숫자 한 줄',
  compact: '소형',
  card: '카드형',
  vertical: '세로 도킹'
};
const SIZE_LABELS = { s: '작게', m: '보통', l: '크게' };

let store;
let usage;
let tray = null;
let widget = null;
let settingsWin = null;
const loginWindows = new Map();
let lastContentSize = { width: 320, height: 40, panel: 0, panelWidth: 0 };
let opensUpward = false;
let opensLeft = false;
let programmaticMove = false;
let quitting = false;
// Accounts added in this run that have not reported their login email yet. Only these are
// checked for "already added", so older duplicates are never removed behind the user's back.
const freshAccounts = new Set();

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', () => showWidget());
}

app.setAppUserModelId('com.matthewljh33.aiusagewidget');

// ---------- sessions ----------

function accountSession(account) {
  const ses = session.fromPartition(`persist:acct-${account.id}`);
  ses.setUserAgent(chromeUserAgent());
  return ses;
}

// ---------- state sent to windows ----------

function publicState() {
  const s = store.get();
  return {
    settings: { ui: s.ui, refreshMinutes: s.refreshMinutes, alerts: s.alerts, launchAtLogin: s.launchAtLogin },
    choices: { layouts: LAYOUTS.map((id) => ({ id, label: LAYOUT_LABELS[id] })), sizes: SIZES.map((id) => ({ id, label: SIZE_LABELS[id] })), refresh: REFRESH_CHOICES },
    accounts: s.accounts.map((a) => {
      const p = getProvider(a.provider);
      return {
        id: a.id,
        label: a.label,
        enabled: a.enabled,
        provider: a.provider,
        service: serviceOf(a.provider),
        providerName: p ? p.name : a.provider,
        providerKind: p ? p.kind : 'web',
        logo: p ? p.logo : 'generic',
        plan: (a.meta && a.meta.plan) || null,
        email: (a.meta && a.meta.email) || null
      };
    }),
    usage: usage ? usage.snapshot() : {},
    providers: describeProviders(),
    services: SERVICES,
    now: Date.now()
  };
}

function broadcast() {
  const state = publicState();
  for (const win of [widget, settingsWin]) {
    if (win && !win.isDestroyed()) win.webContents.send('state', state);
  }
  updateTrayTooltip(state);
}

// ---------- widget window ----------

function zoomFactor() {
  return ZOOM[store.get().ui.size] || 1;
}

function defaultAnchor() {
  const wa = screen.getPrimaryDisplay().workArea;
  return { cx: wa.x + wa.width / 2, y: wa.y };
}

/** Saved anchor = center x and top y, so the widget stays put when its width changes. */
function currentAnchor() {
  const pos = store.get().ui.position;
  if (pos && Number.isFinite(pos.cx) && Number.isFinite(pos.y)) {
    const onScreen = screen.getAllDisplays().some((d) => {
      const b = d.bounds;
      return pos.cx >= b.x && pos.cx <= b.x + b.width && pos.y >= b.y && pos.y <= b.y + b.height;
    });
    if (onScreen) return pos;
  }
  return defaultAnchor();
}

function collapsedHeight() {
  const h = lastContentSize.height - (lastContentSize.panel || 0);
  return Math.max(24, Math.ceil(h * zoomFactor()));
}

function collapsedWidth() {
  const w = lastContentSize.width - (lastContentSize.panelWidth || 0);
  return Math.max(40, Math.ceil(w * zoomFactor()));
}

function sideMode() {
  return store.get().ui.layout === 'vertical';
}

function applyWidgetBounds() {
  if (!widget || widget.isDestroyed()) return;
  const z = zoomFactor();
  const width = Math.max(40, Math.ceil(lastContentSize.width * z));
  const height = Math.max(24, Math.ceil(lastContentSize.height * z));
  const anchor = currentAnchor();
  const display = screen.getDisplayNearestPoint({ x: Math.round(anchor.cx), y: Math.round(anchor.y) });
  const { x, y, up, left } = placeWidget({
    anchor, width, height,
    collapsedHeight: collapsedHeight(), collapsedWidth: collapsedWidth(), side: sideMode(),
    workArea: display.workArea
  });
  if (up !== opensUpward || left !== opensLeft) {
    opensUpward = up;
    opensLeft = left;
    widget.webContents.send('widget:placement', { up, left });
  }
  programmaticMove = true;
  widget.setBounds({ x, y, width, height });
  setTimeout(() => { programmaticMove = false; }, 50);
}

function snapAfterMove() {
  if (!widget || programmaticMove) return;
  const b = widget.getBounds();
  const wa = screen.getDisplayMatching(b).workArea;
  let { cx, y } = anchorFromBounds(b, collapsedHeight(), opensUpward,
    sideMode() ? { collapsedWidth: collapsedWidth(), left: opensLeft } : null);
  if (Math.abs(y - wa.y) <= SNAP_PX) y = wa.y;
  const center = wa.x + wa.width / 2;
  if (Math.abs(cx - center) <= SNAP_PX * 1.5) cx = center;
  store.update({ ui: { position: { cx, y } } });
  applyWidgetBounds();
}

function createWidget() {
  const s = store.get();
  widget = new BrowserWindow({
    width: 320,
    height: 40,
    frame: false,
    transparent: true,
    backgroundColor: '#00000000',
    resizable: false,
    maximizable: false,
    minimizable: false,
    fullscreenable: false,
    skipTaskbar: true,
    hasShadow: false,
    show: false,
    alwaysOnTop: s.ui.alwaysOnTop,
    title: APP_NAME,
    webPreferences: {
      preload: path.join(__dirname, '..', 'preload', 'preload.js'),
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false
    }
  });
  if (s.ui.alwaysOnTop) widget.setAlwaysOnTop(true, 'floating');
  widget.loadFile(path.join(ROOT, 'src', 'renderer', 'widget', 'index.html'));
  widget.webContents.on('did-finish-load', () => {
    widget.webContents.setZoomFactor(zoomFactor());
    applyWidgetBounds();
    widget.showInactive();
  });
  widget.on('moved', snapAfterMove);
  widget.webContents.on('did-finish-load', () => widget.webContents.send('widget:placement', { up: opensUpward, left: opensLeft }));
  widget.on('close', (e) => {
    if (!quitting) {
      e.preventDefault();
      widget.hide();
    }
  });
  widget.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https:\/\//.test(url)) shell.openExternal(url);
    return { action: 'deny' };
  });
}

function showWidget() {
  if (!widget || widget.isDestroyed()) createWidget();
  else widget.showInactive();
}

function toggleWidget() {
  if (widget && widget.isVisible()) widget.hide();
  else showWidget();
}

function widgetMenu() {
  const s = store.get();
  return Menu.buildFromTemplate([
    {
      label: '레이아웃',
      submenu: LAYOUTS.map((id) => ({ label: LAYOUT_LABELS[id], type: 'radio', checked: s.ui.layout === id, click: () => updateSettings({ ui: { layout: id } }) }))
    },
    {
      label: '크기',
      submenu: SIZES.map((id) => ({ label: SIZE_LABELS[id], type: 'radio', checked: s.ui.size === id, click: () => updateSettings({ ui: { size: id } }) }))
    },
    { label: '항상 위에 표시', type: 'checkbox', checked: s.ui.alwaysOnTop, click: (item) => updateSettings({ ui: { alwaysOnTop: item.checked } }) },
    { label: '화면 위쪽 가운데로', click: () => { store.update({ ui: { position: null } }); applyWidgetBounds(); } },
    { type: 'separator' },
    { label: '설정…', click: openSettings },
    { label: '위젯 숨기기', click: () => widget && widget.hide() },
    { label: '종료', click: quit }
  ]);
}

// ---------- settings window ----------

function openSettings() {
  if (settingsWin && !settingsWin.isDestroyed()) {
    settingsWin.show();
    settingsWin.focus();
    return;
  }
  settingsWin = new BrowserWindow({
    width: 560,
    height: 720,
    minWidth: 480,
    minHeight: 520,
    title: `${APP_NAME} 설정`,
    backgroundColor: '#111112',
    autoHideMenuBar: true,
    icon: path.join(ASSETS, 'icon.png'),
    webPreferences: {
      preload: path.join(__dirname, '..', 'preload', 'preload.js'),
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false
    }
  });
  settingsWin.loadFile(path.join(ROOT, 'src', 'renderer', 'settings', 'index.html'));
  settingsWin.on('closed', () => { settingsWin = null; });
}

// ---------- login windows ----------

/** Chromium network error code -> what to tell the user. */
function loginErrorHint(code) {
  if (code <= -200 && code > -300) {
    return '보안 인증서 오류입니다. 회사 보안 프로그램이나 백신이 HTTPS 연결을 검사하고 있을 수 있습니다.';
  }
  if ([-130, -111, -115, -336, -127].includes(code)) {
    return '프록시 연결에 실패했습니다. 회사 네트워크라면 프록시 설정을 확인해 주세요.';
  }
  if (code === -20 || code === -21 || code === -22) {
    return '이 PC의 정책이나 보안 프로그램이 접속을 막았습니다.';
  }
  if ([-105, -106, -109, -118, -7, -102, -101, -100].includes(code)) {
    return '사이트에 연결하지 못했습니다. 인터넷 연결을 확인하거나, 회사 네트워크에서 이 사이트가 막혀 있는지 확인해 주세요.';
  }
  return '페이지를 불러오지 못했습니다.';
}

function loginErrorPage({ providerName, loginUrl, code, desc }) {
  const esc = (t) => String(t).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const logDir = log.dir() || '';
  const html = `<!doctype html><html lang="ko"><head><meta charset="utf-8"><title>${esc(providerName)} 로그인</title>
<style>body{font:14px/1.6 "Segoe UI","Malgun Gothic",sans-serif;margin:0;padding:40px 32px;color:#1b1b1d;background:#fff}
h1{font-size:18px;margin:0 0 12px}p{margin:0 0 12px}code{font:12px Consolas,monospace;background:#f2f2f4;padding:2px 6px;border-radius:4px;word-break:break-all}
a.btn{display:inline-block;margin:8px 8px 0 0;padding:8px 14px;border-radius:8px;background:#1b1b1d;color:#fff;text-decoration:none}
a.btn.ghost{background:#eee;color:#1b1b1d}.small{font-size:12px;color:#666;margin-top:24px}</style></head>
<body><h1>${esc(providerName)} 로그인 페이지를 열지 못했습니다</h1>
<p>${esc(loginErrorHint(code))}</p>
<p>오류: <code>${esc(desc)} (${code})</code></p>
<a class="btn" href="${esc(loginUrl)}">다시 시도</a>
<a class="btn ghost" href="${esc(loginUrl)}" target="_blank">기본 브라우저에서 열어 보기</a>
<p class="small">기본 브라우저에서는 열리는데 여기서만 안 된다면, 아래 폴더의 main.log 파일을 보내 주세요.<br><code>${esc(logDir)}</code></p>
</body></html>`;
  return 'data:text/html;charset=utf-8,' + encodeURIComponent(html);
}

/** Put the login window in front of everything, on the screen the user is looking at. */
function bringLoginToFront(win) {
  const ref = settingsWin && !settingsWin.isDestroyed() && settingsWin.isVisible() ? settingsWin.getBounds() : null;
  const display = ref ? screen.getDisplayMatching(ref) : screen.getDisplayNearestPoint(screen.getCursorScreenPoint());
  const wa = display.workArea;
  const b = win.getBounds();
  const width = Math.min(b.width, wa.width);
  const height = Math.min(b.height, wa.height);
  win.setBounds({
    x: Math.round(wa.x + (wa.width - width) / 2),
    y: Math.round(wa.y + (wa.height - height) / 2),
    width,
    height
  });
  if (win.isMinimized()) win.restore();
  win.show();
  // Windows can refuse to raise a new window over the active one; a brief always-on-top fixes that.
  win.setAlwaysOnTop(true);
  win.moveTop();
  win.focus();
  setTimeout(() => { if (!win.isDestroyed()) win.setAlwaysOnTop(false); }, 600);
}

function openLogin(accountId) {
  const account = store.get().accounts.find((a) => a.id === accountId);
  if (!account) throw new Error('계정을 찾지 못했습니다');
  const provider = getProvider(account.provider);
  if (!provider) throw new Error('알 수 없는 서비스');
  if (provider.kind !== 'web') {
    // CLI accounts have no login window; say how to sign in instead of doing nothing.
    showCliLoginGuide(account, provider);
    return;
  }
  const existing = loginWindows.get(accountId);
  if (existing && !existing.isDestroyed()) {
    bringLoginToFront(existing);
    return;
  }
  const ses = accountSession(account);
  const title = `${provider.name} 로그인${account.label ? ' – ' + account.label : ''}`;
  log.info('login: open', provider.id, 'account', accountId.slice(0, 8));
  ses.resolveProxy(provider.loginUrl)
    .then((proxy) => log.info('login: proxy for', log.safeUrl(provider.loginUrl), '=', proxy))
    .catch(() => {});
  const win = new BrowserWindow({
    width: 500,
    height: 760,
    title,
    show: false,
    autoHideMenuBar: true,
    backgroundColor: '#ffffff',
    icon: path.join(ASSETS, 'icon.png'),
    webPreferences: { session: ses, contextIsolation: true, sandbox: true }
  });
  loginWindows.set(accountId, win);
  bringLoginToFront(win);

  win.webContents.setWindowOpenHandler(({ url }) => {
    // The error page's "open in browser" link goes to the real browser.
    if (win.webContents.getURL().startsWith('data:')) {
      if (/^https:\/\//.test(url)) shell.openExternal(url);
      return { action: 'deny' };
    }
    // Sign-in popups (Google, Apple, Microsoft) stay in this account's session.
    return { action: 'allow' };
  });
  win.webContents.on('did-fail-load', (_e, code, desc, url, isMainFrame) => {
    if (!isMainFrame || code === -3) return; // -3 = ERR_ABORTED, a normal redirect
    log.warn('login: load failed', provider.id, code, desc, log.safeUrl(url));
    if (!win.isDestroyed()) win.loadURL(loginErrorPage({ providerName: provider.name, loginUrl: provider.loginUrl, code, desc }));
  });
  win.webContents.on('certificate-error', (_e, url, error) => log.warn('login: certificate error', error, log.safeUrl(url)));
  win.webContents.on('render-process-gone', (_e, details) => log.error('login: renderer gone', details));
  win.webContents.on('did-navigate', (_e, url, code) => log.info('login: navigated', log.safeUrl(url), code));
  win.loadURL(provider.loginUrl, { userAgent: chromeUserAgent() }).catch((err) => {
    if (err && err.code !== 'ERR_ABORTED') log.warn('login: loadURL', err.code || err.message);
  });

  let closing = false;
  const checkDone = async () => {
    if (closing || win.isDestroyed()) return;
    let pathname;
    try {
      pathname = new URL(win.webContents.getURL()).pathname;
    } catch {
      return;
    }
    if (/\/(login|auth|log-in|signin)/i.test(pathname)) return;
    try {
      if (await provider.isLoggedIn(ses)) {
        closing = true;
        log.info('login: done', provider.id);
        setTimeout(() => { if (!win.isDestroyed()) win.close(); }, 800);
      }
    } catch (err) {
      log.warn('login: check failed', err);
    }
  };
  win.webContents.on('did-navigate', checkDone);
  win.webContents.on('did-navigate-in-page', checkDone);
  const poll = setInterval(checkDone, 2000);
  win.on('closed', () => {
    clearInterval(poll);
    loginWindows.delete(accountId);
    log.info('login: window closed', provider.id, closing ? '(signed in)' : '(not signed in)');
    const acc = store.get().accounts.find((a) => a.id === accountId);
    if (acc) usage.refreshAccount(acc);
  });
}

async function showCliLoginGuide(account, provider) {
  const guide = provider.loginGuide || { title: `${provider.name} 로그인`, steps: [provider.description] };
  log.info('login: cli guide', provider.id);
  const parent = settingsWin && !settingsWin.isDestroyed() && settingsWin.isVisible() ? settingsWin : null;
  const buttons = ['다시 불러오기', '명령어 복사', '닫기'];
  const opts = {
    type: 'info',
    title: `${APP_NAME} · ${provider.name} 로그인`,
    message: guide.title,
    detail: guide.steps.join('\n'),
    buttons,
    defaultId: 0,
    cancelId: 2,
    noLink: true
  };
  const { response } = parent ? await dialog.showMessageBox(parent, opts) : await dialog.showMessageBox(opts);
  if (response === 1 && guide.command) {
    clipboard.writeText(guide.command);
  }
  if (response !== 2) {
    const acc = store.get().accounts.find((a) => a.id === account.id);
    if (acc) usage.refreshAccount(acc);
  }
}

function openLogFolder() {
  const dir = log.dir();
  if (dir) shell.openPath(dir);
}

// ---------- settings changes ----------

function updateSettings(patch) {
  const before = store.get();
  const after = store.update(patch);
  if (widget && !widget.isDestroyed()) {
    if (before.ui.alwaysOnTop !== after.ui.alwaysOnTop) widget.setAlwaysOnTop(after.ui.alwaysOnTop, 'floating');
    if (before.ui.size !== after.ui.size) {
      widget.webContents.setZoomFactor(zoomFactor());
      applyWidgetBounds();
    }
  }
  if (before.launchAtLogin !== after.launchAtLogin) applyLoginItem(after.launchAtLogin);
  broadcast();
  return publicState();
}

function applyLoginItem(open) {
  if (process.platform === 'win32' || process.platform === 'darwin') {
    app.setLoginItemSettings({ openAtLogin: Boolean(open) });
  }
}

/** A message for the user about their accounts: in the settings window, or a Windows notice. */
function notice(text) {
  log.info('notice:', text);
  if (settingsWin && !settingsWin.isDestroyed() && settingsWin.isVisible()) {
    settingsWin.webContents.send('notice', text);
  } else if (Notification.isSupported()) {
    new Notification({ title: APP_NAME, body: text, icon: path.join(ASSETS, 'icon.png') }).show();
  }
}

/**
 * Returns { ok: true, id } or { ok: false, notice, suggestion } when the name is already
 * used by another account of the same service (the settings window then offers suggestion).
 */
function addAccount({ provider, label }) {
  const p = getProvider(provider);
  if (!p) throw new Error('알 수 없는 서비스');
  const accounts = store.get().accounts;
  const clean = cleanLabel(label);
  if (clean && labelTaken(accounts, serviceOf, p.service, clean)) {
    return { ok: false, notice: `${p.name}에 이미 "${clean}" 이름이 있어요.`, suggestion: freeLabel(accounts, serviceOf, p.service, clean) };
  }
  if (p.kind === 'local' && accounts.some((a) => a.provider === provider)) {
    // A CLI is signed in to one account only, so a second import would be the same account.
    return { ok: false, notice: '이미 가져온 계정이에요.' };
  }
  const account = { id: crypto.randomUUID(), provider, label: clean, enabled: true, meta: {} };
  store.setAccounts(accounts.concat(account));
  freshAccounts.add(account.id);
  broadcast();
  log.info('account: added', provider);
  if (p.kind === 'web') {
    try {
      openLogin(account.id);
    } catch (err) {
      log.error('login: could not open window', err);
      throw new Error('로그인 창을 열지 못했습니다: ' + (err.message || err));
    }
  } else {
    // If the CLI is not signed in (or its login expired), explain right away.
    Promise.resolve(usage.refreshAccount(account)).then(() => {
      const st = usage.snapshot()[account.id];
      if (st && st.status === 'login') showCliLoginGuide(account, p);
    }).catch((err) => log.warn('account: first refresh', err));
  }
  return { ok: true, id: account.id };
}

async function removeAccount(id) {
  const account = store.get().accounts.find((a) => a.id === id);
  if (!account) return;
  store.setAccounts(store.get().accounts.filter((a) => a.id !== id));
  usage.forget(id);
  const p = getProvider(account.provider);
  if (p && p.kind === 'web') {
    try {
      await accountSession(account).clearStorageData();
    } catch {
      // Storage may already be gone.
    }
  }
  broadcast();
}

function updateAccount({ id, label, enabled }) {
  const current = store.get().accounts;
  const target = current.find((a) => a.id === id);
  if (target && typeof label === 'string') {
    const clean = cleanLabel(label);
    const service = serviceOf(target.provider);
    if (clean && labelTaken(current, serviceOf, service, clean, id)) {
      const p = getProvider(target.provider);
      return { ok: false, notice: `${p ? p.name : ''}에 이미 "${clean}" 이름이 있어요.`, suggestion: freeLabel(current, serviceOf, service, clean, id) };
    }
  }
  const accounts = current.map((a) => {
    if (a.id !== id) return a;
    const next = Object.assign({}, a);
    if (typeof label === 'string') next.label = cleanLabel(label);
    if (typeof enabled === 'boolean') next.enabled = enabled;
    return next;
  });
  store.setAccounts(accounts);
  const acc = accounts.find((a) => a.id === id);
  if (acc && typeof enabled === 'boolean') {
    if (enabled) usage.refreshAccount(acc);
    else usage.forget(id);
  }
  broadcast();
  return { ok: true };
}

function moveAccount({ id, dir }) {
  const accounts = store.get().accounts;
  const i = accounts.findIndex((a) => a.id === id);
  const j = i + (dir < 0 ? -1 : 1);
  if (i < 0 || j < 0 || j >= accounts.length) return;
  [accounts[i], accounts[j]] = [accounts[j], accounts[i]];
  store.setAccounts(accounts);
  broadcast();
}

function saveMeta(id, meta) {
  const all = store.get().accounts;
  const acc = all.find((a) => a.id === id);
  if (!acc) return;
  const service = serviceOf(acc.provider);
  const email = meta.email;
  if (email && freshAccounts.has(id)) {
    freshAccounts.delete(id);
    const twin = sameLogin(all, serviceOf, service, email, id);
    if (twin) {
      // The same login added twice: keep the one that was there first.
      log.info('account: same login already added, removing the new one');
      const p = getProvider(acc.provider);
      removeAccount(id);
      notice(`이미 추가된 ${p ? p.name : ''} 계정이에요${twin.label ? ` ("${twin.label}")` : ''}. 새로 추가한 항목은 지웠어요.`);
      return;
    }
  }
  const next = Object.assign({}, acc, { meta: Object.assign({}, acc.meta, meta) });
  // No name given: use the part of the email before the @, numbered if it is taken.
  if (!next.label && email) next.label = freeLabel(all, serviceOf, service, labelFromEmail(email), id);
  store.setAccounts(all.map((a) => (a.id === id ? next : a)));
  if (next.label !== acc.label) broadcast();
}

// ---------- tray and notifications ----------

function createTray() {
  const icon = nativeImage.createFromPath(path.join(ASSETS, 'tray.png'));
  tray = new Tray(icon);
  tray.setToolTip(`${APP_NAME} · Token Meter`);
  tray.on('click', toggleWidget);
  tray.setContextMenu(Menu.buildFromTemplate([
    { label: '위젯 보이기/숨기기', click: toggleWidget },
    { label: '설정…', click: openSettings },
    { label: '로그 폴더 열기', click: openLogFolder },
    { type: 'separator' },
    { label: '종료', click: quit }
  ]));
}

function updateTrayTooltip(state) {
  if (!tray) return;
  const lines = state.accounts.filter((a) => a.enabled).map((a) => {
    const u = state.usage[a.id] && state.usage[a.id].usage;
    const five = u && u.fiveHour ? Math.round(u.fiveHour.usedPercent) + '%' : '-';
    const week = u && u.weekly ? Math.round(u.weekly.usedPercent) + '%' : '-';
    return `${a.providerName}${a.label ? ' ' + a.label : ''}: 5시간 ${five} / 주간 ${week}`;
  });
  tray.setToolTip([APP_NAME].concat(lines).join('\n').slice(0, 127));
}

function formatReset(ms) {
  if (!ms) return '';
  const d = new Date(ms);
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getMonth() + 1}/${d.getDate()} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function notify({ account, windowLabel, usedPercent, resetsAt, level }) {
  if (!Notification.isSupported()) return;
  const p = getProvider(account.provider);
  const name = `${p ? p.name : account.provider}${account.label ? ' ' + account.label : ''}`;
  new Notification({
    title: `${name}: ${windowLabel} 남은 한도 ${100 - level}% 이하`,
    body: `지금 ${Math.max(0, Math.round(100 - usedPercent))}% 남았습니다.${resetsAt ? ' 초기화 ' + formatReset(resetsAt) : ''}`,
    icon: path.join(ASSETS, 'icon.png'),
    silent: false
  }).show();
}

function quit() {
  quitting = true;
  app.quit();
}

// ---------- IPC ----------

function registerIpc() {
  ipcMain.handle('state:get', () => publicState());
  ipcMain.handle('settings:update', (_e, patch) => updateSettings(patch));
  ipcMain.handle('accounts:add', (_e, payload) => addAccount(payload));
  ipcMain.handle('accounts:update', (_e, payload) => updateAccount(payload));
  ipcMain.handle('accounts:remove', (_e, id) => removeAccount(id));
  ipcMain.handle('accounts:login', (_e, id) => openLogin(id));
  ipcMain.handle('accounts:move', (_e, payload) => moveAccount(payload));
  ipcMain.handle('usage:refresh', () => usage.refreshAll());
  ipcMain.handle('settings:open', () => openSettings());
  ipcMain.handle('logs:open', () => openLogFolder());
  ipcMain.on('widget:resize', (_e, size) => {
    if (!size || !Number.isFinite(size.width) || !Number.isFinite(size.height)) return;
    lastContentSize = {
      width: size.width,
      height: size.height,
      panel: Number.isFinite(size.panel) ? size.panel : 0,
      panelWidth: Number.isFinite(size.panelWidth) ? size.panelWidth : 0
    };
    applyWidgetBounds();
  });
  ipcMain.on('widget:menu', () => {
    if (widget && !widget.isDestroyed()) widgetMenu().popup({ window: widget });
  });
  ipcMain.on('ui:expanded', (_e, expanded) => {
    store.update({ ui: { expanded: Boolean(expanded) } });
    if (expanded) usage.refreshIfStale();
  });
}

// ---------- startup ----------

app.whenReady().then(() => {
  log.info('start', APP_NAME, app.getVersion(), 'electron', process.versions.electron,
    'os', os.type(), os.release(), process.arch, 'locale', app.getLocale());
  store = new Store(app.getPath('userData'));
  usage = new UsageManager({
    getSettings: () => store.get(),
    getSession: accountSession,
    saveMeta
  });
  usage.on('change', broadcast);
  usage.on('alert', notify);
  registerIpc();
  createTray();
  createWidget();
  screen.on('display-metrics-changed', applyWidgetBounds);
  screen.on('display-removed', applyWidgetBounds);
  usage.start();
  // The executable's name changed with the rename; point the login item at the current one.
  if (store.get().launchAtLogin) applyLoginItem(true);
  if (store.get().accounts.length === 0) openSettings();
});

app.on('window-all-closed', (e) => {
  // The widget lives in the tray; closing windows must not end the app.
  if (!quitting) e.preventDefault();
});

app.on('before-quit', () => {
  quitting = true;
  if (usage) usage.stop();
});
