// Hoop Shot — 60-second basketball shooting game with drag aim and moving hoop.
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
const H = 600;
const DPR = 2;
const TOTAL_TIME = 60;
const GRAVITY = 760;
const BALL_R = 15;
const FLOOR_TOP = 452;
const FLOOR_BOTTOM = 590;
const RIM_Y = 268;
const RIM_HALF = 34;
const RIM_R = 5;
const BOARD_TOP = RIM_Y - 132;
const BOARD_BOTTOM = RIM_Y + 8;
const BOARD_LEFT = 36;
const BOARD_W = 14;
const HOOP_HOME = 240;
const HOOP_SWING = 84;
const RAIL_Y = 106;
const MAX_DRAG = 230;
const MIN_SPEED = 300;
const SPEED_PER_PX = 3.05;

// Arc drawn on the court. A ball below the curve is a 3-point shot.
const ARC = { x0: -10, y0: 540, cx: 240, cy: 470, x1: 490, y1: 540 };

const SPOTS_2 = [
  { x: 165, y: 486 },
  { x: 205, y: 480 },
  { x: 240, y: 476 },
  { x: 275, y: 480 },
  { x: 315, y: 486 }
];
const SPOTS_3 = [
  { x: 64, y: 556 },
  { x: 112, y: 566 },
  { x: 152, y: 558 },
  { x: 240, y: 572 },
  { x: 328, y: 558 },
  { x: 368, y: 566 },
  { x: 416, y: 556 }
];

const CROWD_COLORS = ["#ff5a47", "#57c7f2", "#ffc93c", "#3ddc97", "#b39cff", "#ff8a4c"];

function seeded(i, salt) {
  const value = Math.sin(i * 91.7 + salt * 237.1) * 43758.5453;
  return value - Math.floor(value);
}

function arcYAt(x) {
  const t = clamp((x - ARC.x0) / (ARC.x1 - ARC.x0), 0, 1);
  const u = 1 - t;
  return u * u * ARC.y0 + 2 * u * t * ARC.cy + t * t * ARC.y1;
}

const CROWD = Array.from({ length: 92 }, (_, i) => {
  const row = i % 3;
  return {
    x: 12 + seeded(i + 1, 1) * (W - 24),
    y: 22 + row * 28 + seeded(i + 1, 2) * 9,
    r: 3.6 + seeded(i + 1, 3) * 2.6,
    color: CROWD_COLORS[i % CROWD_COLORS.length],
    alpha: 0.22 + seeded(i + 1, 4) * 0.3,
    tw: seeded(i + 1, 5) * 6.28
  };
});

export default function mountHoopShot({ stage, api, actions }) {
  stage.dataset.game = "hoopshot";
  stage.innerHTML = `
    <div class="hoop-wrap">
      <canvas class="game-canvas" width="${W * DPR}" height="${H * DPR}"
        aria-label="Hoop Shot basketball game. Drag from the ball and release to shoot at the moving hoop. You have 60 seconds. Two points per basket, three from behind the arc, with bonuses for swishes and streaks."></canvas>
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
  let baskets = 0;
  let shotsTaken = 0;
  let streak = 0;
  let timeLeft = TOTAL_TIME;
  let lastShownTime = TOTAL_TIME;
  let best = api.getBest();
  let hoopPhase = 0;
  let rimX = HOOP_HOME;
  let netWobble = 0;
  let resetTimer = 0;
  let particles = [];
  let lastRimCue = -1;
  let lastFloorCue = -1;
  let lastBoardCue = -1;

  let pointerId = null;
  let aiming = false;
  let aim = null;

  let ball = null;

  function updateStats() {
    api.setStats([
      { label: "Score", value: score },
      { label: "Time", value: `${Math.max(0, Math.ceil(timeLeft))}s` },
      { label: "Best", value: best === null ? "—" : `${best} pts` }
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

  function floatAt(gx, gy, text, opts) {
    const p = stagePoint(gx, gy);
    floatText(stage, p.x, p.y, text, opts);
  }

  function makeBall(x, y) {
    return {
      x,
      y,
      r: BALL_R,
      vx: 0,
      vy: 0,
      rot: 0,
      state: "idle", // idle | flying
      age: 0,
      fromBehind: y > arcYAt(x),
      touchedRim: false,
      touchedBoard: false,
      scored: false
    };
  }

  function spawnBall() {
    const pool = Math.random() < 0.48 ? SPOTS_2 : SPOTS_3;
    let spot = pool[Math.floor(Math.random() * pool.length)];
    if (ball && spot.x === ball.x && spot.y === ball.y && pool.length > 1) {
      spot = pool[(pool.indexOf(spot) + 1) % pool.length];
    }
    ball = makeBall(spot.x, spot.y);
    resetTimer = 0;
    aiming = false;
    aim = null;
    pointerId = null;
  }

  function nextBall() {
    if (ball && ball.state === "flying" && !ball.scored && shotsTaken > 0) {
      streak = 0;
    }
    spawnBall();
  }

  function reset() {
    score = 0;
    baskets = 0;
    shotsTaken = 0;
    streak = 0;
    timeLeft = TOTAL_TIME;
    lastShownTime = TOTAL_TIME;
    best = api.getBest();
    hoopPhase = 0;
    rimX = HOOP_HOME;
    netWobble = 0;
    resetTimer = 0;
    particles = [];
    lastRimCue = -1;
    lastFloorCue = -1;
    lastBoardCue = -1;
    pointerId = null;
    aiming = false;
    aim = null;
    ball = null;
    spawnBall();
    updateStats();
  }

  function hoopSpeed() {
    const progress = 1 - timeLeft / TOTAL_TIME;
    return 0.7 + progress * 0.95 + Math.min(0.4, baskets * 0.035);
  }

  function scheduleReset(delay) {
    if (resetTimer <= 0) resetTimer = delay;
  }

  function aimVelocity() {
    if (!aim) return null;
    const len = Math.hypot(aim.dx, aim.dy);
    if (!len) return null;
    const power = clamp(len, 0, MAX_DRAG);
    const speed = MIN_SPEED + power * SPEED_PER_PX;
    return { vx: (aim.dx / len) * speed, vy: (aim.dy / len) * speed, power };
  }

  /* ---------- Game flow ---------- */

  function start() {
    cancelAnimationFrame(frameId);
    state = "running";
    reset();
    api.hideOverlay();
    api.setPause("Pause");
    lastTime = performance.now();
    frameId = requestAnimationFrame(frame);
    sfx("whoosh");
  }

  function pause() {
    if (state !== "running") return;
    state = "paused";
    cancelAnimationFrame(frameId);
    aiming = false;
    aim = null;
    pointerId = null;
    api.setPause("Resume");
    api.showOverlay({
      eyebrow: "Take five",
      title: "Paused",
      text: "The clock is stopped and the hoop is waiting. Pick up right where you left off.",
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
    aiming = false;
    aim = null;
    pointerId = null;
    resetTimer = 0;
    const result = score > 0 ? api.submitBest(score) : { best, isNew: false };
    best = result.best;
    updateStats();
    draw(performance.now());
    api.setPause(null);
    flash(stage, "rgba(255, 90, 71, 0.26)", 320);
    shake(stage, { intensity: 7, duration: 320 });
    if (result.isNew && score > 0) {
      sfx("win");
      confetti(stage, { count: 46, duration: 2200 });
    } else {
      sfx("lose");
    }
    const madeText = `${baskets} ${baskets === 1 ? "basket" : "baskets"} from ${shotsTaken} ${
      shotsTaken === 1 ? "shot" : "shots"
    }`;
    api.showOverlay({
      eyebrow: result.isNew && score > 0 ? "New best!" : score > 0 ? "What a run!" : "Buzzer!",
      title: score > 0 ? `${score} ${score === 1 ? "point" : "points"}` : "Time's up!",
      text:
        score > 0
          ? `You made ${madeText}. Best: ${best ?? score} pts. ${
              result.isNew ? "That is your best game yet. Ready for another run?" : "Drag farther for more power and aim for the hoop."
            }`
          : "Drag from the ball toward the hoop, then release. A longer drag gives more power.",
      button: "Play again"
    });
  }

  /* ---------- Scoring ---------- */

  function makeBasket() {
    if (!ball || ball.scored) return;
    ball.scored = true;
    baskets += 1;
    streak += 1;
    const base = ball.fromBehind ? 3 : 2;
    const swish = !ball.touchedRim && !ball.touchedBoard;
    const streakBonus = Math.max(0, streak - 1);
    const gained = base + (swish ? 1 : 0) + streakBonus;
    score += gained;
    netWobble = 1;
    lastShownTime = -1;
    updateStats();
    scheduleReset(0.8);

    floatAt(ball.x, RIM_Y - 36, `+${gained}`, {
      color: "#ffc93c",
      size: 30,
      duration: 1000,
      rise: 54
    });
    if (swish) {
      floatAt(rimX, RIM_Y - 78, "SWISH!", {
        color: "#3ddc97",
        size: 19,
        duration: 1000,
        rise: 42
      });
    }
    if (streak >= 2) {
      floatAt(rimX, RIM_Y - 104, `STREAK x${streak}`, {
        color: "#ff5a47",
        size: 15,
        duration: 1050,
        rise: 36
      });
    }

    canvasBurst(particles, rimX, RIM_Y + 14, {
      count: swish ? 24 : 16,
      colors: swish ? ["#3ddc97", "#fff8ec", "#ffc93c"] : ["#ffc93c", "#ff5a47", "#fff8ec"],
      speed: 200,
      size: 4.6,
      life: 0.7,
      gravity: 340,
      shape: "square",
      spread: 2.2,
      angle: Math.PI / 2
    });
    flash(stage, swish ? "rgba(61, 220, 151, 0.16)" : "rgba(255, 201, 60, 0.14)", 240);
    sfx("good");
    if (swish || streak >= 2) sfx("combo");
  }

  /* ---------- Update ---------- */

  function stepBall(h) {
    const prevY = ball.y;
    ball.vy += GRAVITY * h;
    ball.x += ball.vx * h;
    ball.y += ball.vy * h;
    ball.rot += (ball.vx * h) / ball.r;

    // Side walls and ceiling.
    if (ball.x - ball.r < 0) {
      ball.x = ball.r;
      ball.vx = Math.abs(ball.vx) * 0.58;
      if (ball.state === "flying" && ball.age - lastBoardCue > 0.1) {
        lastBoardCue = ball.age;
        sfx("tap");
      }
    } else if (ball.x + ball.r > W) {
      ball.x = W - ball.r;
      ball.vx = -Math.abs(ball.vx) * 0.58;
      if (ball.state === "flying" && ball.age - lastBoardCue > 0.1) {
        lastBoardCue = ball.age;
        sfx("tap");
      }
    }
    if (ball.y - ball.r < 0) {
      ball.y = ball.r;
      ball.vy = Math.abs(ball.vy) * 0.55;
    }

    // Slow the ball through the net after a make.
    if (ball.scored && ball.y > RIM_Y && ball.y < RIM_Y + 60) {
      ball.vy *= 0.985;
      ball.vx *= 0.98;
    }

    // Backboard.
    const bx1 = rimX + BOARD_LEFT;
    const bx2 = bx1 + BOARD_W;
    const nx = clamp(ball.x, bx1, bx2);
    const ny = clamp(ball.y, BOARD_TOP, BOARD_BOTTOM);
    let bdx = ball.x - nx;
    let bdy = ball.y - ny;
    let bd2 = bdx * bdx + bdy * bdy;
    if (bd2 < ball.r * ball.r) {
      let bd = Math.sqrt(bd2);
      if (bd < 0.001) {
        bdx = ball.x < (bx1 + bx2) / 2 ? -1 : 1;
        bdy = 0;
        bd = 1;
      }
      const nxn = bdx / bd;
      const nyn = bdy / bd;
      const pen = ball.r - bd;
      ball.x += nxn * pen;
      ball.y += nyn * pen;
      const vn = ball.vx * nxn + ball.vy * nyn;
      if (vn < 0) {
        ball.vx -= 1.7 * vn * nxn;
        ball.vy -= 1.7 * vn * nyn;
        if (!ball.touchedBoard) {
          ball.touchedBoard = true;
          sfx("place");
        } else if (ball.age - lastBoardCue > 0.12) {
          lastBoardCue = ball.age;
          sfx("place");
        }
        lastBoardCue = ball.age;
        canvasBurst(particles, nx, ny, {
          count: 4,
          colors: ["#fff8ec", "#57c7f2"],
          speed: 90,
          size: 3,
          life: 0.3,
          gravity: 220,
          shape: "square"
        });
      }
    }

    // Rim points (two small circles).
    for (const side of [-1, 1]) {
      const rx = rimX + side * RIM_HALF;
      const ry = RIM_Y;
      let rdx = ball.x - rx;
      let rdy = ball.y - ry;
      const minD = ball.r + RIM_R;
      let dist = Math.hypot(rdx, rdy);
      if (dist < minD) {
        if (dist < 0.001) {
          rdx = -side;
          rdy = -1;
          dist = Math.hypot(rdx, rdy);
        }
        const nxn = rdx / dist;
        const nyn = rdy / dist;
        ball.x = rx + nxn * minD;
        ball.y = ry + nyn * minD;
        const vn = ball.vx * nxn + ball.vy * nyn;
        if (vn < 0) {
          ball.vx -= 1.6 * vn * nxn;
          ball.vy -= 1.6 * vn * nyn;
          ball.vx *= 0.92;
          ball.vy *= 0.92;
          if (!ball.touchedRim) {
            ball.touchedRim = true;
            sfx("hit");
            lastRimCue = ball.age;
          } else if (ball.age - lastRimCue > 0.12) {
            lastRimCue = ball.age;
            sfx("step");
          }
          canvasBurst(particles, rx, ry, {
            count: 6,
            colors: ["#ffc93c", "#ff8a4c", "#fff8ec"],
            speed: 130,
            size: 2.8,
            life: 0.35,
            gravity: 260,
            shape: "spark"
          });
        }
      }
    }

    // Clean basket: the ball centre crosses the rim plane going down, inside the opening.
    if (
      !ball.scored &&
      ball.vy > 0 &&
      prevY < RIM_Y &&
      ball.y >= RIM_Y &&
      Math.abs(ball.x - rimX) <= RIM_HALF - 5
    ) {
      makeBasket();
    }

    // Floor.
    if (ball.y + ball.r > FLOOR_BOTTOM) {
      ball.y = FLOOR_BOTTOM - ball.r;
      if (Math.abs(ball.vy) > 120 && !ball.scored) {
        ball.vy = -ball.vy * 0.5;
        ball.vx *= 0.82;
        if (ball.age - lastFloorCue > 0.1) {
          lastFloorCue = ball.age;
          sfx("step");
        }
        canvasBurst(particles, ball.x, FLOOR_BOTTOM, {
          count: 5,
          colors: ["#f5d7a1", "#fff8ec"],
          speed: 76,
          size: 3,
          life: 0.3,
          gravity: 230,
          shape: "circle",
          spread: 2.4,
          angle: -Math.PI / 2
        });
      } else {
        ball.vy = 0;
        ball.vx *= 0.86;
        if (Math.abs(ball.vx) < 16) ball.vx = 0;
        if (!ball.scored && Math.abs(ball.vx) < 32) scheduleReset(0.65);
      }
    }
  }

  function updateBall(dt) {
    ball.age += dt;
    const steps = 3;
    const h = dt / steps;
    for (let s = 0; s < steps; s += 1) {
      if (!ball || ball.state !== "flying") break;
      stepBall(h);
    }
    if (ball && ball.state === "flying" && !ball.scored && ball.age > 4.2) {
      scheduleReset(0.55);
    }
  }

  function update(dt) {
    timeLeft -= dt;
    if (timeLeft <= 0) {
      timeLeft = 0;
      lastShownTime = 0;
      updateStats();
      endGame();
      return;
    }
    const shown = Math.ceil(timeLeft);
    if (shown !== lastShownTime) {
      lastShownTime = shown;
      updateStats();
    }

    hoopPhase += dt * hoopSpeed();
    rimX = HOOP_HOME + Math.sin(hoopPhase) * HOOP_SWING;
    netWobble = Math.max(0, netWobble - dt * 2.1);

    if (ball && ball.state === "flying") updateBall(dt);

    if (resetTimer > 0) {
      resetTimer -= dt;
      if (resetTimer <= 0) {
        resetTimer = 0;
        if (state === "running") nextBall();
      }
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

  function drawBackground(now) {
    const bg = ctx.createLinearGradient(0, 0, 0, H);
    bg.addColorStop(0, "#0b0e2a");
    bg.addColorStop(0.42, "#1c1547");
    bg.addColorStop(0.74, "#35204f");
    bg.addColorStop(1, "#2a1638");
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, W, H);

    // Soft spotlights from the ceiling corners.
    for (const [sx, sy, rad, alpha] of [
      [40, -20, 260, 0.16],
      [440, -20, 260, 0.14],
      [240, 40, 230, 0.1]
    ]) {
      const glow = ctx.createRadialGradient(sx, sy, 8, sx, sy, rad);
      glow.addColorStop(0, `rgba(255, 232, 180, ${alpha})`);
      glow.addColorStop(1, "rgba(255, 232, 180, 0)");
      ctx.fillStyle = glow;
      ctx.fillRect(0, 0, W, 380);
    }

    // Crowd in the stands.
    ctx.fillStyle = "rgba(9, 12, 34, 0.55)";
    ctx.fillRect(0, 0, W, 118);
    for (const person of CROWD) {
      const tw = 0.8 + 0.2 * Math.sin(now / 700 + person.tw);
      ctx.globalAlpha = person.alpha * tw;
      ctx.fillStyle = person.color;
      ctx.beginPath();
      ctx.arc(person.x, person.y, person.r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;

    // Stand rail.
    ctx.strokeStyle = "rgba(255, 248, 236, 0.22)";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(0, 114);
    ctx.lineTo(W, 114);
    ctx.stroke();

    // Hoop track.
    ctx.strokeStyle = "rgba(200, 220, 255, 0.25)";
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(34, RAIL_Y);
    ctx.lineTo(W - 34, RAIL_Y);
    ctx.stroke();
    ctx.fillStyle = "rgba(255, 248, 236, 0.35)";
    for (let x = 48; x < W - 30; x += 48) {
      ctx.beginPath();
      ctx.arc(x, RAIL_Y, 2, 0, Math.PI * 2);
      ctx.fill();
    }

    // Wall behind the hoop.
    const wall = ctx.createLinearGradient(0, 118, 0, FLOOR_TOP);
    wall.addColorStop(0, "rgba(18, 18, 56, 0.4)");
    wall.addColorStop(1, "rgba(36, 24, 74, 0.75)");
    ctx.fillStyle = wall;
    ctx.fillRect(0, 118, W, FLOOR_TOP - 118);

    // Faint banner lines on the wall.
    ctx.strokeStyle = "rgba(255, 248, 236, 0.05)";
    ctx.lineWidth = 2;
    for (let y = 176; y < FLOOR_TOP; y += 46) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(W, y);
      ctx.stroke();
    }

    // Court floor.
    const floor = ctx.createLinearGradient(0, FLOOR_TOP, 0, H);
    floor.addColorStop(0, "#c37a3d");
    floor.addColorStop(0.55, "#a25c2c");
    floor.addColorStop(1, "#6f3c1d");
    ctx.fillStyle = floor;
    ctx.fillRect(0, FLOOR_TOP, W, H - FLOOR_TOP);

    // Perspective floorboards.
    ctx.save();
    ctx.strokeStyle = "rgba(52, 24, 8, 0.22)";
    ctx.lineWidth = 1.5;
    const vanishX = W / 2;
    const vanishY = 318;
    for (let x = -80; x <= W + 80; x += 46) {
      const t = (FLOOR_BOTTOM - vanishY) / (FLOOR_BOTTOM - vanishY);
      const bx = x + (x - vanishX) * 0.55 * t;
      ctx.beginPath();
      ctx.moveTo(vanishX + (x - vanishX) * ((FLOOR_TOP - vanishY) / (H - vanishY)), FLOOR_TOP);
      ctx.lineTo(bx, H);
      ctx.stroke();
    }
    for (let y = 482; y < H; y += 38) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(W, y);
      ctx.stroke();
    }
    ctx.restore();

    // Baseline glow.
    ctx.fillStyle = "rgba(255, 248, 236, 0.75)";
    ctx.fillRect(0, FLOOR_TOP - 3, W, 4);

    // Three-point arc.
    ctx.save();
    ctx.strokeStyle = "rgba(255, 248, 236, 0.78)";
    ctx.lineWidth = 3.5;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(ARC.x0, ARC.y0);
    ctx.quadraticCurveTo(ARC.cx, ARC.cy, ARC.x1, ARC.y1);
    ctx.stroke();
    ctx.strokeStyle = "rgba(255, 201, 60, 0.32)";
    ctx.lineWidth = 8;
    ctx.beginPath();
    ctx.moveTo(ARC.x0, ARC.y0);
    ctx.quadraticCurveTo(ARC.cx, ARC.cy, ARC.x1, ARC.y1);
    ctx.stroke();
    ctx.fillStyle = "rgba(255, 248, 236, 0.65)";
    ctx.font = "800 11px 'Trebuchet MS', 'Segoe UI', sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText("3PT LINE", W / 2, 528);
    ctx.restore();
  }

  function drawHoop(now) {
    // Shadow on the floor beneath the hoop.
    ctx.save();
    ctx.fillStyle = "rgba(30, 12, 4, 0.26)";
    ctx.beginPath();
    ctx.ellipse(rimX + 8, FLOOR_TOP + 22, 58, 10, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    // Hanger from the rail to the backboard.
    const boardLeft = rimX + BOARD_LEFT;
    const hangerX = boardLeft + BOARD_W / 2;
    ctx.save();
    ctx.strokeStyle = "rgba(214, 226, 255, 0.72)";
    ctx.lineWidth = 4;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(hangerX, RAIL_Y);
    ctx.lineTo(hangerX, BOARD_TOP);
    ctx.stroke();
    ctx.fillStyle = "#ffc93c";
    ctx.beginPath();
    ctx.arc(hangerX, RAIL_Y, 5, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = "#14213d";
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.restore();

    // Backboard.
    ctx.save();
    ctx.shadowColor = "rgba(0, 0, 0, 0.45)";
    ctx.shadowBlur = 12;
    ctx.shadowOffsetY = 5;
    roundRect(ctx, boardLeft, BOARD_TOP, BOARD_W, BOARD_BOTTOM - BOARD_TOP, 5);
    ctx.fillStyle = "#eef5ff";
    ctx.fill();
    ctx.restore();
    roundRect(ctx, boardLeft, BOARD_TOP, BOARD_W, BOARD_BOTTOM - BOARD_TOP, 5);
    ctx.strokeStyle = "#14213d";
    ctx.lineWidth = 3;
    ctx.stroke();

    // Target square on the board.
    ctx.strokeStyle = "#ff5a47";
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(boardLeft + 3, RIM_Y - 52);
    ctx.lineTo(boardLeft + BOARD_W - 3, RIM_Y - 52);
    ctx.moveTo(boardLeft + 3, RIM_Y - 14);
    ctx.lineTo(boardLeft + BOARD_W - 3, RIM_Y - 14);
    ctx.stroke();

    // Rim connector.
    ctx.strokeStyle = "#e8622a";
    ctx.lineWidth = 5;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(rimX + RIM_HALF, RIM_Y);
    ctx.lineTo(boardLeft + 4, RIM_Y);
    ctx.stroke();

    // Net with wobble.
    ctx.save();
    const sway = Math.sin(now / 38) * 5 * netWobble;
    const netBottom = RIM_Y + 48 + Math.sin(now / 45) * 2 * netWobble;
    const leftTop = rimX - RIM_HALF + 4;
    const rightTop = rimX + RIM_HALF - 4;
    const leftBot = rimX - RIM_HALF * 0.58 + sway;
    const rightBot = rimX + RIM_HALF * 0.58 + sway;
    const strands = 7;
    ctx.strokeStyle = "rgba(255, 248, 236, 0.75)";
    ctx.lineWidth = 1.5;
    for (let i = 0; i < strands; i += 1) {
      const f = i / (strands - 1);
      const tx = leftTop + (rightTop - leftTop) * f;
      const bx = leftBot + (rightBot - leftBot) * f;
      ctx.beginPath();
      ctx.moveTo(tx, RIM_Y + 2);
      ctx.quadraticCurveTo(tx + (bx - tx) * 0.35 + sway * 0.4, RIM_Y + 22, bx, netBottom);
      ctx.stroke();
    }
    for (const [depth, alpha] of [
      [0.38, 0.42],
      [0.72, 0.34]
    ]) {
      ctx.strokeStyle = `rgba(255, 248, 236, ${alpha})`;
      const y = RIM_Y + 2 + (netBottom - RIM_Y - 2) * depth;
      const lx = leftTop + (leftBot - leftTop) * depth + sway * depth * 0.35;
      const rx = rightTop + (rightBot - rightTop) * depth + sway * depth * 0.35;
      ctx.beginPath();
      ctx.moveTo(lx, y);
      ctx.quadraticCurveTo((lx + rx) / 2, y + 4, rx, y);
      ctx.stroke();
    }
    ctx.restore();

    // Rim.
    ctx.save();
    ctx.shadowColor = "rgba(255, 120, 60, 0.55)";
    ctx.shadowBlur = 12;
    ctx.strokeStyle = "#ff6a3d";
    ctx.lineWidth = 7;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(rimX - RIM_HALF, RIM_Y);
    ctx.lineTo(rimX + RIM_HALF, RIM_Y);
    ctx.stroke();
    ctx.restore();
    ctx.strokeStyle = "rgba(255, 201, 60, 0.65)";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(rimX - RIM_HALF + 5, RIM_Y - 1.5);
    ctx.lineTo(rimX + RIM_HALF - 5, RIM_Y - 1.5);
    ctx.stroke();
  }

  function drawBall(now) {
    if (!ball) return;

    // Floor shadow while the ball is flying.
    if (ball.state === "flying") {
      const heightFactor = clamp(1 - (FLOOR_BOTTOM - ball.y) / 760, 0.2, 1);
      ctx.save();
      ctx.globalAlpha = 0.24 * heightFactor;
      ctx.fillStyle = "#1e0f05";
      ctx.beginPath();
      ctx.ellipse(clamp(ball.x, 12, W - 12), FLOOR_BOTTOM - 2, 16 * heightFactor, 5 * heightFactor, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    } else {
      ctx.save();
      ctx.fillStyle = "rgba(30, 12, 4, 0.3)";
      ctx.beginPath();
      ctx.ellipse(ball.x, ball.y + ball.r * 0.92, ball.r * 0.98, ball.r * 0.34, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // Idle pulse ring around the ball.
    if (state === "running" && ball.state === "idle" && !aiming) {
      const pulse = 1 + 0.1 * Math.sin(now / 260);
      ctx.save();
      ctx.strokeStyle = "rgba(255, 201, 60, 0.55)";
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(ball.x, ball.y, (ball.r + 9) * pulse, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    // Ball body.
    ctx.save();
    ctx.translate(ball.x, ball.y);
    ctx.rotate(ball.rot);
    const g = ctx.createRadialGradient(-5, -7, 2, 0, 0, ball.r + 2);
    g.addColorStop(0, "#ffd39a");
    g.addColorStop(0.48, "#ff8a3d");
    g.addColorStop(1, "#b63f17");
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(0, 0, ball.r, 0, Math.PI * 2);
    ctx.fill();

    ctx.save();
    ctx.beginPath();
    ctx.arc(0, 0, ball.r - 0.5, 0, Math.PI * 2);
    ctx.clip();
    ctx.strokeStyle = "rgba(20, 33, 61, 0.55)";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(0, -ball.r);
    ctx.lineTo(0, ball.r);
    ctx.moveTo(-ball.r, 0);
    ctx.lineTo(ball.r, 0);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(-ball.r * 1.15, 0, ball.r * 0.95, -0.85, 0.85);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(ball.r * 1.15, 0, ball.r * 0.95, Math.PI - 0.85, Math.PI + 0.85);
    ctx.stroke();
    ctx.restore();

    ctx.strokeStyle = "#14213d";
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(0, 0, ball.r, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = "rgba(255, 255, 255, 0.34)";
    ctx.beginPath();
    ctx.ellipse(-5, -6, 4.2, 2.6, -0.6, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    // Small 2PT / 3PT label over the resting ball.
    if (ball.state === "idle") {
      const label = ball.fromBehind ? "3 PT" : "2 PT";
      ctx.save();
      ctx.font = "800 10px 'Trebuchet MS', 'Segoe UI', sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      const tw = ctx.measureText(label).width + 12;
      const ly = ball.y - ball.r - 16;
      roundRect(ctx, ball.x - tw / 2, ly - 9, tw, 18, 9);
      ctx.fillStyle = ball.fromBehind ? "#ff5a47" : "#fff8ec";
      ctx.fill();
      ctx.strokeStyle = "#14213d";
      ctx.lineWidth = 1.6;
      ctx.stroke();
      ctx.fillStyle = ball.fromBehind ? "#fff8ec" : "#14213d";
      ctx.fillText(label, ball.x, ly + 0.5);
      ctx.restore();
    }
  }

  function drawAim() {
    if (!aim) return;
    const ratio = clamp(aim.power / MAX_DRAG, 0, 1);

    // Power ring around the ball.
    ctx.save();
    ctx.strokeStyle = "rgba(255, 248, 236, 0.25)";
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(ball.x, ball.y, ball.r + 12, 0, Math.PI * 2);
    ctx.stroke();
    const ringColor = ratio < 0.55 ? "#3ddc97" : ratio < 0.82 ? "#ffc93c" : "#ff5a47";
    ctx.strokeStyle = ringColor;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.arc(ball.x, ball.y, ball.r + 12, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * ratio);
    ctx.stroke();
    ctx.restore();

    if (!aim.valid) return;
    const v = aimVelocity();
    if (!v) return;

    // Dotted trajectory preview.
    let x = ball.x;
    let y = ball.y;
    let vx = v.vx;
    let vy = v.vy;
    const step = 0.07;
    for (let i = 0; i < 15; i += 1) {
      vy += GRAVITY * step;
      x += vx * step;
      y += vy * step;
      if (y > FLOOR_BOTTOM || x < 8 || x > W - 8) break;
      ctx.save();
      ctx.globalAlpha = 0.82 * (1 - i / 17);
      ctx.fillStyle = i > 7 ? "#ffc93c" : "#fff8ec";
      ctx.beginPath();
      ctx.arc(x, y, Math.max(1.6, 4 - i * 0.16), 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }

  function draw(now = 0) {
    drawBackground(now);
    drawHoop(now);
    drawBall(now);
    drawAim();
    drawParticles(ctx, particles);

    // Streak badge.
    if (streak >= 2) {
      ctx.save();
      ctx.font = "800 11px 'Trebuchet MS', 'Segoe UI', sans-serif";
      const text = `STREAK x${streak}`;
      const tw = ctx.measureText(text).width + 20;
      roundRect(ctx, 14, 132, tw, 24, 12);
      ctx.fillStyle = "#ff5a47";
      ctx.fill();
      ctx.strokeStyle = "#14213d";
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.fillStyle = "#fff8ec";
      ctx.textAlign = "left";
      ctx.textBaseline = "middle";
      ctx.fillText(text, 24, 144.5);
      ctx.restore();
    }

    // First-shot hint.
    if (state === "running" && shotsTaken === 0 && ball && ball.state === "idle" && !aiming) {
      ctx.save();
      ctx.globalAlpha = 0.65 + 0.25 * Math.sin(now / 320);
      ctx.fillStyle = "#fff8ec";
      ctx.font = "700 12px 'Trebuchet MS', 'Segoe UI', sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText("Drag from the ball to aim, release to shoot", W / 2, H - 14);
      ctx.restore();
    }
  }

  /* ---------- Input ---------- */

  function toGame(e) {
    const rect = canvas.getBoundingClientRect();
    if (!rect.width || !rect.height) return { x: 0, y: 0 };
    return {
      x: ((e.clientX - rect.left) / rect.width) * W,
      y: ((e.clientY - rect.top) / rect.height) * H
    };
  }

  function updateAim(e) {
    if (!ball) return;
    const p = toGame(e);
    const dx = p.x - ball.x;
    const dy = p.y - ball.y;
    const len = Math.hypot(dx, dy);
    const power = clamp(len, 0, MAX_DRAG);
    aim = {
      dx,
      dy,
      power,
      valid: dy < -14 && len > 22
    };
  }

  function launch() {
    if (!aim || !aim.valid || !ball || ball.state !== "idle") {
      aim = null;
      aiming = false;
      pointerId = null;
      return;
    }
    const v = aimVelocity();
    if (!v) {
      aim = null;
      aiming = false;
      pointerId = null;
      return;
    }
    ball.vx = v.vx;
    ball.vy = v.vy;
    ball.state = "flying";
    ball.age = 0;
    ball.touchedRim = false;
    ball.touchedBoard = false;
    ball.scored = false;
    shotsTaken += 1;
    lastRimCue = -1;
    lastFloorCue = -1;
    lastBoardCue = -1;
    aim = null;
    aiming = false;
    pointerId = null;
    sfx("drop");
  }

  function onPointerDown(e) {
    if (state !== "running" || !ball || ball.state !== "idle") return;
    if (resetTimer > 0) return;
    e.preventDefault();
    pointerId = e.pointerId;
    aiming = true;
    try {
      canvas.setPointerCapture(e.pointerId);
    } catch {
      // Pointer capture can fail on some browsers; dragging still works.
    }
    updateAim(e);
  }

  function onPointerMove(e) {
    if (!aiming || e.pointerId !== pointerId) return;
    updateAim(e);
  }

  function onPointerUp(e) {
    if (e.pointerId !== pointerId) return;
    if (aiming) launch();
    else {
      pointerId = null;
      aim = null;
    }
  }

  function onPointerCancel(e) {
    if (e.pointerId !== pointerId) return;
    aiming = false;
    aim = null;
    pointerId = null;
  }

  function onKeyDown(e) {
    if (e.altKey || e.ctrlKey || e.metaKey) return;
    const key = e.key.toLowerCase();
    if (key === "p") {
      if (e.repeat) return;
      if (state === "running") pause();
      else if (state === "paused") resume();
    }
  }

  canvas.addEventListener("pointerdown", onPointerDown);
  canvas.addEventListener("pointermove", onPointerMove);
  canvas.addEventListener("pointerup", onPointerUp);
  canvas.addEventListener("pointercancel", onPointerCancel);
  window.addEventListener("keydown", onKeyDown);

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
    eyebrow: "Arcade hoop game",
    title: "Hoop Shot",
    text: "Drag from the ball to aim, release to shoot. 2 points per basket, 3 from behind the arc, and bonus points for swishes and streaks. 60 seconds.",
    button: "Start game"
  });

  return function cleanup() {
    destroyed = true;
    cancelAnimationFrame(frameId);
    canvas.removeEventListener("pointerdown", onPointerDown);
    canvas.removeEventListener("pointermove", onPointerMove);
    canvas.removeEventListener("pointerup", onPointerUp);
    canvas.removeEventListener("pointercancel", onPointerCancel);
    window.removeEventListener("keydown", onKeyDown);
  };
}
