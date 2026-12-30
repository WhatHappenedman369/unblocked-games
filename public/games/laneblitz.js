// Lane Blitz — three-lane neon endless runner with coins, ramping speed, and three lives.
import {
  sfx,
  canvasBurst,
  updateParticles,
  drawParticles,
  floatText,
  flash,
  shake,
  confetti
} from "./fx.js";
import { clamp, roundRect } from "./shared.js";

const W = 480;
const H = 560;
const DPR = 2;
const HORIZON = 132;
const PLAYER_Y = H - 86;
const ROAD_HALF = W / 2 - 46;
const LANES = [-0.62, 0, 0.62];
const SPAWN_D = 14;
const CAR_COLORS = ["#ff5a47", "#57c7f2", "#b39cff", "#3ddc97", "#ff8a4c"];

function seeded(i, salt) {
  const value = Math.sin(i * 91.7 + salt * 237.1) * 43758.5453;
  return value - Math.floor(value);
}

const STARS = Array.from({ length: 40 }, (_, i) => ({
  x: seeded(i + 1, 1) * W,
  y: seeded(i + 1, 2) * (HORIZON - 14),
  r: 0.6 + seeded(i + 1, 3) * 1.3,
  alpha: 0.25 + seeded(i + 1, 4) * 0.55,
  tw: seeded(i + 1, 5) * 6.28
}));

const BUILDINGS = Array.from({ length: 15 }, (_, i) => {
  const w = 22 + seeded(i + 3, 1) * 22;
  return {
    x: i * 34 - 8 + seeded(i + 3, 6) * 8,
    w,
    h: 26 + seeded(i + 3, 2) * 58,
    lit: seeded(i + 3, 3),
    seed: i
  };
});

function scaleFor(d) {
  return 1 / (1 + Math.max(d, -0.85) * 0.58);
}
function yFor(d) {
  return HORIZON + (PLAYER_Y - HORIZON) * scaleFor(d);
}
function laneX(laneIndex, scale) {
  return W / 2 + LANES[laneIndex] * ROAD_HALF * scale;
}

export default function mountLaneBlitz({ stage, api, actions }) {
  stage.dataset.game = "laneblitz";
  stage.innerHTML = `
    <div class="lane-wrap">
      <canvas class="game-canvas" width="${W * DPR}" height="${H * DPR}"
        aria-label="Lane Blitz game. Switch lanes with the arrow keys, A and D, a swipe, or by tapping the left and right sides."></canvas>
    </div>
  `;
  const canvas = stage.querySelector("canvas");
  const ctx = canvas.getContext("2d");
  ctx.setTransform(DPR, 0, 0, DPR, 0, 0);

  let state = "ready"; // ready | running | paused | over
  let frameId = 0;
  let lastTime = 0;
  let destroyed = false;

  let score = 0;
  let best = api.getBest();
  let lives = 3;
  let speed = 11;
  let distance = 0;
  let coinScore = 0;
  let coinStreak = 0;
  let coinStreakTimer = 0;
  let elapsed = 0;
  let roadOffset = 0;
  let spawnGap = 1.4;
  let exhaustTimer = 0;
  let statTimer = 0;
  let shownScore = -1;
  let lane = 1;

  const player = { x: W / 2, tilt: 0, invuln: 0 };
  let obstacles = [];
  let coins = [];
  let particles = [];
  let pointerStart = null;

  function updateStats() {
    api.setStats([
      { label: "Score", value: score },
      { label: "Lives", value: lives },
      { label: "Best", value: best ?? "—" }
    ]);
  }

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

  function reset() {
    score = 0;
    best = api.getBest();
    lives = 3;
    speed = 11;
    distance = 0;
    coinScore = 0;
    coinStreak = 0;
    coinStreakTimer = 0;
    elapsed = 0;
    roadOffset = 0;
    spawnGap = 6.5;
    exhaustTimer = 0;
    statTimer = 0;
    shownScore = -1;
    lane = 1;
    player.x = W / 2;
    player.tilt = 0;
    player.invuln = 0;
    obstacles = [];
    coins = [];
    particles = [];
    pointerStart = null;
    updateStats();
  }

  function moveLane(dir) {
    const next = clamp(lane + dir, 0, 2);
    if (next === lane) return;
    lane = next;
    sfx("step");
    canvasBurst(particles, player.x, PLAYER_Y + 34, {
      count: 5,
      colors: ["#57c7f2", "#fff8ec"],
      speed: 85,
      size: 2.6,
      life: 0.28,
      gravity: 30,
      spread: 1.6,
      angle: Math.PI / 2
    });
  }

  function spawnWave() {
    const difficulty = clamp((speed - 11) / 16, 0, 1);
    const order = [0, 1, 2];
    for (let i = order.length - 1; i > 0; i -= 1) {
      const j = Math.floor(Math.random() * (i + 1));
      [order[i], order[j]] = [order[j], order[i]];
    }
    const blocked = [order[0]];
    if (elapsed > 5 && Math.random() < 0.14 + difficulty * 0.3) blocked.push(order[1]);

    for (const ln of blocked) {
      const isCar = Math.random() < 0.56;
      obstacles.push({
        lane: ln,
        d: SPAWN_D + Math.random() * 1.4,
        kind: isCar ? "car" : "barrier",
        color: CAR_COLORS[Math.floor(Math.random() * CAR_COLORS.length)],
        done: false,
        gone: false
      });
    }

    const free = order.filter((ln) => !blocked.includes(ln));
    if (free.length && Math.random() < 0.64) {
      const ln = free[Math.floor(Math.random() * free.length)];
      const base = 9.4 + Math.random() * 1.4;
      for (let k = 0; k < 3; k += 1) {
        coins.push({
          lane: ln,
          d: base + k * 1.7,
          seed: Math.random() * 6.28,
          taken: false,
          gone: false
        });
      }
    }
  }

  function collectCoin(coin) {
    coin.taken = true;
    coinStreak += 1;
    coinStreakTimer = 2.4;
    const bonus = 10 + (coinStreak >= 3 ? Math.min(10, (coinStreak - 2) * 2) : 0);
    coinScore += bonus;
    const p = stagePoint(laneX(coin.lane, 1), PLAYER_Y - 30);
    floatText(stage, p.x, p.y, `+${bonus}`, { color: "#ffc93c", size: 20 });
    canvasBurst(particles, laneX(coin.lane, 1), PLAYER_Y - 12, {
      count: 10,
      colors: ["#ffc93c", "#fff3c4"],
      speed: 150,
      size: 3.4,
      life: 0.45,
      gravity: 120
    });
    sfx("score");
    if (coinStreak === 3 || coinStreak === 6 || coinStreak === 9) sfx("combo");
  }

  function hitPlayer() {
    if (player.invuln > 0 || state !== "running") return;
    lives -= 1;
    player.invuln = 1.4;
    coinStreak = 0;
    coinStreakTimer = 0;
    canvasBurst(particles, player.x, PLAYER_Y - 6, {
      count: 28,
      colors: ["#ff5a47", "#ffc93c", "#fff8ec", "#57c7f2"],
      speed: 280,
      size: 5,
      life: 0.65,
      gravity: 180,
      shape: "square"
    });
    canvasBurst(particles, player.x, PLAYER_Y - 6, {
      count: 10,
      colors: ["#ffc93c", "#fff8ec"],
      speed: 220,
      size: 5,
      life: 0.5,
      gravity: 80,
      shape: "spark"
    });
    flash(stage, "rgba(255, 90, 71, 0.36)", 320);
    shake(stage, { intensity: 11, duration: 400 });
    sfx("hit");
    updateStats();
    if (lives <= 0) endGame();
  }

  function endGame() {
    cancelAnimationFrame(frameId);
    state = "over";
    const result = score > 0 ? api.submitBest(score) : { best, isNew: false };
    best = result.best;
    updateStats();
    draw(performance.now());
    api.setPause(null);
    if (result.isNew && score > 0) {
      sfx("win");
      confetti(stage, { count: 44, duration: 2200 });
    } else {
      sfx("lose");
    }
    api.showOverlay({
      eyebrow: result.isNew && score > 0 ? "New best!" : "Nice drive!",
      title: score > 0 ? `${score.toLocaleString("en-US")} pts` : "So close!",
      text:
        score > 0
          ? `You scored ${score.toLocaleString("en-US")} points in ${Math.round(elapsed)} seconds. Best: ${best.toLocaleString("en-US")} pts. Collect coins in a row for bonus points.`
          : "Swipe, tap the sides, or use the arrow keys to change lanes. One clear lane is all you need.",
      button: "Play again"
    });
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

  function pause() {
    if (state !== "running") return;
    state = "paused";
    cancelAnimationFrame(frameId);
    api.setPause("Resume");
    api.showOverlay({
      eyebrow: "Take five",
      title: "Paused",
      text: "The road is frozen right where you left it. Ready when you are.",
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

  function update(dt) {
    elapsed += dt;
    speed = Math.min(24, 11 + elapsed * 0.2);
    distance += speed * dt * 2.1;
    roadOffset += speed * dt;
    if (player.invuln > 0) player.invuln = Math.max(0, player.invuln - dt);
    if (coinStreakTimer > 0) {
      coinStreakTimer -= dt;
      if (coinStreakTimer <= 0) coinStreak = 0;
    }

    // Glide the car toward the chosen lane.
    const target = laneX(lane, 1);
    const diff = target - player.x;
    player.x += diff * Math.min(1, dt * 13);
    player.tilt += (clamp(diff * 0.006, -0.2, 0.2) - player.tilt) * Math.min(1, dt * 12);

    // Exhaust puffs.
    exhaustTimer -= dt;
    if (exhaustTimer <= 0) {
      exhaustTimer = 0.05;
      canvasBurst(particles, player.x + (Math.random() - 0.5) * 18, PLAYER_Y + 34, {
        count: 1,
        colors: ["#57c7f2", "#ffc93c", "#fff8ec"],
        speed: 70,
        size: 3,
        life: 0.3,
        gravity: 0,
        spread: 0.5,
        angle: Math.PI / 2
      });
    }

    // Spawn traffic and coin trails.
    spawnGap -= speed * dt;
    if (spawnGap <= 0) {
      spawnWave();
      const difficulty = clamp((speed - 11) / 13, 0, 1);
      spawnGap = Math.max(7.6, 10.5 - difficulty * 2.6) * (0.92 + Math.random() * 0.2);
    }

    // Obstacles.
    for (let i = obstacles.length - 1; i >= 0; i -= 1) {
      const o = obstacles[i];
      o.d -= speed * (o.kind === "car" ? 0.82 : 1) * dt;
      if (!o.done) {
        const overlap = Math.abs(laneX(o.lane, 1) - player.x) < 44;
        if (o.d < 0.24 && o.d > -0.34 && overlap) {
          o.done = true;
          o.gone = true;
          if (player.invuln <= 0) hitPlayer();
          if (state !== "running") return;
        } else if (o.d <= -0.34) {
          o.done = true;
        }
      }
      if (o.d < -0.8 || o.gone) obstacles.splice(i, 1);
    }

    // Coins.
    for (let i = coins.length - 1; i >= 0; i -= 1) {
      const c = coins[i];
      c.d -= speed * dt;
      if (!c.taken && c.d < 0.24 && c.d > -0.36 && Math.abs(laneX(c.lane, 1) - player.x) < 46) {
        collectCoin(c);
      }
      if (c.d < -0.8 || c.taken) coins.splice(i, 1);
    }

    updateParticles(particles, dt);

    const nextScore = Math.floor(distance) + coinScore;
    if (nextScore !== score) score = nextScore;
    statTimer -= dt;
    if (statTimer <= 0 && score !== shownScore) {
      shownScore = score;
      statTimer = 0.1;
      updateStats();
    }
  }

  /* ---------- Drawing ---------- */
  function drawCarObstacle(o, x, y, s) {
    const w = 58 * s;
    const h = 78 * s;
    ctx.save();
    ctx.translate(x, y);
    ctx.fillStyle = "rgba(0, 0, 0, 0.4)";
    ctx.beginPath();
    ctx.ellipse(0, h * 0.42, w * 0.56, h * 0.13, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.lineWidth = Math.max(1.4, 3 * s);
    ctx.strokeStyle = "#081123";
    ctx.fillStyle = "#0d1330";
    roundRect(ctx, -w * 0.56, -h * 0.4, w * 0.12, h * 0.28, 3 * s);
    ctx.fill();
    roundRect(ctx, w * 0.44, -h * 0.4, w * 0.12, h * 0.28, 3 * s);
    ctx.fill();
    roundRect(ctx, -w * 0.56, h * 0.1, w * 0.12, h * 0.28, 3 * s);
    ctx.fill();
    roundRect(ctx, w * 0.44, h * 0.1, w * 0.12, h * 0.28, 3 * s);
    ctx.fill();

    const body = ctx.createLinearGradient(0, -h / 2, 0, h / 2);
    body.addColorStop(0, o.color);
    body.addColorStop(1, "#0c1730");
    ctx.fillStyle = body;
    roundRect(ctx, -w / 2, -h / 2, w, h, 13 * s);
    ctx.fill();
    ctx.strokeStyle = "#081123";
    roundRect(ctx, -w / 2, -h / 2, w, h, 13 * s);
    ctx.stroke();

    ctx.fillStyle = "rgba(8, 17, 35, 0.8)";
    roundRect(ctx, -w * 0.32, -h * 0.2, w * 0.64, h * 0.24, 5 * s);
    ctx.fill();
    ctx.fillStyle = "rgba(255, 255, 255, 0.55)";
    ctx.fillRect(-w * 0.28, -h * 0.18, w * 0.56, Math.max(1, 2.4 * s));

    // Tail lights face the player in this top-down view.
    ctx.shadowColor = "rgba(255, 90, 71, 0.9)";
    ctx.shadowBlur = 10 * s;
    ctx.fillStyle = "#ff5a47";
    roundRect(ctx, -w * 0.4, h * 0.34, w * 0.24, Math.max(2, h * 0.07), 2 * s);
    ctx.fill();
    roundRect(ctx, w * 0.16, h * 0.34, w * 0.24, Math.max(2, h * 0.07), 2 * s);
    ctx.fill();
    ctx.restore();
  }

  function drawBarrier(o, x, y, s, t) {
    const w = 68 * s;
    const h = 30 * s;
    ctx.save();
    ctx.translate(x, y);
    ctx.fillStyle = "rgba(0, 0, 0, 0.38)";
    ctx.beginPath();
    ctx.ellipse(0, h * 0.62, w * 0.5, 7 * s, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#13224a";
    roundRect(ctx, -w * 0.38, 0, w * 0.12, h * 0.7, 2 * s);
    ctx.fill();
    roundRect(ctx, w * 0.26, 0, w * 0.12, h * 0.7, 2 * s);
    ctx.fill();
    ctx.fillStyle = "#ff8a4c";
    ctx.strokeStyle = "#081123";
    ctx.lineWidth = Math.max(1.4, 3 * s);
    roundRect(ctx, -w / 2, -h / 2, w, h, 7 * s);
    ctx.fill();
    ctx.stroke();
    ctx.save();
    roundRect(ctx, -w / 2, -h / 2, w, h, 7 * s);
    ctx.clip();
    ctx.fillStyle = "#fff8ec";
    for (let k = -1; k < 4; k += 1) {
      ctx.beginPath();
      const sx = -w / 2 + k * w * 0.36 + (t * 20 * s) % (w * 0.36);
      ctx.moveTo(sx, h / 2);
      ctx.lineTo(sx + w * 0.14, -h / 2);
      ctx.lineTo(sx + w * 0.26, -h / 2);
      ctx.lineTo(sx + w * 0.12, h / 2);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
    const blink = Math.sin(t * 10) > 0;
    if (blink) {
      ctx.shadowColor = "#ffc93c";
      ctx.shadowBlur = 10 * s;
      ctx.fillStyle = "#ffc93c";
      ctx.beginPath();
      ctx.arc(-w * 0.36, -h / 2, 3 * s, 0, Math.PI * 2);
      ctx.arc(w * 0.36, -h / 2, 3 * s, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  function drawPlayer(t) {
    const blink = player.invuln > 0 && Math.floor(player.invuln * 16) % 2 === 0;
    ctx.save();
    ctx.translate(player.x, PLAYER_Y);

    ctx.fillStyle = "rgba(0, 0, 0, 0.45)";
    ctx.beginPath();
    ctx.ellipse(0, 36, 34, 9, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.rotate(player.tilt);
    if (blink) ctx.globalAlpha = 0.35;

    // Exhaust flames.
    const flame = 10 + Math.sin(t * 38) * 4;
    const fg = ctx.createLinearGradient(0, 32, 0, 46 + flame);
    fg.addColorStop(0, "rgba(87, 199, 242, 0.95)");
    fg.addColorStop(0.5, "rgba(255, 201, 60, 0.75)");
    fg.addColorStop(1, "rgba(255, 90, 71, 0)");
    ctx.fillStyle = fg;
    for (const side of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(side * 15 - 6, 34);
      ctx.lineTo(side * 15, 45 + flame);
      ctx.lineTo(side * 15 + 6, 34);
      ctx.closePath();
      ctx.fill();
    }

    // Wheels.
    ctx.fillStyle = "#0b122a";
    for (const side of [-1, 1]) {
      roundRect(ctx, side * 27 - 5, -25, 10, 20, 4);
      ctx.fill();
      roundRect(ctx, side * 27 - 5, 13, 10, 21, 4);
      ctx.fill();
    }

    // Body.
    ctx.shadowColor = "rgba(255, 90, 71, 0.55)";
    ctx.shadowBlur = 16;
    const body = ctx.createLinearGradient(0, -40, 0, 40);
    body.addColorStop(0, "#ff7a68");
    body.addColorStop(0.55, "#ff5a47");
    body.addColorStop(1, "#c93527");
    ctx.fillStyle = body;
    roundRect(ctx, -27, -40, 54, 80, 17);
    ctx.fill();
    ctx.shadowBlur = 0;
    ctx.lineWidth = 3;
    ctx.strokeStyle = "#081123";
    roundRect(ctx, -27, -40, 54, 80, 17);
    ctx.stroke();

    // Racing stripes.
    ctx.fillStyle = "rgba(255, 253, 248, 0.9)";
    roundRect(ctx, -13, -36, 8, 72, 4);
    ctx.fill();
    roundRect(ctx, 5, -36, 8, 72, 4);
    ctx.fill();

    // Windscreen and rear window.
    ctx.fillStyle = "#0e1c3d";
    roundRect(ctx, -19, -20, 38, 21, 8);
    ctx.fill();
    ctx.fillStyle = "rgba(87, 199, 242, 0.55)";
    roundRect(ctx, -15, -17, 30, 6, 3);
    ctx.fill();
    ctx.fillStyle = "#0e1c3d";
    roundRect(ctx, -16, 16, 32, 13, 6);
    ctx.fill();

    // Head and tail lights.
    ctx.fillStyle = "#fff3c4";
    ctx.beginPath();
    ctx.ellipse(-17, -37, 6, 3, 0, 0, Math.PI * 2);
    ctx.ellipse(17, -37, 6, 3, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#ffc93c";
    ctx.shadowColor = "#ff5a47";
    ctx.shadowBlur = 10;
    roundRect(ctx, -21, 33, 13, 5, 2.5);
    ctx.fill();
    roundRect(ctx, 8, 33, 13, 5, 2.5);
    ctx.fill();
    ctx.restore();
  }

  function draw(now = 0) {
    const t = now / 1000;

    // Sky.
    const sky = ctx.createLinearGradient(0, 0, 0, HORIZON);
    sky.addColorStop(0, "#070820");
    sky.addColorStop(0.55, "#1b1250");
    sky.addColorStop(1, "#4b1d6e");
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, W, HORIZON + 2);

    for (const star of STARS) {
      const twinkle = 0.7 + 0.3 * Math.sin(t * 2 + star.tw);
      ctx.fillStyle = `rgba(222, 234, 255, ${(star.alpha * twinkle).toFixed(3)})`;
      ctx.beginPath();
      ctx.arc(star.x, star.y, star.r, 0, Math.PI * 2);
      ctx.fill();
    }

    // Retro sun.
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 0, W, HORIZON - 2);
    ctx.clip();
    const sunX = W / 2;
    const sunY = HORIZON - 22;
    const sunR = 58;
    const sunGrad = ctx.createLinearGradient(0, sunY - sunR, 0, sunY + sunR);
    sunGrad.addColorStop(0, "#ffe37a");
    sunGrad.addColorStop(0.55, "#ff8a4c");
    sunGrad.addColorStop(1, "#ff3d7a");
    ctx.shadowColor = "rgba(255, 120, 90, 0.65)";
    ctx.shadowBlur = 34;
    ctx.fillStyle = sunGrad;
    ctx.beginPath();
    ctx.arc(sunX, sunY, sunR, 0, Math.PI * 2);
    ctx.fill();
    ctx.shadowBlur = 0;
    ctx.fillStyle = "#2a145a";
    for (let k = 0; k < 5; k += 1) {
      const sy = sunY + 4 + k * 11;
      ctx.fillRect(sunX - sunR, sy, sunR * 2, 3 + k * 1.1);
    }
    ctx.restore();

    // City skyline.
    for (const b of BUILDINGS) {
      ctx.fillStyle = "#130d36";
      ctx.fillRect(b.x, HORIZON - b.h, b.w, b.h);
      ctx.fillStyle = "#ffc93c";
      const cols = Math.floor(b.w / 9);
      for (let wx = 0; wx < cols; wx += 1) {
        for (let wy = 0; wy < 3; wy += 1) {
          const lit = seeded(b.seed * 13 + wx * 5 + wy, 4) > 0.55;
          if (!lit) continue;
          ctx.globalAlpha = 0.35 + 0.45 * seeded(b.seed + wx + wy, 7) * (0.7 + 0.3 * Math.sin(t * 2 + wx + wy + b.seed));
          ctx.fillRect(b.x + 4 + wx * 9, HORIZON - b.h + 7 + wy * 11, 4, 5);
        }
      }
      ctx.globalAlpha = 1;
    }

    // Ground and road.
    const ground = ctx.createLinearGradient(0, HORIZON, 0, H);
    ground.addColorStop(0, "#170f3d");
    ground.addColorStop(1, "#090a22");
    ctx.fillStyle = ground;
    ctx.fillRect(0, HORIZON, W, H - HORIZON);

    const road = ctx.createLinearGradient(0, HORIZON, 0, H);
    road.addColorStop(0, "#1d1747");
    road.addColorStop(1, "#0d0c26");
    ctx.fillStyle = road;
    ctx.beginPath();
    ctx.moveTo(W / 2 - 3, HORIZON);
    ctx.lineTo(W / 2 + 3, HORIZON);
    ctx.lineTo(W / 2 + ROAD_HALF, H);
    ctx.lineTo(W / 2 - ROAD_HALF, H);
    ctx.closePath();
    ctx.fill();

    // Neon road edges.
    ctx.save();
    ctx.lineWidth = 4;
    ctx.shadowBlur = 14;
    ctx.strokeStyle = "#57c7f2";
    ctx.shadowColor = "#57c7f2";
    ctx.beginPath();
    ctx.moveTo(W / 2 - 3, HORIZON);
    ctx.lineTo(W / 2 - ROAD_HALF, H);
    ctx.stroke();
    ctx.strokeStyle = "#ff5a9e";
    ctx.shadowColor = "#ff5a9e";
    ctx.beginPath();
    ctx.moveTo(W / 2 + 3, HORIZON);
    ctx.lineTo(W / 2 + ROAD_HALF, H);
    ctx.stroke();
    ctx.restore();

    // Lane dashes.
    const dashPeriod = 2.8;
    const dashOffset = roadOffset % dashPeriod;
    for (const lateral of [-0.31, 0.31]) {
      for (let k = 0; k < 9; k += 1) {
        const dFar = k * dashPeriod - dashOffset + 0.9;
        const dNear = dFar + 1.15;
        const s1 = scaleFor(dFar);
        const s2 = scaleFor(dNear);
        const y1 = yFor(dFar);
        const y2 = yFor(dNear);
        if (y2 < HORIZON || y1 > H + 20 || y2 <= y1) continue;
        const w1 = Math.max(1, 7 * s1);
        const w2 = Math.max(1.6, 7 * s2);
        const x1 = W / 2 + lateral * ROAD_HALF * s1;
        const x2 = W / 2 + lateral * ROAD_HALF * s2;
        ctx.fillStyle = `rgba(255, 248, 236, ${(0.25 + Math.min(0.55, s2 * 0.55)).toFixed(3)})`;
        ctx.beginPath();
        ctx.moveTo(x1 - w1 / 2, y1);
        ctx.lineTo(x1 + w1 / 2, y1);
        ctx.lineTo(x2 + w2 / 2, y2);
        ctx.lineTo(x2 - w2 / 2, y2);
        ctx.closePath();
        ctx.fill();
      }
    }

    // Side light posts.
    const postPeriod = 3.2;
    const postOffset = roadOffset % postPeriod;
    for (let k = 0; k < 7; k += 1) {
      const d = k * postPeriod - postOffset + 0.8;
      if (d < -0.6) continue;
      const s = scaleFor(d);
      const y = yFor(d);
      if (y > H + 12 || y < HORIZON) continue;
      for (const side of [-1, 1]) {
        const x = W / 2 + side * 1.06 * ROAD_HALF * s;
        const h = Math.max(2, 26 * s);
        ctx.save();
        ctx.strokeStyle = side < 0 ? "rgba(87, 199, 242, 0.85)" : "rgba(255, 90, 158, 0.85)";
        ctx.lineWidth = Math.max(1.1, 3 * s);
        ctx.shadowColor = ctx.strokeStyle;
        ctx.shadowBlur = 10 * s;
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(x, y - h);
        ctx.stroke();
        ctx.shadowBlur = 0;
        ctx.fillStyle = "#fff8ec";
        ctx.beginPath();
        ctx.arc(x, y - h, Math.max(0.8, 2.6 * s), 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
    }

    // Speed streaks.
    if (speed > 13) {
      const intensity = clamp((speed - 13) / 12, 0, 1);
      ctx.save();
      ctx.lineCap = "round";
      for (let i = 0; i < 12; i += 1) {
        const seed = seeded(i + 5, 9);
        const side = i % 2 ? 1 : -1;
        const x = W / 2 + side * (208 + seed * 26);
        const y = ((seed * H + roadOffset * 90 * (0.6 + seed)) % (H + 80)) - 40;
        ctx.globalAlpha = intensity * (0.18 + seed * 0.4);
        ctx.strokeStyle = "#fff8ec";
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(x, y + 34 + seed * 30);
        ctx.stroke();
      }
      ctx.restore();
    }

    // Obstacles and coins, far to near.
    const drawables = [];
    for (const o of obstacles) if (!o.gone) drawables.push({ d: o.d, type: "obstacle", o });
    for (const c of coins) if (!c.taken && !c.gone) drawables.push({ d: c.d, type: "coin", c });
    drawables.sort((a, b) => b.d - a.d);

    for (const item of drawables) {
      const d = item.d;
      if (d < -0.84) continue;
      const s = scaleFor(d);
      const y = yFor(d);
      if (y < HORIZON - 4 || y > H + 46) continue;
      const x = laneX(item.type === "obstacle" ? item.o.lane : item.c.lane, s);
      if (item.type === "obstacle") {
        if (item.o.kind === "car") drawCarObstacle(item.o, x, y, s);
        else drawBarrier(item.o, x, y, s, t);
      } else {
        const coin = item.c;
        const radius = 15 * s;
        const spin = Math.abs(Math.cos(t * 5 + coin.seed));
        const rx = Math.max(radius * 0.22, radius * spin);
        ctx.save();
        ctx.translate(x, y);
        ctx.shadowColor = "rgba(255, 201, 60, 0.9)";
        ctx.shadowBlur = 14 * s;
        ctx.fillStyle = "#ffc93c";
        ctx.strokeStyle = "#14213d";
        ctx.lineWidth = Math.max(1, 2.4 * s);
        ctx.beginPath();
        ctx.ellipse(0, 0, rx, radius, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.shadowBlur = 0;
        ctx.fillStyle = "#fff3c4";
        ctx.beginPath();
        ctx.ellipse(0, 0, rx * 0.56, radius * 0.62, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
    }

    drawPlayer(t);
    drawParticles(ctx, particles);

    // HUD hint and coin streak.
    if (state === "running" || state === "paused" || state === "over") {
      if (coinStreak >= 2) {
        ctx.save();
        ctx.textAlign = "right";
        ctx.fillStyle = "#ffc93c";
        ctx.shadowColor = "rgba(255, 201, 60, 0.7)";
        ctx.shadowBlur = 10;
        ctx.font = "900 16px 'Arial Black', 'Arial Bold', sans-serif";
        ctx.fillText(`COIN STREAK x${coinStreak}`, W - 16, 28);
        ctx.restore();
      }
      if (state === "running" && score < 6) {
        ctx.save();
        ctx.fillStyle = "rgba(8, 17, 35, 0.7)";
        roundRect(ctx, W / 2 - 156, H - 160, 312, 34, 17);
        ctx.fill();
        ctx.fillStyle = "#fff8ec";
        ctx.font = "700 13px 'Trebuchet MS', 'Segoe UI', sans-serif";
        ctx.textAlign = "center";
        ctx.fillText("Swipe, tap the sides, or use ← →", W / 2, H - 138);
        ctx.restore();
      }
    }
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

  /* ---------- Input ---------- */
  function onKeyDown(e) {
    if (e.altKey || e.ctrlKey || e.metaKey) return;
    const key = e.key.toLowerCase();
    if (key === "arrowleft" || key === "a") {
      if (state === "running") {
        e.preventDefault();
        moveLane(-1);
      }
      return;
    }
    if (key === "arrowright" || key === "d") {
      if (state === "running") {
        e.preventDefault();
        moveLane(1);
      }
      return;
    }
    if (key === "p") {
      if (e.repeat) return;
      if (state === "running") pause();
      else if (state === "paused") resume();
    }
  }

  function onPointerDown(e) {
    if (state !== "running") return;
    e.preventDefault();
    pointerStart = { x: e.clientX, y: e.clientY, id: e.pointerId };
  }

  function onPointerUp(e) {
    if (state !== "running" || !pointerStart || pointerStart.id !== e.pointerId) {
      pointerStart = null;
      return;
    }
    const dx = e.clientX - pointerStart.x;
    const dy = e.clientY - pointerStart.y;
    pointerStart = null;
    if (Math.abs(dx) >= 24 && Math.abs(dx) >= Math.abs(dy)) {
      moveLane(dx > 0 ? 1 : -1);
      return;
    }
    if (Math.abs(dx) < 16 && Math.abs(dy) < 16) {
      const rect = canvas.getBoundingClientRect();
      if (!rect.width) return;
      const gx = ((e.clientX - rect.left) / rect.width) * W;
      if (gx < W / 3) moveLane(-1);
      else if (gx > (W * 2) / 3) moveLane(1);
    }
  }

  function onPointerCancel() {
    pointerStart = null;
  }

  window.addEventListener("keydown", onKeyDown);
  canvas.addEventListener("pointerdown", onPointerDown);
  canvas.addEventListener("pointerup", onPointerUp);
  canvas.addEventListener("pointercancel", onPointerCancel);

  actions.overlay = () => {
    if (state === "paused") resume();
    else if (state === "ready" || state === "over") start();
  };
  actions.pause = () => {
    if (state === "running") pause();
    else if (state === "paused") resume();
  };
  actions.restart = () => start();

  // Initial view behind the "Start game" card.
  state = "ready";
  best = api.getBest();
  reset();
  draw(performance.now());
  api.setPause(null);
  api.setRestart("Restart");
  api.showOverlay({
    eyebrow: "Action runner",
    title: "Lane Blitz",
    text: "Swipe, tap the sides, or use the arrow keys to switch lanes. Dodge traffic, grab coins for bonus points, and see how far three lives can take you.",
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
