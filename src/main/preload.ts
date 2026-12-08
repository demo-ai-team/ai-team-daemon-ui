// Runs in a sandboxed renderer (Electron's default): it may require 'electron' and nothing local. So everything from ./bridge is
// imported as a type only (erased at compile time), and the channel names are literals that the compiler checks against Channel.
import { contextBridge, ipcRenderer, type IpcRendererEvent } from 'electron';
import type { ApiRequest, ApiResult, Channel, DaemonDesktop, DaemonInfo, MenuAction } from './bridge';

const NOTIFY: (typeof Channel)['notify'] = 'daemon-notify';
const OPEN_EXTERNAL: (typeof Channel)['openExternal'] = 'daemon-open-external';
const API: (typeof Channel)['api'] = 'daemon-api';
const INFO: (typeof Channel)['info'] = 'daemon-info';
const MENU_ACTION: (typeof Channel)['menuAction'] = 'menu-action';

const daemonDesktop: DaemonDesktop = {
  isElectron: true,
  platform: process.platform,
  version: process.versions.electron,
  notify: (title, body) => ipcRenderer.send(NOTIFY, { title, body }),
  openExternal: (url) => ipcRenderer.send(OPEN_EXTERNAL, url),
  callApi: (options: ApiRequest) => ipcRenderer.invoke(API, options) as Promise<ApiResult>,
  getDaemonInfo: () => ipcRenderer.invoke(INFO, {}) as Promise<DaemonInfo>,
  onMenuAction: (callback) => {
    const handler = (_event: IpcRendererEvent, action: MenuAction) => callback(action);
    ipcRenderer.on(MENU_ACTION, handler);
    return () => {
      ipcRenderer.removeListener(MENU_ACTION, handler);
    };
  },
};

contextBridge.exposeInMainWorld('daemonDesktop', daemonDesktop);
