// HTTP + realtime client. The server is authoritative for everything; the client only renders.
import { io, type Socket } from 'socket.io-client';

const TOKEN_KEY = 'ac.token';
export function getToken(): string | null { try { return localStorage.getItem(TOKEN_KEY); } catch { return null; } }
export function setToken(t: string | null) {
  try { if (t) localStorage.setItem(TOKEN_KEY, t); else localStorage.removeItem(TOKEN_KEY); } catch { /* ignore */ }
}

// Where the game server lives. The web build talks to its own origin; the Android app
// (Capacitor) has no same-origin server, so it uses VITE_SERVER_URL or the address the
// player typed on the login screen.
const SERVER_KEY = 'ac.server';
export const isNativeApp = typeof window !== 'undefined' && !!(window as unknown as { Capacitor?: { isNativePlatform?: () => boolean } }).Capacitor?.isNativePlatform?.();
export function getServer(): string {
  try { const s = localStorage.getItem(SERVER_KEY); if (s) return s; } catch { /* ignore */ }
  return (import.meta.env.VITE_SERVER_URL as string | undefined) ?? '';
}
export function setServer(url: string) {
  const clean = url.trim().replace(/\/+$/, '');
  try { if (clean) localStorage.setItem(SERVER_KEY, clean); else localStorage.removeItem(SERVER_KEY); } catch { /* ignore */ }
  disconnectSocket();
}
export function normalizeServer(input: string): string | null {
  let s = input.trim();
  if (!s) return '';
  if (!/^https?:\/\//i.test(s)) s = 'http://' + s;
  try { const u = new URL(s); return u.origin; } catch { return null; }
}

export class ApiError extends Error { constructor(public status: number, msg: string, public code?: string) { super(msg); } }

export async function api<T = any>(path: string, body?: object): Promise<T> {
  let r: Response;
  try {
    if (isNativeApp && !getServer()) throw new ApiError(0, 'ยังไม่ได้ตั้งค่าที่อยู่เซิร์ฟเวอร์ (กด "เซิร์ฟเวอร์" ด้านล่าง)');
    r = await fetch(getServer() + '/api' + path, {
      method: body ? 'POST' : 'GET',
      headers: { 'content-type': 'application/json', ...(getToken() ? { authorization: `Bearer ${getToken()}` } : {}) },
      body: body ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new ApiError(0, 'เชื่อมต่อเซิร์ฟเวอร์ไม่ได้ กรุณาตรวจสอบอินเทอร์เน็ต');
  }
  const data = await r.json().catch(() => ({}));
  if (!r.ok) throw new ApiError(r.status, data.error ?? 'เกิดข้อผิดพลาด', data.code);
  return data as T;
}

export const idemKey = () => (crypto.randomUUID?.() ?? Math.random().toString(36).slice(2) + Date.now().toString(36)).replace(/[^A-Za-z0-9_-]/g, '');

let socket: Socket | null = null;
export function connectSocket(): Socket {
  if (socket) return socket;
  const opts = { auth: { token: getToken() }, transports: ['websocket', 'polling'], reconnectionDelayMax: 4000 };
  socket = getServer() ? io(getServer(), opts) : io(opts);
  return socket;
}
export function disconnectSocket() { socket?.disconnect(); socket = null; }

export function emit<T = any>(ev: string, data: object = {}): Promise<T> {
  return new Promise((resolve, reject) => {
    if (!socket) return reject(new Error('ยังไม่ได้เชื่อมต่อ'));
    const timer = setTimeout(() => reject(new Error('เซิร์ฟเวอร์ไม่ตอบสนอง')), 8000);
    socket.emit(ev, data, (res: any) => {
      clearTimeout(timer);
      if (res?.ok) resolve(res); else reject(new Error(res?.error ?? 'เกิดข้อผิดพลาด'));
    });
  });
}
