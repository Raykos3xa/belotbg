# Белот — Bulgarian Belot

A complete browser implementation of **Bulgarian Belot**, the 32-card trick-taking game, following the rules at [belot.bg](https://belot.bg/belot/rules/). Play solo against three AI players at a felt card table with animated dealing and card play, sound effects, full scoring breakdowns, manual announcement calling, and a Bulgarian / English UI — or open a **private room** and play online with friends (empty seats are filled by bots). Accounts (register / log in) keep your profile, statistics and recent games on the server, and the whole table adapts to phones in portrait or landscape.

## Quick start

Requires Node.js 20.19+ (or 22.12+) and npm, as required by Vite 7.

```bash
cd belot
npm install
npm run dev          # Vite dev server at http://localhost:5180 (single-player; online box needs the server)
npm run dev:online   # Vite (5180) + authoritative online server (8787) in watch mode
npm test             # Vitest suite
npm run build        # TypeScript check + production build into dist/
npm run preview      # preview the production build (static preview)
npm start            # after build: serve dist/ + WebSocket /ws + /healthz at http://localhost:8787
```

### Running online multiplayer in development

`npm run dev:online` starts both processes from `scripts/dev-all.mjs`:

- the online server on `http://localhost:8787` (`tsx watch server/index.ts`), and
- the Vite dev server on `http://localhost:5180`, which proxies `/ws`, `/healthz` and `/api` to port 8787.

Open `http://localhost:5180` in two or more browser tabs/devices, create a private room in one, and join it with the 5-character code from the others.

### Hosting the production build

```bash
npm run build
npm start            # or: npm run server
```

`server/index.ts` serves the built `dist/` folder, the WebSocket endpoint at `/ws`, the account REST API under `/api/`, and a health check at `GET /healthz` (`{"ok":true,"service":"belot-online"}`). Configuration:

- `PORT` — HTTP/WebSocket port (default `8787`). On Render, the platform-provided `PORT` is used automatically.
- `HOST` — bind address (default `0.0.0.0`).
- `DATA_FILE` — path of the account database file (default `data/belot-db.json` next to the project root; the `data/` folder is created automatically and is git-ignored).

The server handles HTTP and WebSocket traffic on the same port. In production, the browser derives the socket URL from the page address (`wss://` on HTTPS), so no `localhost` URL needs to be changed.

### Deploying to Render

The included `render.yaml` blueprint configures a Node web service:

- **Build Command:** `npm install --include=dev && npm run build`
- **Start Command:** `npm start` (runs `tsx server/index.ts`)
- **Health Check Path:** `/healthz`
- **Node version:** `22.12.0`

Push the `belot` folder to a Git repository and create a **Blueprint** on Render, or create a **Web Service** manually with the settings above. If the repository contains `belot/` inside a larger project, set **Root Directory** to `belot`. Do not set `PORT` manually; Render injects it and the server listens on `0.0.0.0:$PORT`.

Render's default filesystem is ephemeral: accounts, sessions and game history in `DATA_FILE` are lost when the service restarts or redeploys, and active rooms are always in memory. To keep account data on Render, attach a persistent disk and set `DATA_FILE` to a path on it (for example `/var/data/belot-db.json`). Run a single instance: rooms and accounts are held in-process.

## How to play

- **Start screen** — enter an optional guest name, choose Easy / Normal / Hard and press **Започни игра / Start game** to play against three bots. Use **Частна стая / Private room** to create a room or join by five-character code. The header opens login, registration, language and settings. The footer has the full rules and an expandable scoring guide.
- **История / History** — filter the last 100 completed games by mode. Expand a new result to see each scored deal's contract and running totals from your team's perspective. Older records without scorecards still show the final score.
- **Класация / Leaderboard** — separate online and solo tables show the top 50 registered players by wins, breaking ties by win rate. Your own ranked entry is also shown outside the top 50. Solo results are client-reported; online results come from the room server.
- **Статистика / Statistics** — see games played, wins, win rate, deal count, wins by mode, level and recent form. Account totals cover all recorded games. Guest statistics cover the games saved in this browser.
- **Top bar** — current deal, dealer, contract (with ×2 / ×4 when doubled) and trick count. In an online game it also shows the room code. `?` opens the rules, the gear opens settings (sound on/off, animation speed 0.7× / 1× / 1.6×, difficulty, language), and `⟳` abandons a solo game / leaves an online room and returns to the start screen.
- **Bidding** — choose a contract or **Пас / Pass**. Contracts below the current bid are dimmed and disabled. **Контра / Contra** is offered to the opponents of the declaring team, **Реконтра / Recontra** to the declaring team.
- **Manual announcements** — if your hand has eligible declarations, a picker opens before your first play. Tap a card preview to toggle a combination. Picking one removes any conflicting selections. **Best**, **Belotes only** and **Clear** update the choices and potential points. **Потвърди / Confirm** saves the selection; **Без анонси / Declare nothing** skips everything. Closing with ✕ discards unsaved changes. You can reopen **♣ Анонси / Announce** until you play your first card. Sequences and kares are revealed with that card, even when it is outside the combination. No Trump skips the picker.
- **Playing** — click or tap a highlighted legal card, or focus it and press Enter / Space. Your partner sits across from you. Each call triggers a chime, a named notice and a brief bubble by the caller. Separate seats' bubbles expire independently after three seconds and clear at the next deal.
- **Calling belot** — selecting a K + Q pair in the picker keeps the option open. When you play the first eligible card of the pair, choose **Белот! / Belote! +20** to claim the bonus or **Без белот / No belote** to play without it. In All Trump you decide separately for each suit.
- **Свалям картите / Hands down** — after the first trick, this optional shortcut appears on your turn when your hand and the played cards prove you can personally take every remaining trick (at least two). The popup previews the play order. **Keep playing** dismisses it for the rest of the deal. Accepting plays the cards using normal legal moves, selected belotes and scoring; the room server independently validates online claims. The guarantee is for tricks, not the match score.
- **Deal summary** — after every deal you get a breakdown of card points, premiums, doubling, rounding and hanging points. **Следващо раздаване / Next deal** deals the next hand; when the game is decided, the result screen offers **Нова игра / New game** and **Меню / Menu**.
- **Settings** are saved in `localStorage` (`belot.settings.v1`).

### Online private rooms

- One player creates a room and gets a 5-character code (unambiguous alphabet, no 0/O or 1/I/L). Others join by entering the code; the host takes seat 0 and joiners take the next free seats.
- The host presses **Започни игра / Start game** to begin; any empty seats are filled by bots (Иван, Мария, Георги, or Компютър where a human left).
- Only the host can start the game, advance to the next deal, or restart after game over. If the host's connection drops during a game, the other connected players can advance/restart until the host returns; the original host keeps the host role when reconnecting.
- Your room session is saved in `sessionStorage` (`belot.online.session.v1`), so reloading the tab rejoins the same seat automatically. While disconnected, the screen shows a reconnect banner and actions are queued until the socket is back.
- An unexpected disconnect during a game keeps your seat and a bot plays it until you return. Explicitly leaving a room replaces your seat with a bot permanently; if the host leaves, the next connected human becomes host (or the room is removed if nobody connected remains). Leaving in the lobby frees the seat immediately.
- The server is authoritative: the browser never generates cards or shuffles. Each player receives a personalized, sanitized snapshot — opponents' hands, unrevealed declarations and RNG state are not sent to the client.

### Accounts and stored data

- **Регистрация / Register** opens a separate dialog. Enter your username, password and password confirmation. You can add a display name (defaults to the username), private email address, one of eight emblems and a favourite suit. Password fields include visibility controls and new passwords have a strength indicator.
- Select your name to open your profile, edit your details or change your password using your current password. The profile shows membership date, level, win rate, games played, wins, deals, online / local split and your four most recent games. **Изход / Log out** ends the session on the server.
- Usernames are 2–20 characters (letters, digits, spaces and `_ . -`, case-insensitively unique); passwords are 4–100 characters. Passwords are stored only as salted `scrypt` hashes. Sessions use random tokens (only their SHA-256 hash is stored) valid for 30 days; the browser keeps its token in `localStorage` (`belot.account.v1`).
- When logged in, your account display name is used for local play and for online rooms; the guest name field is hidden. Online room creation/joining sends the session token so seats are linked to your account.
- Account results are stored server-side: local games are posted by the client once when the game ends, and online games are recorded by the authoritative server when the game reaches `gameEnd`. Guest history stays in `localStorage` (`belot.guest.history.v1`) and does not enter the rankings.
- `GET /api/leaderboard?mode=online` (or `mode=local`) returns rank, display name, emblem, games, wins and a personal highlight flag when signed in.
- REST API (JSON): `POST /api/auth/register`, `POST /api/auth/login`, `GET /api/auth/me`, `POST /api/auth/logout`, `POST /api/account/profile`, `POST /api/account/password`, `POST /api/account/local-result`. Authenticated routes expect `Authorization: Bearer <token>`.

### Phones and small screens

- The table is responsive with no forced rotation: portrait phones get a compact top bar, three opponent seats around the trick area, a scrollable hand of 8 cards and a bottom player plate; short landscape screens (height ≤ 520px) use an even more compact layout.
- Start, lobby, rules, settings, declaration, summary and game-over panels are scrollable and fit the viewport; inputs use 16px text so iOS does not zoom on focus.
- Touch targets are enlarged (bid suits, hand cards, account tabs, modal actions). The announcement notice sits near the top, away from the trick, and wraps on narrow screens.

## Rules implemented

Rules follow <https://belot.bg/belot/rules/>. The same summary is available in-game via the `?` button.

### Table and deck

- 32 cards: 7, 8, 9, 10, J, Q, K, A in four suits.
- Four players in two teams: you + your partner (opposite) against two opponents. Seats are numbered 0 (you, bottom), 1 (right), 2 (partner, top), 3 (left); team is `seat % 2`. Online views rotate seats so you always sit at the bottom.
- The dealer rotates after every deal. The player to the dealer's right bids first.
- Dealing is 3 + 2 cards each (five cards), then bidding, then 3 more cards each (eight-card hands).

### Bidding

- Contracts ascend: **Clubs ♣ → Diamonds ♦ → Hearts ♥ → Spades ♠ → No Trump (NT) → All Trump (AT)**. A new bid must be strictly higher than the current one.
- Opponents of the declaring team may **Contra** (×2). The declaring team may **Recontra** (×4) on a contra.
- Three consecutive passes end the auction and the highest bidder becomes declarer.
- Four passes (no contract) mean a **passed-out deal**: no points are scored and the next player deals.

### Trick play

- Trick-taking order: the winner of a trick leads the next one.
- **Follow suit** is always mandatory when possible.
- **Suit contract**: if you are void in the led suit and an opponent is currently winning the trick, you must play a trump; if an opponent has already trumped, you must overtrump when possible. If your partner is winning (and no opponent trumped), or you hold only lower trumps, you may play any card.
- **All Trump (AT)**: every suit is a trump suit, but only cards of the led suit can win the trick. If you hold cards of the led suit, you must beat the highest card of the led suit whenever you can.
- **No Trump (NT)**: follow suit if possible; otherwise any card. There is no trump.

### Card values and strength

| Rank | In trump suit (and AT) | In plain suit |
| ---- | ----------------------- | ------------- |
| J    | 20                      | 2             |
| 9    | 14                      | 0             |
| A    | 11                      | 11            |
| 10   | 10                      | 10            |
| K    | 4                       | 4             |
| Q    | 3                       | 3             |
| 8, 7 | 0                       | 0             |

- Trump strength order: **J > 9 > A > 10 > K > Q > 8 > 7**.
- Plain strength order: **A > 10 > K > Q > J > 9 > 8 > 7**.
- An eight-trick deal holds 152 card points; with the last-trick bonus the deal total is 162.

### Announcements and bonuses

- **Sequences** in one suit: tierce (3 cards) = 20, quarte (4 cards) = 50, quinte (5 cards) = 100. Order is 7-8-9-10-J-Q-K-A. A run is never split into overlapping windows: 5, 6 or 7 consecutive cards make one quinte from the highest five cards, and 8 consecutive cards make a quinte (10–A) plus a tierce (7–9) for 120 total. Smaller sub-sequences inside a longer run are not valid announcements and are rejected. The picker removes combinations that share a card with your new pick.
- **Kares** (four of a kind): 10/Q/K/A = 100, nines = 150, jacks = 200.
- **Belot**: K + Q of trumps = 20. In All Trump, K + Q of any suit counts when the pair is played validly.
- A card cannot belong to both a sequence and a kare: the declaration popup lets you choose which combinations to declare and automatically deselects any pick that shares a card with a newly selected one.
- If you do not confirm a selection, the default combinations are revealed with your first card. Skipping a belot in the picker or declining it at play time forfeits the bonus for that suit. To call it, the other card of the pair must still be in your hand and the play must qualify for belot.
- **Sequence and kare contests**: the longer sequence beats the shorter, equal length is decided by the higher top card, and completely equal best sequences cancel each other (no sequence premiums for either team); only the team with the winning sequence scores its sequence premiums. Only the team with the stronger kare scores its kare premiums; equal best kares cancel each other out too. Kares and sequences do not cancel each other.
- **Last trick**: +10 points for the team winning the eighth trick.
- **Capot**: winning all eight tricks adds +90.
- In **No Trump** there are no announcements and no belot; card points and the last-trick 10 are doubled (so the last trick is worth 20), while the capot premium stays at 90.

### Scoring a deal

Raw totals = card points + announcements + belots + last-trick 10 + capot 90 (with the NT doubling described above).

- **Declarer made it** (raw total strictly greater than the opponents'): each team scores its own raw total divided by 10 and rounded by the official thresholds:
  - suit contract: the lower score rounds up from 6 and the higher score from 7 (e.g. 76–86 → 8–8, 86–126 → 9–12);
  - All Trump: the lower score rounds up from 4 and the higher score from 5 (e.g. 124–134 → 13–13);
  - No Trump: each team's doubled score rounds half-up to the nearest ten (e.g. 146–114 → 15–11, 350–0 → 35–0).
  With these thresholds the rounded scores always add up to the rounded deal total.
- **Declarer failed** (raw total strictly lower): the opponents score the whole rounded deal total; the declaring team scores nothing.
- **Hanging** (raw totals equal): the opponents bank the remainder of the rounded deal total now and the declarer's share is rounded up and carried over to whoever wins the next deal (AT 154–154 → 15 banked, 16 hanging; suit 106–106 → 10 banked, 11 hanging).
- **Contra / Recontra**: the winner takes the entire rounded total multiplied by 2 or 4; a tie hangs the multiplied total. Recontra is ×4 in total.
- Hanging points from the previous deal are added to the team that wins the next deal, alongside that deal's result.

### End of the game

- The game is played to **151 points**. A team wins when it reaches at least 151 with a strictly higher score than the other team; a tie means the game continues.
- **“С капо не се излиза”**: if the deal that reaches 151 is a capot, one more deal must be played before the game can end; the deal summary shows a note that another deal will be played, and the flag resets for the following deal.

## Project layout

```
belot/
  index.html            page entry
  vite.config.ts        Vite config: port 5180, proxies /ws, /healthz and /api to :8787
  scripts/
    dev-all.mjs         starts Vite and the online server together (npm run dev:online)
  server/
    index.ts            static dist/ server + WebSocket /ws + /healthz + account REST API
    rooms.ts            authoritative RoomManager: rooms, host rules, bots, reconnects, snapshots
    accounts.ts         AccountStore: JSON persistence, scrypt password hashes, sessions, stats
  data/                 runtime account database (belot-db.json, git-ignored, created on first run)
  src/
    main.tsx            React entry point
    App.tsx             app shell: solo/online modes, screens, top bar, modals, toasts, sounds
    engine/             pure TypeScript rules engine (no DOM dependencies)
      cards.ts          deck, values, strength, sorting
      rules.ts          legal cards, trick winner, belot validity
      announcements.ts  sequences/kares/belots detection, manual selection, comparison
      scoring.ts        deal scoring, contract-aware rounding, hanging/doubled rules
      game.ts           BelotGame state machine (bidding, manual declare/autoDeclare, play, next deal)
    ai/                 bots: hand evaluation, contract bidding, card play
    online/
      protocol.ts       client/server message types, room codes, snapshot types
      account.ts        shared account profile, stats and game-record types
      sanitize.ts       per-seat state sanitization (hidden hands/declarations/RNG)
      view.ts           GameView adapter for online snapshots + declaration helpers
    ui/                 React UI
      Table.tsx         table, seats, trick area, hand fan, bidding panel, you-plate
      Card.tsx          SVG/CSS playing cards
      Modals.tsx        start screen, rules, settings, declaration popup, deal summary, game over
      MenuArt.tsx       card fan and menu icons
      AccountPanel.tsx  login and registration forms
      AccountControls.tsx  password, emblem and suit controls, profile formatting
      AccountProfileView.tsx  profile edits, password changes, stats and recent games
      Lobby.tsx         private room lobby
      Scoreboard.tsx    score panel
      useBelot.ts       local game loop hook driving AI timing + manual declaration calls
      useAccount.ts     account session hook: restore, register/login/logout, local result upload
      useOnlineRoom.ts  WebSocket hook: session, reconnect queueing, sessionStorage rejoin, token
      useLocalStorage.ts
      i18n.ts           Bulgarian and English dictionaries + rules text
      sfx.ts            Web Audio synthesized sound effects
      format.ts         display helpers (names, combo cards, contracts)
      app.css           all styling
  tests/                Vitest suites
    rules.test.ts       trick rules, AT/NT obligations, AI
    announcements.test.ts
    scoring.test.ts     made/failed/hanging, contra, NT doubling, capot, rounding
    game.test.ts        auction flow, passed-out deals, 151 target, capot extra deal
    declarations.test.ts  manual declaration options, conflicts, belot selection/skipping, reveal rules
    rooms.test.ts       room lifecycle, reconnects, host rules, sanitization, full bot game + restart
    accounts.test.ts    account store persistence/auth/stats, room account names, online result recording
    selfplay.test.ts    AI self-play calibration harness
```

## Testing and verification

```bash
npm test          # all Vitest suites
npm run build     # tsc --noEmit && vite build
```

The test suite covers:

- trick winning and legal-card obligations in suit, No Trump and All Trump contracts;
- announcement detection, comparison and cancellation;
- manual declarations: option enumeration, conflicting selections, belot selection/skipping (`lostBelots`), revealing/auto-declaring on the first played card, and rejection after the first card;
- scoring (made, failed, hanging, contra/recontra, NT doubling, capot, contract-aware rounding);
- auction flow (contra/recontra, weaker-bid rejection, passed-out deals), the 151-point finish, the capot extra-deal rule and ties above 151;
- private rooms: create/join codes, seat limits, lobby disconnects and host promotion, in-game disconnect + bot takeover + `playerId` reconnect, explicit leave replacement, host-only actions, host-away fallback, personalized state sanitization, a full bot-driven game to game over and restart to the lobby;
- accounts: registration and validation, case-insensitive unique usernames, password hashing, session persistence across store reloads, logout, stats and recent-game history, account-named online rooms, and online game results recorded when the game finishes;
- a self-play simulation used to calibrate the AI bidding thresholds.

AI difficulty (Easy / Normal / Hard) adjusts bidding aggressiveness and card-play noise. The settings also include an animation speed control (0.7×, 1×, 1.6×), sound on/off, and a Bulgarian/English language switch. `SPEED_FACTOR` in `src/ui/useBelot.ts` also contains an internal `instant` entry used only by automated UI tests; it is not exposed in the settings UI.
