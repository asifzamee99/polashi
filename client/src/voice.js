// Voice chat in the browser: one connection to Cloudflare that sends this player's
// microphone and brings back everyone else's. The game server makes the introductions.
import { useSyncExternalStore } from 'react';
import { send, socket, toast } from './net.js';

const MIC = { audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } };
const RETRIES = 5;
const ALONE_MS = 3 * 60_000; // how long a call may outlive the game connection, which is what limits its cost
const LOUD = 0.02; // above this level someone counts as talking

let store = {
  available: false, // set up on the server
  members: [], // everyone in the call: { id, key, muted }
  status: 'off', // 'off', 'joining', 'on' or 'retrying'
  muted: false,
  talking: {}, // player id -> true
  blocked: false, // the browser wants a tap before it plays sound
};
const listeners = new Set();
function set(patch) {
  store = { ...store, ...patch };
  listeners.forEach((l) => l());
}
export const useVoice = () =>
  useSyncExternalStore((l) => (listeners.add(l), () => listeners.delete(l)), () => store);

let call = null; // the running call; replaced as a whole when it has to start again
let mic = null; // the microphone, kept across restarts so that it is only asked for once
let retries = 0;
let fresh = true; // until the first word from the server about this room's call
let alone = 0; // the timer for a call without its game server
let lock = null; // keeps the phone's screen on, since a locked phone loses its microphone

const pause = (ms) => new Promise((r) => setTimeout(r, ms));

/** Waits for the connection details to be collected, but not for ever. */
function gathered(pc) {
  if (pc.iceGatheringState === 'complete') return Promise.resolve();
  return Promise.race([
    pause(2500),
    new Promise((resolve) => {
      pc.addEventListener('icegatheringstatechange', () => pc.iceGatheringState === 'complete' && resolve());
    }),
  ]);
}

function connected(pc) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('timeout')), 15_000);
    const check = () => {
      if (pc.connectionState === 'connected') resolve();
      else if (['failed', 'closed'].includes(pc.connectionState)) reject(new Error(pc.connectionState));
      else return;
      clearTimeout(timer);
    };
    pc.addEventListener('connectionstatechange', check);
    check();
  });
}

/** Asks for silence to be sent as almost nothing, which spares everyone's mobile data. */
const quietSaves = (sdp) =>
  sdp.replace(/^(a=fmtp:\d+ (?!.*usedtx)(?=.*(?:minptime|useinbandfec)).*)$/gm, '$1;usedtx=1');

async function ask(event, data) {
  const res = await send(event, data);
  if (!res.ok) throw Object.assign(new Error(res.error), { code: res.code });
  return res;
}

// ------------------------------------------------------- joining and leaving

export async function joinVoice() {
  if (store.status !== 'off') return;
  if (!navigator.mediaDevices?.getUserMedia || !window.RTCPeerConnection) {
    return toast('This browser cannot do voice chat. Open the link in Chrome or Safari.');
  }
  set({ status: 'joining' });
  try {
    mic ??= await openMic();
  } catch (err) {
    set({ status: 'off' });
    return toast(
      err.name === 'NotAllowedError'
        ? 'The microphone is blocked. Allow it for this site in your browser, then try again.'
        : 'No microphone was found.',
    );
  }
  if (store.status !== 'joining') return closeMic(); // left while the browser was asking
  retries = 0;
  await start();
}

async function openMic() {
  const stream = await navigator.mediaDevices.getUserMedia(MIC);
  const [track] = stream.getAudioTracks();
  track.enabled = !store.muted;
  return track;
}
function closeMic() {
  mic?.stop();
  mic = null;
}

async function start() {
  const mine = { pc: null, key: null, voices: new Map(), queue: Promise.resolve(), claim: false };
  call = mine;
  try {
    const pc = new RTCPeerConnection({
      iceServers: [{ urls: 'stun:stun.cloudflare.com:3478' }],
      bundlePolicy: 'max-bundle',
    });
    mine.pc = pc;
    pc.addEventListener('track', (e) => hear(mine, e));
    const { mid, sender } = await offerMic(pc);
    const { sdp, key } = await ask('voice:join', { sdp: pc.localDescription.sdp, mid, muted: store.muted });
    if (call !== mine) return pc.close();
    mine.key = key;
    mine.sender = sender;
    await pc.setRemoteDescription({ type: 'answer', sdp: quietSaves(sdp) });
    await connected(pc);
    if (call !== mine) return;
    await ask('voice:ready');
    pc.addEventListener('connectionstatechange', () => watch(mine));
    set({ status: 'on' });
    retries = 0;
    keepAwake();
    listen(mine);
  } catch (err) {
    if (call !== mine) return;
    stop(mine);
    if (['VOICE_FULL', 'NO_VOICE', 'BAD_VOICE', 'NO_SEAT', 'VOICE_SPENT', 'VOICE_UNMETERED'].includes(err.code)) {
      toast(err.message);
      return leaveVoice();
    }
    restart();
  }
}

async function offerMic(pc) {
  const transceiver = pc.addTransceiver(mic, { direction: 'sendonly' });
  await pc.setLocalDescription(await pc.createOffer());
  await gathered(pc);
  return { mid: transceiver.mid, sender: transceiver.sender };
}

function stop(old) {
  old.pc?.close();
  for (const voice of old.voices.values()) voice.audio?.remove();
  old.voices.clear();
}

/** Starts the call again after a failure, waiting a little longer each time. */
async function restart() {
  if (!call) return;
  const failed = call;
  stop(failed);
  if (retries >= RETRIES) {
    toast('Voice chat keeps dropping, so it is off. The game goes on. You can join again.');
    return leaveVoice();
  }
  retries += 1;
  set({ status: 'retrying', talking: {} });
  await pause(500 * 2 ** retries);
  // Without the game server there is nobody to ask; its return starts the call instead.
  while (call === failed && !socket.connected) await pause(500);
  if (call === failed) start();
}

function watch(mine) {
  if (call !== mine) return;
  const { connectionState } = mine.pc;
  if (connectionState === 'failed') restart();
  // 'disconnected' often heals by itself, for example when a phone changes network.
  if (connectionState === 'disconnected') {
    setTimeout(() => call === mine && mine.pc.connectionState === 'disconnected' && restart(), 6000);
  }
}

export function leaveVoice() {
  if (store.status === 'off') return;
  const old = call;
  call = null;
  if (old) stop(old);
  closeMic();
  lock?.release().catch(() => {});
  lock = null;
  if (socket.connected) send('voice:leave');
  set({ status: 'off', talking: {}, blocked: false, muted: false });
}

export function toggleMute() {
  const muted = !store.muted;
  if (mic) mic.enabled = !muted; // silence is still sent, which keeps the connection open
  set({ muted });
  if (store.status === 'on') send('voice:mute', { muted });
}

// -------------------------------------------------------- hearing the others

/** Subscribes to anyone new. One exchange at a time, because Cloudflare allows no overlap. */
function listen(mine) {
  mine.queue = mine.queue.then(() => subscribe(mine)).catch((err) => {
    if (call === mine && err.code !== 'OFFLINE') restart();
  });
}

async function subscribe(mine) {
  if (call !== mine || store.status !== 'on') return;
  const others = store.members.filter((m) => m.key !== mine.key && m.id !== me());
  for (const [id, voice] of mine.voices) {
    // Gone, or back with a new connection.
    if (!others.some((m) => m.id === id && m.key === voice.key)) {
      voice.audio?.remove();
      mine.voices.delete(id);
    }
  }
  const ids = others.filter((m) => !mine.voices.has(m.id)).map((m) => m.id);
  if (!ids.length) return;
  const { tracks, sdp } = await ask('voice:listen', { ids });
  if (call !== mine) return;
  for (const { id, key, mid } of tracks) mine.voices.set(id, { key, mid });
  if (sdp) {
    await mine.pc.setRemoteDescription({ type: 'offer', sdp });
    const answer = await mine.pc.createAnswer();
    await mine.pc.setLocalDescription(answer);
    await gathered(mine.pc);
    await ask('voice:answer', { sdp: mine.pc.localDescription.sdp });
  }
  // Someone may have been a moment too early; look again shortly.
  if (tracks.length < ids.length) setTimeout(() => call === mine && listen(mine), 2000);
}

const me = () => store.members.find((m) => m.key === call?.key)?.id;

function hear(mine, { transceiver, track }) {
  const voice = [...mine.voices.values()].find((v) => v.mid === transceiver.mid);
  if (!voice) return;
  const audio = document.createElement('audio');
  audio.autoplay = true;
  audio.playsInline = true;
  audio.srcObject = new MediaStream([track]);
  document.body.append(audio);
  voice.audio = audio;
  audio.play().catch(() => set({ blocked: true }));
}

/** For browsers that want a tap before they play sound. */
export function unblock() {
  set({ blocked: false });
  for (const { audio } of call?.voices.values() ?? []) audio?.play().catch(() => set({ blocked: true }));
}

/** Looks a few times a second at who is loud enough to be talking. */
setInterval(async () => {
  const mine = call;
  if (!mine || store.status !== 'on' || document.hidden) return;
  const stats = await mine.pc.getStats().catch(() => null);
  if (!stats || call !== mine) return;
  const talking = {};
  stats.forEach((s) => {
    if (!(s.audioLevel > LOUD)) return;
    if (s.type === 'media-source' && !store.muted && me()) talking[me()] = true;
    if (s.type !== 'inbound-rtp') return;
    for (const [id, voice] of mine.voices) if (voice.mid === s.mid) talking[id] = true;
  });
  if (Object.keys(talking).sort().join() !== Object.keys(store.talking).sort().join()) set({ talking });
}, 300);

// ------------------------------------------------------ staying in the call

async function keepAwake() {
  try {
    lock = await navigator.wakeLock?.request('screen');
  } catch {
    // Not supported, or the battery is low. The call works without it.
  }
}

socket.on('voice', ({ available, members }) => {
  set({ available, members });
  if (fresh && store.status === 'off' && members.length) send('voice:leave'); // left over from before a reload
  fresh = false;
  const mine = call;
  if (!mine || store.status !== 'on') return;
  if (mine.claim) {
    // The game connection dropped and came back while the call went on.
    mine.claim = false;
    ask('voice:reclaim', { key: mine.key }).then(
      () => {
        send('voice:mute', { muted: store.muted });
        listen(mine);
      },
      () => call === mine && restart(),
    );
  } else if (mine.key && !members.some((m) => m.key === mine.key)) {
    restart();
  } else {
    listen(mine);
  }
});
socket.on('disconnect', () => {
  fresh = true;
  if (!call) return;
  call.claim = true;
  clearTimeout(alone);
  alone = setTimeout(() => {
    if (socket.connected || store.status === 'off') return;
    leaveQuietly();
    toast('The game server is out of reach, so voice chat has ended.');
  }, ALONE_MS);
});
socket.on('voice:stopped', ({ error }) => {
  if (store.status === 'off') return;
  leaveQuietly();
  toast(error);
});
socket.on('voice:replaced', () => {
  if (store.status === 'off') return;
  leaveQuietly();
  toast('Voice chat moved to your other tab.');
});
for (const event of ['kicked', 'closed', 'left']) socket.on(event, () => leaveQuietly());

/** Ends the call here without telling the server, which already knows. */
function leaveQuietly() {
  const old = call;
  call = null;
  if (old) stop(old);
  closeMic();
  lock?.release().catch(() => {});
  lock = null;
  set({ status: 'off', talking: {}, blocked: false, muted: false });
}

// A phone that comes back from another app may have taken the microphone away.
document.addEventListener('visibilitychange', async () => {
  if (document.visibilityState !== 'visible' || store.status !== 'on') return;
  keepAwake();
  if (mic?.readyState !== 'ended') return;
  try {
    mic = await openMic();
    await call?.sender?.replaceTrack(mic);
  } catch {
    toast('The microphone was taken away. Leave the voice chat and join again.');
  }
});
