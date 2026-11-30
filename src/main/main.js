'use strict';

const path = require('path');
const crypto = require('crypto');
const { app, BrowserWindow, Tray, Menu, ipcMain, screen, session, nativeImage, Notification, shell } = require('electron');
const { Store, LAYOUTS, SIZES, REFRESH_CHOICES } = require('./store');
const { UsageManager } = require('./usage');
const { getProvider, describeProviders } = require('./providers');
const { chromeUserAgent } = require('./providers/http');
const { placeWidget, anchorFromBounds } = require('./placement');

const ROOT = path.join(__dirname, '..', '..');
const APP_NAME = 'TO ME';

// The app was called "AI Usage Widget" before 1.1.0. Keep its data folder so
// settings and account logins carry over. Must run before the single-instance lock.
app.setPath('userData', path.join(app.getPath('appData'), 'AI Usage Widget'));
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
        providerName: p ? p.name : a.provider,
        providerKind: p ? p.kind : 'web',
        logo: p ? p.logo : 'generic',
        plan: (a.meta && a.meta.plan) || null,
        email: (a.meta && a.meta.email) || null
      };
    }),
    usage: usage ? usage.snapshot() : {},
    providers: describeProviders(),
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
    { label: '지금 새로고침', click: () => usage.refreshAll() },
    { type: 'separator' },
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

function openLogin(accountId) {
  const account = store.get().accounts.find((a) => a.id === accountId);
  if (!account) return;
  const provider = getProvider(account.provider);
  if (!provider || provider.kind !== 'web') return;
  const existing = loginWindows.get(accountId);
  if (existing && !existing.isDestroyed()) {
    existing.focus();
    return;
  }
  const ses = accountSession(account);
  const win = new BrowserWindow({
    width: 500,
    height: 760,
    title: `${provider.name} 로그인${account.label ? ' – ' + account.label : ''}`,
    autoHideMenuBar: true,
    backgroundColor: '#ffffff',
    webPreferences: { session: ses, contextIsolation: true, sandbox: true }
  });
  loginWindows.set(accountId, win);
  win.webContents.setWindowOpenHandler(() => ({ action: 'allow' }));
  win.loadURL(provider.loginUrl, { userAgent: chromeUserAgent() });

  let closing = false;
  const checkDone = async () => {
    if (closing || win.isDestroyed()) return;
    const url = win.webContents.getURL();
    if (/\/(login|auth|log-in|signin)/i.test(new URL(url).pathname)) return;
    if (await provider.isLoggedIn(ses)) {
      closing = true;
      setTimeout(() => { if (!win.isDestroyed()) win.close(); }, 800);
    }
  };
  win.webContents.on('did-navigate', checkDone);
  win.webContents.on('did-navigate-in-page', checkDone);
  const poll = setInterval(checkDone, 2000);
  win.on('closed', () => {
    clearInterval(poll);
    loginWindows.delete(accountId);
    const acc = store.get().accounts.find((a) => a.id === accountId);
    if (acc) usage.refreshAccount(acc);
  });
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
  if (before.refreshMinutes !== after.refreshMinutes) usage.start();
  if (before.launchAtLogin !== after.launchAtLogin) applyLoginItem(after.launchAtLogin);
  broadcast();
  return publicState();
}

function applyLoginItem(open) {
  if (process.platform === 'win32' || process.platform === 'darwin') {
    app.setLoginItemSettings({ openAtLogin: Boolean(open) });
  }
}

function addAccount({ provider, label }) {
  const p = getProvider(provider);
  if (!p) throw new Error('알 수 없는 서비스');
  const account = { id: crypto.randomUUID(), provider, label: String(label || '').trim().slice(0, 40), enabled: true, meta: {} };
  store.setAccounts(store.get().accounts.concat(account));
  broadcast();
  if (p.kind === 'web') openLogin(account.id);
  else usage.refreshAccount(account);
  return account.id;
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
  const accounts = store.get().accounts.map((a) => {
    if (a.id !== id) return a;
    const next = Object.assign({}, a);
    if (typeof label === 'string') next.label = label.trim().slice(0, 40);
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
  const accounts = store.get().accounts.map((a) => (a.id === id ? Object.assign({}, a, { meta: Object.assign({}, a.meta, meta) }) : a));
  store.setAccounts(accounts);
}

// ---------- tray and notifications ----------

function createTray() {
  const icon = nativeImage.createFromPath(path.join(ASSETS, 'tray.png'));
  tray = new Tray(icon);
  tray.setToolTip(`${APP_NAME} · Token Meter`);
  tray.on('click', toggleWidget);
  tray.setContextMenu(Menu.buildFromTemplate([
    { label: '위젯 보이기/숨기기', click: toggleWidget },
    { label: '지금 새로고침', click: () => usage.refreshAll() },
    { label: '설정…', click: openSettings },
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
    title: `${name}: ${windowLabel} 한도 ${level}% 넘음`,
    body: `지금 ${Math.round(usedPercent)}% 사용했습니다.${resetsAt ? ' 초기화 ' + formatReset(resetsAt) : ''}`,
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
  });
}

// ---------- startup ----------

app.whenReady().then(() => {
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
