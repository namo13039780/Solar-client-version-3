// HTTP + realtime client. The server is authoritative for everything; the client only renders.
import { io, type Socket } from 'socket.io-client';

const TOKEN_KEY = 'ac.token';
export function getToken(): string | null { try { return localStorage.getItem(TOKEN_KEY); } catch { return null; } }
export function setToken(t: string | null) {
  try { if (t) localStorage.setItem(TOKEN_KEY, t); else localStorage.removeItem(TOKEN_KEY); } catch { /* ignore */ }
}

export class ApiError extends Error { constructor(public status: number, msg: string, public code?: string) { super(msg); } }

export async function api<T = any>(path: string, body?: object): Promise<T> {
  let r: Response;
  try {
    r = await fetch('/api' + path, {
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
  socket = io({ auth: { token: getToken() }, transports: ['websocket', 'polling'], reconnectionDelayMax: 4000 });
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
