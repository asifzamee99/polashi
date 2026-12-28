// In-memory rooms: who is in them, who hosts, and when they go away.

import { createHash, randomBytes, randomInt, timingSafeEqual } from 'node:crypto';
import { GameError } from './errors.js';
import { createGame } from './game.js';
import { cleanName, nameKey } from './names.js';
import { MAX_PLAYERS, MIN_PLAYERS, defaultOptions } from './rules.js';

// No I or O: they are easily misread as 1 and 0 when a code is read aloud or typed.
const LETTERS = 'ABCDEFGHJKLMNPQRSTUVWXYZ';

const hash = (token) => createHash('sha256').update(token).digest();

export class RoomStore {
  constructor({ maxRooms = 500, roomTtlMs = 2 * 60 * 60 * 1000, hostGraceMs = 45_000 } = {}) {
    this.rooms = new Map();
    this.maxRooms = maxRooms;
    this.roomTtlMs = roomTtlMs;
    this.hostGraceMs = hostGraceMs;
  }

  create(rawName) {
    if (this.rooms.size >= this.maxRooms) {
      throw new GameError('FULL_SERVER', 'The server is full right now. Try again later.');
    }
    const name = cleanName(rawName); // before a code is taken
    let code;
    do code = Array.from({ length: 4 }, () => LETTERS[randomInt(LETTERS.length)]).join('');
    while (this.rooms.has(code));
    const room = {
      code,
      players: new Map(), // in seat order
      hostId: null,
      options: defaultOptions(), // kept from one game to the next
      game: null,
      timer: null,
      lastActivity: Date.now(),
    };
    this.rooms.set(code, room);
    const session = this.#seat(room, name);
    room.hostId = session.player.id;
    return { room, ...session };
  }

  get(rawCode) {
    const code = typeof rawCode === 'string' ? rawCode.trim().toUpperCase() : '';
    const room = this.rooms.get(code);
    if (!room) throw new GameError('NO_ROOM', 'No room has that code. It may have closed.');
    return room;
  }

  join(code, rawName) {
    const room = this.get(code);
    if (room.game) {
      throw new GameError('IN_PROGRESS', 'That room is in the middle of a game. Join when it ends.');
    }
    if (room.players.size >= MAX_PLAYERS) throw new GameError('FULL_ROOM', 'That room is full.');
    const name = cleanName(rawName);
    const key = nameKey(name);
    if ([...room.players.values()].some((p) => nameKey(p.name) === key)) {
      throw new GameError('NAME_TAKEN', 'Someone in this room already has that name.');
    }
    return { room, ...this.#seat(room, name) };
  }

  resume(code, token) {
    const room = this.get(code);
    if (typeof token === 'string' && token.length < 200) {
      const given = hash(token);
      for (const player of room.players.values()) {
        if (timingSafeEqual(player.tokenHash, given)) return { room, player };
      }
    }
    throw new GameError('NO_SEAT', 'You no longer have a seat in this room.');
  }

  #seat(room, name) {
    const token = randomBytes(24).toString('base64url');
    const player = {
      id: randomBytes(6).toString('base64url'),
      name,
      tokenHash: hash(token),
      sockets: new Set(), // one player may have several tabs open
      offlineSince: Date.now(),
    };
    room.players.set(player.id, player);
    return { player, token };
  }

  startGame(room) {
    if (room.game) throw new GameError('IN_PROGRESS', 'The game has already started.');
    const players = [...room.players.values()];
    if (players.length < MIN_PLAYERS) {
      throw new GameError('TOO_FEW', `You need at least ${MIN_PLAYERS} players.`);
    }
    const away = players.filter((p) => p.sockets.size === 0);
    if (away.length) {
      const names = away.map((p) => p.name).join(', ');
      throw new GameError('OFFLINE', `Offline: ${names}. Wait for them or remove them.`);
    }
    room.game = createGame(players.map((p) => p.id), room.options);
  }

  setOption(room, name, on) {
    if (room.game) throw new GameError('IN_PROGRESS', 'The options can only be changed in the lobby.');
    if (!Object.hasOwn(room.options, name) || typeof on !== 'boolean') {
      throw new GameError('BAD_OPTION', 'That option does not exist.');
    }
    room.options[name] = on;
  }

  removePlayer(room, id) {
    room.players.delete(id);
    if (room.players.size === 0) this.delete(room);
    else if (room.hostId === id) this.promoteHost(room);
  }

  /** Hands the host role to the next connected player in seat order. */
  promoteHost(room) {
    const ids = [...room.players.keys()];
    const from = ids.indexOf(room.hostId);
    const next = [...ids.slice(from + 1), ...ids.slice(0, from + 1)].find(
      (id) => id !== room.hostId && room.players.get(id).sockets.size > 0,
    );
    if (next) room.hostId = next;
    else if (!room.players.has(room.hostId)) room.hostId = ids[0];
    return Boolean(next);
  }

  delete(room) {
    clearTimeout(room.timer);
    this.rooms.delete(room.code);
  }

  /** Run every few seconds. Returns rooms that got a new host and rooms that closed. */
  sweep(now = Date.now()) {
    const changed = [];
    const closed = [];
    for (const room of this.rooms.values()) {
      if (now - room.lastActivity > this.roomTtlMs) {
        this.delete(room);
        closed.push(room);
        continue;
      }
      const host = room.players.get(room.hostId);
      if (host.sockets.size === 0 && now - host.offlineSince > this.hostGraceMs) {
        if (this.promoteHost(room)) changed.push(room);
      }
    }
    return { changed, closed };
  }
}
