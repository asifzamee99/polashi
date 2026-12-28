# পলাশী (Polashi)

A real-time social deduction game for 5 to 10 friends, played in the browser. One person creates a
room and shares the link; everyone else opens it and types a name. No accounts, no database, no paid APIs.

One Node service does everything: it serves the page and runs the game.

It follows the final edition rulebook: ten character cards, four optional special characters, and the Spy variant.

## Put it online

You need a free [GitHub](https://github.com) account to hold the code, and one of the hosts below to run it.

### 1. Put the code on GitHub

Create an empty repository, then from this folder:

```bash
git init
git add .
git commit -m "Polashi"
git branch -M main
git remote add origin https://github.com/YOUR_NAME/polashi.git
git push -u origin main
```

Without git: open the new repository on github.com, choose **uploading an existing file**, and drag in
everything in this folder. Do not include `node_modules` or `dist`.

### 2a. Render (free)

1. Sign in at [render.com](https://render.com) with GitHub.
2. Choose **New**, then **Blueprint**, and pick your `polashi` repository. Render reads `render.yaml`
   and fills everything in.
3. Approve it and wait for the first build.
4. Open the service. Its address looks like `https://polashi-xxxx.onrender.com`. That is your game.

To set it up by hand instead, choose **New**, then **Web Service**, and enter:

| Setting | Value |
|---|---|
| Runtime | Node |
| Build command | `npm ci && npm run build` |
| Start command | `npm start` |
| Health check path | `/health` |
| Instance type | Free |

**What the free plan means for you** ([Render's page](https://render.com/docs/free)):

- The service sleeps after 15 minutes with no traffic, and takes about a minute to wake. Open the link
  a minute before your friends do.
- An open game page counts as traffic, so it will not sleep while someone is playing.
- Render can restart a free service at any time. Rooms live in memory, so a restart ends them.

A paid instance does not sleep.

### 2b. Railway (low cost)

1. Sign in at [railway.com](https://railway.com) with GitHub.
2. Choose **New Project**, then **Deploy from GitHub repo**, and pick `polashi`. Railway builds the `Dockerfile`.
3. Open the service, then **Settings**, then **Networking**, and choose **Generate Domain**. If it asks for a
   port, use the one shown in the deploy log line `Polashi is listening on port …`.

New accounts get a trial credit. After that there is a free plan whose services sleep when idle, and a
$5 a month Hobby plan that stays on. Check [current prices](https://railway.com/pricing).

### Other hosts

Anything that runs one long-lived Node process or the `Dockerfile` will work, Fly.io included. Two rules:

- **Run exactly one instance.** Rooms are in that instance's memory, so a second one would not know them.
  On Fly.io, run `fly scale count 1`.
- **This version is not for Vercel or Netlify.** Vercel can hold WebSocket connections now, but it does not promise
  that all the players in a room reach the same running copy of the server, and here the room lives in that
  copy's memory. Hosting there would need the rooms moved into a database such as Supabase first.

## Settings

All optional.

| Variable | Default | Use |
|---|---|---|
| `PORT` | `3000` | Hosts normally set this for you. |
| `CLOUDFLARE_SFU_APP_ID` | empty | Turns voice chat on, together with the next three. |
| `CLOUDFLARE_SFU_APP_SECRET` | empty | Keep this private: only in your host's settings, never in the code. |
| `CLOUDFLARE_ACCOUNT_ID` | empty | The Cloudflare account whose usage is watched. |
| `CLOUDFLARE_USAGE_TOKEN` | empty | An API token that may only read Account Analytics. Private too. |
| `VOICE_LIMIT_GB` | `500` | Voice stops at this much traffic in 31 days. 800 is the most it accepts. |
| `CLIENT_ORIGIN` | empty | Only if the page is served from a different address than the server. Separate several with commas. |

## Voice chat

Voice is optional. Without all four Cloudflare settings the button does not appear and everything else works.

1. In the [Cloudflare dashboard](https://dash.cloudflare.com/?to=/:account/realtime/sfu), open **Realtime**, then
   **Serverless SFU**, and create an app. Copy its App ID and App Secret; the secret is shown only once.
2. On the [API tokens page](https://dash.cloudflare.com/profile/api-tokens), create a custom token with one permission:
   **Account**, **Account Analytics**, **Read**.
3. Put them in your host's environment settings, with your account ID, under the names in the table above.
4. Save and redeploy. `/health` then says `"voice": true` and shows the usage it can see.

The sound goes from each browser to Cloudflare and on to the others, never through this server.

### Staying free

Cloudflare gives 1,000 GB a month and charges for more; it has no setting that stops there. So the server does it
(`server/meter.js`): it reads Cloudflare's own count of the last 31 days before anyone joins and every five minutes
during a call. At 500 GB, or if the count cannot be read, voice ends for everyone and the game goes on. A full table
of ten uses very roughly 2 GB an hour, and one server carries at most 40 people in voice chat at a time.

This only watches. The count can run some minutes behind, which the wide margin allows for, but it cannot promise that
a bill is impossible: traffic from other Realtime apps in the same account, for example, is counted but not stopped.

Browsers may cut the microphone when a phone is locked or switches to another app. The game keeps the screen on during
a call and picks the microphone up again on return, but a separate voice app is steadier on phones.

## Run it on your computer

Needs Node 22.12 or newer.

```bash
npm install
npm run build
npm start          # http://localhost:3000
```

While changing the code, use `npm run dev` and open http://localhost:5173.

**Try it alone.** Create a room, then send bots to fill it:

```bash
npm run bots -- ABCD 4                                  # your room code, how many bots
npm run bots -- ABCD 4 https://polashi-xxxx.onrender.com   # against the online version
```

`npm test` plays complete games at every table size over real connections, and checks every message sent
to every player for anything they should not know.

## Good to know when playing

- **Dropped connections.** Each player's seat is saved in their browser. Refreshing or losing signal
  brings them back to the same role. A private window, or a different browser, is a different player.
- **Links opened inside Messenger or Facebook** use a built-in browser that keeps its own storage. Ask
  people to choose "Open in Chrome/Safari" before typing a name, so that they can find their way back.
- **The host goes missing.** After 45 seconds offline, the next connected player becomes host. The host can also hand
  over in the menu.
- **A player goes missing.** Votes need everyone, so the game waits. If it is the Senapati who is offline,
  the host can pass the token on (this does not count as a rejection). Otherwise the host can end the
  game from the menu and go back to the lobby.
- **Rooms close** after two hours without any action.

## What everyone can see

- **Every vote, by name**, as soon as the last one is in. The latest vote stays on screen until the next.
- **Chapter notes:** who went on each chapter, which side won, and how many betrayals there were.
- **Notes** in the bottom bar opens all of it, chapter by chapter.

Who played which card is never shown or stored. While a chapter is being played, only the number of cards still
missing is shown: the Nawab's side has nothing to decide, so a slow player would otherwise look suspicious.

## Screens

One set of screens, arranged three ways in `styles.css`: a single column on phones, wider rows on upright
tablets, and from 1024 pixels wide a full-screen table with the notes on the left and the votes on the right.

## Characters and variants

Mir Madan and Mir Jafar are in every game. In the lobby, the host can switch on any of these:

| Character | Side | Power |
|---|---|---|
| Mohan Lal | Nawab | Knows who Mir Madan is |
| Rai Durlabh | Company | Hidden from Mir Madan |
| Umichand | Company | Known to the Company, but does not know them |
| Ghoseti Begum | Company | Looks like Mir Madan to Mohan Lal |

The Company has room for one of its special characters with 5 or 6 players, two with 7 to 9, and three with 10.
The other seats go to Siraj-ud-Daulah, Lutfunnisa, de Bussy and Saint Frais, who have no power. When those run
out, a switched-off character is dealt as a plain one, and the game says so on the card.

**Spy variant.** After chapters 2, 3 and 4 the Spy checks one player's side. The rulebook recommends it for 7 or
more players, and it favours the Nawab. If the Spy is offline the host can skip that check; if the player being
checked is offline, the host can have the true card given back for them.

The card pictures belong to the makers of the board game. Ask them before using this beyond your own friends.

## How the code is laid out

```
server/
  rules.js     characters, factions, team sizes, the two-betrayal chapter
  deal.js      which characters are in, and who gets which
  reveal.js    the night: what each character learns
  spy.js       the Spy variant
  game.js      the state machine; no networking in it
  view.js      what one player is allowed to see (all secrecy lives here)
  rooms.js     rooms, seats, tokens, host handover, clean-up
  names.js     name checks for Bengali and English
  limiter.js   slows down people guessing room codes
  voice.js     voice chat: introduces browsers to Cloudflare and holds the secret
  meter.js     stops voice chat well before Cloudflare's free allowance ends
  index.js     Express, Socket.io, timers
client/src/
  net.js       the connection, reconnecting, saved seats
  voice.js     the microphone, the call, and who is talking
  text.js      character and side wording
  cards/       the ten character cards, full size and small
  components/  one file per part of the screen
  styles.css
scripts/       dev server and bots
test/          rules, characters, Spy, privacy, and full online games
```

### How secrets are kept

- The server sends each player their own version of the game, built in `view.js`. Roles of others are never in it
  until the game is over, apart from the names Mir Madan and the Company are meant to know.
- While a vote or a chapter is running, others can see who has acted, not what they chose.
- When the last card is in, the server shuffles the pile with a cryptographic random source and deletes the
  record of who played what, so it cannot be looked up afterwards.
- Seat tokens are random, and the server stores only their hashes.
