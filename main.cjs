const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { app, BrowserWindow, ipcMain, Menu, nativeImage, screen, Tray } = require('electron');
const { monitorInput, neutralInput } = require('./input-monitor.cjs');
const { leaveFrequencies } = require('./renderer/interaction.js');

const bounds = { width: 316, height: 354 };
const page = path.join(__dirname, 'renderer', 'index.html');
const pageUrl = pathToFileURL(page).href;
const roles = new Set(['xiaofeiyu', 'doubao']);
const preferences = { role: 'xiaofeiyu', sound: true, leaveFrequency: 'medium', leaveDelaySeconds: 3 };
let position;
let preferencesFile;
let petWindow;
let tray;
let dragOffset;
let quitting = false;
let quitTimer;
let stopInput;
let shiftStartedAt = Date.now();

function loadPreferences() {
  preferencesFile = path.join(app.getPath('userData'), 'pet.json');
  try {
    const saved = JSON.parse(fs.readFileSync(preferencesFile, 'utf8'));
    if (roles.has(saved?.role)) preferences.role = saved.role;
    if (typeof saved?.sound === 'boolean') preferences.sound = saved.sound;
    if (typeof saved?.leaveFrequency === 'string' && Object.hasOwn(leaveFrequencies, saved.leaveFrequency)) {
      preferences.leaveFrequency = saved.leaveFrequency;
    } else if (Number.isInteger(saved?.leaveMinutes) && saved.leaveMinutes >= 0 && saved.leaveMinutes <= 240) {
      if (saved.leaveMinutes === 0) preferences.leaveFrequency = 'off';
      else if (saved.leaveMinutes <= 5) preferences.leaveFrequency = 'high';
      else if (saved.leaveMinutes > 15) preferences.leaveFrequency = 'low';
    }
    if (Number.isInteger(saved?.leaveDelaySeconds) && saved.leaveDelaySeconds >= 0 && saved.leaveDelaySeconds <= 30) {
      preferences.leaveDelaySeconds = saved.leaveDelaySeconds;
    }
    if (Number.isSafeInteger(saved?.position?.x) && Number.isSafeInteger(saved.position.y)) {
      position = { x: saved.position.x, y: saved.position.y };
    }
  } catch (error) {
    if (error.code !== 'ENOENT') console.warn('读取桌宠偏好失败', error.message);
  }
}

function savePreferences() {
  const temporary = `${preferencesFile}.tmp`;
  try {
    fs.mkdirSync(path.dirname(preferencesFile), { recursive: true });
    fs.writeFileSync(temporary, JSON.stringify({ ...preferences, position }));
    fs.renameSync(temporary, preferencesFile);
  } catch (error) {
    console.warn('保存桌宠偏好失败', error.message);
  }
}

function defaultPosition() {
  const { x, y, width, height } = screen.getPrimaryDisplay().workArea;
  return { x: x + Math.max(0, width - bounds.width - 24), y: y + Math.max(0, height - bounds.height - 24) };
}

function fitDisplay(point, display = screen.getDisplayMatching({ ...point, ...bounds })) {
  const { x, y, width, height } = display.workArea;
  return {
    x: Math.max(x, Math.min(point.x, x + width - bounds.width)),
    y: Math.max(y, Math.min(point.y, y + height - bounds.height)),
  };
}

function placePet(point) {
  petWindow.setPosition(point.x, point.y);
  const [x, y] = petWindow.getPosition();
  position = { x, y };
  savePreferences();
}

function dragPet(phase) {
  const cursor = screen.getCursorScreenPoint();
  if (phase === 'start') {
    const [x, y] = petWindow.getPosition();
    dragOffset = { x: cursor.x - x, y: cursor.y - y };
    return;
  }
  if (!dragOffset) return;
  const point = { x: cursor.x - dragOffset.x, y: cursor.y - dragOffset.y };
  if (phase === 'move') {
    petWindow.setPosition(point.x, point.y);
    return;
  }
  dragOffset = undefined;
  placePet(fitDisplay(point, screen.getDisplayNearestPoint(cursor)));
}

function sendAction(action) {
  petWindow?.webContents.send('pet:action', action);
}

function sendInput(input) {
  if (petWindow && !petWindow.webContents.isDestroyed()) petWindow.webContents.send('pet:input', input);
}

function startInputSync() {
  if (stopInput || quitting) return;
  const stop = monitorInput(sendInput, () => {
    if (stopInput !== stop) return;
    stopInput = undefined;
    sendInput(neutralInput);
  });
  stopInput = stop;
}

function stopInputSync() {
  stopInput?.();
  stopInput = undefined;
  sendInput(neutralInput);
}

function finishQuit() {
  quitting = true;
  clearTimeout(quitTimer);
  stopInputSync();
  app.quit();
}

function requestOffDuty() {
  if (quitTimer) return;
  if (!petWindow || petWindow.webContents.isLoadingMainFrame() || petWindow.webContents.isCrashed()) {
    finishQuit();
    return;
  }
  petWindow.showInactive();
  quitTimer = setTimeout(finishQuit, 18000);
  sendAction('off-duty');
}

function showPet() {
  petWindow?.showInactive();
}

function getPetState() {
  return { ...preferences, tracking: Boolean(stopInput), shiftStartedAt,
    leaveAnimationReady: fs.existsSync(path.join(__dirname, 'assets', 'xiaofeiyu', 'request_leave.webm')) };
}

function resetPosition() {
  placePet(defaultPosition());
  showPet();
}

function petMenu() {
  return Menu.buildFromTemplate([
    { label: `交班给${preferences.role === 'xiaofeiyu' ? '豆包' : '小肥鱼'}`, click: () => sendAction('handoff') },
    { label: '播放待机', click: () => sendAction('idle') },
    { label: '跟随键鼠', type: 'checkbox', checked: Boolean(stopInput), click: item => {
      if (item.checked) startInputSync();
      else stopInputSync();
    } },
    { label: '声音', type: 'checkbox', checked: preferences.sound, click: () => sendAction('toggle-sound') },
    { type: 'separator' },
    { label: '找回桌宠', click: resetPosition },
    { label: '下班', click: requestOffDuty },
  ]);
}

function createTray() {
  const fishPng = 'iVBORw0KGgoAAAANSUhEUgAAABAAAAAQCAYAAAAf8/9hAAAAOUlEQVR4nGNgGJTAsOXSf2RMtkZCBqGIEdKMbggKn5AiggZS3QBSMHUMoDgQqRKN+AzCnmpGAQwAANBGC4z1QTXRAAAAAElFTkSuQmCC';
  const icon = nativeImage.createFromBuffer(Buffer.from(fishPng, 'base64'));
  if (process.platform === 'darwin') icon.setTemplateImage(true);
  tray = new Tray(icon);
  tray.setToolTip('小肥鱼和豆包');
  tray.on('click', () => {
    if (process.platform === 'darwin') tray.popUpContextMenu(petMenu());
    else showPet();
  });
  tray.on('right-click', () => tray.popUpContextMenu(petMenu()));
}

function isPetMessage(event) {
  return event.sender === petWindow?.webContents
    && event.senderFrame === event.sender.mainFrame
    && event.senderFrame?.url === pageUrl;
}

function registerIpc() {
  ipcMain.handle('pet:get-state', event => {
    if (!isPetMessage(event)) throw new Error('无效的桌宠窗口');
    return getPetState();
  });
  ipcMain.handle('pet:set-state', (event, state) => {
    if (!isPetMessage(event) || !roles.has(state?.role) || typeof state.sound !== 'boolean') {
      throw new Error('无效的桌宠状态');
    }
    if (preferences.role !== state.role) shiftStartedAt = Date.now();
    preferences.role = state.role;
    preferences.sound = state.sound;
    savePreferences();
    return getPetState();
  });
  ipcMain.handle('pet:command', (event, command) => {
    if (!isPetMessage(event)) throw new Error('无效的桌宠窗口');
    if (command === 'toggle-tracking') {
      if (stopInput) stopInputSync();
      else startInputSync();
    } else if (command === 'reset-position') {
      resetPosition();
    } else if (command === 'off-duty') {
      requestOffDuty();
    }
    return getPetState();
  });
  ipcMain.handle('pet:leave-settings', (event, settings) => {
    if (!isPetMessage(event)) throw new Error('无效的桌宠窗口');
    const { leaveFrequency, leaveDelaySeconds } = settings ?? {};
    if (typeof leaveFrequency !== 'string' || !Object.hasOwn(leaveFrequencies, leaveFrequency)) {
      return { error: '请选择自动申请频率。' };
    }
    if (!Number.isInteger(leaveDelaySeconds) || leaveDelaySeconds < 0 || leaveDelaySeconds > 30) {
      return { error: '延迟须为 0–30 秒。' };
    }
    Object.assign(preferences, { leaveFrequency, leaveDelaySeconds });
    savePreferences();
    return getPetState();
  });
  ipcMain.on('pet:drag', (event, phase) => {
    if (isPetMessage(event) && ['start', 'move', 'end'].includes(phase)) dragPet(phase);
  });
  ipcMain.on('pet:quit', event => {
    if (isPetMessage(event)) finishQuit();
  });
}

function createWindow() {
  petWindow = new BrowserWindow({
    ...fitDisplay(position ?? defaultPosition()),
    ...bounds,
    frame: false,
    transparent: true,
    hasShadow: false,
    resizable: false,
    minimizable: false,
    maximizable: false,
    fullscreenable: false,
    alwaysOnTop: true,
    skipTaskbar: true,
    show: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      nodeIntegration: false,
      contextIsolation: true,
      sandbox: true,
      autoplayPolicy: 'no-user-gesture-required',
    },
  });
  petWindow.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  petWindow.webContents.on('will-navigate', event => event.preventDefault());
  petWindow.once('ready-to-show', () => {
    showPet();
    startInputSync();
  });
  petWindow.on('close', event => {
    if (quitting) return;
    event.preventDefault();
    requestOffDuty();
  });
  petWindow.on('closed', () => { petWindow = undefined; });
  petWindow.loadFile(page).catch(error => {
    console.error('打开桌宠失败', error.message);
    finishQuit();
  });
}

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', showPet);
  app.on('activate', showPet);
  app.on('before-quit', event => {
    if (quitting || !petWindow) return;
    event.preventDefault();
    requestOffDuty();
  });
  app.whenReady().then(() => {
    loadPreferences();
    registerIpc();
    Menu.setApplicationMenu(null);
    app.dock?.hide();
    createWindow();
    createTray();
    const restoreOnDisplayChange = () => {
      if (!petWindow || dragOffset) return;
      const [x, y] = petWindow.getPosition();
      const point = fitDisplay({ x, y });
      if (point.x !== x || point.y !== y) placePet(point);
    };
    screen.on('display-removed', restoreOnDisplayChange);
    screen.on('display-metrics-changed', restoreOnDisplayChange);
  }).catch(error => {
    console.error('启动桌宠失败', error.message);
    finishQuit();
  });
}
