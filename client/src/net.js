// The one connection to the server, and what the app knows from it.
import { useSyncExternalStore } from 'react';
import { io } from 'socket.io-client';
import { seats } from './storage.js';

export const socket = io(); // same address as the page; polling first, then WebSocket

// seat: 'none' (not in a room), 'returning' (checking a saved seat), 'seated', 'gone'
let store = {
  connected: false,
  everConnected: false,
  code: codeFromPath(),
  seat: 'none',
  state: null,
  notice: null, // shown on the join and home screens
  toast: null,
};
if (store.code && seats.token(store.code)) store.seat = 'returning';

const listeners = new Set();
function set(patch) {
  store = { ...store, ...patch };
  listeners.forEach((l) => l());
}
export const useNet = () =>
  useSyncExternalStore((l) => (listeners.add(l), () => listeners.delete(l)), () => store);

function codeFromPath() {
  const match = /^\/room\/([a-z]{4})\/?$/i.exec(location.pathname);
  return match ? match[1].toUpperCase() : null;
}

// ------------------------------------------------------------------- toasts

let toastTimer;
export function toast(text, tone = 'error') {
  clearTimeout(toastTimer);
  set({ toast: { text, tone } });
  toastTimer = setTimeout(() => set({ toast: null }), tone === 'good' ? 1800 : 4000);
}

// ------------------------------------------------------------------ sending

/** Sends an event and waits for the answer. Never queues: a stale tap must not count later. */
export async function send(event, data = {}) {
  if (!socket.connected) return { ok: false, code: 'OFFLINE', error: 'You are offline. Reconnecting now.' };
  try {
    return await socket.timeout(8000).emitWithAck(event, data);
  } catch {
    return { ok: false, code: 'TIMEOUT', error: 'The server did not answer. Try again.' };
  }
}

/** Same, showing any error as a toast. */
export async function act(event, data) {
  const res = await send(event, data);
  if (!res.ok) toast(res.error);
  return res;
}

// --------------------------------------------------------------- navigation

export function go(code, { notice = null, replace = false } = {}) {
  history[replace ? 'replaceState' : 'pushState'](null, '', code ? `/room/${code}` : '/');
  route(notice);
}

function route(notice = null) {
  const code = codeFromPath();
  if (code === store.code && store.seat === 'seated') return set({ notice });
  const saved = code && seats.token(code);
  set({ code, seat: saved ? 'returning' : 'none', state: null, notice });
  if (saved) resume();
}

window.addEventListener('popstate', () => {
  // Going back out of a room only changes the screen; the seat is kept.
  route();
});

async function resume() {
  const { code } = store;
  const token = code && seats.token(code);
  if (!token) return;
  const res = await send('room:resume', { code, token });
  if (store.code !== code) return;
  if (res.ok) return set({ seat: 'seated' });
  if (res.code === 'NO_ROOM') {
    seats.forget(code);
    set({ seat: 'gone', state: null });
  } else if (res.code === 'NO_SEAT') {
    seats.forget(code);
    set({ seat: 'none', state: null, notice: 'Your seat in this room is gone. Join again with your name.' });
  } else if (res.code !== 'OFFLINE') {
    setTimeout(() => store.code === code && resume(), 2000);
  }
}

export async function createRoom(name) {
  const res = await send('room:create', { name });
  if (res.ok) enter(res);
  return res;
}
export async function joinRoom(code, name) {
  const res = await send('room:join', { code, name });
  if (res.ok) enter(res);
  return res;
}
function enter({ code, token }) {
  seats.save(code, token);
  if (codeFromPath() !== code) history.pushState(null, '', `/room/${code}`);
  set({ code, seat: 'seated', notice: null });
}

export async function leaveRoom() {
  const { code, state } = store;
  const midGame = Boolean(state?.game);
  const res = await act('room:leave');
  if (!res.ok) return;
  if (!midGame) seats.forget(code); // mid-game the seat waits for them
  set({ seat: 'none', state: null });
  go(null);
}

// ---------------------------------------------------------------- receiving

socket.on('connect', () => {
  set({ connected: true, everConnected: true });
  resume();
});
socket.on('disconnect', (reason) => {
  set({ connected: false });
  if (reason === 'io server disconnect') socket.connect();
});
socket.on('state', (state) => {
  // Ignore a late message from a room this tab has already left.
  if (store.code === null || store.code === state.code) set({ state });
});

function ejected(notice) {
  const { code } = store;
  if (code) seats.forget(code);
  set({ seat: 'none', state: null });
  go(null, { notice, replace: true });
}
socket.on('kicked', () => ejected('The host removed you from the room.'));
socket.on('closed', () => ejected('That room closed because nobody had played in it for a while.'));

// Phones freeze background pages. On return, check that the connection is really alive.
document.addEventListener('visibilitychange', async () => {
  if (document.visibilityState !== 'visible') return;
  if (!socket.connected) return socket.connect();
  if (store.seat !== 'seated') return;
  try {
    const res = await socket.timeout(3000).emitWithAck('room:sync', {});
    if (!res.ok) resume();
  } catch {
    socket.disconnect().connect();
  }
});
window.addEventListener('online', () => !socket.connected && socket.connect());
