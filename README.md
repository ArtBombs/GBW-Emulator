# GBW Emulator 0.20.0

[Português](README.pt-BR.md)

A Game Boy emulator that runs **entirely on an Amazfit watch** (Zepp OS). The phone only delivers the files: you add your own `.gb`
or `.zip` on a page in the Zepp app, and from then on the watch does everything. In English and Portuguese.

**[Get the QR code for your watch](https://github.com/ArtBombs/GBW-Emulator/releases/latest)** and follow the three steps in [Install](#install). No computer needed.

**1,160 downloads on the official Zepp store by December 31, one day after its release on December 30, 2026, in 80 countries or regions.**

![A watch running Dr. Mario next to a black Game Boy and a blue Game Boy Advance](docs/photo.jpg)

> I got my Game Boy at Christmas 1996. Thirty years later, at Christmas 2026, I am sharing this one, which fits on a wrist.
>
> This is an open project: try it on your watch, [send your results](https://github.com/ArtBombs/GBW-Emulator/issues) and help bring the classics to more wrists.
>
> Victor, [@ArtBombs](https://github.com/ArtBombs)

![Adjustris and Dunas running on the round screen, in the two styles](docs/preview.gif)

*Simulator capture, made with the app's own core and artwork. On the watch, the speed depends on the game: see
[What to expect](#what-to-expect).*

A fan project, open source and non-profit. Not affiliated with, or endorsed by, Nintendo: Game Boy is its trademark. No commercial
game is included.

## The classics on your wrist

| | |
| :---: | :---: |
| ![Tetris](docs/tetris.gif) | ![Dr. Mario](docs/dr-mario.gif) |
| Tetris: **about 99%** | Dr. Mario: **about 75%** |
| ![Super Mario Land 2](docs/super-mario-land-2.gif) | ![Pokémon Yellow](docs/pokemon-yellow.gif) |
| Super Mario Land 2: **about 60%** | Pokémon Yellow: **about 50%** |

Animated mockups by [@ArtBombs](https://github.com/ArtBombs). The number is the average speed measured on an Amazfit
Balance, rounded ([details](#speed-on-the-amazfit-balance)); 100% is the speed of the original console. These games belong to their owners and do not
come with the app: you need your own file.

## Install

1. In the Zepp app, turn on [developer mode](https://docs.zepp.com/docs/guides/tools/zepp-app/): Profile > Settings > About, then tap
   the Zepp icon seven times.
2. Open the [release page](https://github.com/ArtBombs/GBW-Emulator/releases/latest) on another screen and find the QR code for your watch.
3. Scan it with the scan button in developer mode.

Each QR code works only on the watches written under it. The app needs Zepp OS 3 or newer. See [which watches
have been tested](#tested-watches). If you try another one, please [tell us how it went](CONTRIBUTING.md).

## Use it

1. On your phone: Zepp app > your watch > apps > GBW Emulator > **SELECT FILE .gb**.
   Pick a `.gb` or a `.zip`. If the `.zip` holds several games, all of them are added.
2. On your watch: open GBW Emulator, with the Zepp app open. It fetches the games by itself.
3. Play. Your in-game saves stay on the watch. Uninstalling the app deletes games and saves.

If the transfer drops halfway, open the app on the watch again: it resumes where it stopped. If the game list disappears from the
watch, it is rebuilt from the stored files.

## Developer mode

It is on the phone page and starts turned off. The watch measures every session longer than 5 seconds and keeps the last 10. With
developer mode on, they go to your phone when you open the watch menu, and the page shows the speed and the time spent on each part.
With it off, they never leave the watch. It also lets you send several games at once from a computer:

1. In this folder: `node tools/enviar-jogos.mjs "C:\your\games\folder"`. It opens a page with the estimated speed of each game,
   including the ones inside `.zip` files. Select the ones to send.
2. On your phone, on the same Wi-Fi, type the address it shows in **Send from a computer**. You only need to type it again if it
   changes.
3. Open GBW Emulator on your watch.

## Controls and looks

![The watch menu: games, settings, the end of the page and the About screen](docs/menu.png)

The sides of the picture move left and right, the middle top and bottom are up and down, and the crown also moves sideways.
In the watch menu, **Controls** chooses where the buttons go:

- **Centered:** B on the left, A on the right, Select and Start in the middle.
- **Classic:** A and B together on the right, Select and Start on the left.

**Screen** changes the picture size (320 or 360) and **Style** changes the look. **Colors** chooses between:

- **original:** the colors a four-shade game got when it ran on the color model, one palette for the background and two for the
  sprites, chosen by title. Games from other publishers use the default palette. Pokémon Red, Blue and Yellow (US versions) go
  further: the color of each town, Pokémon and health bar is in the game file and changes with every scene.
- **4 shades:** the shades of the chosen style.

Every combination works, and none of them changes how many images the app writes.

![The two styles on round and square screens](docs/screens.png)

Two more settings apply only while you play, and both start on:

- **Max brightness** turns off automatic brightness and sets the screen to 100%. Your own level comes back when the game closes.
- **Screen always on** keeps the screen lit even with your arm down. With **No**, it turns off as usual for your watch.

Both use more battery.


## What to expect

### Tested watches

| Watch | Status | Result |
| --- | --- | --- |
| Amazfit Balance | **Works** | More than 16 hours of play measured, see below. [Full benchmark](https://github.com/ArtBombs/GBW-Emulator/issues/4) |
| Amazfit GTS 4 | Under investigation | 1 report: the watch freezes and restarts after opening a game. Not recommended for now |
| Every other watch with Zepp OS 3 or newer | **Testers wanted** | [Test yours in 3 minutes](https://github.com/ArtBombs/GBW-Emulator/releases/tag/retrobench-v1.0.3) |

**[RetroBench](https://github.com/ArtBombs/GBW-Emulator/releases/tag/retrobench-v1.0.3)** is a small app that tests your watch by itself and fills in the report for you.

On a watch that has not been tested yet, either app may freeze and restart it. They do not touch the firmware, and you can uninstall them anytime.

The package also builds for the other round watches (360 to 480) and
for the square ones (390x450 like the Bip 6, and 320x380) with Zepp OS 3 or newer, whatever the chip (NXP, ZPS, ZPS002/MHS, Dialog).
Image format and layout were checked in simulation; speed and free memory on those watches are unknown. In developer mode, the measurement shows the chip.

### Speed on the Amazfit Balance

Average speed in real play, rounded. 100% is the speed of the original console.

| Game | Speed | How it feels | Time measured |
| --- | --- | --- | --- |
| Tetris | **about 99%** | like the original | 11 h 20 min |
| Adjustris (comes with the app) | **about 97%** | like the original | 7 min |
| Dr. Mario | **about 75%** | a little slower | 1 h 35 min |
| Super Mario Land 2 | **about 60%** | slow motion, playable; changes a lot with the stage | 40 min |
| Pokémon Red and Yellow | **about 50%** | half speed, playable | 17 min |
| Tetris Blast and Tetris Plus | about 40% | slow | 2 h |
| Mortal Kombat 3 | about 30% | too slow | 10 min |

Measured from December 22 to 31, 2026, in versions 0.3.0 to 0.20.0. A game that became faster along the way counts only from then on.
The real test time is longer: the phone keeps only the last 30 sessions.

Some games have their own shortcuts (see `tools/atalhos*.mjs`).
Block and puzzle games are the strong point; games that keep the console's processor busy all the time do not reach full speed.

A quiet screen does not mean little work: the game may be playing music, changing the background line by line or just waiting for
the screen. Waiting also costs time if the emulator does not notice it. The core rehearses one lap of every short loop: if nothing
changes, it skips straight to the next event. It also answers the serial cable like a console with no cable, which some games wait
for before they start.

## Roadmap

First comes what today's watches can already do. The rest depends on faster watches and on who joins in, so there are no dates.

1. **Now: more watches, faster classics.** Test the app beyond the Balance and speed up more games.
2. **Later: Game Boy Color.** Games made only for the color model are refused today. They need more memory and a processor that runs at
   up to twice the speed, and the Balance still plays Pokémon Yellow at about 50%.
3. **One day: Game Boy Advance.** It is a different machine, with a 32-bit processor: it takes a new core and a much faster watch.

Want to help? See [how to contribute](CONTRIBUTING.md). You do not need to know how to program.

## How it works

Comments and file names in the code are in Portuguese.

| File | What it does |
| --- | --- |
| `setting/index.js` | phone page: add, remove and developer mode |
| `app-side/index.js` | hands the games to the watch in 8 KB pieces |
| `page/index.js` | watch menu and transfer |
| `page/sobre.js` | the About screen, with the support QR code |
| `page/game*.js` | the game screen: one page per group of games, each with its own core (`pageOf`, in `shared/jogos.js`, chooses) |
| `utils/partida.js` | what all of them share: controls, measuring and the warning when memory runs out |
| `shared/zip.js` | opens the `.zip` without browser features, which the phone page does not have |
| `shared/idioma.js`, `shared/textos-*.js` | the texts, in [Portuguese, English] pairs |
| `shared/cores.js` | each game's palette; tables from [SameBoy](https://github.com/LIJI32/SameBoy), Expat license (see `LICENSE-THIRD-PARTY.md`) |
| `shared/nucleo/*.js` | the game's processor, generated by `tools/gen-core.mjs`, one per group: only with the shortcuts of those games |
| `shared/core.js` | the same with every shortcut, used only by the tools |
| `shared/video.js` | turns video memory into background, strips and sprites |
| `shared/tga.js` | the image file each chip family reads; `assets/gt.r/sonda.png` tells which one this watch is |
| `utils/menu.js` | the watch menu, drawn in pieces that grow with the game list |
| `utils/tela.js` | brightness and screen time during a game, and giving them back afterwards |
| `utils/layout.js` | 2 sizes, 2 styles and 2 control layouts, for round and square screens: positions, touch areas and colors |
| `utils/link.js` | asks the phone for each piece, without the memory leftovers of ZML's `request()` |
| `utils/library.js` | game files and saves on the watch |
| `tools/enviar-jogos.mjs`, `web/enviar.html` | sending from a computer on your home network |
| `shared/previsao.js` | estimated speed, calibrated with the Balance measurements |
| `tools/atalhos*.mjs` | heavy routines of known games, found by signature and rewritten as a single function |
| `tools/montar-estilos.py`, `montar-pagina.py` | cut the artwork for the watch menu, the game screen, the icon and the phone page; templates in `design/` |
| `tools/gen-dunas.mjs`, `asm.mjs` | source code of Dunas and the assembler that builds `assets/raw/dunas.bin` |

## Translate

The texts are in `shared/textos-relogio.js` (watch), `textos-celular.js` (phone) and `textos-pc.js` (computer): each line holds the
Portuguese and the English. To fix a sentence, change only that. For another language, add a column and teach `shared/idioma.js` to
choose it.

## Chips and images

The app writes the game picture as image files while you play, and each chip family reads them its own way. `zeus` converts the
package artwork for each watch, so the app opens one of its own images, `sonda.png`, looks at how it was converted and writes the
game picture the same way. If it does not recognize it, it uses the Balance format.

On round screens smaller than 480 points and square ones smaller than 390, frame and buttons shrink with the screen, but the game picture keeps whole multiples of 1/8.

## Before you change the code

`zeus` puts the page inside a `with` block. There, a `var` outside a function becomes an object lookup on every read and write.
Version 0.1.0 had that and ran dozens of times slower. Always use `let` or `const`. `tools/test-core.mjs` checks it.

The phone page (`setting/index.js`) runs in a restricted environment: only Zepp's components and a short list of features.
`document`, `window`, `Uint8Array`, `FileReader` and `atob` do not exist there, and using one of them leaves the page blank.
`tools/test-app.mjs` runs the page under the same restriction.

Do not call ZML's `request()` in a loop. Every call leaves a copy of what it received in memory, and the watch restarted at about
83% of a 1 MB game. For many requests in a row, use `utils/link.js`.

Memory: the watch does not say how much is left. At the limit it cleans up on every new object, everything gets slow, and an image
or a write fails. That is why the core only keeps another bank of the game if there is room to spare, a bank that holds only
graphics gets no code table, and each group of games loads only its own shortcuts.

After changing `tools/gen-core.mjs`, one of the `atalhos*.mjs` or `sequencias.json`:

```
node tools/gen-core.mjs                       builds the cores
node tools/test-core.mjs                      checks instructions and combined functions
node tools/test-zip.mjs                       checks .zip reading
node tools/test-chip.mjs                      checks the images written for each chip family
node tools/test-app.mjs [lingua=en]           runs the whole app with a simulated watch and phone (quadrado=1 for the square one)
node tools/test-atalhos.mjs "C:\game.gb"      checks the shortcuts with a file of yours
node tools/test-pokemon.mjs "C:\game.gb"      plays by itself and checks each Pokémon routine (Red, Blue or Yellow)
node tools/test-jogos.mjs "C:\game.gb"        checks each routine of the games in atalhos-jogos.mjs and the skipped sound
```

The original artwork is in a `PNG` folder next to this one, outside git.

## Limits of this version

- No sound, no games made only for the color model, games up to 1 MB and `.zip` files up to 4 MB.
- Line-by-line effects (waves) show up without the effect.
- One touch at a time: games that need two buttons held together, such as run and jump, are hard to play even when the speed is fine.

## Credits

- **Adjustris**, by Dave VanEe (tbsp), 2005: public domain, code under CC0 1.0. https://github.com/tbsp/Adjustris
- **Dunas**: a demo made for this project.
- **SameBoy**, by Lior Halphon: the color palettes, Expat license.
- Concept, direction, design, art, testing on the watch, and refinement: Victor, [@ArtBombs](https://github.com/ArtBombs). Code written with Claude, by Anthropic.
- This project's code: MIT license (see `LICENSE`).
