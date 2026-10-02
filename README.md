# GitHub Laser Defence

A retro 80s arcade city-defence game that runs in a browser. Alien ships descend
from the sky, three cities sit on the horizon, and four laser batteries fire at
wherever you click. Built as a single self-contained `index.html` — no build
step, no dependencies, no network access required.

## Running it

Live deployed to public GitHub pages - https://sam-rowe.github.io/GitHub-Laser-Defence/

Or run it locally in a browser.

Open `index.html` in any modern browser (double-click it, or drag it onto a
browser window). That's it.

To serve it over HTTP instead — handy for a kiosk or a shared machine at an
event:

```sh
python3 -m http.server 8000
# then visit http://localhost:8000/
```

The game letterboxes itself to any window size and works offline.

## Controls

| Input | Action |
| --- | --- |
| Mouse move | Aim the targeting reticle |
| Click / tap | Fire a laser bolt at the reticle |
| `Space` / `Enter` | Start, or restart after game over |
| `P` / `Esc` | Pause |
| `M` | Mute |

Touch input is mapped to the same handlers, so it plays on a tablet.

## Appearance and colour-blind-friendly mode

The **Theme** selector above the playfield defaults to **System**, following
your device's light/dark preference and updating when that preference changes.
Choose **Light** or **Dark** to override it. Both retain the 80s vector arcade
style: dark mode uses glowing neon, while light mode uses warm cream, dark ink,
teal and raspberry accents.

Enable **Colour-blind-friendly** for either light or dark mode. These themes use
high-contrast blue/orange accents without CRT shading or glow. Incoming bombs
are diamonds with dashed trails, friendly bolts remain round, and hostile blast
rings are dashed rather than solid. Lost cities and empty/destroyed batteries
have explicit labels; lost city HUD indicators are crossed out in every theme.
Ship types retain their distinct silhouettes. Important information therefore
does not depend on distinguishing red from green or choosing a colour-blindness
subtype.

Controls support keyboard focus and touch without firing a shot or starting the
game. Appearance changes preserve your current game. Preferences are saved
locally, separately from your high score; a message appears if browser storage
is unavailable. These are visual accessibility options, not screen-reader
gameplay or keyboard-only aiming.

## How it plays

You defend three cities with four laser batteries. Clicking fires a bolt from
the nearest battery that still has charge; the bolt travels to your cursor and
detonates into an expanding blast ring. Anything caught in the ring — ships or
falling bombs — is destroyed, so leading your targets and catching clusters is
the whole game.

Each battery holds 12 charges (48 total), refilled at the start of every wave.
Run dry mid-wave and you have to ride it out.

Waves are endless and escalate: more ships, faster spawns, faster movement.

| Enemy | Health | Notes |
| --- | --- | --- |
| Scout | 1 | Fast, appears from wave 1 |
| Bomber | 2 | Drops bombs on your cities, from wave 2 |
| Mothership | 5 | From wave 5; splits into three scouts when destroyed |

Ships dive, weave, or hover before pressing their attack. Lose all three cities
and it's over.

Every 5 waves, one destroyed city is rebuilt and one destroyed battery is
brought back online.

## Scoring

| Event | Points |
| --- | --- |
| Scout destroyed | 25 |
| Bomber destroyed | 50 |
| Mothership destroyed | 200 |
| Bomb shot down | 10 |

Multiple kills in a single blast multiply that blast's score — a chain of four
scouts is worth far more than four separate shots.

At the end of each wave you bank a bonus of **25 per unused charge** and
**100 per surviving city**.

Your high score is saved in `localStorage`, so it persists between sessions on
the same machine.

## Tuning

All difficulty constants live in the `CONFIG` object at the top of the script in
`index.html` — ship speeds, ammo per battery, wave sizes, blast radius, spawn
intervals. Adjust them there if the event crowd needs it easier or harder.

## Development checks

The game still needs no build step or runtime dependencies. With Node.js
installed, run the appearance regression checks with:

```sh
node --test tests/appearance.test.cjs
```
