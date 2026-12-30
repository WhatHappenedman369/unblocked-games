// Sky Stack — drop moving blocks on top of the tower without missing the edge.
import { clamp, roundRect } from "./shared.js";
import {
  canvasBurst,
  updateParticles,
  drawParticles,
  clearParticles,
  floatText,
  flash,
  shake,
  confetti,
  sfx
} from "./fx.js";

const W = 360;
const H = 520;
const DPR = 2;
const ROW = 28;
const DROP_Y = H - 130;
const COLORS = ["#ff5a47", "#ffc93c", "#3ddc97", "#57c7f2", "#b39cff", "#ff9a6b"];

function seeded(index, salt) {
  const value = Math.sin(index * 91.7 + salt * 237.1) * 43758.5453;
  return value - Math.floor(value);
}

const STARS = Array.from({ length: 48 }, (_, i) => ({
  x: seeded(i + 1, 1) * W,
  y: seeded(i + 1, 2) * H,
  r: 0.7 + seeded(i + 1, 3) * 1.4,
  a: 0.25 + seeded(i + 1, 4) * 0.5
}));

export default function mountSkyStack({ stage, api, actions }) {
  stage.dataset.game = "skystack";
  stage.innerHTML = `
    <div class="stack-wrap">
      <canvas class="game-canvas" width="${W * DPR}" height="${H * DPR}"
        aria-label="Sky Stack game. Tap the screen or press Space to drop the moving block on the tower."></canvas>
    </div>
  `;
  const canvas = stage.querySelector("canvas");
  const ctx = canvas.getContext("2d");
  ctx.setTransform(DPR, 0, 0, DPR, 0, 0);

  const particles = [];

  function stagePoint(gx, gy) {
    const rect = canvas.getBoundingClientRect();
    const stageRect = stage.getBoundingClientRect();
    const sx = rect.width / W || 1;
    const sy = rect.height / H || 1;
    return {
      x: rect.left - stageRect.left + gx * sx,
      y: rect.top - stageRect.top + gy * sy
    };
  }

  let blocks = [];
  let moving = null;
  let score = 0;
  let best = api.getBest();
  let state = "ready"; // ready | running | paused | over
  let frameId = 0;
  let lastTime = 0;
  let bestFlash = 0;
  let destroyed = false;

  function updateStats() {
    api.setStats([
      { label: "Blocks", value: score },
      { label: "Best", value: best ?? "—" }
    ]);
  }

  function makeMoving(width, dir, color) {
    const speed = Math.min(345, 135 + score * 7.5);
    return {
      w: width,
      dir,
      color,
      speed,
      x: dir > 0 ? 0 : W - width
    };
  }

  function reset() {
    blocks = [{ x: (W - 150) / 2, w: 150, color: COLORS[0] }];
    moving = makeMoving(150, 1, COLORS[1]);
    score = 0;
    bestFlash = 0;
    clearParticles(particles);
  }

  function start() {
    cancelAnimationFrame(frameId);
    reset();
    state = "running";
    best = api.getBest();
    updateStats();
    api.hideOverlay();
    api.setPause("Pause");
    lastTime = performance.now();
    frameId = requestAnimationFrame(frame);
  }

  function pause() {
    if (state !== "running") return;
    state = "paused";
    cancelAnimationFrame(frameId);
    api.setPause("Resume");
    api.showOverlay({
      eyebrow: "Take five",
      title: "Paused",
      text: "Your tower is waiting. Pick up right where you left off.",
      button: "Resume game"
    });
  }

  function resume() {
    if (state !== "paused") return;
    state = "running";
    api.hideOverlay();
    api.setPause("Pause");
    lastTime = performance.now();
    frameId = requestAnimationFrame(frame);
  }

  function endGame() {
    cancelAnimationFrame(frameId);
    state = "over";
    const result = score > 0 ? api.submitBest(score) : { best, isNew: false };
    best = result.best;
    updateStats();
    draw(performance.now());
    api.setPause(null);
    if (result.isNew && score > 0) confetti(stage, { count: 44, duration: 1900 });
    sfx(score > 0 && result.isNew ? "win" : "lose");
    api.showOverlay({
      eyebrow: result.isNew && score > 0 ? "New best!" : "Nice tower!",
      title: score > 0 ? `${score} ${score === 1 ? "block" : "blocks"}` : "So close!",
      text:
        score > 0
          ? `You stacked ${score} ${score === 1 ? "block" : "blocks"}. Best: ${best}. Tap at the right moment to land on the block below.`
          : "Tap when the moving block lines up with the tower. One clean landing is all it takes.",
      button: "Play again"
    });
  }

  function drop() {
    if (state !== "running" || !moving) return;
    const prev = blocks[blocks.length - 1];
    const left = Math.max(moving.x, prev.x);
    const right = Math.min(moving.x + moving.w, prev.x + prev.w);
    const overlap = right - left;
    if (overlap <= 0.5) {
      flash(stage, "rgba(255, 90, 71, 0.3)", 260);
      shake(stage, { intensity: 7, duration: 260 });
      sfx("bad");
      endGame();
      return;
    }

    const beforeSnap = Math.abs(moving.x - prev.x);
    const perfect = beforeSnap < 2.5;
    const landedColor = moving.color;
    const newX = perfect ? prev.x : left;
    const overhangLeft = Math.max(0, newX - moving.x);
    const overhangRight = Math.max(0, moving.x + moving.w - (newX + overlap));
    blocks.push({ x: newX, w: overlap, color: landedColor });
    score += 1;
    if (score > (best ?? 0)) bestFlash = 1;
    updateStats();
    const impactY = DROP_Y + ROW;
    canvasBurst(particles, newX, impactY, {
      colors: ["#fff8ec", landedColor],
      count: 8,
      speed: 95,
      size: 3,
      life: 0.38,
      gravity: 210,
      angle: -Math.PI / 2,
      spread: Math.PI * 0.9,
      shape: "square"
    });
    canvasBurst(particles, newX + overlap, impactY, {
      colors: ["#fff8ec", landedColor],
      count: 8,
      speed: 95,
      size: 3,
      life: 0.38,
      gravity: 210,
      angle: -Math.PI / 2,
      spread: Math.PI * 0.9,
      shape: "square"
    });
    if (overhangLeft > 1) {
      canvasBurst(particles, moving.x + overhangLeft / 2, DROP_Y, {
        colors: [landedColor],
        count: 10,
        speed: 45,
        size: 4,
        life: 0.8,
        gravity: 520,
        shape: "square",
        angle: Math.PI / 2,
        spread: Math.PI * 0.8
      });
    }
    if (overhangRight > 1) {
      canvasBurst(particles, newX + overlap + overhangRight / 2, DROP_Y, {
        colors: [landedColor],
        count: 10,
        speed: 45,
        size: 4,
        life: 0.8,
        gravity: 520,
        shape: "square",
        angle: Math.PI / 2,
        spread: Math.PI * 0.8
      });
    }
    const point = stagePoint(newX + overlap / 2, DROP_Y);
    if (perfect) {
      flash(stage, "rgba(255, 201, 60, 0.28)", 220);
      floatText(stage, point.x, point.y, "PERFECT", { color: "#ffc93c", size: 22 });
      sfx("combo");
    } else {
      sfx("place");
    }
    if (score % 10 === 0) {
      confetti(stage, { count: 26, duration: 1500 });
      if (!perfect) sfx("good");
    }
    const nextDir = -moving.dir;
    const nextColor = COLORS[(blocks.length) % COLORS.length];
    moving = makeMoving(overlap, nextDir, nextColor);
  }

  function frame(now) {
    if (destroyed || state !== "running") return;
    const dt = Math.min(now - lastTime, 50) / 1000;
    lastTime = now;

    if (moving) {
      moving.x += moving.dir * moving.speed * dt;
      if (moving.x <= 0) {
        moving.x = 0;
        moving.dir = 1;
      } else if (moving.x + moving.w >= W) {
        moving.x = W - moving.w;
        moving.dir = -1;
      }
    }
    bestFlash = Math.max(0, bestFlash - dt * 2.2);
    updateParticles(particles, dt);
    draw(now);
    frameId = requestAnimationFrame(frame);
  }

  function drawBlock(x, y, w, color, glow) {
    if (y > H + ROW || y + ROW < -ROW) return;
    ctx.save();
    if (glow) {
      ctx.shadowColor = color;
      ctx.shadowBlur = 16;
    }
    roundRect(ctx, x, y, w, ROW - 3, 7);
    ctx.fillStyle = color;
    ctx.fill();
    ctx.shadowBlur = 0;
    ctx.lineWidth = 2;
    ctx.strokeStyle = "rgba(10, 18, 44, 0.65)";
    ctx.stroke();
    roundRect(ctx, x + 3, y + 3, Math.max(2, w - 6), 5, 2.5);
    ctx.fillStyle = "rgba(255, 255, 255, 0.3)";
    ctx.fill();
    ctx.restore();
  }

  function draw(now = 0) {
    const bg = ctx.createLinearGradient(0, 0, 0, H);
    bg.addColorStop(0, "#0a1533");
    bg.addColorStop(0.55, "#172f60");
    bg.addColorStop(1, "#234a83");
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, W, H);

    for (const star of STARS) {
      const twinkle = 0.75 + 0.25 * Math.sin(now / 800 + star.x);
      ctx.fillStyle = `rgba(220, 234, 255, ${(star.a * twinkle).toFixed(3)})`;
      ctx.beginPath();
      ctx.arc(star.x, star.y, star.r, 0, Math.PI * 2);
      ctx.fill();
    }

    // Moon and soft halo.
    ctx.save();
    ctx.shadowColor = "rgba(255, 224, 150, 0.6)";
    ctx.shadowBlur = 28;
    ctx.fillStyle = "#ffe9a8";
    ctx.beginPath();
    ctx.arc(W - 58, 76, 26, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    // A few clouds low in the sky.
    ctx.fillStyle = "rgba(255, 255, 255, 0.07)";
    for (const [cx, cy, rw] of [
      [70, 180, 78],
      [250, 300, 96],
      [120, 420, 110]
    ]) {
      ctx.beginPath();
      ctx.ellipse(cx, cy, rw, 15, 0, 0, Math.PI * 2);
      ctx.fill();
    }

    const topWorld = blocks.length;
    for (let row = 0; row < blocks.length; row += 1) {
      const block = blocks[row];
      const y = DROP_Y + (topWorld - row) * ROW;
      const newest = row === blocks.length - 1;
      drawBlock(block.x, y, block.w, block.color, newest && state !== "over");
    }

    if (moving && state !== "over") {
      drawBlock(moving.x, DROP_Y, moving.w, moving.color, true);
    } else if (moving && state === "over") {
      // Show the missed block slipping off the edge.
      drawBlock(moving.x, DROP_Y + 26, moving.w, "#ff5a47", false);
    }

    drawParticles(ctx, particles);

    if (state === "running" && score === 0) {
      ctx.save();
      ctx.fillStyle = "rgba(255, 248, 236, 0.72)";
      ctx.font = "700 15px 'Trebuchet MS', 'Segoe UI', sans-serif";
      ctx.textAlign = "center";
      ctx.fillText("Tap or press Space to drop", W / 2, H - 52);
      ctx.restore();
    }
    if (state === "running" && score > 0 && moving) {
      ctx.save();
      ctx.globalAlpha = 0.4 + 0.2 * Math.sin(now / 180);
      ctx.fillStyle = "#fff8ec";
      ctx.font = "700 13px 'Trebuchet MS', 'Segoe UI', sans-serif";
      ctx.textAlign = "center";
      ctx.fillText("Tap or press Space to drop", W / 2, H - 26);
      ctx.restore();
    }
  }

  function onCanvasDown(e) {
    if (state === "running") {
      e.preventDefault();
      drop();
    }
  }

  function onKeyDown(e) {
    if (e.altKey || e.ctrlKey || e.metaKey) return;
    const key = e.key.toLowerCase();
    if (key === "p") {
      if (e.repeat) return;
      if (state === "running") pause();
      else if (state === "paused") resume();
      return;
    }
    if (e.code === "Space") {
      if (e.repeat) return;
      if (state === "running") {
        e.preventDefault();
        drop();
      }
    }
  }

  actions.overlay = () => {
    if (state === "paused") resume();
    else if (state === "ready" || state === "over") start();
  };
  actions.pause = () => {
    if (state === "running") pause();
    else if (state === "paused") resume();
  };
  actions.restart = () => {
    start();
  };

  canvas.addEventListener("pointerdown", onCanvasDown);
  window.addEventListener("keydown", onKeyDown);

  // Initial view behind the "Start game" card.
  state = "ready";
  best = api.getBest();
  reset();
  updateStats();
  draw(performance.now());
  api.setPause(null);
  api.setRestart("Restart");
  api.showOverlay({
    eyebrow: "Timing arcade",
    title: "Sky Stack",
    text: "A block slides back and forth above your tower. Tap or press Space to drop it. Land it on the block below — any part that hangs over the edge falls away. How high can you build?",
    button: "Start game"
  });

  return function cleanup() {
    destroyed = true;
    cancelAnimationFrame(frameId);
    canvas.removeEventListener("pointerdown", onCanvasDown);
    window.removeEventListener("keydown", onKeyDown);
  };
}
