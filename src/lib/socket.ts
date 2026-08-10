import { io, Socket } from 'socket.io-client';
import * as SecureStore from 'expo-secure-store';

/**
 * Shared Socket.io connection.
 *
 * One socket per app session, reused by every feature. Connecting is explicit
 * (`connectSocket`) rather than on import so an unauthenticated app never opens
 * one.
 *
 * The server authenticates the handshake with the access token and now enforces
 * token expiry on every event, emitting `auth:expired` when it lapses. Access
 * tokens are short-lived, so a long-running share would otherwise be dropped
 * mid-trip; `auth:refresh` swaps in a new token without losing the connection.
 */

const DEFAULT_HOST = 'https://api.tripmatch.online';

/** Socket.io lives on the API host; strip the trailing /api path if present. */
const SOCKET_URL = (
  process.env.EXPO_PUBLIC_SOCKET_URL ??
  (process.env.EXPO_PUBLIC_API_URL ?? `${DEFAULT_HOST}/api`).replace(/\/api\/?$/, '')
).replace(/\/$/, '');

let socket: Socket | null = null;

const getAccessToken = () => SecureStore.getItemAsync('accessToken');

export const getSocket = () => socket;

export const isSocketConnected = () => Boolean(socket?.connected);

/**
 * Open the shared connection, or return the existing one.
 *
 * Transport is pinned to websocket: HTTP long-polling requires every request in
 * a session to reach the same instance, which the API's host does not guarantee
 * across multiple instances. It also avoids the pointless polling->upgrade
 * handshake on mobile networks.
 */
export const connectSocket = async (): Promise<Socket | null> => {
  if (socket?.connected) return socket;

  const token = await getAccessToken();
  if (!token) return null;

  if (socket) {
    // Reconnecting after a token change — refresh the handshake payload.
    socket.auth = { token };
    socket.connect();
    return socket;
  }

  socket = io(SOCKET_URL, {
    auth: { token },
    transports: ['websocket'],
    reconnection: true,
    reconnectionAttempts: Infinity,
    reconnectionDelay: 1000,
    reconnectionDelayMax: 10_000,
    timeout: 15_000,
    autoConnect: true,
  });

  // The handshake reads `auth` at connect time, so a reconnect after a refresh
  // must carry the current token rather than the one from app start.
  socket.io.on('reconnect_attempt', async () => {
    const fresh = await getAccessToken();
    if (fresh && socket) socket.auth = { token: fresh };
  });

  // Server rejected the token mid-session. Hand up a fresh one; if that fails
  // the socket stays closed and the user is effectively signed out.
  socket.on('auth:expired', async () => {
    const fresh = await getAccessToken();
    if (fresh && socket) {
      socket.auth = { token: fresh };
      socket.connect();
    }
  });

  // Account was deactivated or access withdrawn — do not silently reconnect.
  socket.on('auth:revoked', () => {
    socket?.disconnect();
  });

  return socket;
};

/**
 * Proactively hand the server a new access token without dropping the socket.
 * Call after any token refresh.
 */
export const refreshSocketAuth = async () => {
  const token = await getAccessToken();
  if (!token || !socket?.connected) return;
  socket.auth = { token };
  socket.emit('auth:refresh', token);
};

export const disconnectSocket = () => {
  socket?.removeAllListeners();
  socket?.disconnect();
  socket = null;
};

export { SOCKET_URL };
