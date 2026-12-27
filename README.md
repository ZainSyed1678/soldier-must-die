# Soldier Must Die

A first-person maze shooter for one to five players. Get out of the dark within three minutes, or be the last one alive.

## Play

**In your browser: https://soldier-must-die.onrender.com**

The online server sleeps when nobody has visited for about 15 minutes. The first visit after that can take a minute to load.

To run it on your own computer on Windows, double-click **Play Soldier Must Die.bat**. Anywhere else:

```
npm install
npm start
```

Then open http://localhost:8080. It needs Node.js 20 or newer and a desktop browser with WebGL 2.

**With friends on the same network:** choose *Play with friends*, create a room and press *Copy link*. The computer that started the game has to stay on. If Windows asks about network access for Node.js, allow it on private networks, or friends will not be able to connect.

**Hosting your own copy:** any host that supports Node.js and WebSockets will do. Build with `npm ci --omit=dev`, start with `npm start`, and set `NODE_ENV=production`. It reads `PORT` and `HOST`, `MAX_ROOMS` limits how many rooms can be open, and `/health` answers health checks.

## Controls

| | |
|---|---|
| W A S D | Run (loud) |
| Shift or C | Creep (quiet) |
| Mouse | Look and shoot |
| R | Reload |
| Q, wheel, 1, 2 | Switch weapon |
| Esc | Pause |

## Changing the game

Every number that shapes a round is in `shared/constants.js`: speeds, hearing distances, damage, bell timing and maze size. The same rules run on the server and in the browser, so edit them once.

- `shared/`: maze, movement, weapons, bots, the crawler and the rules of a round
- `server.js`: web server and online rooms
- `public/js/`: drawing, sound, menus and input
- `npm test`: checks the rules and the online rooms
