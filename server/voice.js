// Voice chat. The sound itself never touches this server: each browser sends its microphone
// to Cloudflare's Realtime SFU once, and Cloudflare passes it on to the rest of the room.
// This file only introduces them. It holds the app secret, decides who may hear whom, and
// never lets a browser name a Cloudflare session itself.

import { randomBytes } from 'node:crypto';
import { GameError } from './errors.js';

const API = 'https://rtc.live.cloudflare.com/v1';
const GRACE_MS = 20_000; // a player whose connection blips keeps their place in the call
const MAX_SDP = 80_000;

const unavailable = () => new GameError('VOICE_DOWN', 'Voice chat is not answering. Try again in a moment.');

export function createVoice({ appId, appSecret, meter, api = API, maxMembers = 40, graceMs = GRACE_MS } = {}) {
  // No meter, no voice: without one nothing would stop it at the end of the free allowance.
  const enabled = Boolean(appId && appSecret && meter?.enabled);
  const rooms = new WeakMap(); // room -> Map of player id -> member
  let total = 0;

  const membersOf = (room) => {
    if (!rooms.has(room)) rooms.set(room, new Map());
    return rooms.get(room);
  };

  async function call(method, path, body) {
    let res;
    try {
      res = await fetch(`${api}/apps/${appId}${path}`, {
        method,
        headers: { Authorization: `Bearer ${appSecret}`, 'Content-Type': 'application/json' },
        body: body && JSON.stringify(body),
        signal: AbortSignal.timeout(10_000),
      });
    } catch (err) {
      console.error(`Voice: ${method} ${path.replace(/[\w-]{20,}/g, '…')} failed: ${err.name}`);
      throw unavailable();
    }
    const data = await res.json().catch(() => ({}));
    if (!res.ok || data.errorCode) {
      console.error(`Voice: Cloudflare said ${res.status} ${data.errorCode ?? ''} ${data.errorDescription ?? ''}`);
      throw unavailable();
    }
    return data;
  }

  const checkSdp = (sdp) => {
    if (typeof sdp !== 'string' || !sdp.startsWith('v=0') || sdp.length > MAX_SDP) {
      throw new GameError('BAD_VOICE', 'Voice chat could not start in this browser.');
    }
    return sdp;
  };

  /** The caller's own place in the call. Everything below works on that and nothing else. */
  function own(room, playerId, socket) {
    const member = membersOf(room).get(playerId);
    if (!member || member.socket !== socket) throw new GameError('NOT_IN_VOICE', 'You are not in the voice chat.');
    return member;
  }

  function remove(room, playerId) {
    const members = membersOf(room);
    const member = members.get(playerId);
    if (!member) return false;
    clearTimeout(member.timer);
    members.delete(playerId);
    total -= 1;
    // Stop what they send and what they hear, whatever their browser does next.
    const tracks = [...member.mids].map((mid) => ({ mid }));
    if (member.sessionId && tracks.length) {
      call('PUT', `/sessions/${member.sessionId}/tracks/close`, { tracks, force: true }).catch(() => {});
    }
    return true;
  }

  return {
    enabled,
    usage: () => (enabled ? meter.status() : undefined),

    /** While anyone is in a call: throws when the calls have to end. */
    async check() {
      if (enabled && total > 0) await meter.check();
    },
    inUse: (room) => membersOf(room).size > 0,

    /** What the whole room may know: who is in the call, and who is muted. */
    roster: (room) => ({
      available: enabled,
      members: [...membersOf(room)]
        .filter(([, m]) => m.ready)
        .map(([id, m]) => ({ id, key: m.key, muted: m.muted })),
    }),

    /** Takes the browser's offer to send its microphone and returns Cloudflare's answer. */
    async join(room, playerId, socket, { sdp, mid, muted }, stillHere) {
      if (!enabled) throw new GameError('NO_VOICE', 'Voice chat is not set up on this server.');
      checkSdp(sdp);
      if (typeof mid !== 'string' || mid.length > 16) throw new GameError('BAD_VOICE', 'Voice chat could not start in this browser.');
      await meter.check();
      if (!stillHere()) throw new GameError('NO_SEAT', 'You left the room.');
      const old = membersOf(room).get(playerId);
      if (old && old.socket && old.socket !== socket) old.socket.emit('voice:replaced');
      remove(room, playerId);
      if (total >= maxMembers) throw new GameError('VOICE_FULL', 'Voice chat is full on this server right now.');

      const member = {
        key: randomBytes(6).toString('base64url'),
        socket,
        sessionId: null,
        trackName: `mic-${randomBytes(6).toString('hex')}`,
        mids: new Set([mid]),
        muted: Boolean(muted),
        ready: false,
        timer: null,
      };
      membersOf(room).set(playerId, member);
      total += 1;
      try {
        member.sessionId = (await call('POST', '/sessions/new')).sessionId;
        const res = await call('POST', `/sessions/${member.sessionId}/tracks/new`, {
          sessionDescription: { type: 'offer', sdp },
          tracks: [{ location: 'local', mid, trackName: member.trackName }],
        });
        if (res.tracks?.some((t) => t.errorCode) || !res.sessionDescription) throw unavailable();
        if (!stillHere() || membersOf(room).get(playerId) !== member) throw new GameError('NO_SEAT', 'You left the room.');
        return { sdp: res.sessionDescription.sdp, key: member.key };
      } catch (err) {
        if (membersOf(room).get(playerId) === member) remove(room, playerId);
        throw err;
      }
    },

    /** The microphone is connected, so others can be told to listen. */
    ready(room, playerId, socket) {
      own(room, playerId, socket).ready = true;
    },

    /** Starts sending the caller the voices of these players, who must be in the same call. */
    async listen(room, playerId, socket, ids) {
      const me = own(room, playerId, socket);
      const members = membersOf(room);
      const wanted = (Array.isArray(ids) ? [...new Set(ids)] : [])
        .filter((id) => id !== playerId && members.get(id)?.ready)
        .slice(0, 16)
        .map((id) => ({ id, member: members.get(id) }));
      if (!wanted.length) return { tracks: [] };
      const res = await call('POST', `/sessions/${me.sessionId}/tracks/new`, {
        tracks: wanted.map(({ member }) => ({
          location: 'remote',
          sessionId: member.sessionId,
          trackName: member.trackName,
        })),
      });
      const tracks = [];
      for (const track of res.tracks ?? []) {
        const found = wanted.find((w) => w.member.trackName === track.trackName);
        if (!found || track.errorCode || !track.mid) continue;
        me.mids.add(track.mid);
        tracks.push({ id: found.id, key: found.member.key, mid: track.mid });
      }
      const offer = res.requiresImmediateRenegotiation && res.sessionDescription?.sdp;
      return { tracks, ...(offer && { sdp: offer }) };
    },

    async answer(room, playerId, socket, sdp) {
      const me = own(room, playerId, socket);
      await call('PUT', `/sessions/${me.sessionId}/renegotiate`, {
        sessionDescription: { type: 'answer', sdp: checkSdp(sdp) },
      });
    },

    mute(room, playerId, socket, muted) {
      own(room, playerId, socket).muted = Boolean(muted);
    },

    remove,

    /** Leaving, or a page that reloaded and is no longer in the call. Another tab's call is left alone. */
    leave(room, playerId, socket) {
      const member = membersOf(room).get(playerId);
      return Boolean(member) && (!member.socket || member.socket === socket) && remove(room, playerId);
    },

    /** The game connection dropped. The call may well still be running, so wait a little. */
    lost(room, playerId, socket, onGone) {
      const member = membersOf(room).get(playerId);
      if (!member || member.socket !== socket) return;
      member.socket = null;
      member.timer = setTimeout(() => {
        if (membersOf(room).get(playerId) === member && remove(room, playerId)) onGone();
      }, graceMs);
      member.timer.unref?.();
    },

    /** The same browser is back and still in the call. */
    reclaim(room, playerId, socket, key) {
      const member = membersOf(room).get(playerId);
      if (!member || member.key !== key) throw new GameError('NOT_IN_VOICE', 'You are not in the voice chat.');
      clearTimeout(member.timer);
      member.socket = socket;
    },

    clear(room) {
      for (const id of [...membersOf(room).keys()]) remove(room, id);
    },
  };
}
