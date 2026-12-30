// 2048 — slide and merge tiles on a 4 × 4 board.
import { burst, centerOf, confetti, floatText, sfx, shake } from "./fx.js";

const SIZE = 4;

const KEY_DIRECTIONS = {
  arrowleft: "left",
  a: "left",
  arrowright: "right",
  d: "right",
  arrowup: "up",
  w: "up",
  arrowdown: "down",
  s: "down"
};

export default function mount2048({ stage, api, actions }) {
  stage.dataset.game = "2048";
  stage.innerHTML = `
    <div class="board-2048" tabindex="0" role="application"
      aria-label="2048 board. Use the arrow keys, W A S D, or swipe to move the tiles.">
      <div class="grid-2048-bg" aria-hidden="true">
        ${"<span></span>".repeat(16)}
      </div>
      <div class="tiles-2048" aria-hidden="true"></div>
    </div>
  `;

  const board = stage.querySelector(".board-2048");
  const tilesEl = stage.querySelector(".tiles-2048");

  let grid = [];
  let score = 0;
  let best = api.getBest();
  let state = "ready"; // ready | running | win | over
  let wonAcknowledged = false;
  let newCells = new Set();
  let mergedCells = new Set();

  function emptyGrid() {
    return Array.from({ length: SIZE }, () => Array(SIZE).fill(0));
  }

  function spawnTile() {
    const open = [];
    for (let r = 0; r < SIZE; r += 1) {
      for (let c = 0; c < SIZE; c += 1) {
        if (grid[r][c] === 0) open.push([r, c]);
      }
    }
    if (!open.length) return false;
    const [r, c] = open[Math.floor(Math.random() * open.length)];
    grid[r][c] = Math.random() < 0.9 ? 2 : 4;
    newCells.add(`${r},${c}`);
    return true;
  }

  function buildBoard() {
    grid = emptyGrid();
    score = 0;
    newCells = new Set();
    mergedCells = new Set();
    spawnTile();
    spawnTile();
  }

  function topTile() {
    return Math.max(2, ...grid.flat());
  }

  function updateStats() {
    api.setStats([
      { label: "Score", value: score },
      { label: "Best", value: best ?? "—" },
      { label: "Top tile", value: topTile() }
    ]);
  }

  function render() {
    const frag = document.createDocumentFragment();
    for (let r = 0; r < SIZE; r += 1) {
      for (let c = 0; c < SIZE; c += 1) {
        const slot = document.createElement("div");
        slot.className = "slot-2048";
        const value = grid[r][c];
        if (value) {
          const key = `${r},${c}`;
          const tile = document.createElement("div");
          tile.className = `tile-2048 tile-${value > 2048 ? "super" : value}`;
          if (newCells.has(key)) tile.classList.add("tile-new");
          if (mergedCells.has(key)) tile.classList.add("tile-merged");
          tile.dataset.len = String(value).length;
          tile.textContent = String(value);
          slot.append(tile);
        }
        frag.append(slot);
      }
    }
    tilesEl.replaceChildren(frag);
  }

  function coordinatesFor(direction, index) {
    const coords = [];
    for (let i = 0; i < SIZE; i += 1) {
      if (direction === "left") coords.push([index, i]);
      else if (direction === "right") coords.push([index, SIZE - 1 - i]);
      else if (direction === "up") coords.push([i, index]);
      else coords.push([SIZE - 1 - i, index]);
    }
    return coords;
  }

  function canMove() {
    for (let r = 0; r < SIZE; r += 1) {
      for (let c = 0; c < SIZE; c += 1) {
        if (grid[r][c] === 0) return true;
        if (c + 1 < SIZE && grid[r][c] === grid[r][c + 1]) return true;
        if (r + 1 < SIZE && grid[r][c] === grid[r + 1][c]) return true;
      }
    }
    return false;
  }

  function move(direction) {
    if (state !== "running") return;

    let changed = false;
    let gained = 0;
    const mergedNow = new Set();

    for (let index = 0; index < SIZE; index += 1) {
      const coords = coordinatesFor(direction, index);
      const values = coords.map(([r, c]) => grid[r][c]).filter((v) => v !== 0);
      const output = [];
      const mergedLine = new Set();

      for (let i = 0; i < values.length; i += 1) {
        if (i + 1 < values.length && values[i] === values[i + 1]) {
          const joined = values[i] * 2;
          output.push(joined);
          gained += joined;
          mergedLine.add(output.length - 1);
          i += 1;
        } else {
          output.push(values[i]);
        }
      }
      while (output.length < SIZE) output.push(0);

      coords.forEach(([r, c], idx) => {
        if (grid[r][c] !== output[idx]) changed = true;
        grid[r][c] = output[idx];
      });
      mergedLine.forEach((idx) => {
        if (output[idx] !== 0) {
          const [r, c] = coords[idx];
          mergedNow.add(`${r},${c}`);
        }
      });
    }

    if (!changed) return;

    newCells = new Set();
    mergedCells = mergedNow;
    score += gained;
    if (gained > 0) best = api.submitBest(score).best;
    spawnTile();
    updateStats();
    render();

    const hit2048 = grid.flat().includes(2048) && !wonAcknowledged;
    if (gained > 0) {
      sfx(hit2048 ? "win" : gained >= 32 ? "good" : "pop");
      const boardCenter = centerOf(stage, board);
      floatText(stage, boardCenter.x, boardCenter.y - 16, `+${gained}`, {
        color: "#ffc93c",
        size: 24,
        duration: 900
      });
      const bigTiles = [...mergedNow]
        .map((key) => {
          const [r, c] = key.split(",").map(Number);
          return { r, c, value: grid[r][c] };
        })
        .filter((tile) => tile.value >= 64);
      for (const tile of bigTiles) {
        const slot = tilesEl.children[tile.r * SIZE + tile.c];
        const el = slot && slot.firstElementChild;
        if (!el) continue;
        const pos = centerOf(stage, el);
        burst(stage, pos.x, pos.y, {
          count: 12,
          colors: ["#ffc93c", "#ff5a47", "#fff8ec"],
          power: 54,
          size: 7
        });
      }
      if (bigTiles.length) shake(stage, { intensity: Math.min(7, 3 + bigTiles.length * 2), duration: 240 });
    } else {
      sfx("step");
    }

    if (hit2048) {
      state = "win";
      confetti(stage);
      api.showOverlay({
        eyebrow: "You did it!",
        title: "2048!",
        text: `You joined the big one with ${score} points. Keep going to build an even bigger tile.`,
        button: "Keep going"
      });
      return;
    }

    if (!canMove()) endGame();
  }

  function start() {
    state = "running";
    wonAcknowledged = false;
    best = api.getBest();
    buildBoard();
    updateStats();
    render();
    api.hideOverlay();
    board.focus({ preventScroll: true });
  }

  function endGame() {
    state = "over";
    sfx("lose");
    shake(stage, { intensity: 4, duration: 280 });
    best = api.submitBest(score).best;
    newCells = new Set();
    mergedCells = new Set();
    updateStats();
    render();
    api.showOverlay({
      eyebrow: "No moves left",
      title: "Game over",
      text: `You scored ${score} points with a top tile of ${topTile()}. Best: ${best} points.`,
      button: "Try again"
    });
  }

  function overlayAction() {
    if (state === "win") {
      wonAcknowledged = true;
      if (!canMove()) {
        endGame();
      } else {
        state = "running";
        api.hideOverlay();
        board.focus({ preventScroll: true });
      }
    } else if (state === "ready" || state === "over") {
      start();
    }
  }

  actions.overlay = overlayAction;
  actions.pause = () => {};
  actions.restart = () => start();

  function onKeyDown(e) {
    if (e.altKey || e.ctrlKey || e.metaKey) return;
    const direction = KEY_DIRECTIONS[e.key.toLowerCase()];
    if (!direction) return;
    if (state === "running") {
      e.preventDefault();
      move(direction);
    } else if (state === "ready") {
      e.preventDefault();
      start();
      move(direction);
    }
  }

  let swipeStart = null;
  function onPointerDown(e) {
    if (state !== "running") return;
    swipeStart = { x: e.clientX, y: e.clientY, id: e.pointerId };
  }
  function onPointerUp(e) {
    if (!swipeStart || swipeStart.id !== e.pointerId) return;
    const dx = e.clientX - swipeStart.x;
    const dy = e.clientY - swipeStart.y;
    swipeStart = null;
    if (Math.max(Math.abs(dx), Math.abs(dy)) < 24) return;
    if (Math.abs(dx) > Math.abs(dy)) move(dx > 0 ? "right" : "left");
    else move(dy > 0 ? "down" : "up");
  }
  function onPointerCancel() {
    swipeStart = null;
  }

  window.addEventListener("keydown", onKeyDown);
  board.addEventListener("pointerdown", onPointerDown);
  board.addEventListener("pointerup", onPointerUp);
  board.addEventListener("pointercancel", onPointerCancel);

  // Initial view behind the "Start game" card.
  best = api.getBest();
  buildBoard();
  updateStats();
  render();
  api.setPause(null);
  api.setRestart("Restart");
  api.showOverlay({
    eyebrow: "Slide and merge",
    title: "2048",
    text: "Use the arrow keys, W A S D, or swipe to slide every tile. Two equal tiles that touch become one.",
    button: "Start game"
  });

  return function cleanup() {
    window.removeEventListener("keydown", onKeyDown);
    board.removeEventListener("pointerdown", onPointerDown);
    board.removeEventListener("pointerup", onPointerUp);
    board.removeEventListener("pointercancel", onPointerCancel);
  };
}
