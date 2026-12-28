// Fills a room with bots so you can try the game alone.
//   npm run bots -- ABCD 4                        joins a local room with 4 bots
//   npm run bots -- ABCD 4 https://your-app.com   joins a deployed room
import { pathToFileURL } from 'node:url';
import { io } from 'socket.io-client';

const NAMES = ['রহিম', 'Karim', 'সুমাইয়া', 'Nadia', 'তানভীর', 'Farhan', 'মিতু', 'Rafi', 'অনিক'];
const pick = (list) => list[Math.floor(Math.random() * list.length)];

export function startBot({ url, code, name, delay = 900 }) {
  const socket = io(url, { forceNew: true });
  let session = null;
  let state = null;
  let acted = null;

  const enter = () => {
    const event = session ? 'room:resume' : 'room:join';
    socket.emit(event, session ?? { code, name }, (res) => {
      if (!res.ok) {
        console.error(`${name}: ${res.error}`);
        return socket.disconnect();
      }
      if (res.token) session = { code: res.code, token: res.token };
    });
  };

  const act = () => {
    const { game, me, phase } = state;
    if (!game) return;
    const { turn } = game;
    if (phase === 'reveal') for (const from of [0, 1, 2]) socket.emit('game:reveal', { from });
    if (phase === 'propose' && game.senapatiId === me) {
      const others = game.order.filter((id) => id !== me).sort(() => Math.random() - 0.5);
      socket.emit('game:propose', { team: [me, ...others].slice(0, game.teamSize) });
    }
    if (phase === 'vote') socket.emit('game:vote', { approve: Math.random() < 0.65, turn });
    if (phase === 'mission' && game.team.includes(me)) {
      const betray = game.my.faction === 'eic' && Math.random() < 0.7;
      socket.emit('game:card', { card: betray ? 'betrayal' : 'success', turn });
    }
    if (phase === 'assassinate' && game.my.character === 'mirJafar') {
      const company = game.my.known.map((k) => k.id);
      const targets = game.order.filter((id) => id !== me && !company.includes(id));
      socket.emit('game:accuse', { id: pick(targets) });
    }
    if (phase === 'spyChoose' && game.spy.holder === me) {
      const targets = game.order.filter((id) => !game.spy.spies.includes(id));
      socket.emit('game:spyChoose', { id: pick(targets) });
    }
    if (phase === 'spyReturn' && game.spy.target === me) socket.emit('game:spyReturn', { card: game.my.faction });
    if (phase === 'spyLook' && game.spy.holder === me) socket.emit('game:spyDone', {});
  };

  socket.on('connect', enter);
  socket.on('state', (next) => {
    state = next;
    // Act once per phase and round, after a human-looking pause.
    const step = `${next.phase}|${next.game?.turn}|${next.game?.senapatiId}`;
    if (step === acted) return;
    acted = step;
    setTimeout(act, delay * (0.5 + Math.random()));
  });
  for (const event of ['kicked', 'closed', 'left']) socket.on(event, () => socket.disconnect());
  return socket;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [code, count = '4', url = 'http://localhost:3000'] = process.argv.slice(2);
  if (!code) {
    console.error('Usage: npm run bots -- ROOM_CODE [how many] [url]');
    process.exit(1);
  }
  NAMES.slice(0, Number(count)).forEach((name) => startBot({ url, code, name }));
  console.log(`Sent ${Math.min(Number(count), NAMES.length)} bots to ${code}. Press Ctrl+C to stop them.`);
}
