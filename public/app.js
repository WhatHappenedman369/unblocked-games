// Break Time Arcade — home page, game window, scores, and ad setup.
import { readBest, submitBest } from "./games/shared.js";
import { initSoundToggles } from "./games/fx.js";

const GAMES = [
  {
    id: "pongduel",
    title: "Pong Duel",
    category: "Multiplayer",
    bestMode: "high",
    formatBest: (v) => `${v} ${v === 1 ? "hit" : "hits"}`,
    howTo:
      "<kbd>W</kbd> <kbd>S</kbd> for Player 1 · <kbd>↑</kbd> <kbd>↓</kbd> for Player 2 · drag on your half on touch screens · first to 7 wins · <kbd>P</kbd> to pause"
  },
  {
    id: "dotsboxes",
    title: "Dots & Boxes",
    category: "Multiplayer",
    bestMode: "high",
    formatBest: (v) => `${v} ${v === 1 ? "box" : "boxes"}`,
    howTo:
      "Two players share the screen. Tap a line between two dots · finish the fourth side of a box to claim it and take another turn · most boxes wins"
  },
  {
    id: "reactionduel",
    title: "Reaction Duel",
    category: "Multiplayer",
    bestMode: "low",
    formatBest: (v) => `${v} ms`,
    howTo:
      "Player 1 presses <kbd>A</kbd>, Player 2 presses <kbd>L</kbd>, or tap your own pad on a touch screen · wait for green, then tap first · too soon gives the point to your rival · first to 5 wins"
  },
  {
    id: "checkers",
    title: "Checkers",
    category: "Strategy",
    bestMode: "high",
    formatBest: (v) => `${v} ${v === 1 ? "win" : "wins"}`,
    howTo:
      "Tap a coral piece, then a glowing square · captures are compulsory, so jump over a yellow piece when you can · reach the far row to crown a king · beat the computer to build a win streak."
  },
  {
    id: "battleship",
    title: "Battleship",
    category: "Strategy",
    bestMode: "high",
    formatBest: (v) => `${v} ${v === 1 ? "win" : "wins"}`,
    howTo:
      "Tap a square in Enemy waters to fire. A burst means a hit; a pale dot means a miss. Ships are revealed when they sink. Sink all five enemy ships before the computer sinks yours."
  },
  {
    id: "hoopshot",
    title: "Hoop Shot",
    category: "Arcade",
    bestMode: "high",
    formatBest: (v) => `${v.toLocaleString("en-US")} pts`,
    howTo:
      "Drag from the ball to aim, then release to shoot · 2 points per basket, 3 from behind the arc · bonus points for swishes and streaks · 60 seconds · <kbd>P</kbd> to pause"
  },
  {
    id: "novastriker",
    title: "Nova Striker",
    category: "Action",
    bestMode: "high",
    formatBest: (v) => `${v.toLocaleString("en-US")} pts`,
    howTo:
      "Drag or use <kbd>←</kbd> <kbd>→</kbd> / <kbd>A</kbd> <kbd>D</kbd> to steer · the ship fires by itself · chain quick kills for a combo · <kbd>P</kbd> to pause"
  },
  {
    id: "laneblitz",
    title: "Lane Blitz",
    category: "Action",
    bestMode: "high",
    formatBest: (v) => `${v.toLocaleString("en-US")} pts`,
    howTo:
      "Use <kbd>←</kbd> <kbd>→</kbd> / <kbd>A</kbd> <kbd>D</kbd>, a swipe, or tap the left or right side · dodge traffic and grab coins · <kbd>P</kbd> to pause"
  },
  {
    id: "connectfour",
    title: "Connect Four",
    category: "Strategy",
    bestMode: "high",
    formatBest: (v) => `${v} ${v === 1 ? "win" : "wins"}`,
    howTo:
      "Tap a column or its arrow to drop a coral disc. Line up four in a row across, down, or diagonally before the computer does. Each win adds to your streak."
  },
  {
    id: "reversi",
    title: "Reversi",
    category: "Strategy",
    bestMode: "high",
    formatBest: (v) => `${v} ${v === 1 ? "win" : "wins"}`,
    howTo:
      "Tap a glowing square to place a dark disc and flip the computer's discs in every straight line you trap. When no moves are left, the player with more discs wins."
  },
  {
    id: "snake",
    title: "Snake",
    category: "Arcade",
    bestMode: "high",
    formatBest: (v) => `${v.toLocaleString("en-US")} pts`,
    howTo:
      "<kbd>←</kbd> <kbd>↑</kbd> <kbd>→</kbd> <kbd>↓</kbd> or <kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd> to steer · swipe or use the pads · <kbd>Space</kbd> to pause"
  },
  {
    id: "2048",
    title: "2048",
    category: "Puzzle",
    bestMode: "high",
    formatBest: (v) => v.toLocaleString("en-US"),
    howTo:
      "<kbd>←</kbd> <kbd>↑</kbd> <kbd>→</kbd> <kbd>↓</kbd> or <kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd> to slide · swipe on a touch screen · join equal tiles"
  },
  {
    id: "breakout",
    title: "Brick Breaker",
    category: "Arcade",
    bestMode: "high",
    formatBest: (v) => `${v.toLocaleString("en-US")} pts`,
    howTo:
      "Move your mouse, finger, or <kbd>←</kbd> <kbd>→</kbd> to steer · <kbd>Space</kbd> or tap to launch · <kbd>P</kbd> to pause"
  },
  {
    id: "memory",
    title: "Memory Match",
    category: "Brain",
    bestMode: "low",
    formatBest: (v) => `${v} ${v === 1 ? "move" : "moves"}`,
    howTo: "Tap two cards to flip them. Matched pairs stay face up. Fewer moves is better."
  },
  {
    id: "lightsout",
    title: "Lights Out",
    category: "Puzzle",
    bestMode: "low",
    formatBest: (v) => `${v} ${v === 1 ? "move" : "moves"}`,
    howTo: "Tap a light to flip it and its neighbors. Clear the board in as few moves as you can."
  },
  {
    id: "quicktap",
    title: "Quick Tap",
    category: "Reflex",
    bestMode: "low",
    formatBest: (v) => `${v} ms`,
    howTo: "Wait for green, then tap or press <kbd>Space</kbd>. Tap too early and that round restarts."
  },
  {
    id: "lasergarden",
    title: "Laser Garden",
    category: "Puzzle",
    bestMode: "low",
    formatBest: (v) => `${v} ${v === 1 ? "move" : "moves"}`,
    howTo: "Tap a mirror to turn it. Guide the beam through every bud to make it bloom. Solve five gardens in as few moves as you can."
  },
  {
    id: "orbitguard",
    title: "Orbit Guard",
    category: "Arcade",
    bestMode: "high",
    formatBest: (v) => `${v.toLocaleString("en-US")} pts`,
    howTo: "Move your mouse or finger around the planet, or use <kbd>←</kbd> <kbd>→</kbd> / <kbd>A</kbd> <kbd>D</kbd> to spin your shield · <kbd>Space</kbd> or <kbd>P</kbd> to pause"
  },
  {
    id: "codebreaker",
    title: "Code Cracker",
    category: "Brain",
    bestMode: "low",
    formatBest: (v) => `${v} ${v === 1 ? "guess" : "guesses"}`,
    howTo: "Pick four colours, then press Check code. Dark dots mean right colour, right spot. Hollow dots mean right colour, wrong spot. You get eight guesses."
  },
  {
    id: "wordscramble",
    title: "Word Scramble",
    category: "Words",
    bestMode: "high",
    formatBest: (v) => `${v.toLocaleString("en-US")} pts`,
    howTo: "Tap letters to build the word from the clue. A hint shows the next letter and costs 10 points. Each word is worth up to 50 points."
  },
  {
    id: "hanoi",
    title: "Tower of Hanoi",
    category: "Puzzle",
    bestMode: "low",
    formatBest: (v) => `${v} ${v === 1 ? "move" : "moves"}`,
    howTo: "Tap a peg to pick up its top disc, then tap another peg to drop it. A bigger disc can never sit on a smaller one."
  },
  {
    id: "skystack",
    title: "Sky Stack",
    category: "Arcade",
    bestMode: "high",
    formatBest: (v) => `${v} ${v === 1 ? "block" : "blocks"}`,
    howTo: "Tap or press <kbd>Space</kbd> to drop the moving block · line it up with the tower below · <kbd>P</kbd> to pause"
  },
  {
    id: "minesweeper",
    title: "Minesweeper",
    category: "Puzzle",
    bestMode: "low",
    formatBest: (v) => `${v}s`,
    howTo: "Tap a square to uncover it. Numbers count the mines touching that square. Use Flag mode or right-click to mark a mine. Your first tap is always safe."
  },
  {
    id: "mazedash",
    title: "Maze Dash",
    category: "Puzzle",
    bestMode: "low",
    formatBest: (v) => `${v} ${v === 1 ? "move" : "moves"}`,
    howTo: "Use <kbd>←</kbd> <kbd>↑</kbd> <kbd>→</kbd> <kbd>↓</kbd> or <kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd>, a swipe, or the buttons below · reach the glowing gold goal"
  },
  {
    id: "echo",
    title: "Colour Echo",
    category: "Brain",
    bestMode: "high",
    formatBest: (v) => `${v} ${v === 1 ? "step" : "steps"}`,
    howTo: "Watch the pads light up, then tap them in the same order. Each round adds one more step to the pattern."
  },
  {
    id: "mindreader",
    title: "Mind Reader",
    category: "Brain",
    bestMode: "high",
    formatBest: (v) => `${v} ${v === 1 ? "win" : "wins"}`,
    howTo: "Pick rock, paper, or scissors. Win rounds in a row to build a streak. Change your pattern to keep it guessing."
  },
  {
    id: "whackabot",
    title: "Whack-a-Bot",
    category: "Reflex",
    bestMode: "high",
    formatBest: (v) => `${v.toLocaleString("en-US")} pts`,
    howTo: "Tap the bots for 10 points · leave the bombs alone (−15 points) · <kbd>P</kbd> to pause"
  },
  {
    id: "oddshade",
    title: "Odd Shade",
    category: "Reflex",
    bestMode: "high",
    formatBest: (v) => `${v.toLocaleString("en-US")} pts`,
    howTo: "Tap the tile with the slightly different shade. A right tap scores 10 points; a wrong tap costs 5."
  },
  {
    id: "typesprint",
    title: "Type Sprint",
    category: "Words",
    bestMode: "high",
    formatBest: (v) => `${v.toLocaleString("en-US")} ${v === 1 ? "letter" : "letters"}`,
    howTo: "Type each word exactly as it appears. Every letter scores a point. You have 30 seconds."
  },
  {
    id: "tictactoe",
    title: "Tic Tac Toe",
    category: "Brain",
    bestMode: "high",
    formatBest: (v) => `${v} ${v === 1 ? "win" : "wins"}`,
    howTo: "Tap an empty square to place your X. Get three in a row before the computer does. Each win adds to your streak."
  }
];

const LOADERS = {
  pongduel: () => import("./games/pongduel.js"),
  dotsboxes: () => import("./games/dotsboxes.js"),
  reactionduel: () => import("./games/reactionduel.js"),
  checkers: () => import("./games/checkers.js"),
  battleship: () => import("./games/battleship.js"),
  hoopshot: () => import("./games/hoopshot.js"),
  novastriker: () => import("./games/novastriker.js"),
  laneblitz: () => import("./games/laneblitz.js"),
  connectfour: () => import("./games/connectfour.js"),
  reversi: () => import("./games/reversi.js"),
  snake: () => import("./games/snake.js"),
  "2048": () => import("./games/game2048.js"),
  breakout: () => import("./games/breakout.js"),
  memory: () => import("./games/memory.js"),
  lightsout: () => import("./games/lightsout.js"),
  quicktap: () => import("./games/quicktap.js"),
  lasergarden: () => import("./games/lasergarden.js"),
  orbitguard: () => import("./games/orbitguard.js"),
  codebreaker: () => import("./games/codebreaker.js"),
  wordscramble: () => import("./games/wordscramble.js"),
  hanoi: () => import("./games/hanoi.js"),
  skystack: () => import("./games/skystack.js"),
  minesweeper: () => import("./games/minesweeper.js"),
  mazedash: () => import("./games/mazedash.js"),
  echo: () => import("./games/echo.js"),
  mindreader: () => import("./games/mindreader.js"),
  whackabot: () => import("./games/whackabot.js"),
  oddshade: () => import("./games/oddshade.js"),
  typesprint: () => import("./games/typesprint.js"),
  tictactoe: () => import("./games/tictactoe.js")
};

const $ = (selector, root = document) => root.querySelector(selector);
const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];

const modal = $("#game-modal");
const modalPanel = $(".modal-panel", modal);
const modalKicker = $("#modal-kicker");
const modalTitle = $("#modal-title");
const modalHowto = $("#modal-howto");
const modalCloseBtn = $("#modal-close-btn");
const statsEl = $("#modal-stats");
const stage = $("#stage");
const pauseBtn = $("#pause-btn");
const restartBtn = $("#restart-btn");

let active = null; // { game, actions, cleanup }
let overlayEl = null;
let overlaySpec = null;
let openSeq = 0;
let lastFocused = null;
let lastRandomId = null;
let activeCategory = "all";
let lastStats = new Map();
let statsMounted = false;
const RECENT_KEY = "bta.recent";

/* ---------- High scores on the cards ---------- */
function bestText(game, value) {
  return value === null ? "Best: —" : `Best: ${game.formatBest(value)}`;
}

function updateBestCard(game) {
  const el = document.querySelector(`[data-best-for="${game.id}"]`);
  if (el) el.textContent = bestText(game, readBest(game.id));
}

function refreshBestCards() {
  for (const game of GAMES) updateBestCard(game);
}

/* ---------- Game window ---------- */
function setStats(stats) {
  const frag = document.createDocumentFragment();
  const seen = new Set();
  for (const stat of stats) {
    const chip = document.createElement("div");
    chip.className = "stat-chip";
    const label = document.createElement("span");
    label.className = "stat-label";
    label.textContent = stat.label;
    const value = document.createElement("span");
    value.className = "stat-value";
    const next = String(stat.value);
    value.textContent = next;
    const key = `${stat.label}:${seen.size}`;
    seen.add(key);
    const changed = statsMounted && lastStats.has(key) && lastStats.get(key) !== next;
    lastStats.set(key, next);
    if (changed) chip.classList.add("is-bump");
    chip.append(label, value);
    frag.append(chip);
  }
  statsEl.replaceChildren(frag);
  statsMounted = true;
}

function createOverlayEl() {
  const el = document.createElement("div");
  el.className = "stage-overlay";
  el.hidden = true;
  el.innerHTML = `
    <div class="overlay-card">
      <p class="overlay-eyebrow"></p>
      <h3></h3>
      <p class="overlay-text"></p>
      <button class="btn btn-primary overlay-btn" type="button"></button>
    </div>
  `;
  $(".overlay-btn", el).addEventListener("click", () => {
    if (active && typeof active.actions.overlay === "function") active.actions.overlay();
  });
  return el;
}

function renderOverlay() {
  if (!overlayEl) return;
  if (!overlaySpec) {
    overlayEl.hidden = true;
    return;
  }

  const wasHidden = overlayEl.hidden;
  $(".overlay-eyebrow", overlayEl).textContent = overlaySpec.eyebrow || "";
  $("h3", overlayEl).textContent = overlaySpec.title || "";
  $(".overlay-text", overlayEl).textContent = overlaySpec.text || "";
  $(".overlay-btn", overlayEl).textContent = overlaySpec.button || "Start game";
  overlayEl.hidden = false;

  const card = $(".overlay-card", overlayEl);
  if (wasHidden) {
    card.style.animation = "none";
    void card.offsetWidth;
    card.style.animation = "";
  }

  const btn = $(".overlay-btn", overlayEl);
  window.requestAnimationFrame(() => {
    if (!overlayEl || overlayEl.hidden || !btn.isConnected) return;
    btn.focus({ preventScroll: true });
  });
}

function createApi(game) {
  return {
    setStats,
    showOverlay(spec) {
      overlaySpec = {
        eyebrow: spec.eyebrow || "",
        title: spec.title || "",
        text: spec.text || "",
        button: spec.button || "Start game"
      };
      renderOverlay();
    },
    hideOverlay() {
      overlaySpec = null;
      if (overlayEl) overlayEl.hidden = true;
    },
    setPause(label) {
      if (label) {
        pauseBtn.hidden = false;
        pauseBtn.textContent = label;
      } else {
        pauseBtn.hidden = true;
      }
    },
    setRestart(label) {
      restartBtn.textContent = label || "Restart";
    },
    getBest() {
      return readBest(game.id);
    },
    submitBest(value) {
      const result = submitBest(game.id, value, game.bestMode);
      if (result.isNew) updateBestCard(game);
      return result;
    }
  };
}

function teardownActive() {
  if (active && typeof active.cleanup === "function") {
    try {
      active.cleanup();
    } catch (error) {
      console.error("Game cleanup failed:", error);
    }
  }
  active = null;
  overlaySpec = null;
  if (overlayEl) {
    overlayEl.remove();
    overlayEl = null;
  }
}

async function openGame(id) {
  const game = GAMES.find((entry) => entry.id === id);
  if (!game) return;

  rememberGame(id);
  renderRecent();
  if (!modal.hidden) teardownActive();

  const token = (openSeq += 1);
  lastFocused = document.activeElement instanceof HTMLElement ? document.activeElement : null;

  modalKicker.textContent = game.category;
  modalTitle.textContent = game.title;
  modalHowto.innerHTML = game.howTo;
  statsEl.replaceChildren();
  lastStats.clear();
  statsMounted = false;
  pauseBtn.hidden = true;
  pauseBtn.textContent = "Pause";
  restartBtn.textContent = "Restart";
  stage.replaceChildren();
  stage.removeAttribute("data-game");
  overlaySpec = null;
  overlayEl = createOverlayEl();
  stage.innerHTML = '<div class="stage-loading">Loading game…</div>';

  modal.hidden = false;
  document.body.classList.add("modal-open");
  modalPanel.scrollTop = 0;
  modalCloseBtn.focus({ preventScroll: true });

  try {
    const module = await LOADERS[id]();
    if (token !== openSeq || modal.hidden) return;

    const actions = { overlay: null, pause: null, restart: null };
    const api = createApi(game);
    const cleanup = module.default({ stage, api, actions });
    stage.append(overlayEl);
    active = { game, actions, cleanup };
    renderOverlay();
  } catch (error) {
    if (token !== openSeq || modal.hidden) return;
    console.error("Game failed to load:", error);
    stage.replaceChildren();
    stage.append(overlayEl);
    active = {
      game,
      actions: { overlay: closeModal, pause: () => {}, restart: () => {} },
      cleanup: null
    };
    overlaySpec = {
      eyebrow: "Oops",
      title: "Could not load this game",
      text: "Check your connection and open the game again.",
      button: "Back to the games"
    };
    renderOverlay();
  }
}

function closeModal() {
  if (modal.hidden) return;
  openSeq += 1;
  teardownActive();
  modal.hidden = true;
  document.body.classList.remove("modal-open");
  statsEl.replaceChildren();
  lastStats.clear();
  statsMounted = false;
  stage.replaceChildren();
  stage.removeAttribute("data-game");
  pauseBtn.hidden = true;

  const target = lastFocused;
  lastFocused = null;
  if (target && target.isConnected) target.focus({ preventScroll: true });
}

function trapFocus(e) {
  if (modal.hidden || e.key !== "Tab") return;
  const focusable = $$(
    'button:not([hidden]):not([disabled]), a[href], [tabindex]:not([tabindex="-1"])',
    modal
  ).filter((el) => el.offsetParent !== null);
  if (!focusable.length) return;

  const first = focusable[0];
  const last = focusable[focusable.length - 1];
  const current = document.activeElement;

  if (!modal.contains(current)) {
    e.preventDefault();
    (e.shiftKey ? last : first).focus();
  } else if (e.shiftKey) {
    if (current === first) {
      e.preventDefault();
      last.focus();
    }
  } else if (current === last) {
    e.preventDefault();
    first.focus();
  }
}

document.addEventListener("keydown", (e) => {
  if (modal.hidden) return;
  if (e.key === "Escape") {
    e.preventDefault();
    closeModal();
    return;
  }
  trapFocus(e);
});

$$("[data-close-modal]").forEach((el) => el.addEventListener("click", closeModal));
pauseBtn.addEventListener("click", () => {
  if (active && typeof active.actions.pause === "function") active.actions.pause();
});
restartBtn.addEventListener("click", () => {
  if (active && typeof active.actions.restart === "function") active.actions.restart();
});

/* ---------- Home page controls ---------- */
document.addEventListener("click", (e) => {
  const btn = e.target.closest("[data-play]");
  if (!btn) return;
  openGame(btn.dataset.play);
});

const randomBtn = $("[data-random-game]");
if (randomBtn) {
  randomBtn.addEventListener("click", () => {
    const pool = GAMES.filter((game) => activeCategory === "all" || game.category === activeCategory);
    const choices = pool.filter((game) => game.id !== lastRandomId);
    const pick = choices[Math.floor(Math.random() * choices.length)] || pool[0] || GAMES[0];
    lastRandomId = pick.id;
    openGame(pick.id);
  });
}

/* ---------- Game filters and recently played ---------- */
const FILTER_ORDER = ["all", "Action", "Arcade", "Multiplayer", "Strategy", "Puzzle", "Brain", "Reflex", "Words"];

function readRecent() {
  try {
    const raw = localStorage.getItem(RECENT_KEY);
    const list = raw ? JSON.parse(raw) : [];
    if (!Array.isArray(list)) return [];
    return list.filter((id) => GAMES.some((game) => game.id === id)).slice(0, 4);
  } catch {
    return [];
  }
}

function rememberGame(id) {
  try {
    const next = [id, ...readRecent().filter((item) => item !== id)].slice(0, 4);
    localStorage.setItem(RECENT_KEY, JSON.stringify(next));
  } catch {
    // Storage blocked: the site still works, it just cannot remember recent games.
  }
}

function renderRecent() {
  const bar = $("[data-recent-bar]");
  const list = $("[data-recent-list]");
  if (!bar || !list) return;

  const ids = readRecent();
  if (!ids.length) {
    bar.hidden = true;
    list.replaceChildren();
    return;
  }

  const frag = document.createDocumentFragment();
  for (const id of ids) {
    const game = GAMES.find((entry) => entry.id === id);
    if (!game) continue;
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "recent-chip";
    btn.dataset.play = game.id;
    btn.setAttribute("aria-label", `Play ${game.title} again`);
    const name = document.createElement("span");
    name.textContent = game.title;
    const arrow = document.createElement("span");
    arrow.className = "recent-arrow";
    arrow.setAttribute("aria-hidden", "true");
    arrow.textContent = "↗";
    btn.append(name, arrow);
    frag.append(btn);
  }
  list.replaceChildren(frag);
  bar.hidden = false;
}

function applyFilter(category) {
  activeCategory = category;
  const known = FILTER_ORDER.includes(category) ? category : "all";
  activeCategory = known;

  let shown = 0;
  for (const card of $$(".game-card")) {
    const game = GAMES.find((entry) => entry.id === card.dataset.gameCard);
    const match = known === "all" || (game && game.category === known);
    card.hidden = !match;
    if (match) shown += 1;
  }

  $$(".filter-chip").forEach((chip) => {
    const on = chip.dataset.filter === known;
    chip.classList.toggle("is-active", on);
    chip.setAttribute("aria-pressed", String(on));
  });

  const status = $("[data-filter-status]");
  if (status) {
    status.textContent = known === "all" ? `Showing all ${GAMES.length} games` : `Showing ${shown} ${known} ${shown === 1 ? "game" : "games"}`;
  }
}

function setupFilters() {
  const bar = $("[data-filters]");
  if (!bar) return;

  const counts = {};
  for (const game of GAMES) counts[game.category] = (counts[game.category] || 0) + 1;

  const frag = document.createDocumentFragment();
  for (const category of FILTER_ORDER) {
    const count = category === "all" ? GAMES.length : counts[category];
    if (!count) continue;
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "filter-chip";
    btn.dataset.filter = category;
    btn.setAttribute("aria-pressed", "false");
    btn.setAttribute("aria-label", category === "all" ? `Show all ${count} games` : `Show ${category} games, ${count} total`);
    const label = document.createElement("span");
    label.textContent = category === "all" ? "All" : category;
    const badge = document.createElement("span");
    badge.className = "filter-count";
    badge.textContent = String(count);
    btn.append(label, badge);
    btn.addEventListener("click", () => applyFilter(category));
    frag.append(btn);
  }
  bar.replaceChildren(frag);
  applyFilter("all");
}

$$("[data-year]").forEach((el) => {
  el.textContent = String(new Date().getFullYear());
});

/* ---------- Ads (off until the owner turns them on in site-config.js) ---------- */
function setupAds() {
  const ads = window.BREAK_TIME_CONFIG && window.BREAK_TIME_CONFIG.ads;
  if (!ads || !ads.enabled) return;

  if (ads.provider !== "adsense") {
    console.warn("Ads are enabled, but this provider is not supported yet.");
    return;
  }

  const client = String(ads.client || "").trim();
  if (!client) {
    console.warn("Ads are enabled, but no AdSense client ID is set in site-config.js.");
    return;
  }

  const slots = $$("[data-ad-slot]");
  let mounted = 0;

  for (const slot of slots) {
    const name = slot.dataset.adSlot;
    const unit = String((ads.slots && ads.slots[name]) || "").trim();
    if (!unit) continue;

    const mount = $("[data-ad-mount]", slot);
    if (!mount) continue;

    const ins = document.createElement("ins");
    ins.className = "adsbygoogle";
    ins.style.display = "block";
    ins.style.width = "100%";
    ins.setAttribute("data-ad-client", client);
    ins.setAttribute("data-ad-slot", unit);
    ins.setAttribute("data-ad-format", "auto");
    ins.setAttribute("data-full-width-responsive", "true");
    mount.replaceChildren(ins);
    slot.hidden = false;
    mounted += 1;
  }

  if (!mounted) return;

  const script = document.createElement("script");
  script.async = true;
  script.crossOrigin = "anonymous";
  script.src = `https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=${encodeURIComponent(client)}`;
  document.head.append(script);

  for (let i = 0; i < mounted; i += 1) {
    (window.adsbygoogle = window.adsbygoogle || []).push({});
  }
}

refreshBestCards();
setupAds();
setupFilters();
renderRecent();
initSoundToggles();
