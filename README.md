# 4ColorTheorem

Competitive multiplayer map-coloring game. Color territories with your team's crayons. You cannot place the same shade next to your own team. Other teams use different color families, so you can always color next to them.

## Local run

Use Node 24.

```powershell
npm ci
npm run build
npm start
```

Dev server (Vite on port 5189, game server on 9002):

```powershell
npm ci
npm run dev
```

Open `http://127.0.0.1:5189` in dev, or `http://127.0.0.1:9002` after `npm start`.

Tests:

```powershell
npm test
```

## How to play

- Create room or Join room. Add bots in the lobby if you want them.
- In the lobby: pick a name and team, choose 4-Color or 5-Color, choose Random or Real World, add Slow / Medium / Fast bots.
- Up to 8 teams, up to 10 players per team.
- Click an empty territory to color it with the selected shade. Shade N needs N clicks within about 2 seconds. Keys `1`-`4` or `1`-`5` change shade.
- If a team leaves an empty tile with no legal shade left, every tile of that team cracks off.
- Clicking an empty tile with the same shade as a neighboring tile of your own team cracks both tiles and clears the neighbor.
- The map stays fitted to the window.
- The team with the most territories wins when the map is full, or when nobody has a legal move left.

## Deerdash

This repo follows the deerdash host format:

- `package.json` and `package-lock.json` live in the repo root
- `engines.node` is `>=24`
- `npm run build` builds the client
- `npm start` / `node --run start` runs `server/index.js` and stays up
- The server listens on `HOST` and `PORT` (`127.0.0.1` and `9002` by default)
- `GET /health` returns `ok`
- The browser opens a WebSocket on the page's own host
- Rooms stay in memory; nothing is written inside the repo

The host runs `npm ci`, then `build`, then `start`. Do not use `prestart` or `poststart`.
