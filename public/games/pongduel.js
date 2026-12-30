// Pong Duel — local two-player Pong on one device.
// P1: W / S (or drag on the left half on touch). P2: ArrowUp / ArrowDown (or drag on the right half).
import { clamp, roundRect } from "./shared.js";
import {
  sfx,
  canvasBurst,
  updateParticles,
  drawParticles,
  clearParticles,
  flash,
  shake,
  confetti,
  prefersReducedMotion
} from "./fx.js";

const W = 480;
const H = 560;
const DPR = 2;
const WIN_SCORE = 7;
const PADDLE_W = 12;
const PADDLE_H = 78;
const PADDLE_MARGIN = 26;
const PADDLE_SPEED = 440;
const BALL_R = 8;
const COURT_TOP = 92;
const COURT_BOTTOM = H - 18;
const BASE_SPEED = 310;
const MAX_SPEED = 600;
const SPEED_UP = 1.055;
const SERVE_DELAY = 0.65;

const P1_COLOR = "#ff5a47";
const P2_COLOR = "#57c7f2";

const STARS = Array.from({ length: 34 }, (_, i) => {
  const v = Math.sin((i + 1) * 91.7) * 43758.5453;
  const a = v - Math.floor(v);
  const w = Math.sin((i + 1) * 53.3) * 15731.743;
  const b = w - Math.floor(w);
  return { x: 20 + a * (W - 40), y: 96 + b * (COURT_BOTTOM - 130), r: 0.7 + a * 1.3, alpha: 0.12 + b * 0.22 };
});

export default function mountPongDuel({ stage, api, actions }) {
  stage.dataset.game = "pongduel";
  stage.innerHTML = `
    <div class="pong-wrap">
      <canvas class="game-canvas pong-canvas" width="${W * DPR}" height="${H * DPR}"
        aria-label="Pong Duel. Player 1 uses W and S. Player 2 uses the up and down arrow keys. On touch screens, drag on your half of the court."></canvas>
    </div>
  `;
  const canvas = stage.querySelector("canvas");
  const ctx = canvas.getContext("2d");
  ctx.setTransform(DPR, 0, 0, DPR, 0, 0);

  const particles = [];
  let trail = [];
  let p1y = H / 2;
  let p2y = H / 2;
  const keys = { p1up: false, p1down: false, p2up: false, p2down: false };
  const pointers = new Map(); // pointerId -> 1 | 2
  const ball = { x: W / 2, y: H / 2, vx: 0, vy: 0, speed: BASE_SPEED };
  let scores = { 1: 0, 2: 0 };
  let rally = 0;
  let longestRally = 0;
  let serveTimer = 0;
  let serveDir = 1;
  let best = api.getBest();
  let state = "ready"; // ready | running | paused | over
  let frameId = 0;
  let lastTime = 0;
  let destroyed = false;
  let lastWallSound = 0;

  const minPaddleY = COURT_TOP + PADDLE_H / 2;
  const maxPaddleY = COURT_BOTTOM - PADDLE_H / 2;

  function updateStats() {
    api.setStats([
      { label: "P1", value: scores[1] },
      { label: "P2", value: scores[2] },
      { label: "Best", value: best === null ? "—" : `${best} ${best === 1 ? "hit" : "hits"}` }
    ]);
  }

  function resetBall(direction) {
    ball.x = W / 2;
    ball.y = H / 2;
    ball.vx = 0;
    ball.vy = 0;
    ball.speed = BASE_SPEED;
    serveDir = direction;
    serveTimer = SERVE_DELAY;
    rally = 0;
    trail = [];
  }

  function launchServe() {
    serveTimer = 0;
    const angle = (Math.random() - 0.5) * 0.5;
    ball.speed = BASE_SPEED;
    ball.vx = Math.cos(angle) * ball.speed * serveDir;
    ball.vy = Math.sin(angle) * ball.speed;
    sfx("step");
  }

  function start() {
    cancelAnimationFrame(frameId);
    clearParticles(particles);
    trail = [];
    scores = { 1: 0, 2: 0 };
    rally = 0;
    longestRally = 0;
    p1y = H / 2;
    p2y = H / 2;
    keys.p1up = keys.p1down = keys.p2up = keys.p2down = false;
    pointers.clear();
    best = api.getBest();
    state = "running";
    resetBall(Math.random() < 0.5 ? -1 : 1);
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
      text: "Both paddles are frozen right where you left them.",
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

  function scorePoint(scorer) {
    if (rally > longestRally) longestRally = rally;
    rally = 0;
    scores[scorer] += 1;
    trail = [];
    updateStats();
    sfx("score");
    flash(stage, scorer === 1 ? "rgba(255, 201, 60, 0.22)" : "rgba(87, 199, 242, 0.22)", 260);
    shake(stage, { intensity: 4, duration: 220 });
    canvasBurst(particles, scorer === 1 ? W - 6 : 6, ball.y, {
      count: 18,
      colors: scorer === 1 ? [P1_COLOR, "#ffc93c", "#fff8ec"] : [P2_COLOR, "#ffc93c", "#fff8ec"],
      speed: 200,
      size: 3.4,
      life: 0.6,
      gravity: 120,
      shape: "spark",
      angle: scorer === 1 ? Math.PI : 0,
      spread: Math.PI * 0.8
    });

    if (scores[scorer] >= WIN_SCORE) {
      endMatch(scorer);
      return;
    }
    // Serve toward the player who did not just score.
    resetBall(scorer === 1 ? 1 : -1);
  }

  function endMatch(winner) {
    cancelAnimationFrame(frameId);
    state = "over";
    if (rally > longestRally) longestRally = rally;
    const result =
      longestRally > 0 ? api.submitBest(longestRally) : { best, isNew: false };
    best = result.best;
    updateStats();
    draw(performance.now());
    api.setPause(null);
    if (!prefersReducedMotion()) confetti(stage, { count: 46, duration: 2200 });
    sfx("win");
    const bestText = best === null ? "—" : `${best} ${best === 1 ? "hit" : "hits"}`;
    api.showOverlay({
      eyebrow: result.isNew ? "New best rally!" : "Match over",
      title: `Player ${winner} wins!`,
      text: `Final score ${scores[1]} – ${scores[2]}. Longest rally: ${longestRally} ${longestRally === 1 ? "hit" : "hits"}. Best: ${bestText}.`,
      button: "Play again"
    });
  }

  function hitPaddle(side) {
    const px = side === 1 ? PADDLE_MARGIN : W - PADDLE_MARGIN - PADDLE_W;
    const py = (side === 1 ? p1y : p2y) - PADDLE_H / 2;
    if (
      ball.x + BALL_R < px ||
      ball.x - BALL_R > px + PADDLE_W ||
      ball.y + BALL_R < py ||
      ball.y - BALL_R > py + PADDLE_H
    ) {
      return false;
    }
    const movingToward = side === 1 ? ball.vx < 0 : ball.vx > 0;
    if (!movingToward) return false;

    ball.x = side === 1 ? px + PADDLE_W + BALL_R : px - BALL_R;
    const rel = clamp((ball.y - (side === 1 ? p1y : p2y)) / (PADDLE_H / 2), -1, 1);
    ball.speed = Math.min(MAX_SPEED, ball.speed * SPEED_UP);
    const angle = rel * 0.95;
    ball.vx = Math.cos(angle) * ball.speed * (side === 1 ? 1 : -1);
    ball.vy = Math.sin(angle) * ball.speed;
    rally += 1;
    if (rally > longestRally) longestRally = rally;

    canvasBurst(particles, side === 1 ? px + PADDLE_W : px, ball.y, {
      count: 9,
      colors: side === 1 ? [P1_COLOR, "#ffc93c", "#fff8ec"] : [P2_COLOR, "#ffc93c", "#fff8ec"],
      speed: 160,
      size: 3,
      life: 0.4,
      gravity: 60,
      shape: "spark"
    });
    sfx("pop");
    return true;
  }

  function stepBall(dt) {
    ball.x += ball.vx * dt;
    ball.y += ball.vy * dt;

    if (ball.y - BALL_R < COURT_TOP) {
      ball.y = COURT_TOP + BALL_R;
      ball.vy = Math.abs(ball.vy);
      bounceWall();
    } else if (ball.y + BALL_R > COURT_BOTTOM) {
      ball.y = COURT_BOTTOM - BALL_R;
      ball.vy = -Math.abs(ball.vy);
      bounceWall();
    }

    if (hitPaddle(1) || hitPaddle(2)) {
      // Reflected above; keep moving on the next sub-step.
    }

    if (ball.x + BALL_R < -4) {
      scorePoint(2);
      return false;
    }
    if (ball.x - BALL_R > W + 4) {
      scorePoint(1);
      return false;
    }
    return true;
  }

  function bounceWall() {
    const now = performance.now();
    if (now - lastWallSound > 90) {
      lastWallSound = now;
      sfx("tick");
    }
  }

  function update(dt) {
    const move = PADDLE_SPEED * dt;
    if (keys.p1up) p1y -= move;
    if (keys.p1down) p1y += move;
    if (keys.p2up) p2y -= move;
    if (keys.p2down) p2y += move;
    p1y = clamp(p1y, minPaddleY, maxPaddleY);
    p2y = clamp(p2y, minPaddleY, maxPaddleY);

    if (serveTimer > 0) {
      serveTimer -= dt;
      if (serveTimer <= 0) launchServe();
      updateParticles(particles, dt);
      return;
    }

    const distance = Math.hypot(ball.vx, ball.vy) * dt;
    const steps = Math.max(1, Math.ceil(distance / 5));
    for (let i = 0; i < steps; i += 1) {
      if (state !== "running") return;
      if (serveTimer > 0) break;
      if (!stepBall(dt / steps)) break;
    }

    if (serveTimer <= 0) {
      trail.push({ x: ball.x, y: ball.y });
      if (trail.length > 12) trail.shift();
    }
    updateParticles(particles, dt);
  }

  function frame(now) {
    if (destroyed || state !== "running") return;
    const dt = Math.min((now - lastTime) / 1000, 0.05);
    lastTime = now;
    update(dt);
    if (state === "running") {
      draw(now);
      frameId = requestAnimationFrame(frame);
    }
  }

  /* ---------- Drawing ---------- */

  function drawPaddle(x, centerY, color) {
    const y = centerY - PADDLE_H / 2;
    ctx.save();
    ctx.shadowColor = color;
    ctx.shadowBlur = 16;
    ctx.fillStyle = color;
    roundRect(ctx, x, y, PADDLE_W, PADDLE_H, 6);
    ctx.fill();
    ctx.shadowBlur = 0;
    ctx.fillStyle = "rgba(255, 255, 255, 0.3)";
    roundRect(ctx, x + 3, y + 5, PADDLE_W - 6, PADDLE_H - 10, 3);
    ctx.fill();
    ctx.restore();
  }

  function draw(now = 0) {
    const bg = ctx.createLinearGradient(0, 0, 0, H);
    bg.addColorStop(0, "#070b22");
    bg.addColorStop(0.5, "#0d1838");
    bg.addColorStop(1, "#12224a");
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, W, H);

    for (const star of STARS) {
      const tw = 0.7 + 0.3 * Math.sin(now / 900 + star.x);
      ctx.fillStyle = `rgba(214, 232, 255, ${(star.alpha * tw).toFixed(3)})`;
      ctx.beginPath();
      ctx.arc(star.x, star.y, star.r, 0, Math.PI * 2);
      ctx.fill();
    }

    // Court frame and centre line.
    ctx.save();
    ctx.strokeStyle = "rgba(87, 199, 242, 0.2)";
    ctx.lineWidth = 3;
    roundRect(ctx, 10, COURT_TOP - 10, W - 20, COURT_BOTTOM - COURT_TOP + 20, 18);
    ctx.stroke();
    ctx.strokeStyle = "rgba(255, 248, 236, 0.16)";
    ctx.lineWidth = 3;
    ctx.setLineDash([10, 14]);
    ctx.beginPath();
    ctx.moveTo(W / 2, COURT_TOP);
    ctx.lineTo(W / 2, COURT_BOTTOM);
    ctx.stroke();
    ctx.restore();

    // Scoreboard.
    ctx.save();
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.font = "900 46px 'Arial Black', 'Arial Bold', sans-serif";
    ctx.fillStyle = "rgba(255, 90, 71, 0.18)";
    ctx.fillText(String(scores[1]), W / 2 - 78, 56);
    ctx.fillStyle = P1_COLOR;
    ctx.fillText(String(scores[1]), W / 2 - 80, 54);
    ctx.fillStyle = "rgba(87, 199, 242, 0.18)";
    ctx.fillText(String(scores[2]), W / 2 + 82, 56);
    ctx.fillStyle = P2_COLOR;
    ctx.fillText(String(scores[2]), W / 2 + 80, 54);

    ctx.font = "800 11px 'Trebuchet MS', 'Segoe UI', sans-serif";
    ctx.fillStyle = "#ffb1a6";
    ctx.textAlign = "left";
    ctx.fillText("P1 · W / S", 28, 30);
    ctx.fillStyle = "#b9e7fb";
    ctx.textAlign = "right";
    ctx.fillText("P2 · ↑ / ↓", W - 28, 30);
    ctx.textAlign = "center";
    ctx.fillStyle = "rgba(255, 248, 236, 0.42)";
    ctx.fillText(`FIRST TO ${WIN_SCORE}`, W / 2, 30);
    ctx.restore();

    // Paddles.
    drawPaddle(PADDLE_MARGIN, p1y, P1_COLOR);
    drawPaddle(W - PADDLE_MARGIN - PADDLE_W, p2y, P2_COLOR);

    if (serveTimer > 0 && state !== "ready") {
      // Pulsing serve ring.
      const pulseR = 16 + Math.sin(now / 130) * 3.5;
      ctx.save();
      ctx.strokeStyle = serveDir > 0 ? "rgba(87, 199, 242, 0.75)" : "rgba(255, 90, 71, 0.75)";
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(W / 2, H / 2, pulseR, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    // Ball trail.
    for (let i = 0; i < trail.length; i += 1) {
      const t = (i + 1) / trail.length;
      ctx.fillStyle = `rgba(255, 248, 236, ${(0.03 + t * 0.14).toFixed(3)})`;
      ctx.beginPath();
      ctx.arc(trail[i].x, trail[i].y, BALL_R * (0.35 + t * 0.7), 0, Math.PI * 2);
      ctx.fill();
    }

    // Ball.
    const bp = 1 + Math.sin(now / 190) * 0.04;
    ctx.save();
    ctx.shadowColor = "rgba(255, 248, 236, 0.85)";
    ctx.shadowBlur = 18;
    ctx.fillStyle = "#fff8ec";
    ctx.beginPath();
    ctx.arc(ball.x, ball.y, BALL_R * bp, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    ctx.fillStyle = "rgba(255, 255, 255, 0.9)";
    ctx.beginPath();
    ctx.arc(ball.x - 2.4, ball.y - 2.4, 2.4, 0, Math.PI * 2);
    ctx.fill();

    drawParticles(ctx, particles);

    if (state === "running" && scores[1] === 0 && scores[2] === 0 && rally === 0 && serveTimer <= 0) {
      ctx.save();
      ctx.globalAlpha = 0.55 + 0.2 * Math.sin(now / 260);
      ctx.fillStyle = "#fff8ec";
      ctx.font = "700 13px 'Trebuchet MS', 'Segoe UI', sans-serif";
      ctx.textAlign = "center";
      ctx.fillText("First to 7 wins", W / 2, H - 34);
      ctx.restore();
    }
  }

  /* ---------- Input ---------- */

  function onKeyDown(e) {
    if (e.altKey || e.ctrlKey || e.metaKey) return;
    const key = e.key.toLowerCase();
    if (key === "w") keys.p1up = true;
    else if (key === "s") keys.p1down = true;
    else if (e.key === "ArrowUp") {
      keys.p2up = true;
      if (state === "running" || state === "paused") e.preventDefault();
    } else if (e.key === "ArrowDown") {
      keys.p2down = true;
      if (state === "running" || state === "paused") e.preventDefault();
    } else if (key === "p") {
      if (e.repeat) return;
      if (state === "running") pause();
      else if (state === "paused") resume();
    }
  }

  function onKeyUp(e) {
    const key = e.key.toLowerCase();
    if (key === "w") keys.p1up = false;
    else if (key === "s") keys.p1down = false;
    else if (e.key === "ArrowUp") keys.p2up = false;
    else if (e.key === "ArrowDown") keys.p2down = false;
  }

  function clearInputs() {
    keys.p1up = keys.p1down = keys.p2up = keys.p2down = false;
    pointers.clear();
  }

  function pointerY(e) {
    const rect = canvas.getBoundingClientRect();
    if (!rect.height) return H / 2;
    return ((e.clientY - rect.top) / rect.height) * H;
  }

  function movePaddle(side, y) {
    const clamped = clamp(y, minPaddleY, maxPaddleY);
    if (side === 1) p1y = clamped;
    else p2y = clamped;
  }

  function onPointerDown(e) {
    if (state !== "running") return;
    const rect = canvas.getBoundingClientRect();
    if (!rect.width) return;
    const side = e.clientX - rect.left < rect.width / 2 ? 1 : 2;
    pointers.set(e.pointerId, side);
    movePaddle(side, pointerY(e));
    e.preventDefault();
  }

  function onPointerMove(e) {
    const side = pointers.get(e.pointerId);
    if (!side) return;
    movePaddle(side, pointerY(e));
    e.preventDefault();
  }

  function onPointerUp(e) {
    pointers.delete(e.pointerId);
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

  canvas.addEventListener("pointerdown", onPointerDown);
  window.addEventListener("pointermove", onPointerMove, { passive: false });
  window.addEventListener("pointerup", onPointerUp);
  window.addEventListener("pointercancel", onPointerUp);
  window.addEventListener("keydown", onKeyDown);
  window.addEventListener("keyup", onKeyUp);
  window.addEventListener("blur", clearInputs);

  // Initial view behind the "Start game" card.
  state = "ready";
  best = api.getBest();
  updateStats();
  draw(performance.now());
  api.setPause(null);
  api.setRestart("Restart");
  api.showOverlay({
    eyebrow: "Two players · one device",
    title: "Pong Duel",
    text: "P1: W / S · P2: ↑ / ↓. On touch screens, drag on your half of the court. First to 7 points wins — longest rally is your best.",
    button: "Start game"
  });

  return function cleanup() {
    destroyed = true;
    cancelAnimationFrame(frameId);
    clearInputs();
    clearParticles(particles);
    canvas.removeEventListener("pointerdown", onPointerDown);
    window.removeEventListener("pointermove", onPointerMove);
    window.removeEventListener("pointerup", onPointerUp);
    window.removeEventListener("pointercancel", onPointerUp);
    window.removeEventListener("keydown", onKeyDown);
    window.removeEventListener("keyup", onKeyUp);
    window.removeEventListener("blur", clearInputs);
  };
}
