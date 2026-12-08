// The contract between the main process and the page, over the preload bridge (window.daemonDesktop).
// The page (src/renderer/index.html) is plain JavaScript shared with the daemon, so these types are checked on the Electron side only.

/** IPC channels. `send` channels are fire-and-forget; `invoke` channels return a value. */
export const Channel = {
  notify: 'daemon-notify',
  openExternal: 'daemon-open-external',
  api: 'daemon-api',
  info: 'daemon-info',
  menuAction: 'menu-action',
} as const;

/** Actions the application menu sends to the page. */
export type MenuAction =
  | 'dispatch-task'
  | 'toggle-pause'
  | 'toggle-drain'
  | 'redetect'
  | 'rotate-token'
  | 'refresh'
  | 'toggle-theme'
  | 'tab-status'
  | 'tab-dispatch'
  | 'tab-runs'
  | 'tab-settings';

export interface NotifyPayload {
  title?: string;
  body?: string;
}

/** A call to the daemon's loopback API, made by the main process so the page never holds the token. */
export interface ApiRequest {
  method?: string;
  pathname?: string;
  body?: unknown;
  /** Talk to this address instead of the one from --url or status.json. */
  customUrl?: string | null;
}

export type ApiResult =
  | { ok: true; status: number; body: unknown }
  | { ok: false; status: number; error: string; body?: unknown };

export interface DaemonInfo {
  dataDir: string;
  daemonUrl: string;
  hasToken: boolean;
  platform: NodeJS.Platform;
  version: string;
}

/** What the preload script exposes on window.daemonDesktop. */
export interface DaemonDesktop {
  isElectron: true;
  platform: NodeJS.Platform;
  version: string;
  notify(title?: string, body?: string): void;
  openExternal(url: string): void;
  callApi(options: ApiRequest): Promise<ApiResult>;
  getDaemonInfo(): Promise<DaemonInfo>;
  /** Returns a function that removes the listener. */
  onMenuAction(callback: (action: MenuAction) => void): () => void;
}
