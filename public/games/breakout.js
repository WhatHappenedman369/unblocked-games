// Brick Breaker — arcade brick smasher with mouse, touch, and keyboard controls.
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

const W = 480;
const H = 560;
const DPR = 2;
const PADDLE_W = 86;
const PADDLE_H = 13;
const PADDLE_Y = H - 42;
const BALL_R = 7;
const COLS = 8;
const ROWS = 5;
const BRICK_LEFT = 20;
const BRICK_TOP = 64;
const BRICK_GAP_X = 6;
const BRICK_GAP_Y = 7;
const BRICK_W = (W - BRICK_LEFT * 2 - BRICK_GAP_X * (COLS - 1)) / COLS;
const BRICK_H = 22;
const ROW_COLORS = ["#ff5a47", "#ff8a4c", "#ffc93c", "#3ddc97", "#57c7f2"];

const STARS = [
  [38, 28, 1.4], [92, 52, 1], [150, 26, 1.2], [222, 44, 1], [286, 24, 1.5],
  [350, 50, 1.1], [420, 30, 1.3], [454, 62, 1], [30, 90, 1], [448, 118, 1.2],
  [52, 152, 1.1], [430, 178, 1], [28, 226, 1.2], [456, 252, 1], [44, 304, 1.1],
  [440, 336, 1.2], [30, 382, 1], [458, 414, 1.1], [48, 448, 1.2], [436, 478, 1]
];

export default function mountBreakout({ stage, api, actions }) {
  stage.dataset.game = "breakout";
  stage.innerHTML = `
    <div class="breakout-wrap">
      <canvas class="game-canvas" width="${W * DPR}" height="${H * DPR}"
        aria-label="Brick breaker game. Move the paddle with your mouse, finger, or left and right arrow keys. Press Space or tap to launch the ball."></canvas>
    </div>
  `;

  const canvas = stage.querySelector("canvas");
  const ctx = canvas.getContext("2d");
  ctx.setTransform(DPR, 0, 0, DPR, 0, 0);

  const particles = [];
  let paddleGlow = 0;
  let lastScoreSfx = 0;
  let lastWallSfx = 0;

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

  let bricks = [];
  let bricksLeft = 0;
  let score = 0;
  let best = api.getBest();
  let lives = 3;
  let level = 1;
  let state = "ready"; // ready | running | paused | over
  let frameId = 0;
  let lastTime = 0;
  let flashUntil = 0;
  let destroyed = false;

  const paddle = { x: W / 2 };
  const ball = { x: W / 2, y: PADDLE_Y - BALL_R - 1, vx: 0, vy: 0, attached: true };
  const keys = { left: false, right: false };
  let trail = [];

  function baseSpeed() {
    return Math.min(10, 5.2 + (level - 1) * 0.45);
  }

  function buildBricks() {
    bricks = [];
    bricksLeft = 0;
    for (let row = 0; row < ROWS; row += 1) {
      for (let col = 0; col < COLS; col += 1) {
        bricks.push({
          x: BRICK_LEFT + col * (BRICK_W + BRICK_GAP_X),
          y: BRICK_TOP + row * (BRICK_H + BRICK_GAP_Y),
          w: BRICK_W,
          h: BRICK_H,
          row,
          alive: true,
          points: (ROWS - row) * 10
        });
        bricksLeft += 1;
      }
    }
  }

  function resetBall() {
    ball.attached = true;
    ball.x = paddle.x;
    ball.y = PADDLE_Y - BALL_R - 1;
    ball.vx = 0;
    ball.vy = 0;
    trail = [];
  }

  function clampPaddle(x) {
    paddle.x = clamp(x, PADDLE_W / 2 + 5, W - PADDLE_W / 2 - 5);
  }

  function updateStats() {
    api.setStats([
      { label: "Score", value: score },
      { label: "Best", value: best ?? "—" },
      { label: "Lives", value: lives },
      { label: "Level", value: level }
    ]);
  }

  function launchBall() {
    if (state !== "running" || !ball.attached) return;
    ball.attached = false;
    const speed = baseSpeed();
    const angle = (Math.random() - 0.5) * 0.7; // small random tilt at launch
    ball.vx = speed * Math.sin(angle);
    ball.vy = -speed * Math.cos(angle);
  }

  function start() {
    cancelAnimationFrame(frameId);
    state = "running";
    score = 0;
    lives = 3;
    level = 1;
    flashUntil = 0;
    best = api.getBest();
    keys.left = false;
    keys.right = false;
    paddleGlow = 0;
    clearParticles(particles);
    sfx("whoosh");
    paddle.x = W / 2;
    buildBricks();
    resetBall();
    updateStats();
    api.hideOverlay();
    api.setPause("Pause");
    lastTime = performance.now();
    frameId = requestAnimationFrame(frame);
  }

  function endGame() {
    cancelAnimationFrame(frameId);
    state = "over";
    const result = api.submitBest(score);
    best = result.best;
    updateStats();
    draw(performance.now());
    api.setPause(null);
    sfx(result.isNew && score > 0 ? "win" : "lose");
    const levelsCleared = level - 1;
    const clearedText =
      levelsCleared > 0
        ? `You cleared ${levelsCleared} ${levelsCleared === 1 ? "level" : "levels"} and reached level ${level}.`
        : `You scored on level ${level}.`;
    api.showOverlay({
      eyebrow: result.isNew && score > 0 ? "New best!" : "Good rally!",
      title: score > 0 ? `${score} points` : "So close!",
      text:
        score > 0
          ? `${clearedText} Best: ${best} points.`
          : "Keep the ball above your paddle and aim for the gaps. You have got this.",
      button: "Play again"
    });
  }

  function loseLife() {
    lives -= 1;
    flash(stage, "rgba(255, 90, 71, 0.34)", 280);
    shake(stage, { intensity: 7, duration: 260 });
    sfx("bad");
    canvasBurst(particles, ball.x, H - 10, {
      colors: ["#ff5a47", "#ffc93c", "#fff8ec"],
      count: 16,
      speed: 160,
      size: 4,
      life: 0.55,
      gravity: 220,
      angle: -Math.PI / 2,
      spread: Math.PI * 1.1
    });
    updateStats();
    if (lives <= 0) {
      endGame();
      return;
    }
    paddle.x = W / 2;
    resetBall();
  }

  function nextLevel() {
    level += 1;
    buildBricks();
    paddle.x = W / 2;
    resetBall();
    updateStats();
    flashUntil = performance.now() + 1300;
    flash(stage, "rgba(255, 201, 60, 0.3)", 280);
    confetti(stage, { count: 28, duration: 1600 });
    sfx("good");
  }

  function advance(step) {
    const prevX = ball.x;
    const prevY = ball.y;
    ball.x += ball.vx * step;
    ball.y += ball.vy * step;

    // Walls.
    let wallHit = false;
    if (ball.x - BALL_R < 0) {
      ball.x = BALL_R;
      ball.vx = Math.abs(ball.vx);
      wallHit = true;
    } else if (ball.x + BALL_R > W) {
      ball.x = W - BALL_R;
      ball.vx = -Math.abs(ball.vx);
      wallHit = true;
    }
    if (ball.y - BALL_R < 0) {
      ball.y = BALL_R;
      ball.vy = Math.abs(ball.vy);
      wallHit = true;
    }
    if (wallHit) {
      const nowMs = performance.now();
      if (nowMs - lastWallSfx > 85) {
        lastWallSfx = nowMs;
        sfx("tap");
      }
    }

    // Paddle.
    if (
      ball.vy > 0 &&
      ball.y + BALL_R >= PADDLE_Y &&
      ball.y - BALL_R <= PADDLE_Y + PADDLE_H &&
      ball.x >= paddle.x - PADDLE_W / 2 - BALL_R &&
      ball.x <= paddle.x + PADDLE_W / 2 + BALL_R
    ) {
      ball.y = PADDLE_Y - BALL_R;
      const relative = clamp((ball.x - paddle.x) / (PADDLE_W / 2), -1, 1);
      const speed = Math.hypot(ball.vx, ball.vy) || baseSpeed();
      const angle = relative * Math.PI * 0.34;
      ball.vx = speed * Math.sin(angle);
      ball.vy = -speed * Math.cos(angle);
      paddleGlow = 1;
      canvasBurst(particles, ball.x, PADDLE_Y, {
        colors: ["#a8e8ff", "#57c7f2", "#fff8ec"],
        count: 7,
        speed: 110,
        size: 3,
        life: 0.3,
        gravity: 60,
        angle: -Math.PI / 2,
        spread: Math.PI * 0.9
      });
      sfx("pop");
    }

    // Bricks: one collision per micro-step keeps the bounce predictable.
    for (const brick of bricks) {
      if (!brick.alive) continue;
      const nearestX = clamp(ball.x, brick.x, brick.x + brick.w);
      const nearestY = clamp(ball.y, brick.y, brick.y + brick.h);
      const dx = ball.x - nearestX;
      const dy = ball.y - nearestY;
      if (dx * dx + dy * dy > BALL_R * BALL_R) continue;

      brick.alive = false;
      bricksLeft -= 1;
      score += brick.points;
      best = api.submitBest(score).best;
      updateStats();
      const brickColor = ROW_COLORS[brick.row % ROW_COLORS.length];
      const bcx = brick.x + brick.w / 2;
      const bcy = brick.y + brick.h / 2;
      canvasBurst(particles, bcx, bcy, {
        colors: [brickColor, "#fff8ec"],
        count: 14,
        speed: 180,
        size: 4,
        life: 0.5,
        gravity: 280,
        shape: "square"
      });
      const bp = stagePoint(bcx, bcy);
      floatText(stage, bp.x, bp.y, `+${brick.points}`, { color: brickColor, size: 18 });
      const hitMs = performance.now();
      if (hitMs - lastScoreSfx > 45) {
        lastScoreSfx = hitMs;
        sfx("score");
      }

      const fromLeft = prevX + BALL_R <= brick.x + 0.5;
      const fromRight = prevX - BALL_R >= brick.x + brick.w - 0.5;
      const fromTop = prevY + BALL_R <= brick.y + 0.5;
      const fromBottom = prevY - BALL_R >= brick.y + brick.h - 0.5;

      let hitSide = false;
      if (fromLeft || fromRight) {
        hitSide = true;
      } else if (fromTop || fromBottom) {
        hitSide = false;
      } else {
        const nx = Math.abs(ball.x - (brick.x + brick.w / 2)) / (brick.w / 2);
        const ny = Math.abs(ball.y - (brick.y + brick.h / 2)) / (brick.h / 2);
        hitSide = nx > ny;
      }

      if (hitSide) {
        const wasMovingRight = ball.vx > 0;
        ball.vx = -ball.vx;
        ball.x = wasMovingRight ? brick.x - BALL_R - 0.1 : brick.x + brick.w + BALL_R + 0.1;
      } else {
        const wasMovingDown = ball.vy > 0;
        ball.vy = -ball.vy;
        ball.y = wasMovingDown ? brick.y - BALL_R - 0.1 : brick.y + brick.h + BALL_R + 0.1;
      }

      if (bricksLeft === 0) {
        nextLevel();
        return false;
      }
      break;
    }

    if (ball.y - BALL_R > H) {
      loseLife();
      return false;
    }
    return true;
  }

  function update(dt) {
    paddleGlow = Math.max(0, paddleGlow - dt * 0.08);
    const move = 8.5 * dt;
    if (keys.left) clampPaddle(paddle.x - move);
    if (keys.right) clampPaddle(paddle.x + move);

    if (ball.attached) {
      ball.x = paddle.x;
      ball.y = PADDLE_Y - BALL_R - 1;
      return;
    }

    const speed = Math.hypot(ball.vx, ball.vy);
    const distance = speed * dt;
    const steps = Math.max(1, Math.ceil(distance / 5));
    for (let i = 0; i < steps; i += 1) {
      if (state !== "running" || ball.attached) return;
      if (!advance(dt / steps)) return;
    }

    trail.push({ x: ball.x, y: ball.y });
    if (trail.length > 7) trail.shift();
  }

  function frame(now) {
    if (destroyed || state !== "running") return;
    const elapsed = Math.min(now - lastTime, 50);
    const dt = Math.min(elapsed / 16.6667, 2.2);
    lastTime = now;
    updateParticles(particles, elapsed / 1000);
    update(dt);
    if (state === "running") {
      draw(now);
      frameId = requestAnimationFrame(frame);
    }
  }

  function pause() {
    if (state !== "running") return;
    state = "paused";
    cancelAnimationFrame(frameId);
    keys.left = false;
    keys.right = false;
    api.setPause("Resume");
    api.showOverlay({
      eyebrow: "Take five",
      title: "Paused",
      text: "The ball is not going anywhere. Pick up right where you left off.",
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

  function overlayAction() {
    if (state === "paused") resume();
    else if (state === "ready" || state === "over") start();
  }

  actions.overlay = overlayAction;
  actions.pause = () => {
    if (state === "running") pause();
    else if (state === "paused") resume();
  };
  actions.restart = () => start();

  /* ---------- Drawing ---------- */
  function draw(now = 0) {
    // Background.
    ctx.fillStyle = "#0f1c35";
    ctx.fillRect(0, 0, W, H);
    const glow = ctx.createRadialGradient(W / 2, 40, 10, W / 2, 40, 360);
    glow.addColorStop(0, "rgba(87, 199, 242, 0.13)");
    glow.addColorStop(1, "rgba(87, 199, 242, 0)");
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, W, 380);

    for (const [sx, sy, sr] of STARS) {
      ctx.fillStyle = "rgba(255, 248, 236, 0.24)";
      ctx.beginPath();
      ctx.arc(sx, sy, sr, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.strokeStyle = "rgba(87, 199, 242, 0.24)";
    ctx.lineWidth = 4;
    ctx.strokeRect(2, 2, W - 4, H - 4);

    // Bricks.
    for (const brick of bricks) {
      if (!brick.alive) continue;
      ctx.fillStyle = "rgba(0, 0, 0, 0.26)";
      roundRect(ctx, brick.x + 1.5, brick.y + 2.5, brick.w, brick.h, 5);
      ctx.fill();
      ctx.fillStyle = ROW_COLORS[brick.row % ROW_COLORS.length];
      roundRect(ctx, brick.x, brick.y, brick.w, brick.h, 5);
      ctx.fill();
      ctx.fillStyle = "rgba(255, 255, 255, 0.26)";
      roundRect(ctx, brick.x + 3, brick.y + 3, brick.w - 6, 4, 2);
      ctx.fill();
      ctx.fillStyle = "rgba(20, 33, 61, 0.18)";
      roundRect(ctx, brick.x + 3, brick.y + brick.h - 5, brick.w - 6, 2.5, 1.2);
      ctx.fill();
    }

    // Paddle.
    const px = paddle.x - PADDLE_W / 2;
    ctx.save();
    ctx.shadowColor = "rgba(87, 199, 242, 0.55)";
    ctx.shadowBlur = 14 + paddleGlow * 20;
    const paddleGrad = ctx.createLinearGradient(0, PADDLE_Y, 0, PADDLE_Y + PADDLE_H);
    paddleGrad.addColorStop(0, "#a8e8ff");
    paddleGrad.addColorStop(1, "#3aa9dc");
    ctx.fillStyle = paddleGrad;
    roundRect(ctx, px, PADDLE_Y, PADDLE_W, PADDLE_H, 7);
    ctx.fill();
    ctx.restore();
    ctx.fillStyle = "rgba(15, 28, 53, 0.32)";
    for (let i = 0; i < 3; i += 1) {
      ctx.beginPath();
      ctx.arc(paddle.x - 12 + i * 12, PADDLE_Y + PADDLE_H / 2, 1.7, 0, Math.PI * 2);
      ctx.fill();
    }

    // Ball trail.
    for (let i = 0; i < trail.length; i += 1) {
      const t = (i + 1) / trail.length;
      ctx.fillStyle = `rgba(255, 248, 236, ${0.035 + t * 0.09})`;
      ctx.beginPath();
      ctx.arc(trail[i].x, trail[i].y, 2 + t * 3.5, 0, Math.PI * 2);
      ctx.fill();
    }

    // Ball.
    const ballY = ball.attached ? PADDLE_Y - BALL_R - 1 : ball.y;
    ctx.save();
    ctx.shadowColor = "rgba(255, 248, 236, 0.8)";
    ctx.shadowBlur = 16;
    ctx.fillStyle = "#fff8ec";
    ctx.beginPath();
    ctx.arc(ball.x, ballY, BALL_R, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    ctx.fillStyle = "rgba(255, 255, 255, 0.85)";
    ctx.beginPath();
    ctx.arc(ball.x - 2.2, ballY - 2.2, 2.2, 0, Math.PI * 2);
    ctx.fill();

    // Launch hint and aim line.
    if (state === "running" && ball.attached) {
      ctx.save();
      ctx.strokeStyle = "rgba(255, 248, 236, 0.32)";
      ctx.lineWidth = 3;
      ctx.setLineDash([5, 8]);
      ctx.beginPath();
      ctx.moveTo(ball.x, ballY - 16);
      ctx.lineTo(ball.x, ballY - 64);
      ctx.stroke();
      ctx.restore();

      ctx.fillStyle = "rgba(255, 248, 236, 0.86)";
      ctx.font = "700 14px 'Trebuchet MS', 'Segoe UI', sans-serif";
      ctx.textAlign = "center";
      ctx.fillText("Tap or press Space to launch", W / 2, H - 82);
    }

    drawParticles(ctx, particles);

    // Level-up flash.
    if (now < flashUntil) {
      const alpha = clamp((flashUntil - now) / 450, 0, 1);
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.fillStyle = "rgba(207, 29, 14, 0.45)";
      roundRect(ctx, W / 2 - 112, H / 2 - 44, 224, 82, 20);
      ctx.fill();
      ctx.fillStyle = "#fff8ec";
      ctx.textAlign = "center";
      ctx.font = "900 31px 'Arial Black', 'Arial Bold', sans-serif";
      ctx.fillText(`LEVEL ${level}`, W / 2, H / 2 - 3);
      ctx.font = "700 13px 'Trebuchet MS', 'Segoe UI', sans-serif";
      ctx.fillStyle = "#ffc93c";
      ctx.fillText("A little faster this time", W / 2, H / 2 + 20);
      ctx.restore();
    }
  }

  /* ---------- Input ---------- */
  function setPaddleFromPointer(e) {
    const rect = canvas.getBoundingClientRect();
    if (!rect.width) return;
    const x = ((e.clientX - rect.left) / rect.width) * W;
    clampPaddle(x);
    if (ball.attached) {
      ball.x = paddle.x;
      ball.y = PADDLE_Y - BALL_R - 1;
    }
  }

  function onPointerMove(e) {
    if (state !== "running") return;
    setPaddleFromPointer(e);
  }
  function onPointerDown(e) {
    if (state !== "running") return;
    setPaddleFromPointer(e);
    if (ball.attached) launchBall();
  }

  function onKeyDown(e) {
    if (e.altKey || e.ctrlKey || e.metaKey) return;
    const key = e.key.toLowerCase();
    if (key === "arrowleft" || key === "a") {
      if (state === "running" || state === "paused") e.preventDefault();
      keys.left = true;
      return;
    }
    if (key === "arrowright" || key === "d") {
      if (state === "running" || state === "paused") e.preventDefault();
      keys.right = true;
      return;
    }
    if (e.code === "Space" || key === " ") {
      if (state === "ready" || state === "over" || state === "paused" || state === "running") {
        e.preventDefault();
      }
      if (state === "ready" || state === "over") start();
      else if (state === "paused") resume();
      else if (state === "running" && ball.attached) launchBall();
      return;
    }
    if (key === "p") {
      if (state === "running") pause();
      else if (state === "paused") resume();
      else if (state === "ready" || state === "over") start();
    }
  }

  function onKeyUp(e) {
    const key = e.key.toLowerCase();
    if (key === "arrowleft" || key === "a") keys.left = false;
    if (key === "arrowright" || key === "d") keys.right = false;
  }

  function clearKeys() {
    keys.left = false;
    keys.right = false;
  }

  window.addEventListener("keydown", onKeyDown);
  window.addEventListener("keyup", onKeyUp);
  window.addEventListener("blur", clearKeys);
  canvas.addEventListener("pointermove", onPointerMove);
  canvas.addEventListener("pointerdown", onPointerDown);

  // Initial view behind the "Start game" card.
  best = api.getBest();
  buildBricks();
  resetBall();
  updateStats();
  draw(performance.now());
  api.setPause(null);
  api.setRestart("Restart");
  api.showOverlay({
    eyebrow: "Arcade classic",
    title: "Brick Breaker",
    text: "Move the paddle with your mouse, finger, or the left and right arrow keys. Tap or press Space to launch, and keep the ball above the paddle.",
    button: "Start game"
  });

  return function cleanup() {
    destroyed = true;
    cancelAnimationFrame(frameId);
    window.removeEventListener("keydown", onKeyDown);
    window.removeEventListener("keyup", onKeyUp);
    window.removeEventListener("blur", clearKeys);
    canvas.removeEventListener("pointermove", onPointerMove);
    canvas.removeEventListener("pointerdown", onPointerDown);
  };
}
