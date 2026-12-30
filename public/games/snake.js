// Snake — 20 × 20 grid, arrow keys / WASD / swipe / on-screen pads.
import { clamp, roundRect } from "./shared.js";
import {
  canvasBurst,
  updateParticles,
  drawParticles,
  clearParticles,
  floatText,
  flash,
  shake,
  sfx,
  confetti
} from "./fx.js";

const COLS = 20;
const ROWS = 20;
const SIZE = 480;
const CELL = SIZE / COLS;
const DPR = 2;

export default function mountSnake({ stage, api, actions }) {
  stage.dataset.game = "snake";
  stage.innerHTML = `
    <div class="snake-wrap">
      <canvas class="game-canvas" width="${SIZE * DPR}" height="${SIZE * DPR}"
        aria-label="Snake game board. Use arrow keys, W A S D, swipe, or the buttons below to steer."></canvas>
      <div class="snake-controls" role="group" aria-label="Snake direction buttons">
        <button class="snake-pad" type="button" data-dir="left" aria-label="Move left">←</button>
        <button class="snake-pad" type="button" data-dir="up" aria-label="Move up">↑</button>
        <button class="snake-pad" type="button" data-dir="down" aria-label="Move down">↓</button>
        <button class="snake-pad" type="button" data-dir="right" aria-label="Move right">→</button>
      </div>
    </div>
  `;

  const canvas = stage.querySelector("canvas");
  const ctx = canvas.getContext("2d");
  ctx.setTransform(DPR, 0, 0, DPR, 0, 0);

  const particles = [];

  function stagePoint(gx, gy) {
    const rect = canvas.getBoundingClientRect();
    const stageRect = stage.getBoundingClientRect();
    const scale = rect.width / SIZE || 1;
    return {
      x: rect.left - stageRect.left + gx * scale,
      y: rect.top - stageRect.top + gy * scale
    };
  }

  let snake = [];
  let dir = { x: 1, y: 0 };
  let queue = [];
  let food = { x: 0, y: 0 };
  let score = 0;
  let best = api.getBest();
  let state = "ready"; // ready | running | paused | over
  let stepMs = 150;
  let acc = 0;
  let lastTime = 0;
  let frameId = 0;
  let destroyed = false;

  function emptyCell() {
    const open = [];
    for (let y = 0; y < ROWS; y += 1) {
      for (let x = 0; x < COLS; x += 1) {
        if (!snake.some((s) => s.x === x && s.y === y)) open.push({ x, y });
      }
    }
    return open.length ? open[Math.floor(Math.random() * open.length)] : null;
  }

  function reset() {
    snake = [
      { x: 9, y: 10 },
      { x: 8, y: 10 },
      { x: 7, y: 10 }
    ];
    dir = { x: 1, y: 0 };
    queue = [];
    score = 0;
    stepMs = 150;
    acc = 0;
    food = emptyCell() || { x: 14, y: 10 };
    state = "ready";
    best = api.getBest();
    clearParticles(particles);
    updateStats();
  }

  function updateStats() {
    api.setStats([
      { label: "Score", value: score },
      { label: "Best", value: best ?? "—" },
      { label: "Length", value: snake.length }
    ]);
  }

  function queueDir(x, y) {
    const last = queue.length ? queue[queue.length - 1] : dir;
    if (x === last.x && y === last.y) return;
    if (x === -last.x && y === -last.y) return;
    if (queue.length < 2) queue.push({ x, y });
  }

  function step() {
    if (queue.length) dir = queue.shift();
    const head = { x: snake[0].x + dir.x, y: snake[0].y + dir.y };
    const eating = food && head.x === food.x && head.y === food.y;
    const body = eating ? snake : snake.slice(0, -1);

    const hitsWall = head.x < 0 || head.y < 0 || head.x >= COLS || head.y >= ROWS;
    const hitsSelf = body.some((s) => s.x === head.x && s.y === head.y);
    if (hitsWall || hitsSelf) {
      const cx = clamp(head.x, 0, COLS - 1) * CELL + CELL / 2;
      const cy = clamp(head.y, 0, ROWS - 1) * CELL + CELL / 2;
      canvasBurst(particles, cx, cy, {
        colors: ["#ff5a47", "#ffc93c", "#fff8ec"],
        count: 20,
        speed: 170,
        size: 4.5,
        life: 0.65,
        gravity: 190,
        shape: "square"
      });
      flash(stage, "rgba(255, 90, 71, 0.32)", 260);
      shake(stage, { intensity: 7, duration: 280 });
      sfx("bad");
      endGame(false);
      return;
    }

    snake.unshift(head);
    if (eating) {
      score += 10;
      const fxX = food.x * CELL + CELL / 2;
      const fxY = food.y * CELL + CELL / 2;
      canvasBurst(particles, fxX, fxY, {
        colors: ["#ff5a47", "#ffc93c", "#3ddc97", "#fff8ec"],
        count: 12,
        speed: 150,
        size: 3.6,
        life: 0.5,
        gravity: 120
      });
      const point = stagePoint(fxX, fxY);
      floatText(stage, point.x, point.y, "+10", { color: "#ffc93c", size: 22 });
      sfx("good");
      const nextFood = emptyCell();
      if (!nextFood) {
        endGame(true);
        return;
      }
      food = nextFood;
      const apples = snake.length - 3;
      stepMs = Math.max(70, 150 - apples * 3.5);
      updateStats();
    } else {
      snake.pop();
    }
  }

  function frame(now) {
    if (destroyed || state !== "running") return;
    const delta = Math.min(now - lastTime, 250);
    lastTime = now;
    updateParticles(particles, Math.min(delta, 50) / 1000);
    acc += delta;
    while (acc >= stepMs && state === "running") {
      acc -= stepMs;
      step();
    }
    if (state === "running") {
      draw(now);
      frameId = requestAnimationFrame(frame);
    }
  }

  function start() {
    cancelAnimationFrame(frameId);
    reset();
    state = "running";
    api.hideOverlay();
    api.setPause("Pause");
    lastTime = performance.now();
    frameId = requestAnimationFrame(frame);
  }

  function endGame(perfect) {
    cancelAnimationFrame(frameId);
    state = "over";
    const result = api.submitBest(score);
    best = result.best;
    updateStats();
    draw(performance.now());
    api.setPause(null);
    if (score > 0 && (perfect || result.isNew)) confetti(stage, { count: 42, duration: 2200 });
    api.showOverlay({
      eyebrow: perfect ? "Perfect board!" : result.isNew && score > 0 ? "New best!" : "Nice run!",
      title: score > 0 ? `${score} points` : "So close!",
      text:
        score > 0
          ? `You grew to ${snake.length} blocks. Best: ${best} points.`
          : "Tap start and give it another go. One apple is all it takes.",
      button: "Play again"
    });
  }

  function pause() {
    if (state !== "running") return;
    state = "paused";
    cancelAnimationFrame(frameId);
    api.setPause("Resume");
    api.showOverlay({
      eyebrow: "Take five",
      title: "Paused",
      text: "Your snake is waiting right where you left it.",
      button: "Resume game"
    });
  }

  function resume() {
    if (state !== "paused") return;
    state = "running";
    api.hideOverlay();
    api.setPause("Pause");
    lastTime = performance.now();
    acc = 0;
    frameId = requestAnimationFrame(frame);
  }

  function overlayAction() {
    if (state === "paused") resume();
    else if (state === "ready" || state === "over") start();
  }

  actions.overlay = overlayAction;
  actions.pause = () => {
    if (state === "running") pause();
    else if (state === "paused") resume();
  };
  actions.restart = () => {
    cancelAnimationFrame(frameId);
    start();
  };

  /* ---------- Drawing ---------- */
  function draw(now = 0) {
    ctx.fillStyle = "#10203a";
    ctx.fillRect(0, 0, SIZE, SIZE);

    for (let y = 0; y < ROWS; y += 1) {
      for (let x = 0; x < COLS; x += 1) {
        if ((x + y) % 2 === 0) {
          ctx.fillStyle = "#132643";
          ctx.fillRect(x * CELL, y * CELL, CELL, CELL);
        }
      }
    }

    // Subtle vignette border.
    ctx.strokeStyle = "rgba(87, 199, 242, 0.22)";
    ctx.lineWidth = 4;
    ctx.strokeRect(2, 2, SIZE - 4, SIZE - 4);

    // Food.
    if (food) {
      const pulse = 1 + Math.sin(now / 170) * 0.055;
      const cx = food.x * CELL + CELL / 2;
      const cy = food.y * CELL + CELL / 2;
      const r = 8.2 * pulse;
      ctx.save();
      ctx.shadowColor = "rgba(255, 90, 71, 0.65)";
      ctx.shadowBlur = 14;
      ctx.fillStyle = "#ff5a47";
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      ctx.fillStyle = "rgba(255, 255, 255, 0.45)";
      ctx.beginPath();
      ctx.arc(cx - r * 0.32, cy - r * 0.34, r * 0.24, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#3ddc97";
      ctx.beginPath();
      ctx.ellipse(cx + r * 0.42, cy - r * 0.92, r * 0.42, r * 0.22, -0.55, 0, Math.PI * 2);
      ctx.fill();
    }

    // Snake, tail first so the head sits on top.
    const total = snake.length;
    for (let i = total - 1; i >= 0; i -= 1) {
      const seg = snake[i];
      const t = total > 1 ? i / (total - 1) : 0;
      const x = seg.x * CELL;
      const y = seg.y * CELL;
      const inset = i === 0 ? 1.5 : 2;
      const light = 69 - t * 25;
      const sat = 64 - t * 8;

      ctx.fillStyle = `hsl(151 ${sat}% ${light}%)`;
      ctx.save();
      if (i === 0) {
        ctx.shadowColor = "rgba(61, 220, 151, 0.5)";
        ctx.shadowBlur = 12;
      }
      roundRect(ctx, x + inset, y + inset, CELL - inset * 2, CELL - inset * 2, i === 0 ? 7 : 6.5);
      ctx.fill();
      ctx.restore();

      if (i > 0 && i % 2 === 0) {
        ctx.fillStyle = "rgba(255, 255, 255, 0.13)";
        ctx.beginPath();
        ctx.arc(x + CELL * 0.38, y + CELL * 0.36, 2, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // Head details (eyes point where the snake is going).
    if (snake.length) {
      const head = snake[0];
      const cx = head.x * CELL + CELL / 2;
      const cy = head.y * CELL + CELL / 2;
      const fx = dir.x * 4.6;
      const fy = dir.y * 4.6;
      const px = -dir.y * 4.2;
      const py = dir.x * 4.2;

      for (const side of [1, -1]) {
        const ex = cx + fx + px * side;
        const ey = cy + fy + py * side;
        ctx.fillStyle = "#fffdf8";
        ctx.beginPath();
        ctx.arc(ex, ey, 2.9, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = "#14213d";
        ctx.beginPath();
        ctx.arc(ex + dir.x * 1.15, ey + dir.y * 1.15, 1.45, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    drawParticles(ctx, particles);
  }

  /* ---------- Input ---------- */
  const keyMap = {
    arrowup: [0, -1],
    w: [0, -1],
    arrowdown: [0, 1],
    s: [0, 1],
    arrowleft: [-1, 0],
    a: [-1, 0],
    arrowright: [1, 0],
    d: [1, 0]
  };

  function onKeyDown(e) {
    if (e.altKey || e.ctrlKey || e.metaKey) return;
    const key = e.key.toLowerCase();
    if (keyMap[key]) {
      e.preventDefault();
      if (state === "running") queueDir(...keyMap[key]);
      return;
    }
    if (e.code === "Space" || key === "p" || key === "enter") {
      if (key === "enter") return; // Let focused buttons handle Enter.
      e.preventDefault();
      if (state === "running") pause();
      else if (state === "paused") resume();
      else if (state === "ready" || state === "over") start();
    }
  }

  let pointerStart = null;
  function onPointerDown(e) {
    if (state !== "running") return;
    pointerStart = { x: e.clientX, y: e.clientY, id: e.pointerId };
  }
  function onPointerUp(e) {
    if (!pointerStart || pointerStart.id !== e.pointerId) return;
    const dx = e.clientX - pointerStart.x;
    const dy = e.clientY - pointerStart.y;
    pointerStart = null;
    if (Math.max(Math.abs(dx), Math.abs(dy)) < 22) return;
    if (Math.abs(dx) > Math.abs(dy)) queueDir(dx > 0 ? 1 : -1, 0);
    else queueDir(0, dy > 0 ? 1 : -1);
  }
  function onPointerCancel() {
    pointerStart = null;
  }

  function onPadClick(e) {
    const btn = e.target.closest("button[data-dir]");
    if (!btn || state !== "running") return;
    const map = { left: [-1, 0], right: [1, 0], up: [0, -1], down: [0, 1] };
    queueDir(...map[btn.dataset.dir]);
  }

  // Keep focus on the game, not on a pad button, so Space keeps meaning pause.
  function onPadPointerUp(e) {
    const btn = e.target.closest("button[data-dir]");
    if (btn) btn.blur();
  }

  window.addEventListener("keydown", onKeyDown);
  canvas.addEventListener("pointerdown", onPointerDown);
  canvas.addEventListener("pointerup", onPointerUp);
  canvas.addEventListener("pointercancel", onPointerCancel);
  stage.querySelector(".snake-controls").addEventListener("click", onPadClick);
  stage.querySelector(".snake-controls").addEventListener("pointerup", onPadPointerUp);

  // Initial view.
  reset();
  draw(performance.now());
  api.setPause(null);
  api.setRestart("Restart");
  api.showOverlay({
    eyebrow: "Arcade classic",
    title: "Snake",
    text: "Steer with the arrow keys, W A S D, a swipe, or the buttons below. Eat apples and do not bite your tail.",
    button: "Start game"
  });

  return function cleanup() {
    destroyed = true;
    cancelAnimationFrame(frameId);
    window.removeEventListener("keydown", onKeyDown);
    canvas.removeEventListener("pointerdown", onPointerDown);
    canvas.removeEventListener("pointerup", onPointerUp);
    canvas.removeEventListener("pointercancel", onPointerCancel);
  };
}
