const rawApiBase = (import.meta.env.VITE_API_BASE_URL || '').trim().replace(/\/+$/, '');
const rawWsBase = (import.meta.env.VITE_WS_BASE_URL || '').trim();

export function apiUrl(path: string): string {
  const normalizedPath = path.startsWith('/') ? path : `/${path}`;
  return rawApiBase ? `${rawApiBase}${normalizedPath}` : normalizedPath;
}

export function getWsUrl(): string {
  if (rawWsBase) return rawWsBase;
  if (rawApiBase) {
    return `${rawApiBase.replace(/^http/i, 'ws')}/ws`;
  }
  const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  return `${proto}//${window.location.host}/ws`;
}

export function getPlayerAppUrl(): string {
  return (import.meta.env.VITE_PLAYER_APP_URL || '').trim();
}
