import { io, type Socket } from 'socket.io-client';
import type { ClientToServerEvents, ServerToClientEvents } from '@shared/types';
import { useAuthStore } from '../store/authStore';

const SERVER_URL = process.env.EXPO_PUBLIC_SERVER_URL ?? 'http://localhost:3001';

export const socket: Socket<ServerToClientEvents, ClientToServerEvents> = io(SERVER_URL, {
  autoConnect: false,
  // Polling-first (socket.io default), then upgrade to websocket. Some
  // cellular carriers/proxies block or break the raw WebSocket upgrade
  // handshake outright — polling is the fallback that exists for exactly
  // that case. A prior version locked this to ['websocket'] only, which
  // meant a blocked upgrade had no fallback and just failed forever
  // (confirmed via a Sentry "websocket error" on a cellular connection).
  reconnectionAttempts: Infinity,
  reconnectionDelay: 1000,
  reconnectionDelayMax: 10000,
  timeout: 10000,
  // Sent on every (re)connect — the callback runs each time, so it always picks
  // up the latest Firebase ID token (kept fresh by onIdTokenChanged in useAuth).
  auth: (cb: (data: { token: string }) => void) => {
    cb({ token: useAuthStore.getState().token ?? '' });
  },
});
