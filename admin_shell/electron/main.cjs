const { app, BrowserWindow, shell, dialog } = require('electron');
const path = require('node:path');
const { URL } = require('node:url');
const APP_URL = process.env.ESMAIRO_ADMIN_URL || 'https://esmairo-time.senfib-1373.workers.dev/admin/';
const APP_HOST = new URL(APP_URL).host;
let win;
const gotLock = app.requestSingleInstanceLock();
if (!gotLock) app.quit();
else {
  app.on('second-instance', () => { if (win) { if (win.isMinimized()) win.restore(); win.focus(); } });
  app.whenReady().then(createWindow);
  app.on('activate', () => { if (BrowserWindow.getAllWindows().length === 0) createWindow(); });
  app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit(); });
}
function createWindow() {
  win = new BrowserWindow({
    width: 1280, height: 820, minWidth: 420, minHeight: 560,
    backgroundColor: '#0b0b14', title: 'ESMAIRO Time Admin', autoHideMenuBar: true,
    icon: path.resolve(__dirname, '../assets/icon.ico'),
    webPreferences: { contextIsolation: true, nodeIntegration: false, sandbox: true }
  });
  win.removeMenu();
  win.webContents.setWindowOpenHandler(({ url }) => { openExternal(url); return { action: 'deny' }; });
  win.webContents.on('will-navigate', (event, target) => {
    if (target.startsWith('file:')) return;
    event.preventDefault();
    openExternal(target);
  });
  win.loadFile(path.resolve(__dirname, '../web/index.html')).catch(showOffline);
}
function openExternal(target) {
  try { const u = new URL(target); if (u.protocol === 'https:') shell.openExternal(u.toString()); }
  catch {}
}
function showOffline() {
  if (!win || win.isDestroyed()) return;
  const html = `<html lang="fa" dir="rtl"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><body style="font:16px Tahoma;background:#0b0b14;color:#f1ece0;display:grid;place-content:center;text-align:center;height:90vh"><h2>اتصال برقرار نشد</h2><p>اینترنت را بررسی کنید.</p><button onclick="location.href='${APP_URL}'" style="padding:12px 20px;border:1px solid #d4af37;border-radius:12px;background:#1f1f29;color:#f3d46b">تلاش دوباره</button></body></html>`;
  win.loadURL('data:text/html;charset=utf-8,' + encodeURIComponent(html));
}
