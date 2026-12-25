# DREADOATH: The Last Warrior

An original cinematic 3D fighting game that runs in the browser on Android, iPhone and desktop. Eight fighters, six arenas, an eight-chapter story, and real-time online duels between two devices.


![Masaru and Rhakor trade a blade wave and a fireball in the temple courtyard](docs/cover.jpg)

**Play now:** https://dreadoath.onrender.com or https://claudejatin1.github.io/KombatMortal/

## Put it online (about five minutes, free)

Online play needs a small server that both phones can reach. The included `render.yaml` sets one up on Render's free plan, and that server also serves the game page.

1. Make sure this repository is public, or give Render access to it when it asks.
2. Open this link on your phone or computer and sign in with GitHub:

   [![Deploy to Render](https://render.com/images/deploy-to-render-button.svg)](https://render.com/deploy?repo=https://github.com/claudejatin1/KombatMortal)

3. Keep the suggested settings (plan **free**, region **Singapore**) and confirm. The first build takes a few minutes.
4. Open the address Render gives you, for example `https://dreadoath.onrender.com`. That is your game.

**Play a friend:** Online → Create room → Invite, and send the link. When both of you have picked a fighter and pressed Ready, the match starts.

**Trouble connecting?** Open `/nettest.html` on the same address, for example https://dreadoath.onrender.com/nettest.html. It tests the server from your device and says which step fails.

Good to know:

- A free Render service goes to sleep after 15 minutes without visitors. The next visit wakes it, which takes about a minute.
- Pick the region closest to both players. Distance is what decides how responsive a match feels.
- Rooms live in memory. Restarting or redeploying the server ends matches in progress.

### Other hosts

Any host that runs Node 18 or newer and allows WebSockets works. The server reads the `PORT` variable and answers health checks at `/healthz`.

```bash
npm install
npm start            # http://localhost:3000
```

With Docker: `docker build -t dreadoath . && docker run -p 3000:3000 dreadoath`

### GitHub Pages

The game page also runs at **https://claudejatin1.github.io/KombatMortal/**. Pages cannot host matches, so `frontend/config.js` points that copy at the Render server. If your server's address changes, change it there.

People on the Pages copy and people on the Render address can play each other. To allow only your own pages to connect, set `ALLOWED_ORIGINS=https://claudejatin1.github.io` on the server.

## Play on one Wi-Fi network

Run `npm install && npm start` on a computer, find its local address (such as `192.168.1.20`), and open `http://192.168.1.20:3000` on both phones. Full screen and vibration may need the `https` address of a hosted copy, because browsers restrict them on plain `http`.

## Phone tips

- **Android:** tap *Tap to begin*. The game goes full screen and locks to landscape in Chrome. Browser menu → *Install app* gives it its own icon.
- **iPhone:** Safari cannot hide its bars from a page. Use Share → *Add to Home Screen* and open it from the icon.
- If the phone gets warm, leave **Automatic resolution** on, or choose Low or Medium in Settings → Graphics.

## Controls

**On a PC** the keys show at the bottom of the screen during a fight and light up as you press them. Press H to hide them.

| Action | Keyboard | Also works | Touch | Controller |
| --- | --- | --- | --- | --- |
| Move, jump, crouch | W A S D | Arrow keys | Left stick | Left stick or D-pad |
| Light punch | U | Left click | LP | X |
| Heavy punch | I | Right click | HP | Y |
| Light kick | J | Q | LK | A |
| Heavy kick | K | E | HK | B |
| Block (tap just before a hit to parry) | L | C | BLOCK | RT |
| Special (changes with toward, down, away) | O | F, wheel click | SPECIAL | RB |
| Grab | P | G | GRAB | LB |
| Ultimate, with full energy | Space | R | ULT | LT |
| Dash | Tap a direction twice | | Flick the stick | Tap twice |
| Pause | Esc | | Pause button | Start |

**Two players on one keyboard**, no number pad needed:

| | Move | Light, heavy punch | Light, heavy kick | Block | Special | Grab | Ultimate |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Left side | W A S D | G, H | B, N | V | Y | T | Space |
| Right side | Arrow keys | K, L | , . | M | O | I | Enter |

Everything is listed under **Controls** in the main menu. Keys can be changed, and touch buttons moved and resized, in Settings → Controls. Every fighter's move list is in the pause menu.

## What is in the game

- **Modes:** Story, Online, Two Players on one device, Arcade, Versus AI, Survival, Training with frame data and hitboxes.
- **Fighters:** Masaru, Veska, Rhakor, Bodhan, Durgan, Eira, Oyara, Malvorn. Each has four specials, an ultimate and a finisher. Eira and Malvorn, one arena, and extra outfits unlock as you play.
- **Graphics:** 480p, 720p, 1080p, 1440p and 4K change the real render resolution. Low, Medium, High and Ultra presets, plus separate settings for textures, shadows, lighting, particles, post-processing, anti-aliasing, reflections and cloth.
- **Content setting:** blood and finishers can be full, stylised or off.

## How online play works

- `backend/` is the authority. It runs the same 60-steps-per-second combat code as the browser and never trusts a client for position, damage or results. Phones send only button presses.
- Your own inputs show immediately. The opponent's are predicted, and corrected by rolling back a few frames when the prediction was wrong.
- Render resolution and frame rate never affect the fight.
- If a connection drops, the match pauses and the player has 20 seconds to return before the other side wins.
- The online mode has no computer-controlled stand-ins. If nobody is there, it says so.

## Folder map

```
frontend/            the game (plain ES modules, no build step)
  index.html  style.css  main.js  config.js
  game/              engine, combat, animation, camera, effects, input, audio, story, modes, netcode
  game/data/         fighters, moves, animations, arenas, story script
  assets/            models, textures, sound, fonts
backend/             server.js, rooms, matches, message checks
tests/               combat rules, and full online matches over a simulated bad network
tools/asset-pipeline scripts that generated the models, textures, music and sound effects
```

Run the checks with `npm test`.

## Credits and licences

Characters, story, arenas, animation, music and sound effects were made for this project. It contains no material from any other game.

- [Three.js](https://threejs.org), MIT licence (`frontend/vendor/THREE-LICENSE.txt`)
- [ws](https://github.com/websockets/ws), MIT licence
- Base human body data from the MakeHuman community project, CC0
- Fonts Cardo, Anton and Fira Sans, SIL Open Font License 1.1 (`frontend/assets/ui/fonts/OFL.txt`)
