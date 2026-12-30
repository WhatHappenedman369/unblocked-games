// Orbit Guard — spin a shield around your planet and block incoming meteors.
import { clamp } from "./shared.js";
import {
  sfx,
  flash as screenFlash,
  shake,
  floatText,
  confetti
} from "./fx.js";

const SIZE = 480;
const DPR = 2;
const CX = SIZE / 2;
const CY = SIZE / 2;
const PLANET_R = 42;
const SHIELD_R = 142;
const SHIELD_HALF = 0.48;
const SPAWN_R = 286;
const START_LIVES = 3;

function seeded(index, salt) {
  const value = Math.sin(index * 127.1 + salt * 311.7) * 43758.5453;
  return value - Math.floor(value);
}

const STARS = Array.from({ length: 70 }, (_, i) => ({
  a: seeded(i + 1, 1) * Math.PI * 2,
  r: 24 + seeded(i + 1, 2) * 310,
  size: 0.7 + seeded(i + 1, 3) * 1.5,
  phase: seeded(i + 1, 4) * Math.PI * 2
}));

function wrapAngle(angle) {
  let a = angle;
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

export default function mountOrbitGuard({ stage, api, actions }) {
  stage.dataset.game = "orbitguard";
  stage.innerHTML = `
    <div class="orbit-wrap">
      <canvas class="game-canvas" width="${SIZE * DPR}" height="${SIZE * DPR}"
        aria-label="Orbit Guard game. Move your mouse or finger around the planet, or use the left and right arrow keys, to spin your shield and block meteors."></canvas>
    </div>
  `;
  const canvas = stage.querySelector("canvas");
  const ctx = canvas.getContext("2d");
  ctx.setTransform(DPR, 0, 0, DPR, 0, 0);

  let state = "ready"; // ready | running | paused | over
  let score = 0;
  let best = api.getBest();
  let lives = START_LIVES;
  let elapsed = 0;
  let spawnAcc = 0;
  let shieldAngle = -Math.PI / 2;
  let targetAngle = -Math.PI / 2;
  let meteors = [];
  let particles = [];
  const shockwaves = [];
  let combo = 0;
  let lastBlockAt = 0;
  let lastBlockSfx = 0;
  let flash = 0;
  let blocked = 0;
  let frameId = 0;
  let lastTime = 0;
  let destroyed = false;
  let touching = false;

  const keys = { left: false, right: false };

  function stagePoint(gx, gy) {
    const rect = canvas.getBoundingClientRect();
    const stageRect = stage.getBoundingClientRect();
    const scale = rect.width / SIZE || 1;
    return {
      x: rect.left - stageRect.left + gx * scale,
      y: rect.top - stageRect.top + gy * scale
    };
  }

  function updateStats() {
    api.setStats([
      { label: "Score", value: score },
      { label: "Best", value: best ?? "—" },
      { label: "Lives", value: lives }
    ]);
  }

  function reset() {
    score = 0;
    lives = START_LIVES;
    elapsed = 0;
    spawnAcc = 0;
    shieldAngle = -Math.PI / 2;
    targetAngle = -Math.PI / 2;
    meteors = [];
    particles = [];
    shockwaves.length = 0;
    combo = 0;
    lastBlockAt = 0;
    flash = 0;
    blocked = 0;
    keys.left = false;
    keys.right = false;
  }

  function spawnMeteor() {
    const angle = Math.random() * Math.PI * 2;
    const speed = Math.min(185, 62 + elapsed * 2.2) * (0.88 + Math.random() * 0.26);
    const size = 7 + Math.random() * 5;
    const shape = Array.from({ length: 7 }, () => 0.8 + Math.random() * 0.34);
    meteors.push({
      angle,
      r: SPAWN_R,
      speed,
      size,
      rot: Math.random() * Math.PI * 2,
      spin: (Math.random() - 0.5) * 1.7,
      shape,
      checked: false
    });
  }

  function burst(radius, angle, color, count) {
    const x = CX + Math.cos(angle) * radius;
    const y = CY + Math.sin(angle) * radius;
    for (let i = 0; i < count; i += 1) {
      const a = Math.random() * Math.PI * 2;
      const speed = 40 + Math.random() * 140;
      particles.push({
        x,
        y,
        vx: Math.cos(a) * speed,
        vy: Math.sin(a) * speed,
        life: 0.35 + Math.random() * 0.35,
        max: 0.7,
        size: 1.5 + Math.random() * 2.5,
        color
      });
    }
  }

  function start() {
    cancelAnimationFrame(frameId);
    reset();
    state = "running";
    best = api.getBest();
    updateStats();
    api.hideOverlay();
    api.setPause("Pause");
    sfx("whoosh");
    lastTime = performance.now();
    frameId = requestAnimationFrame(frame);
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
      text: "Your planet is safe for now. Jump back in when you are ready.",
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
    sfx(result.isNew && score > 0 ? "win" : "lose");
    api.showOverlay({
      eyebrow: result.isNew && score > 0 ? "New best!" : "Good defense!",
      title: score > 0 ? `${score} points` : "So close!",
      text:
        score > 0
          ? `You blocked ${blocked} ${blocked === 1 ? "meteor" : "meteors"}. Best: ${best} points.`
          : "Keep your shield moving and meet the meteors before they reach the planet.",
      button: "Play again"
    });
  }

  function update(dt) {
    const keyDir = (keys.right ? 1 : 0) - (keys.left ? 1 : 0);

    elapsed += dt;
    shieldAngle += keyDir * 3.9 * dt;
    targetAngle += keyDir * 3.9 * dt;
    targetAngle = wrapAngle(targetAngle);
    shieldAngle = wrapAngle(shieldAngle);
    shieldAngle = wrapAngle(shieldAngle + wrapAngle(targetAngle - shieldAngle) * Math.min(1, dt * 22));

    spawnAcc += dt;
    const interval = clamp(1.12 - elapsed * 0.0125, 0.44, 1.12);
    while (spawnAcc >= interval) {
      spawnAcc -= interval;
      spawnMeteor();
    }

    for (let i = meteors.length - 1; i >= 0; i -= 1) {
      const meteor = meteors[i];
      meteor.r -= meteor.speed * dt;
      meteor.rot += meteor.spin * dt;

      if (!meteor.checked && meteor.r <= SHIELD_R) {
        meteor.checked = true;
        const gap = Math.abs(wrapAngle(meteor.angle - shieldAngle));
        if (gap <= SHIELD_HALF + 0.06) {
          score += 10;
          blocked += 1;
          const ix = CX + Math.cos(meteor.angle) * SHIELD_R;
          const iy = CY + Math.sin(meteor.angle) * SHIELD_R;
          burst(SHIELD_R, meteor.angle, "#ffe37a", 14);
          burst(SHIELD_R, meteor.angle, "#57c7f2", 8);
          shockwaves.push({
            x: ix,
            y: iy,
            r: 6,
            speed: 170,
            life: 0.38,
            max: 0.38,
            color: "255, 227, 122"
          });
          const nowMs = performance.now();
          combo = nowMs - lastBlockAt < 1500 ? combo + 1 : 1;
          lastBlockAt = nowMs;
          if (nowMs - lastBlockSfx > 60) {
            lastBlockSfx = nowMs;
            sfx(combo >= 3 ? "combo" : "good");
          }
          const point = stagePoint(ix, iy);
          floatText(stage, point.x, point.y, combo >= 2 ? `+10  x${combo}` : "+10", {
            color: "#ffe37a",
            size: combo >= 2 ? 20 : 18
          });
          shake(stage, { intensity: 2.4, duration: 140 });
          meteors.splice(i, 1);
          updateStats();
          continue;
        }
      }

      if (meteor.r <= PLANET_R + meteor.size * 0.35) {
        const ix = CX + Math.cos(meteor.angle) * (PLANET_R + 4);
        const iy = CY + Math.sin(meteor.angle) * (PLANET_R + 4);
        meteors.splice(i, 1);
        lives -= 1;
        flash = 1;
        combo = 0;
        burst(PLANET_R + 4, meteor.angle, "#ff5a47", 24);
        burst(PLANET_R + 4, meteor.angle, "#ffc93c", 10);
        shockwaves.push({
          x: ix,
          y: iy,
          r: 8,
          speed: 240,
          life: 0.5,
          max: 0.5,
          color: "255, 90, 71"
        });
        screenFlash(stage, "rgba(255, 90, 71, 0.36)", 280);
        shake(stage, { intensity: 8, duration: 300 });
        sfx("bad");
        updateStats();
        if (lives <= 0) {
          endGame();
          return;
        }
      }
    }

    for (let i = particles.length - 1; i >= 0; i -= 1) {
      const part = particles[i];
      part.life -= dt;
      if (part.life <= 0) {
        particles.splice(i, 1);
        continue;
      }
      part.x += part.vx * dt;
      part.y += part.vy * dt;
      part.vx *= 0.985;
      part.vy *= 0.985;
    }

    for (let i = shockwaves.length - 1; i >= 0; i -= 1) {
      const wave = shockwaves[i];
      wave.life -= dt;
      wave.r += wave.speed * dt;
      if (wave.life <= 0) shockwaves.splice(i, 1);
    }

    flash = Math.max(0, flash - dt * 3.4);
  }

  function frame(now) {
    if (destroyed || state !== "running") return;
    const dt = Math.min(now - lastTime, 50) / 1000;
    lastTime = now;
    update(dt);
    if (state !== "running") return;
    draw(now);
    frameId = requestAnimationFrame(frame);
  }

  function draw(now = 0) {
    ctx.clearRect(0, 0, SIZE, SIZE);

    // Deep space backdrop.
    const bg = ctx.createRadialGradient(CX, CY, 30, CX, CY, 330);
    bg.addColorStop(0, "#15284d");
    bg.addColorStop(1, "#070f22");
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, SIZE, SIZE);

    // Stars drift slowly around the planet for a parallax feel.
    const drift = now * 0.000018;
    for (const star of STARS) {
      const alpha = 0.35 + 0.35 * Math.sin(now / 900 + star.phase);
      const angle = star.a + drift;
      const radius = star.r + Math.sin(now / 2400 + star.phase) * 3;
      ctx.fillStyle = `rgba(214, 230, 255, ${alpha.toFixed(3)})`;
      ctx.beginPath();
      ctx.arc(CX + Math.cos(angle) * radius, CY + Math.sin(angle) * radius, star.size, 0, Math.PI * 2);
      ctx.fill();
    }

    // Orbit line.
    ctx.save();
    ctx.strokeStyle = "rgba(87, 199, 242, 0.22)";
    ctx.lineWidth = 2;
    ctx.setLineDash([3, 9]);
    ctx.beginPath();
    ctx.arc(CX, CY, SHIELD_R, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();

    // Planets glow.
    ctx.save();
    ctx.shadowColor = "rgba(61, 220, 151, 0.45)";
    ctx.shadowBlur = 26;
    ctx.fillStyle = "#1c8f68";
    ctx.beginPath();
    ctx.arc(CX, CY, PLANET_R, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    const planet = ctx.createRadialGradient(CX - 14, CY - 16, 4, CX, CY, PLANET_R);
    planet.addColorStop(0, "#b6f7d6");
    planet.addColorStop(0.45, "#43dc9c");
    planet.addColorStop(1, "#1a7d64");
    ctx.fillStyle = planet;
    ctx.beginPath();
    ctx.arc(CX, CY, PLANET_R, 0, Math.PI * 2);
    ctx.fill();
    ctx.lineWidth = 2.5;
    ctx.strokeStyle = "#e8fff4";
    ctx.stroke();

    // Simple land shapes.
    ctx.save();
    ctx.beginPath();
    ctx.arc(CX, CY, PLANET_R - 3, 0, Math.PI * 2);
    ctx.clip();
    ctx.fillStyle = "rgba(15, 86, 74, 0.35)";
    ctx.beginPath();
    ctx.ellipse(CX - 12, CY + 12, 15, 9, -0.4, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse(CX + 16, CY - 8, 12, 8, 0.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    // Meteors with glowing trails.
    for (const meteor of meteors) {
      const cosA = Math.cos(meteor.angle);
      const sinA = Math.sin(meteor.angle);
      ctx.save();
      ctx.shadowColor = "rgba(255, 201, 60, 0.75)";
      ctx.shadowBlur = 12;
      for (let t = 1; t <= 5; t += 1) {
        const backR = meteor.r + t * 9;
        ctx.fillStyle = `rgba(255, 201, 60, ${(0.3 - t * 0.05).toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(CX + cosA * backR, CY + sinA * backR, Math.max(1, meteor.size * (1 - t * 0.13)), 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();

      const x = CX + cosA * meteor.r;
      const y = CY + sinA * meteor.r;
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(meteor.rot);
      ctx.beginPath();
      const points = meteor.shape.length;
      for (let i = 0; i < points; i += 1) {
        const a = (i / points) * Math.PI * 2;
        const r = meteor.size * meteor.shape[i];
        if (i === 0) ctx.moveTo(Math.cos(a) * r, Math.sin(a) * r);
        else ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
      }
      ctx.closePath();
      ctx.fillStyle = "#e7bd8d";
      ctx.fill();
      ctx.lineWidth = 2.2;
      ctx.strokeStyle = "#14213d";
      ctx.stroke();
      ctx.fillStyle = "rgba(120, 74, 40, 0.5)";
      ctx.beginPath();
      ctx.arc(-meteor.size * 0.25, -meteor.size * 0.15, meteor.size * 0.24, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.arc(meteor.size * 0.3, meteor.size * 0.28, meteor.size * 0.16, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // Sparkles.
    for (const part of particles) {
      ctx.globalAlpha = clamp(part.life / part.max, 0, 1);
      ctx.fillStyle = part.color;
      ctx.beginPath();
      ctx.arc(part.x, part.y, part.size, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;

    // Expanding shockwave rings on blocks and planet hits.
    for (const wave of shockwaves) {
      const t = Math.max(0, wave.life / wave.max);
      ctx.save();
      ctx.globalAlpha = t * 0.85;
      ctx.strokeStyle = `rgb(${wave.color})`;
      ctx.lineWidth = 2.5 * t + 0.5;
      ctx.beginPath();
      ctx.arc(wave.x, wave.y, wave.r, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    // Shield arc.
    ctx.save();
    ctx.lineCap = "round";
    ctx.shadowColor = "rgba(87, 199, 242, 0.9)";
    ctx.shadowBlur = 18;
    ctx.strokeStyle = "#57c7f2";
    ctx.lineWidth = 12;
    ctx.beginPath();
    ctx.arc(CX, CY, SHIELD_R, shieldAngle - SHIELD_HALF, shieldAngle + SHIELD_HALF);
    ctx.stroke();
    ctx.shadowBlur = 0;
    ctx.strokeStyle = "#d9f4ff";
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(CX, CY, SHIELD_R, shieldAngle - SHIELD_HALF + 0.04, shieldAngle + SHIELD_HALF - 0.04);
    ctx.stroke();

    // End caps.
    for (const side of [-1, 1]) {
      const a = shieldAngle + side * SHIELD_HALF;
      ctx.fillStyle = "#ffc93c";
      ctx.strokeStyle = "#14213d";
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(CX + Math.cos(a) * SHIELD_R, CY + Math.sin(a) * SHIELD_R, 5.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
    ctx.restore();

    if (flash > 0) {
      ctx.fillStyle = `rgba(255, 90, 71, ${(flash * 0.24).toFixed(3)})`;
      ctx.fillRect(0, 0, SIZE, SIZE);
    }
  }

  /* ---------- Input ---------- */
  function pointToAngle(e) {
    const rect = canvas.getBoundingClientRect();
    if (!rect.width) return;
    const scale = SIZE / rect.width;
    const px = (e.clientX - rect.left) * scale;
    const py = (e.clientY - rect.top) * scale;
    if (Math.hypot(px - CX, py - CY) < 12) return;
    targetAngle = Math.atan2(py - CY, px - CX);
  }

  function onPointerDown(e) {
    if (state !== "running") return;
    touching = true;
    pointToAngle(e);
    if (e.pointerType === "mouse") canvas.setPointerCapture?.(e.pointerId);
  }

  function onPointerMove(e) {
    if (state !== "running") return;
    if (e.pointerType === "touch" && !touching) return;
    pointToAngle(e);
  }

  function onPointerUp() {
    touching = false;
  }

  function togglePause() {
    if (state === "running") pause();
    else if (state === "paused") resume();
  }

  function onKeyDown(e) {
    if (e.altKey || e.ctrlKey || e.metaKey) return;
    const key = e.key.toLowerCase();
    if (key === "arrowleft" || key === "a") {
      e.preventDefault();
      keys.left = true;
      return;
    }
    if (key === "arrowright" || key === "d") {
      e.preventDefault();
      keys.right = true;
      return;
    }
    if (key === "p" || e.code === "Space") {
      if (e.repeat) return;
      // Let a focused button handle its own Space press.
      if (e.code === "Space" && e.target instanceof HTMLElement && e.target.closest("button")) return;
      if (state === "running" || state === "paused") {
        e.preventDefault();
        togglePause();
      }
    }
  }

  function onKeyUp(e) {
    const key = e.key.toLowerCase();
    if (key === "arrowleft" || key === "a") keys.left = false;
    if (key === "arrowright" || key === "d") keys.right = false;
  }

  actions.overlay = () => {
    if (state === "paused") resume();
    else if (state === "ready" || state === "over") start();
  };
  actions.pause = togglePause;
  actions.restart = () => {
    start();
  };

  canvas.addEventListener("pointerdown", onPointerDown);
  canvas.addEventListener("pointermove", onPointerMove);
  window.addEventListener("pointerup", onPointerUp);
  window.addEventListener("pointercancel", onPointerUp);
  window.addEventListener("keydown", onKeyDown);
  window.addEventListener("keyup", onKeyUp);

  // Initial view behind the "Start game" card.
  state = "ready";
  best = api.getBest();
  reset();
  updateStats();
  draw(performance.now());
  api.setPause(null);
  api.setRestart("Restart");
  api.showOverlay({
    eyebrow: "Orbit arcade",
    title: "Orbit Guard",
    text: "Meteors are heading for your planet. Move your mouse or finger around it — or use the arrow keys — to spin your shield and block them. Three hits and the game ends.",
    button: "Start game"
  });

  return function cleanup() {
    destroyed = true;
    cancelAnimationFrame(frameId);
    canvas.removeEventListener("pointerdown", onPointerDown);
    canvas.removeEventListener("pointermove", onPointerMove);
    window.removeEventListener("pointerup", onPointerUp);
    window.removeEventListener("pointercancel", onPointerUp);
    window.removeEventListener("keydown", onKeyDown);
    window.removeEventListener("keyup", onKeyUp);
  };
}
