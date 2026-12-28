import { createServer } from 'node:http';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import express from 'express';
import { Server } from 'socket.io';
import { GameError } from './errors.js';
import {
  accuse,
  advance,
  castVote,
  forceReady,
  nextRevealStage,
  playCard,
  proposeTeam,
  senapatiId,
  skipSenapati,
  spyChoose,
  spyDone,
  spyReturn,
  spySkip,
  spyWaitsFor,
} from './game.js';
import { limiter } from './limiter.js';
import { createMeter } from './meter.js';
import { RoomStore } from './rooms.js';
import { FLIP_MS } from './rules.js';
import { viewFor } from './view.js';
import { createVoice } from './voice.js';

const DIST = join(dirname(fileURLToPath(import.meta.url)), '..', 'dist');

// How long results stay up before the game moves on by itself.
const VOTE_RESULT_MS = 20_000; // long enough to read ten names; the host can move on sooner
const AFTER_FLIPS_MS = 7000;
const SPY_LOOK_MS = 30_000;
const METER_MS = 5 * 60_000; // how often running calls are checked against the free allowance

export function buildServer(options = {}) {
  const {
    clientOrigin = process.env.CLIENT_ORIGIN,
    store = new RoomStore(),
    pace = 1, // tests speed the result screens up
    limits = true,
    voice = createVoice({
      appId: process.env.CLOUDFLARE_SFU_APP_ID?.trim(),
      appSecret: process.env.CLOUDFLARE_SFU_APP_SECRET?.trim(),
      meter: createMeter({
        accountId: process.env.CLOUDFLARE_ACCOUNT_ID?.trim(),
        token: process.env.CLOUDFLARE_USAGE_TOKEN?.trim(),
        limitGb: Number(process.env.VOICE_LIMIT_GB || 500),
      }),
    }),
    meterMs = METER_MS,
  } = options;
  const origins = (clientOrigin ?? '')
    .split(',')
    .map((o) => o.trim().replace(/\/$/, ''))
    .filter(Boolean);

  const app = express();
  app.disable('x-powered-by');
  app.use((req, res, next) => {
    res.set({
      'X-Content-Type-Options': 'nosniff',
      'Referrer-Policy': 'same-origin',
      'Content-Security-Policy':
        "default-src 'self'; connect-src 'self' ws: wss:; style-src 'self' 'unsafe-inline'; " +
        "img-src 'self' data:; font-src 'self' data:; object-src 'none'; base-uri 'self'",
    });
    next();
  });
  app.get('/health', (req, res) => {
    res.set('Cache-Control', 'no-store').json({
      status: 'ok',
      rooms: store.rooms.size,
      voice: voice.enabled,
      voiceUsage: voice.usage(),
      uptime: Math.round(process.uptime()),
    });
  });
  // Built files have a hash in their name, so they can be cached for good.
  app.use('/assets', express.static(join(DIST, 'assets'), { immutable: true, maxAge: '1y' }));
  app.use('/assets', (req, res) => res.sendStatus(404));
  app.use(express.static(DIST, { index: false, maxAge: '1h' }));
  app.get('/{*path}', (req, res) => {
    res.set('Cache-Control', 'no-cache').sendFile(join(DIST, 'index.html'), (err) => {
      if (err && !res.headersSent) {
        res.status(503).type('text').send('The client is not built yet. Run: npm run build');
      }
    });
  });

  const http = createServer(app);
  const io = new Server(http, {
    // Without CLIENT_ORIGIN no CORS headers are sent, so browsers keep it same-origin.
    cors: origins.length ? { origin: origins, methods: ['GET', 'POST'] } : undefined,
    transports: ['polling', 'websocket'],
    pingInterval: 15_000, // also keeps proxies from dropping an idle connection
    pingTimeout: 20_000,
    maxHttpBufferSize: 100_000, // the biggest message sets up voice chat for ten players
  });

  // ---------------------------------------------------------------- outgoing

  function broadcast(room) {
    for (const player of room.players.values()) {
      if (player.sockets.size === 0) continue;
      const view = viewFor(room, player.id);
      for (const socket of player.sockets) socket.emit('state', view);
    }
  }

  /** Who is in the voice chat. Kept apart from the game state, which knows nothing about it. */
  function broadcastVoice(room) {
    const roster = voice.roster(room);
    for (const player of room.players.values()) {
      for (const socket of player.sockets) socket.emit('voice', roster);
    }
  }

  /** Result screens move on by themselves, so an absent host can't stall the table. */
  function schedule(room) {
    clearTimeout(room.timer);
    room.timer = null;
    const { game } = room;
    let delay;
    if (game?.phase === 'voteResult') delay = VOTE_RESULT_MS;
    else if (game?.phase === 'missionResult') delay = game.pile.length * FLIP_MS + AFTER_FLIPS_MS;
    else if (game?.phase === 'spyLook') delay = SPY_LOOK_MS;
    else return;
    room.timer = setTimeout(() => {
      if (game.phase === 'spyLook') spyDone(game);
      else advance(game);
      update(room);
    }, delay * pace);
  }

  const lastPhase = new WeakMap();
  function update(room) {
    // Only a new phase restarts the clock; someone reconnecting must not.
    const key = room.game?.phaseStartedAt + ':' + room.game?.phase;
    if (lastPhase.get(room) !== key) {
      lastPhase.set(room, key);
      schedule(room);
    }
    broadcast(room);
  }

  // ------------------------------------------------------- seats and sockets

  function attach(socket, room, player) {
    if (socket.data.player === player) return;
    detach(socket);
    socket.data.room = room;
    socket.data.player = player;
    player.sockets.add(socket);
    player.offlineSince = null;
    player.left = false;
    room.lastActivity = Date.now();
    socket.emit('voice', voice.roster(room));
  }

  function detach(socket) {
    const { room, player } = socket.data;
    socket.data.room = socket.data.player = null;
    if (!room) return;
    player.sockets.delete(socket);
    voice.lost(room, player.id, socket, () => broadcastVoice(room));
    if (player.sockets.size === 0) player.offlineSince = Date.now();
    if (store.rooms.get(room.code) === room) broadcast(room);
  }

  /** Cuts every tab of a player loose and tells it why. */
  function dismiss(room, player, event) {
    if (voice.remove(room, player.id)) broadcastVoice(room);
    for (const socket of [...player.sockets]) {
      socket.data.room = socket.data.player = null;
      socket.emit(event);
    }
    player.sockets.clear();
  }

  const failures = limiter({ max: 40, windowMs: 60_000 }); // wrong codes, per address
  const creations = limiter({ max: 30, windowMs: 10 * 60_000 });

  // --------------------------------------------------------------- incoming

  io.on('connection', (socket) => {
    const address =
      String(socket.handshake.headers['x-forwarded-for'] ?? '').split(',')[0].trim() ||
      socket.handshake.address;
    const messages = limiter({ max: 40, windowMs: 10_000 });

    const on = (event, handler) => {
      socket.on(event, (payload, ack) => {
        const reply = typeof ack === 'function' ? ack : () => {};
        try {
          if (limits && !messages.take('all')) {
            throw new GameError('SLOW_DOWN', 'Too many taps. Wait a few seconds.');
          }
          const data = payload && typeof payload === 'object' ? payload : {};
          reply({ ok: true, ...handler(data) });
        } catch (err) {
          if (err instanceof GameError) return reply({ ok: false, code: err.code, error: err.message });
          console.error(`Error in ${event}:`, err);
          reply({ ok: false, code: 'SERVER', error: 'Something went wrong on the server.' });
        }
      });
    };

    /** For events that need a seat. Redraws the table for everyone afterwards. */
    const seated = (event, handler) =>
      on(event, (data) => {
        const { room, player } = socket.data;
        if (!room) throw new GameError('NO_SEAT', 'You are not in a room.');
        handler(data, room, player);
        room.lastActivity = Date.now();
        update(room);
      });

    const host = (event, handler) =>
      seated(event, (data, room, player) => {
        if (room.hostId !== player.id) throw new GameError('NOT_HOST', 'Only the host can do that.');
        handler(data, room, player);
      });

    const playing = (event, handler) =>
      seated(event, (data, room, player) => {
        if (!room.game) throw new GameError('NO_GAME', 'No game is running.');
        handler(data, room.game, player.id);
      });

    /** Looks a room up while slowing down anyone who is guessing codes. */
    const lookup = (find) => {
      if (limits && failures.blocked(address)) {
        throw new GameError('SLOW_DOWN', 'Too many wrong codes. Wait a minute.');
      }
      try {
        return find();
      } catch (err) {
        if (err.code === 'NO_ROOM' || err.code === 'NO_SEAT') failures.take(address);
        throw err;
      }
    };

    // Getting in and out

    on('room:create', ({ name }) => {
      if (limits && creations.blocked(address)) {
        throw new GameError('SLOW_DOWN', 'Too many new rooms. Wait a few minutes.');
      }
      const { room, player, token } = store.create(name);
      creations.take(address);
      attach(socket, room, player);
      update(room);
      return { code: room.code, token };
    });

    on('room:peek', ({ code }) => {
      const room = lookup(() => store.get(code));
      return { code: room.code, players: room.players.size, inProgress: Boolean(room.game) };
    });

    on('room:join', ({ code, name }) => {
      const { room, player, token } = lookup(() => store.join(code, name));
      attach(socket, room, player);
      update(room);
      return { code: room.code, token };
    });

    on('room:resume', ({ code, token }) => {
      const { room, player } = lookup(() => store.resume(code, token));
      attach(socket, room, player);
      update(room);
      return { code: room.code };
    });

    // A phone waking up asks for the current state instead of trusting its old screen.
    on('room:sync', () => {
      const { room, player } = socket.data;
      if (!room) throw new GameError('NO_SEAT', 'You are not in a room.');
      socket.emit('state', viewFor(room, player.id));
    });

    on('room:leave', () => {
      const { room, player } = socket.data;
      if (!room) return;
      dismiss(room, player, 'left');
      player.offlineSince = Date.now();
      if (room.game) {
        // Their seat stays: the votes need everyone. They can come back to it.
        player.left = true;
        if (room.hostId === player.id) store.promoteHost(room);
      } else {
        store.removePlayer(room, player.id);
      }
      update(room);
    });

    // Host tools

    host('host:kick', ({ id }, room, me) => {
      if (room.game) throw new GameError('IN_PROGRESS', 'Players can only be removed in the lobby.');
      const target = room.players.get(id);
      if (!target || target === me) throw new GameError('BAD_TARGET', 'Choose another player.');
      dismiss(room, target, 'kicked');
      store.removePlayer(room, id);
    });

    host('host:transfer', ({ id }, room) => {
      const target = room.players.get(id);
      if (!target?.sockets.size) throw new GameError('BAD_TARGET', 'That player is offline.');
      room.hostId = id;
    });

    host('host:option', ({ name, on: value }, room) => store.setOption(room, name, value));

    host('host:start', (_, room) => store.startGame(room));

    host('host:forceReady', (_, room) => {
      if (!room.game) throw new GameError('NO_GAME', 'No game is running.');
      forceReady(room.game);
    });

    host('host:skipSenapati', (_, room) => {
      const { game } = room;
      if (game?.phase !== 'propose') throw new GameError('WRONG_PHASE', 'The game has already moved on.');
      if (room.players.get(senapatiId(game)).sockets.size) {
        throw new GameError('ONLINE', 'The Senapati is online. Give them a moment.');
      }
      skipSenapati(game);
    });

    host('host:skipSpy', (_, room) => {
      const waiting = room.game && spyWaitsFor(room.game);
      if (!waiting) throw new GameError('WRONG_PHASE', 'The game has already moved on.');
      if (room.players.get(waiting).sockets.size) {
        throw new GameError('ONLINE', 'That player is online. Give them a moment.');
      }
      spySkip(room.game);
    });

    host('host:continue', ({ phase }, room) => {
      const { game } = room;
      if (!game || game.phase !== phase || !['voteResult', 'missionResult'].includes(phase)) {
        throw new GameError('WRONG_PHASE', 'The game has already moved on.');
      }
      const flips = game.pile ? game.pile.length * FLIP_MS * pace : 0;
      if (Date.now() - game.phaseStartedAt < flips) {
        throw new GameError('TOO_SOON', 'The cards are still being turned over.');
      }
      advance(game);
    });

    // Used by "Play again" and by "End this game".
    host('host:lobby', (_, room) => {
      room.game = null;
      for (const p of [...room.players.values()]) if (p.left) store.removePlayer(room, p.id);
    });

    // Playing

    playing('game:reveal', ({ from }, game, me) => nextRevealStage(game, me, from));
    playing('game:propose', ({ team }, game, me) => proposeTeam(game, me, team));
    playing('game:vote', ({ approve, turn }, game, me) => castVote(game, me, approve, turn));
    playing('game:card', ({ card, turn }, game, me) => playCard(game, me, card, turn));
    playing('game:accuse', ({ id }, game, me) => accuse(game, me, id));
    playing('game:spyChoose', ({ id }, game, me) => spyChoose(game, me, id));
    playing('game:spyReturn', ({ card }, game, me) => spyReturn(game, me, card));
    playing('game:spyDone', (_, game, me) => spyDone(game, me));

    // Voice chat. These wait for Cloudflare, so they answer later than everything else.

    const talking = (event, handler) => {
      socket.on(event, async (payload, ack) => {
        const reply = typeof ack === 'function' ? ack : () => {};
        try {
          if (limits && !messages.take('all')) throw new GameError('SLOW_DOWN', 'Too many taps. Wait a few seconds.');
          const { room, player } = socket.data;
          if (!room) throw new GameError('NO_SEAT', 'You are not in a room.');
          const data = payload && typeof payload === 'object' ? payload : {};
          reply({ ok: true, ...(await handler(data, room, player.id)) });
        } catch (err) {
          if (err instanceof GameError) return reply({ ok: false, code: err.code, error: err.message });
          console.error(`Error in ${event}:`, err);
          reply({ ok: false, code: 'SERVER', error: 'Something went wrong on the server.' });
        }
      });
    };

    talking('voice:join', async (data, room, me) => {
      const res = await voice.join(room, me, socket, data, () => socket.data.room === room);
      broadcastVoice(room);
      return res;
    });
    talking('voice:ready', (_, room, me) => {
      voice.ready(room, me, socket);
      room.lastActivity = Date.now();
      broadcastVoice(room);
    });
    talking('voice:listen', ({ ids }, room, me) => voice.listen(room, me, socket, ids));
    talking('voice:answer', ({ sdp }, room, me) => voice.answer(room, me, socket, sdp));
    talking('voice:mute', ({ muted }, room, me) => {
      voice.mute(room, me, socket, muted);
      broadcastVoice(room);
    });
    talking('voice:reclaim', ({ key }, room, me) => voice.reclaim(room, me, socket, key));
    talking('voice:leave', (_, room, me) => {
      if (voice.leave(room, me, socket)) broadcastVoice(room);
    });

    socket.on('disconnect', () => detach(socket));
  });

  const sweeper = setInterval(() => {
    const { changed, closed } = store.sweep();
    changed.forEach(broadcast);
    for (const room of closed) for (const p of room.players.values()) dismiss(room, p, 'closed');
    failures.prune();
    creations.prune();
  }, 5000);
  sweeper.unref();

  /** Ends every call when the free allowance runs out, or can no longer be checked. */
  const metering = setInterval(async () => {
    try {
      await voice.check();
    } catch (err) {
      for (const room of store.rooms.values()) {
        if (!voice.inUse(room)) continue;
        voice.clear(room);
        broadcastVoice(room);
        for (const player of room.players.values()) {
          for (const socket of player.sockets) socket.emit('voice:stopped', { error: err.message });
        }
      }
    }
  }, meterMs);
  metering.unref();
  http.on('close', () => {
    clearInterval(sweeper);
    clearInterval(metering);
  });

  return { app, http, io, store };
}

// Started directly (npm start), not imported by a test.
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const port = Number(process.env.PORT) || 3000;
  const { http, io } = buildServer();
  http.listen(port, '0.0.0.0', () => console.log(`Polashi is listening on port ${port}`));
  const voiceKeys = ['CLOUDFLARE_SFU_APP_ID', 'CLOUDFLARE_SFU_APP_SECRET', 'CLOUDFLARE_ACCOUNT_ID', 'CLOUDFLARE_USAGE_TOKEN'];
  const missing = voiceKeys.filter((key) => !process.env[key]?.trim());
  if (missing.length && missing.length < voiceKeys.length) console.warn(`Voice chat stays off. Missing: ${missing.join(', ')}`);
  const stop = () => {
    io.close(() => process.exit(0));
    setTimeout(() => process.exit(0), 3000).unref();
  };
  process.on('SIGTERM', stop);
  process.on('SIGINT', stop);
}
