import {
  app,
  BrowserWindow,
  Menu,
  shell,
  ipcMain,
  Notification,
  nativeTheme,
  type MenuItemConstructorOptions,
} from 'electron';
import path from 'node:path';
import fs from 'node:fs';
import os from 'node:os';
import {
  Channel,
  type ApiRequest,
  type ApiResult,
  type DaemonInfo,
  type MenuAction,
  type NotifyPayload,
} from './bridge';

const DEFAULT_DAEMON_URL = 'http://127.0.0.1:7471/';
// Compiled to dist/main/; the page stays in src/renderer/ (it is also served by the daemon, so it is not built).
const RENDERER_PAGE = path.join(__dirname, '..', '..', 'src', 'renderer', 'index.html');

let mainWindow: BrowserWindow | null = null;
let currentDataDir: string | null = null;
let cliUrl: string | null = null; // --url: talk to this console address instead of the one in status.json

interface CliArgs {
  url?: string;
  dataDir?: string;
}

function parseArgs(argv: readonly string[]): CliArgs {
  const args: CliArgs = {};
  for (let i = 0; i < argv.length; i += 1) {
    const next = argv[i + 1];
    if (argv[i] === '--url' && next) {
      args.url = next;
      i += 1;
    } else if (argv[i] === '--data-dir' && next) {
      args.dataDir = next;
      i += 1;
    }
  }
  return args;
}

function resolveDataDir(): string {
  if (process.env.AI_TEAM_DAEMON_HOME) return process.env.AI_TEAM_DAEMON_HOME;
  if (process.platform === 'darwin') {
    return path.join(os.homedir(), 'Library', 'Application Support', 'ai-team-daemon');
  }
  if (process.platform === 'win32') {
    return path.join(process.env.APPDATA || path.join(os.homedir(), 'AppData', 'Roaming'), 'ai-team-daemon');
  }
  return path.join(process.env.XDG_CONFIG_HOME || path.join(os.homedir(), '.config'), 'ai-team-daemon');
}

function findDaemonUrl(dataDir: string): string | null {
  try {
    const statusFile = path.join(dataDir, 'status.json');
    if (fs.existsSync(statusFile)) {
      const snap = JSON.parse(fs.readFileSync(statusFile, 'utf8')) as { ui_url?: unknown } | null;
      if (snap && typeof snap.ui_url === 'string' && snap.ui_url) return snap.ui_url;
    }
  } catch {
    // fallback
  }
  return null;
}

function findDaemonToken(dataDir: string): string | null {
  try {
    const tokenFile = path.join(dataDir, 'ui.token');
    if (fs.existsSync(tokenFile)) {
      return fs.readFileSync(tokenFile, 'utf8').trim();
    }
  } catch {
    // fallback
  }
  return null;
}

function isWebUrl(url: unknown): url is string {
  return typeof url === 'string' && (url.startsWith('http:') || url.startsWith('https:'));
}

function sendMenuAction(action: MenuAction): void {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send(Channel.menuAction, action);
  }
}

function createMenu(): void {
  const isMac = process.platform === 'darwin';
  const template: MenuItemConstructorOptions[] = [
    ...(isMac
      ? [
          {
            label: app.name,
            submenu: [
              { role: 'about' },
              { type: 'separator' },
              { role: 'services' },
              { type: 'separator' },
              { role: 'hide' },
              { role: 'hideOthers' },
              { role: 'unhide' },
              { type: 'separator' },
              { role: 'quit' },
            ],
          } satisfies MenuItemConstructorOptions,
        ]
      : []),
    {
      label: 'Tệp',
      submenu: [
        {
          label: 'Giao việc mới…',
          accelerator: 'CmdOrCtrl+N',
          click: () => sendMenuAction('dispatch-task'),
        },
        { type: 'separator' },
        isMac ? { role: 'close' } : { role: 'quit', label: 'Thoát' },
      ],
    },
    {
      label: 'Thao tác',
      submenu: [
        {
          label: 'Tạm dừng / Tiếp tục',
          accelerator: 'CmdOrCtrl+P',
          click: () => sendMenuAction('toggle-pause'),
        },
        {
          label: 'Bật / Tắt chế độ drain',
          click: () => sendMenuAction('toggle-drain'),
        },
        {
          label: 'Dò lại công cụ AI',
          accelerator: 'CmdOrCtrl+Shift+R',
          click: () => sendMenuAction('redetect'),
        },
        {
          label: 'Xoay vòng token thiết bị',
          click: () => sendMenuAction('rotate-token'),
        },
        { type: 'separator' },
        {
          label: 'Làm mới dữ liệu',
          accelerator: 'F5',
          click: () => sendMenuAction('refresh'),
        },
        {
          label: 'Chuyển đổi giao diện (Sáng/Tối)',
          accelerator: 'CmdOrCtrl+T',
          click: () => sendMenuAction('toggle-theme'),
        },
      ],
    },
    {
      label: 'Điều hướng',
      submenu: [
        {
          label: 'Tổng quan',
          accelerator: 'CmdOrCtrl+1',
          click: () => sendMenuAction('tab-status'),
        },
        {
          label: 'Giao việc',
          accelerator: 'CmdOrCtrl+2',
          click: () => sendMenuAction('tab-dispatch'),
        },
        {
          label: 'Lượt chạy',
          accelerator: 'CmdOrCtrl+3',
          click: () => sendMenuAction('tab-runs'),
        },
        {
          label: 'Cài đặt',
          accelerator: 'CmdOrCtrl+4',
          click: () => sendMenuAction('tab-settings'),
        },
      ],
    },
    {
      label: 'Chỉnh sửa',
      submenu: [
        { role: 'undo', label: 'Hoàn tác' },
        { role: 'redo', label: 'Làm lại' },
        { type: 'separator' },
        { role: 'cut', label: 'Cắt' },
        { role: 'copy', label: 'Sao chép' },
        { role: 'paste', label: 'Dán' },
        { role: 'selectAll', label: 'Chọn tất cả' },
      ],
    },
    {
      label: 'Xem',
      submenu: [
        { role: 'reload', label: 'Tải lại' },
        { role: 'forceReload', label: 'Tải lại toàn bộ' },
        { role: 'toggleDevTools', label: 'Công cụ nhà phát triển' },
        { type: 'separator' },
        { role: 'resetZoom', label: 'Kích thước chuẩn' },
        { role: 'zoomIn', label: 'Phóng to' },
        { role: 'zoomOut', label: 'Thu nhỏ' },
        { type: 'separator' },
        { role: 'togglefullscreen', label: 'Toàn màn hình' },
      ],
    },
    {
      label: 'Cửa sổ',
      submenu: [
        { role: 'minimize', label: 'Thu nhỏ' },
        { role: 'zoom', label: 'Phóng to' },
        ...(isMac
          ? ([{ type: 'separator' }, { role: 'front' }] satisfies MenuItemConstructorOptions[])
          : ([{ role: 'close', label: 'Đóng' }] satisfies MenuItemConstructorOptions[])),
      ],
    },
    {
      role: 'help',
      label: 'Trợ giúp',
      submenu: [
        {
          label: 'Tài liệu AI Local Daemon',
          click: async () => {
            await shell.openExternal('https://github.com/demo-ai-team/ai-team-daemon');
          },
        },
      ],
    },
  ];

  const menu = Menu.buildFromTemplate(template);
  Menu.setApplicationMenu(menu);
}

function createWindow(): void {
  const cliArgs = parseArgs(process.argv);
  currentDataDir = cliArgs.dataDir || resolveDataDir();
  cliUrl = cliArgs.url || null;

  const window = new BrowserWindow({
    width: 1260,
    height: 880,
    minWidth: 880,
    minHeight: 640,
    title: 'AI Local Daemon',
    backgroundColor: nativeTheme.shouldUseDarkColors ? '#15171c' : '#f4f5f7',
    autoHideMenuBar: true, // the sidebar carries the navigation; Alt shows the menu
    show: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      nodeIntegration: false,
      contextIsolation: true,
      spellcheck: false,
    },
  });
  mainWindow = window;

  window.once('ready-to-show', () => {
    window.show();
  });

  window.webContents.setWindowOpenHandler(({ url }) => {
    if (isWebUrl(url)) {
      void shell.openExternal(url);
    }
    return { action: 'deny' };
  });

  void window.loadFile(RENDERER_PAGE);

  window.on('closed', () => {
    mainWindow = null;
  });
}

// IPC Handlers
ipcMain.on(Channel.notify, (_event, { title, body }: NotifyPayload) => {
  if (Notification.isSupported()) {
    new Notification({ title: title || 'AI Local Daemon', body: body || '' }).show();
  }
});

ipcMain.on(Channel.openExternal, (_event, url: unknown) => {
  if (isWebUrl(url)) {
    void shell.openExternal(url);
  }
});

ipcMain.handle(Channel.info, (): DaemonInfo => {
  const dataDir = currentDataDir || resolveDataDir();
  return {
    dataDir,
    daemonUrl: cliUrl || findDaemonUrl(dataDir) || DEFAULT_DAEMON_URL,
    hasToken: Boolean(findDaemonToken(dataDir)),
    platform: process.platform,
    version: app.getVersion(),
  };
});

ipcMain.handle(
  Channel.api,
  async (
    _event,
    { method = 'GET', pathname = '/api/state', body = undefined, customUrl = null }: ApiRequest = {},
  ): Promise<ApiResult> => {
    const dataDir = currentDataDir || resolveDataDir();
    const baseUrl = (customUrl || cliUrl || findDaemonUrl(dataDir) || DEFAULT_DAEMON_URL).replace(/\/+$/, '');
    const token = findDaemonToken(dataDir);
    const normalizedPath = pathname.startsWith('/') ? pathname : `/${pathname}`;
    const targetUrl = new URL(normalizedPath, baseUrl);

    const headers: Record<string, string> = { accept: 'application/json' };
    if (token) headers.authorization = `Bearer ${token}`;
    if (body !== undefined) headers['content-type'] = 'application/json';

    try {
      const res = await fetch(targetUrl, {
        method: method.toUpperCase(),
        headers,
        body: body === undefined ? undefined : typeof body === 'string' ? body : JSON.stringify(body),
      });
      const text = await res.text();
      let data: unknown;
      try {
        data = text ? JSON.parse(text) : null;
      } catch {
        data = text;
      }

      if (!res.ok) {
        const error =
          data && typeof data === 'object' && 'error' in data && data.error ? String(data.error) : `HTTP ${res.status}`;
        return { ok: false, status: res.status, error, body: data };
      }
      return { ok: true, status: res.status, body: data };
    } catch (err) {
      return { ok: false, status: 0, error: err instanceof Error ? err.message : String(err) };
    }
  },
);

void app.whenReady().then(() => {
  createMenu();
  createWindow();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
