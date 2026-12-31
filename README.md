# Chess club

Play chess against five Stockfish bots, with the opening you choose for them, or against a person by username or room code.

## Run it

```bash
npm install
npm start
```

Open http://localhost:3000. People on your Wi-Fi can use `http://<your-ip>:3000`.

## Put it online

Any host that runs Node 18+ and allows WebSockets works (Render, Railway, Fly.io, a VPS). Build command `npm install`, start command `npm start`. The server reads `PORT`. Usernames and games are saved to `data.json`; set `DATA_FILE` to a path on a persistent disk to keep them across deploys.

Usernames have no passwords: a name belongs to the browser that first took it, and is freed after 30 days away.

## Files

- `server.js`: static files, usernames, challenges, rooms, clocks. Checks every move.
- `public/core.js`: game rules shared by server and browser.
- `public/openings.js`: the openings. Add one by adding lines of moves.
- `public/bot.js`: the five levels.
- `public/net.js`: talks to `server.js`, or to the shared store when published as a Claude artifact.

## Tests

```bash
npm test
```

`node test/browser.mjs people`, `bot` and `shared` drive real browsers (needs Playwright). `node test/ladder.mjs 12` plays the levels against each other.

## Licence

GPL-3.0-or-later, because it ships [Stockfish.js](https://github.com/nmrugg/stockfish.js) (see `public/engine/COPYING.txt`). Pieces by Colin M.L. Burnett. chess.js is BSD-2-Clause.
