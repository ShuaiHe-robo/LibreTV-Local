const { app, BrowserWindow, dialog, utilityProcess, session } = require('electron');
const { randomBytes } = require('node:crypto');
const path = require('node:path');

const port = 38427; // A stable origin keeps IndexedDB and settings across restarts.
const origin = `http://127.0.0.1:${port}`;
let window;
let server;
let quitting = false;

function fail(message) {
  if (quitting) return;
  quitting = true;
  dialog.showErrorBox('LibreTV 启动或运行失败', message);
  app.quit();
}

async function launch() {
  const password = randomBytes(32).toString('hex');
  const dir = path.join(process.resourcesPath, 'server');
  server = utilityProcess.fork(path.join(dir, 'desktop-server.cjs'), [], {
    cwd: dir,
    env: { ...process.env, NODE_ENV: 'production', PORT: String(port), PASSWORD: password, COOKIE_SECURE: 'false' },
    stdio: 'pipe',
  });
  let errors = '';
  server.stdout.resume();
  server.stderr.on('data', chunk => { errors = (errors + chunk).slice(-2000); });
  server.on('exit', code => fail(`本地服务已停止（${code}）。请确认端口 ${port} 未被占用。\n${errors}`));
  const timeout = setTimeout(() => fail('本地服务启动超时。'), 60000);
  try {
    await new Promise(resolve => server.once('message', resolve));
    const client = session.defaultSession;
    const login = await client.fetch(`${origin}/api/auth`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ password }),
      credentials: 'include',
      redirect: 'error',
      useSessionCookies: true,
    });
    if (!login.ok) throw new Error(`本地登录失败（${login.status}）`);
    window = new BrowserWindow({
      width: 1280, height: 800, autoHideMenuBar: true,
      icon: path.join(dir, 'public', 'icons', 'icon-192.png'),
      webPreferences: { sandbox: true, contextIsolation: true, nodeIntegration: false },
    });
    window.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
    window.webContents.on('will-navigate', (event, url) => {
      if (new URL(url).origin !== origin) event.preventDefault();
    });
    await window.loadURL(origin);
  } finally {
    clearTimeout(timeout);
  }
}

if (app.requestSingleInstanceLock()) {
  app.on('second-instance', () => {
    if (window?.isMinimized()) window.restore();
    window?.focus();
  });
  app.on('before-quit', () => {
    quitting = true;
    server?.kill();
  });
  app.on('window-all-closed', () => app.quit());
  app.whenReady().then(launch).catch(error => fail(error.message));
} else {
  app.quit();
}
