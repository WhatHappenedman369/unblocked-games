// Maze Dash — find the glowing goal in a fresh maze. Fewer moves is better.
import { formatTime, roundRect } from "./shared.js";
import {
  canvasBurst,
  updateParticles,
  drawParticles,
  clearParticles,
  confetti,
  flash,
  shake,
  sfx
} from "./fx.js";

const N = 11;
const SIZE = 400;
const DPR = 2;
const PAD = 16;
const CELL = (SIZE - PAD * 2) / N;

const DIRS = [
  { dx: 1, dy: 0, key: "right" },
  { dx: -1, dy: 0, key: "left" },
  { dx: 0, dy: 1, key: "down" },
  { dx: 0, dy: -1, key: "up" }
];

function generateMaze() {
  const grid = Array.from({ length: N }, () => Array(N).fill(1));
  const stack = [];
  let current = { x: 1, y: 1 };
  grid[1][1] = 0;

  while (true) {
    const options = [];
    for (const [dx, dy] of [
      [2, 0],
      [-2, 0],
      [0, 2],
      [0, -2]
    ]) {
      const nx = current.x + dx;
      const ny = current.y + dy;
      if (nx > 0 && ny > 0 && nx < N - 1 && ny < N - 1 && grid[ny][nx] === 1) {
        options.push({ nx, ny, dx, dy });
      }
    }
    if (options.length) {
      const pick = options[Math.floor(Math.random() * options.length)];
      grid[pick.ny][pick.nx] = 0;
      grid[current.y + pick.dy / 2][current.x + pick.dx / 2] = 0;
      stack.push(current);
      current = { x: pick.nx, y: pick.ny };
    } else if (stack.length) {
      current = stack.pop();
    } else {
      break;
    }
  }

  // Open a little loop or two so the maze is less of a single snake.
  for (let i = 0; i < 2; i += 1) {
    const x = 1 + Math.floor(Math.random() * (N - 2));
    const y = 1 + Math.floor(Math.random() * (N - 2));
    grid[y][x] = 0;
  }
  grid[1][1] = 0;
  grid[N - 2][N - 2] = 0;
  return grid;
}

export default function mountMazeDash({ stage, api, actions }) {
  stage.dataset.game = "mazedash";
  stage.innerHTML = `
    <div class="maze-wrap">
      <canvas class="game-canvas" width="${SIZE * DPR}" height="${SIZE * DPR}"
        aria-label="Maze Dash game. Use the arrow keys, W A S D, a swipe, or the buttons below to move through the maze to the glowing goal."></canvas>
      <div class="maze-controls" role="group" aria-label="Maze direction buttons">
        <button class="maze-pad" type="button" data-dir="left" aria-label="Move left">←</button>
        <button class="maze-pad" type="button" data-dir="up" aria-label="Move up">↑</button>
        <button class="maze-pad" type="button" data-dir="down" aria-label="Move down">↓</button>
        <button class="maze-pad" type="button" data-dir="right" aria-label="Move right">→</button>
      </div>
    </div>
  `;
  const canvas = stage.querySelector("canvas");
  const ctx = canvas.getContext("2d");
  ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
  const controls = stage.querySelector(".maze-controls");

  const particles = [];
  let trailDots = [];
  let playerPulse = 0;
  let rafId = 0;
  let lastFrame = 0;
  let destroyed = false;
  let lastStepSfx = 0;
  let lastBumpSfx = 0;

  let grid = [];
  let player = { x: 1, y: 1 };
  let goal = { x: N - 2, y: N - 2 };
  let trail = new Set(["1,1"]);
  let moves = 0;
  let seconds = 0;
  let best = api.getBest();
  let state = "ready"; // ready | running | over
  let timerStarted = false;
  let timerId = 0;
  let winTimeout = 0;
  let session = 0;

  function updateStats() {
    api.setStats([
      { label: "Moves", value: moves },
      { label: "Time", value: formatTime(seconds) },
      { label: "Best", value: best === null ? "—" : `${best} ${best === 1 ? "move" : "moves"}` }
    ]);
  }

  function startTimer() {
    if (timerStarted) return;
    timerStarted = true;
    timerId = window.setInterval(() => {
      if (state !== "running") return;
      seconds += 1;
      updateStats();
    }, 1000);
  }

  function stopTimer() {
    window.clearInterval(timerId);
    timerId = 0;
  }

  function reset() {
    window.clearTimeout(winTimeout);
    window.cancelAnimationFrame(rafId);
    rafId = 0;
    stopTimer();
    clearParticles(particles);
    trailDots = [];
    playerPulse = 0;
    grid = generateMaze();
    player = { x: 1, y: 1 };
    goal = { x: N - 2, y: N - 2 };
    trail = new Set(["1,1"]);
    moves = 0;
    seconds = 0;
    timerStarted = false;
    updateStats();
    draw(performance.now());
  }

  function start() {
    session += 1;
    state = "running";
    best = api.getBest();
    reset();
    api.hideOverlay();
    lastFrame = performance.now();
    window.cancelAnimationFrame(rafId);
    rafId = window.requestAnimationFrame(loop);
  }

  function win() {
    state = "over";
    stopTimer();
    const result = api.submitBest(moves);
    best = result.best;
    updateStats();
    const gx2 = PAD + goal.x * CELL + CELL / 2;
    const gy2 = PAD + goal.y * CELL + CELL / 2;
    canvasBurst(particles, gx2, gy2, {
      colors: ["#ffc93c", "#fff8ec", "#3ddc97", "#ff5a47"],
      count: 28,
      speed: 210,
      size: 4,
      life: 0.8,
      gravity: 160,
      shape: "square"
    });
    flash(stage, "rgba(255, 201, 60, 0.3)", 300);
    confetti(stage, { count: 40, duration: 1800 });
    sfx(result.isNew ? "win" : "good");
    draw(performance.now());
    const mySession = session;
    const finalMoves = moves;
    const finalTime = seconds;
    winTimeout = window.setTimeout(() => {
      if (mySession !== session) return;
      api.showOverlay({
        eyebrow: result.isNew ? "New best!" : "Maze mastered!",
        title: `${finalMoves} ${finalMoves === 1 ? "move" : "moves"} · ${formatTime(finalTime)}`,
        text: result.isNew
          ? "You found the glowing goal and set a new best. Ready for a fresh maze?"
          : `You found the way out. Best: ${best} moves. Try a new maze?`,
        button: "New maze"
      });
    }, 260);
  }

  function move(dx, dy) {
    if (state !== "running") return;
    const nx = player.x + dx;
    const ny = player.y + dy;
    if (nx < 0 || ny < 0 || nx >= N || ny >= N || grid[ny][nx] !== 0) {
      const bumpMs = performance.now();
      if (bumpMs - lastBumpSfx > 140) {
        lastBumpSfx = bumpMs;
        sfx("tap");
      }
      shake(stage, { intensity: 2.2, duration: 110 });
      return;
    }
    if (!timerStarted) startTimer();
    const oldX = PAD + player.x * CELL + CELL / 2;
    const oldY = PAD + player.y * CELL + CELL / 2;
    player = { x: nx, y: ny };
    trail.add(`${nx},${ny}`);
    moves += 1;
    playerPulse = 1;
    const px = PAD + nx * CELL + CELL / 2;
    const py = PAD + ny * CELL + CELL / 2;
    trailDots.push({ x: oldX, y: oldY, life: 0.4, max: 0.4 }, { x: px, y: py, life: 0.4, max: 0.4 });
    if (trailDots.length > 18) trailDots.splice(0, trailDots.length - 18);
    canvasBurst(particles, px, py, {
      colors: ["#ff5a47", "#ff9a6b", "#fff8ec"],
      count: 4,
      speed: 65,
      size: 2.6,
      life: 0.35,
      gravity: 30
    });
    const stepMs = performance.now();
    if (stepMs - lastStepSfx > 55) {
      lastStepSfx = stepMs;
      sfx("step");
    }
    updateStats();
    draw(performance.now());
    if (nx === goal.x && ny === goal.y) win();
  }

  function loop(now) {
    if (destroyed) return;
    const dt = Math.min(Math.max(now - lastFrame, 0) / 1000, 0.05);
    lastFrame = now;
    const active = state === "running" || particles.length > 0 || trailDots.length > 0;
    if (active) {
      updateParticles(particles, dt);
      for (let i = trailDots.length - 1; i >= 0; i -= 1) {
        trailDots[i].life -= dt;
        if (trailDots[i].life <= 0) trailDots.splice(i, 1);
      }
      if (playerPulse > 0) playerPulse = Math.max(0, playerPulse - dt * 5);
      draw(now);
    }
    if (state === "running" || particles.length > 0 || trailDots.length > 0) {
      rafId = window.requestAnimationFrame(loop);
    } else {
      rafId = 0;
    }
  }

  function draw(now = 0) {
    ctx.clearRect(0, 0, SIZE, SIZE);
    const bg = ctx.createLinearGradient(0, 0, SIZE, SIZE);
    bg.addColorStop(0, "#081428");
    bg.addColorStop(1, "#10264a");
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, SIZE, SIZE);

    // Visited corridor tint.
    ctx.fillStyle = "rgba(87, 199, 242, 0.09)";
    for (const key of trail) {
      const [x, y] = key.split(",").map(Number);
      ctx.fillRect(PAD + x * CELL + 1, PAD + y * CELL + 1, CELL - 2, CELL - 2);
    }

    // Maze walls.
    for (let y = 0; y < N; y += 1) {
      for (let x = 0; x < N; x += 1) {
        if (grid[y][x] !== 1) continue;
        const px = PAD + x * CELL;
        const py = PAD + y * CELL;
        roundRect(ctx, px + 0.8, py + 0.8, CELL - 1.6, CELL - 1.6, 4);
        ctx.fillStyle = "#1d3c72";
        ctx.fill();
        ctx.strokeStyle = "rgba(87, 199, 242, 0.32)";
        ctx.lineWidth = 1;
        ctx.stroke();
        ctx.fillStyle = "rgba(255, 255, 255, 0.07)";
        ctx.fillRect(px + 3, py + 2, CELL - 6, 2);
      }
    }

    // Goal.
    const gx = PAD + goal.x * CELL + CELL / 2;
    const gy = PAD + goal.y * CELL + CELL / 2;
    const pulse = 1 + Math.sin(now / 260) * 0.1;
    ctx.save();
    ctx.translate(gx, gy);
    ctx.rotate(now / 900);
    ctx.shadowColor = "rgba(255, 201, 60, 0.85)";
    ctx.shadowBlur = 14;
    ctx.fillStyle = "#ffc93c";
    roundRect(ctx, (-CELL * 0.24) * pulse, (-CELL * 0.24) * pulse, CELL * 0.48 * pulse, CELL * 0.48 * pulse, 4);
    ctx.fill();
    ctx.restore();
    ctx.fillStyle = "#14213d";
    ctx.beginPath();
    ctx.arc(gx, gy, CELL * 0.08, 0, Math.PI * 2);
    ctx.fill();
    ctx.save();
    ctx.strokeStyle = "rgba(255, 201, 60, 0.5)";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(gx, gy, CELL * (0.35 + 0.1 * Math.sin(now / 240)), 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();

    // Soft glow trail behind the player.
    for (const dot of trailDots) {
      const t = Math.max(0, dot.life / dot.max);
      ctx.save();
      ctx.globalAlpha = t * 0.45;
      ctx.fillStyle = "#ff8a6b";
      ctx.beginPath();
      ctx.arc(dot.x, dot.y, CELL * (0.16 + t * 0.1), 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // Player.
    const px = PAD + player.x * CELL + CELL / 2;
    const py = PAD + player.y * CELL + CELL / 2;
    ctx.save();
    ctx.shadowColor = "rgba(255, 90, 71, 0.9)";
    ctx.shadowBlur = 14 + playerPulse * 16 + Math.sin(now / 200) * 3;
    ctx.fillStyle = "#ff5a47";
    ctx.beginPath();
    ctx.arc(px, py, CELL * (0.27 + playerPulse * 0.05), 0, Math.PI * 2);
    ctx.fill();
    ctx.shadowBlur = 0;
    ctx.strokeStyle = "#fff8ec";
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.fillStyle = "#fff8ec";
    ctx.beginPath();
    ctx.arc(px - CELL * 0.08, py - CELL * 0.05, CELL * 0.055, 0, Math.PI * 2);
    ctx.arc(px + CELL * 0.08, py - CELL * 0.05, CELL * 0.055, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    drawParticles(ctx, particles);

    ctx.strokeStyle = "#2a4d86";
    ctx.lineWidth = 3;
    roundRect(ctx, PAD - 4, PAD - 4, SIZE - PAD * 2 + 8, SIZE - PAD * 2 + 8, 12);
    ctx.stroke();
  }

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
    if (state !== "running") return;
    const dir = keyMap[e.key.toLowerCase()];
    if (!dir) return;
    e.preventDefault();
    move(dir[0], dir[1]);
  }

  let touchStart = null;
  function onPointerDown(e) {
    if (state !== "running") return;
    touchStart = { x: e.clientX, y: e.clientY, id: e.pointerId };
  }
  function onPointerUp(e) {
    if (!touchStart || touchStart.id !== e.pointerId) return;
    const dx = e.clientX - touchStart.x;
    const dy = e.clientY - touchStart.y;
    touchStart = null;
    if (Math.max(Math.abs(dx), Math.abs(dy)) < 20) return;
    if (Math.abs(dx) > Math.abs(dy)) move(dx > 0 ? 1 : -1, 0);
    else move(0, dy > 0 ? 1 : -1);
  }
  function onPointerCancel() {
    touchStart = null;
  }

  function onPadClick(e) {
    const btn = e.target.closest(".maze-pad");
    if (!btn) return;
    const map = { left: [-1, 0], right: [1, 0], up: [0, -1], down: [0, 1] };
    const dir = map[btn.dataset.dir];
    if (dir) move(dir[0], dir[1]);
  }
  function onPadPointerUp(e) {
    const btn = e.target.closest(".maze-pad");
    if (btn) btn.blur();
  }

  actions.overlay = () => {
    if (state === "ready" || state === "over") start();
  };
  actions.pause = () => {};
  actions.restart = () => {
    start();
  };

  window.addEventListener("keydown", onKeyDown);
  canvas.addEventListener("pointerdown", onPointerDown);
  canvas.addEventListener("pointerup", onPointerUp);
  canvas.addEventListener("pointercancel", onPointerCancel);
  controls.addEventListener("click", onPadClick);
  controls.addEventListener("pointerup", onPadPointerUp);

  // Initial view behind the "Start game" card.
  state = "ready";
  best = api.getBest();
  reset();
  api.setPause(null);
  api.setRestart("Restart");
  api.showOverlay({
    eyebrow: "Maze puzzle",
    title: "Maze Dash",
    text: "Use the arrow keys, W A S D, a swipe, or the buttons below to reach the glowing gold goal. Every maze is new. Can you find the goal in fewer moves?",
    button: "Start game"
  });

  return function cleanup() {
    session += 1;
    destroyed = true;
    window.cancelAnimationFrame(rafId);
    clearParticles(particles);
    window.clearTimeout(winTimeout);
    stopTimer();
    window.removeEventListener("keydown", onKeyDown);
    canvas.removeEventListener("pointerdown", onPointerDown);
    canvas.removeEventListener("pointerup", onPointerUp);
    canvas.removeEventListener("pointercancel", onPointerCancel);
  };
}
