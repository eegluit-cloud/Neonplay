import { io, Socket } from 'socket.io-client';

// Use dedicated socket URL if set, otherwise derive from API URL
const SOCKET_URL =
  (import.meta.env.VITE_SOCKET_URL as string) ||
  (import.meta.env.VITE_API_URL as string)?.replace('/api/v1', '') ||
  'http://localhost:4000';

let socket: Socket | null = null;

/** Connect the socket with an auth token. Safe to call multiple times. */
export function connectSocket(token: string): Socket {
  if (socket?.connected) {
    return socket;
  }

  if (socket) {
    socket.disconnect();
  }

  socket = io(SOCKET_URL, {
    auth: { token },
    transports: ['websocket', 'polling'],
    reconnection: true,
    reconnectionAttempts: 5,
    reconnectionDelay: 1000,
  });

  socket.on('connect', () => {
    console.log('[Socket] Connected:', socket?.id);
  });

  socket.on('disconnect', (reason) => {
    console.log('[Socket] Disconnected:', reason);
  });

  socket.on('connect_error', (err) => {
    console.error('[Socket] Connection error:', err.message);
  });

  return socket;
}

/** Disconnect and clean up the socket. Called on logout. */
export function disconnectSocket(): void {
  if (socket) {
    socket.disconnect();
    socket = null;
  }
}

/** Get the current socket instance (may be null if not connected). */
export function getSocket(): Socket | null {
  return socket;
}

// ── Sports namespace socket (live scores, odds updates) ─────────────────────

let sportsSocket: Socket | null = null;

/** Connect to the /sports namespace. Pass token for auth; safe to call multiple times. */
export function connectSportsSocket(token?: string): Socket {
  if (sportsSocket?.connected) return sportsSocket;
  if (sportsSocket) sportsSocket.disconnect();

  sportsSocket = io(`${SOCKET_URL}/sports`, {
    auth: token ? { token } : {},
    transports: ['websocket', 'polling'],
    reconnection: true,
    reconnectionAttempts: 5,
    reconnectionDelay: 1000,
  });

  return sportsSocket;
}

export function getSportsSocket(): Socket | null {
  return sportsSocket;
}

export function disconnectSportsSocket(): void {
  if (sportsSocket) {
    sportsSocket.disconnect();
    sportsSocket = null;
  }
}

// ── Crash game namespace socket ──────────────────────────────────────────────

let crashSocket: Socket | null = null;

export function connectCrashSocket(token?: string): Socket {
  if (crashSocket?.connected) return crashSocket;
  if (crashSocket) crashSocket.disconnect();

  crashSocket = io(`${SOCKET_URL}/crash`, {
    auth: token ? { token } : {},
    transports: ['websocket', 'polling'],
    reconnection: true,
    reconnectionAttempts: 5,
    reconnectionDelay: 1000,
  });

  return crashSocket;
}

export function getCrashSocket(): Socket | null {
  return crashSocket;
}

export function disconnectCrashSocket(): void {
  if (crashSocket) {
    crashSocket.disconnect();
    crashSocket = null;
  }
}
