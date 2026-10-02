const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const { join } = require("node:path");
const { test } = require("node:test");
const vm = require("node:vm");

const html = readFileSync(join(__dirname, "..", "index.html"), "utf8");
const script = html.match(/<script>([\s\S]*?)<\/script>/)[1];

function boot({ dark = false, saved, blocked = false, width = 1280, height = 800 } = {}) {
  const listeners = {};
  const draws = [];
  const warnings = [];
  const storage = new Map(saved === undefined ? [] : [["laserDefence.appearance", saved]]);
  const style = { setProperty(key, value) { this[key] = String(value); } };
  class Element {
    constructor(id) { this.id = id; this.style = {}; this.listeners = {}; }
    addEventListener(type, fn) { this.listeners[type] = fn; }
    closest(selector) { return selector === "#appearance" && this.id !== "game" ? elements.appearance : null; }
    getBoundingClientRect() {
      if (this.id === "appearance") return { height: width <= 480 ? 110 : 64 };
      if (this.id === "stage") return { width, height: height - elements.appearance.getBoundingClientRect().height };
      return { left: 0, top: 64 };
    }
  }
  const elements = Object.fromEntries(["appearance", "brightness", "colour-blind", "preference-status", "stage", "game"]
    .map((id) => [id, new Element(id)]));
  const stack = [];
  const contextState = { globalAlpha: 1, fillStyle: "#000000", strokeStyle: "#000000", shadowColor: "#000000", shadowBlur: 0, dash: [] };
  const ctx = new Proxy(contextState, {
    get(target, key) {
      if (key in target) return target[key];
      if (key === "save") return () => stack.push({ ...target, dash: [...target.dash] });
      if (key === "restore") return () => Object.assign(target, stack.pop());
      if (key === "setLineDash") return (dash) => { target.dash = [...dash]; };
      return (...args) => draws.push({ method: key, args, ...target });
    },
    set(target, key, value) {
      if (["fillStyle", "strokeStyle", "shadowColor"].includes(key)) {
        assert.match(value, /^#[0-9a-f]{6}$/i, `Unresolved canvas colour: ${value}`);
      }
      target[key] = value;
      return true;
    },
  });
  elements.game.getContext = () => ctx;
  const media = { matches: dark, addEventListener(type, fn) { this.listener = fn; } };
  const sandbox = vm.createContext({
    Element,
    console: { warn: (...args) => warnings.push(args) },
    document: {
      documentElement: { dataset: {}, style },
      getElementById: (id) => elements[id],
      addEventListener: (type, fn) => { listeners[type] = fn; },
    },
    window: {
      devicePixelRatio: 1,
      matchMedia: () => media,
      addEventListener: (type, fn) => { listeners[type] = fn; },
      localStorage: {
        getItem(key) { if (blocked) throw new Error("Storage denied"); return storage.get(key) ?? null; },
        setItem(key, value) { if (blocked) throw new Error("Storage denied"); storage.set(key, value); },
      },
    },
    ResizeObserver: class { observe() {} },
    requestAnimationFrame() {},
    setTimeout() {},
  });
  vm.runInContext(script, sandbox);
  return {
    elements, listeners, draws, storage, warnings, style,
    read: (expression) => vm.runInContext(expression, sandbox),
    system(dark) { media.matches = dark; media.listener(); },
    theme(brightness, colourBlind) {
      elements.brightness.value = brightness;
      elements.brightness.listeners.change();
      elements["colour-blind"].checked = colourBlind;
      elements["colour-blind"].listeners.change();
    },
  };
}

test("system appearance is the default and updates live in both accessible modes", () => {
  for (const dark of [false, true]) {
    const app = boot({ dark });
    assert.equal(app.read("document.documentElement.dataset.theme"), dark ? "dark" : "light");
    app.system(!dark);
    assert.equal(app.read("document.documentElement.dataset.theme"), dark ? "light" : "dark");
    app.theme("system", true);
    app.system(dark);
    assert.equal(app.read("document.documentElement.dataset.theme"), dark ? "dark-accessible" : "light-accessible");
  }
});

test("manual overrides ignore system changes, persist independently of scores and restore", () => {
  const app = boot();
  for (const brightness of ["light", "dark"]) {
    for (const accessible of [false, true]) {
      app.theme(brightness, accessible);
      app.system(brightness !== "dark");
      const name = brightness + (accessible ? "-accessible" : "");
      assert.equal(app.read("document.documentElement.dataset.theme"), name);
      const restored = boot({ saved: app.storage.get("laserDefence.appearance") });
      assert.equal(restored.read("document.documentElement.dataset.theme"), name);
      assert.equal(restored.elements.brightness.value, brightness);
      assert.equal(restored.elements["colour-blind"].checked, accessible);
      assert.equal(app.storage.has("laserDefence.highScore"), false);
    }
  }
});

test("invalid or unavailable storage reports the problem without preventing theme changes", () => {
  for (const saved of ["{", "null", "42", '{"brightness":"sepia","colourBlind":true}', '{"brightness":"dark","colourBlind":"yes"}']) {
    const app = boot({ saved });
    assert.equal(app.read("appearance.brightness"), "system");
    assert.ok(app.warnings.length);
    assert.match(app.elements["preference-status"].textContent, /unavailable/);
    app.theme("dark", true);
    assert.equal(app.elements["preference-status"].textContent, "");
  }
  const app = boot({ blocked: true });
  app.theme("light", true);
  assert.equal(app.read("document.documentElement.dataset.theme"), "light-accessible");
  assert.match(app.elements["preference-status"].textContent, /cannot be saved/);
});

test("appearance controls do not start, aim, fire, mute, pause or consume touch events", () => {
  const app = boot();
  const before = app.read("JSON.stringify(game)");
  for (const target of [app.elements.brightness, app.elements["colour-blind"]]) {
    for (const type of ["mousedown", "mousemove", "touchstart", "touchmove"]) {
      app.listeners[type]({ target, clientX: 20, clientY: 20, preventDefault() { assert.fail("Settings touch consumed"); } });
    }
    for (const key of [" ", "Enter", "p", "Escape", "m"]) {
      app.listeners.keydown({ target, key, preventDefault() { assert.fail("Settings key consumed"); } });
    }
  }
  assert.equal(app.read("JSON.stringify(game)"), before);
  assert.equal(app.read("Sound.muted"), false);
  app.listeners.keydown({ target: app.elements.game, key: "Enter", preventDefault() {} });
  assert.equal(app.read("game.state"), "playing");
  app.listeners.keydown({ target: app.elements.game, key: "p", preventDefault() {} });
  assert.equal(app.read("game.paused"), true);
  app.listeners.keydown({ target: app.elements.game, key: "m" });
  assert.equal(app.read("Sound.muted"), true);
});

test("live themes resolve cached ships, particles and text without changing game state", () => {
  const app = boot();
  app.read(`newGame(); game.ships = [makeShip("scout", {x: 400, y: 200}), makeShip("bomber"), makeShip("mother")];
    game.bombs = [makeBomb(500, 250, 640, 648)];
    game.bolts = [makeBolt(100, 600, 500, 250)];
    game.blasts = [makeBlast(400, 300), makeBlast(600, 300, 50, false)];
    addParticles(400, 200, 1, PALETTE.magenta); addFloater(400, 200, "CITY LOST", PALETTE.red);
    game.cities[0].alive = false; game.turrets[0].ammo = 0; game.turrets[1].alive = false;`);
  const before = app.read("JSON.stringify(game)");
  for (const brightness of ["dark", "light"]) {
    for (const accessible of [false, true]) {
      app.theme(brightness, accessible);
      app.draws.length = 0;
      app.read("render()");
      assert.equal(app.read("JSON.stringify(game)"), before);
      assert.ok(app.draws.some((draw) => draw.method === "stroke" && draw.strokeStyle === app.read("activeTheme.magenta")));
      assert.ok(app.draws.some((draw) => draw.method === "fillRect" && draw.fillStyle === app.read("activeTheme.magenta")));
      if (accessible) {
        for (const label of ["LOST", "EMPTY", "DOWN"]) assert.ok(app.draws.some((draw) => draw.method === "fillText" && draw.args[0] === label));
        assert.ok(app.draws.some((draw) => draw.method === "stroke" && draw.dash.join() === "6,5"));
        assert.ok(app.draws.every((draw) => draw.shadowBlur === 0));
      }
    }
  }
});

function rgb(hex) {
  return [1, 3, 5].map((offset) => parseInt(hex.slice(offset, offset + 2), 16));
}
function composite(foreground, background, alpha) {
  return foreground.map((channel, i) => channel * alpha + background[i] * (1 - alpha));
}
function luminance(colour) {
  return colour.map((channel) => {
    const value = channel / 255;
    return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  }).reduce((sum, channel, i) => sum + channel * [0.2126, 0.7152, 0.0722][i], 0);
}
function contrast(a, b) {
  const values = [luminance(a), luminance(b)].sort((a, b) => b - a);
  return (values[0] + 0.05) / (values[1] + 0.05);
}

test("text and essential graphics meet contrast thresholds including CRT overlays", () => {
  const app = boot();
  const themes = app.read("THEMES");
  for (const [name, theme] of Object.entries(themes)) {
    const background = rgb(theme.background);
    const overlayAlpha = 1 - (1 - theme.scanlines) * (1 - theme.vignette);
    const visible = (colour) => composite([0, 0, 0], colour, overlayAlpha);
    for (const role of app.read("Object.keys(PALETTE)")) {
      const foreground = visible(rgb(theme[role]));
      const ratio = contrast(foreground, visible(background));
      assert.ok(ratio >= 4.5, `${name} ${role}: ${ratio.toFixed(2)}:1`);
    }
    for (const [role, alpha] of [["cyan", 0.75], ["green", 1], ["red", 0.85], ["dim", 1],
      ["magenta", 1], ["amber", 1], ["violet", 0.85], ["white", 1]]) {
      const ratio = contrast(visible(composite(rgb(theme[role]), background, alpha)), visible(background));
      assert.ok(ratio >= 3, `${name} graphic ${role}: ${ratio.toFixed(2)}:1`);
    }
    for (const role of ["white", "amber"]) {
      const blastFill = composite(rgb(theme[role === "white" ? "cyan" : "red"]), background, 0.18);
      assert.ok(contrast(visible(rgb(theme[role])), visible(blastFill)) >= 3, `${name} blast outline ${role}`);
    }
    for (const role of ["white", "red", "cyan", "green", "amber"]) {
      const foreground = visible(composite(rgb(theme[role]), background, theme.textAlpha));
      assert.ok(contrast(foreground, visible(background)) >= 4.5, `${name} pulsing text ${role}`);
    }
  }
});

test("every overlay renders in each theme and controls are outside the scaled canvas", () => {
  for (const [width, height] of [[1280, 800], [390, 844], [844, 390]]) {
    const app = boot({ width, height });
    const canvasHeight = parseFloat(app.elements.game.style.height);
    assert.ok(canvasHeight + app.elements.appearance.getBoundingClientRect().height <= height);
    for (const brightness of ["light", "dark"]) {
      for (const accessible of [false, true]) {
        app.theme(brightness, accessible);
        for (const state of ["attract", "playing", "wavebreak", "gameover"]) {
          app.read(`game.state = "${state}"; game.bonusLines = ["WAVE CLEAR", "CITY BONUS"]; game.idleTimer = 2; render();`);
        }
        app.read("game.paused = true; render()");
      }
    }
  }
});
