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

## The rules

- **It is dark.** You can see about four tiles ahead. There is one rifle in the whole maze, and its flashlight reaches twice as far. Everyone else can see that light too.
- **Two magazines each**, one loaded and one spare. The host or the bot menu can turn on unlimited ammo.
- **Health and stamina** are shown as bars. You can run for about 4.5 seconds, then need 5 to recover.
- **The dead come back as ghosts.** They drift through the maze, slower than the living. After 10 seconds a ghost can point someone out to Hod, or play fake footsteps every 5 seconds.
- **Hod** is a little faster than you walk and rushes at twice that speed for 3 seconds when it is called. Two hits kill, and whoever it eats does not become a ghost. Bullets only slow it down.
- **The crawler** is blind and hunts by sound. Stand still and it loses you.
- **Some turns are trapped**, and they are different ones every round.

## Controls

| | |
|---|---|
| W A S D | Walk |
| Shift | Run (loud, uses stamina) |
| C | Creep (quiet) |
| Mouse | Look and shoot |
| R | Reload |
| Q, wheel, 1, 2 | Switch weapon |
| Esc | Pause |
| Click, as a ghost | Point someone out to Hod |
| E, as a ghost | Fake footsteps |

Ctrl+W closes a browser tab, and it is easy to hit while running. The game asks before it closes mid-round. In Chrome and Edge, turning on **Full screen** in Settings stops the shortcut altogether.

## Changing the game

Every number that shapes a round is in `shared/constants.js`: speeds, sight and hearing distances, stamina, ammo, damage, the ghosts' and Hod's timings, bell timing and maze size. The same rules run on the server and in the browser, so edit them once.

- `shared/`: maze, movement, weapons, bots, ghosts, the crawler, Hod and the rules of a round
- `server.js`: web server and online rooms
- `public/js/`: drawing, sound, menus and input
- `npm test`: checks the rules and the online rooms
