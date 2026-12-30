// Nova Striker — top-down space shooter with auto-fire, combos, and waves.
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
const PLAYER_Y = H - 64;
const COMBO_WINDOW = 2.5;

const ENEMY_TYPES = {
  basic: { r: 15, hp: 1, points: 10, color: "#ff5a47", accent: "#ffb3a8", speed: 1, sway: 0, shoot: 0 },
  zigzag: { r: 16, hp: 1, points: 20, color: "#ffc93c", accent: "#fff0b8", speed: 1.08, sway: 72, shoot: 2.1 },
  heavy: { r: 22, hp: 2, points: 30, color: "#b39cff", accent: "#e4dcff", speed: 0.62, sway: 18, shoot: 1.5 }
};

function seeded(i, salt) {
  const value = Math.sin(i * 91.7 + salt * 237.1) * 43758.5453;
  return value - Math.floor(value);
}

const STARS = Array.from({ length: 86 }, (_, i) => {
  const layer = i % 3;
  return {
    x: seeded(i + 1, 1) * W,
    y: seeded(i + 1, 2) * H,
    r: 0.6 + seeded(i + 1, 3) * (layer === 2 ? 1.6 : 1.05),
    speed: 18 + layer * 32,
    alpha: 0.25 + seeded(i + 1, 4) * 0.55,
    tw: seeded(i + 1, 5) * 6.28
  };
});

export default function mountNovaStriker({ stage, api, actions }) {
  stage.dataset.game = "novastriker";
  stage.innerHTML = `
    <div class="nova-wrap">
      <canvas class="game-canvas" width="${W * DPR}" height="${H * DPR}"
        aria-label="Nova Striker game. Move your ship left and right with your finger, mouse, or the arrow keys. The ship fires by itself."></canvas>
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
  let kills = 0;
  let level = 1;
  let shields = 3;
  let best = api.getBest();
  let comboCount = 0;
  let comboTimer = 0;
  let comboMult = 1;
  let spawnTimer = 0;
  let fireTimer = 0;
  let shotCount = 0;
  let exhaustTimer = 0;
  let elapsed = 0;
  let scroll = 0;

  const player = { x: W / 2, y: PLAYER_Y, r: 15, invuln: 0, tilt: 0 };
  let targetX = null;
  let pointerId = null;
  let enemies = [];
  let bullets = [];
  let enemyBullets = [];
  let particles = [];
  const keys = { left: false, right: false };

  function updateStats() {
    api.setStats([
      { label: "Score", value: score },
      { label: "Shields", value: shields },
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

  function floatAt(gx, gy, text, opts) {
    const p = stagePoint(gx, gy);
    floatText(stage, p.x, p.y, text, opts);
  }

  function reset() {
    score = 0;
    kills = 0;
    level = 1;
    shields = 3;
    best = api.getBest();
    comboCount = 0;
    comboTimer = 0;
    comboMult = 1;
    spawnTimer = 0.7;
    fireTimer = 0.12;
    shotCount = 0;
    exhaustTimer = 0;
    elapsed = 0;
    scroll = 0;
    player.x = W / 2;
    player.invuln = 0;
    player.tilt = 0;
    targetX = null;
    pointerId = null;
    enemies = [];
    bullets = [];
    enemyBullets = [];
    particles = [];
    keys.left = false;
    keys.right = false;
    updateStats();
  }

  function spawnEnemy() {
    const roll = Math.random();
    let type = "basic";
    if (level >= 3 && roll > 0.86) type = "heavy";
    else if ((level >= 2 && roll > 0.55) || (level < 2 && roll > 0.7)) type = "zigzag";
    const spec = ENEMY_TYPES[type];
    const margin = spec.r + 22;
    const x = margin + Math.random() * (W - margin * 2);
    const baseSpeed = (52 + level * 9) * spec.speed * (0.9 + Math.random() * 0.25);
    enemies.push({
      type,
      x,
      baseX: x,
      y: -spec.r - 8,
      r: spec.r,
      hp: spec.hp,
      maxHp: spec.hp,
      points: spec.points,
      color: spec.color,
      accent: spec.accent,
      vy: baseSpeed,
      sway: spec.sway,
      age: 0,
      phase: Math.random() * Math.PI * 2,
      freq: 1.6 + Math.random() * 0.9,
      shootTimer: spec.shoot ? 0.9 + Math.random() * 1.2 : Infinity,
      shootEvery: spec.shoot ? spec.shoot + Math.random() * 0.8 : Infinity,
      hitFlash: 0
    });
  }

  function explodeVisual(e, big) {
    canvasBurst(particles, e.x, e.y, {
      count: big ? 26 : 16,
      colors: [e.color, e.accent, "#fff8ec"],
      speed: big ? 260 : 200,
      size: 4.6,
      life: 0.6,
      gravity: 140,
      shape: "square"
    });
    canvasBurst(particles, e.x, e.y, {
      count: big ? 10 : 6,
      colors: ["#ffc93c", "#fff8ec"],
      speed: big ? 280 : 210,
      size: 4.5,
      life: 0.42,
      gravity: 30,
      shape: "spark"
    });
  }

  function destroyEnemy(index, e) {
    enemies.splice(index, 1);
    kills += 1;
    comboCount += 1;
    comboTimer = COMBO_WINDOW;
    const nextMult = Math.min(5, 1 + Math.floor(comboCount / 2));
    const multUp = nextMult > comboMult;
    comboMult = nextMult;
    const points = e.points * comboMult;
    score += points;
    explodeVisual(e, e.type === "heavy");
    floatAt(e.x, e.y, `+${points}`, {
      color: e.accent,
      size: comboMult > 1 ? 22 : 18
    });
    sfx("hit");
    if (multUp && comboMult > 1) {
      sfx("combo");
      floatAt(e.x, e.y - 20, `COMBO x${comboMult}`, { color: "#ffc93c", size: 15 });
    }
    if (e.type === "heavy") shake(stage, { intensity: 4, duration: 160 });

    const nextLevel = 1 + Math.floor(kills / 6);
    if (nextLevel > level) {
      level = nextLevel;
      floatAt(W / 2, H * 0.32, `WAVE ${level}`, {
        color: "#ffc93c",
        size: 28,
        duration: 1150,
        rise: 30
      });
      sfx("whoosh");
    }
    updateStats();
  }

  function hitPlayer() {
    if (player.invuln > 0 || state !== "running") return;
    shields -= 1;
    player.invuln = 1.2;
    comboCount = 0;
    comboTimer = 0;
    comboMult = 1;
    canvasBurst(particles, player.x, player.y, {
      count: 26,
      colors: ["#ff5a47", "#ffc93c", "#fff8ec"],
      speed: 250,
      size: 4.6,
      life: 0.62,
      gravity: 150,
      shape: "square"
    });
    flash(stage, "rgba(255, 90, 71, 0.34)", 320);
    shake(stage, { intensity: 9, duration: 360 });
    sfx("bad");
    updateStats();
    if (shields <= 0) endGame();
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
      eyebrow: result.isNew && score > 0 ? "New best!" : "Good flight!",
      title: score > 0 ? `${score.toLocaleString("en-US")} pts` : "So close!",
      text:
        score > 0
          ? `You cleared wave ${level} and scored ${score.toLocaleString("en-US")} points. Best: ${best.toLocaleString("en-US")} pts. Chain kills quickly for a bigger combo.`
          : "Drag or use the arrow keys to steer. The ship fires by itself, so focus on dodging.",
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
    keys.left = false;
    keys.right = false;
    api.setPause("Resume");
    api.showOverlay({
      eyebrow: "Take five",
      title: "Paused",
      text: "Your ship is holding position. Jump back in whenever you are ready.",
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
    scroll += dt * 2.1;
    if (player.invuln > 0) player.invuln = Math.max(0, player.invuln - dt);
    if (comboTimer > 0) {
      comboTimer -= dt;
      if (comboTimer <= 0) {
        comboCount = 0;
        comboMult = 1;
      }
    }

    // Ship steering: keys win, otherwise glide toward the pointer.
    const dir = (keys.right ? 1 : 0) - (keys.left ? 1 : 0);
    if (dir !== 0) {
      targetX = null;
      player.x = clamp(player.x + dir * 335 * dt, 26, W - 26);
      player.tilt += (dir * 0.22 - player.tilt) * Math.min(1, dt * 12);
    } else if (targetX !== null) {
      const diff = targetX - player.x;
      player.x = clamp(player.x + diff * Math.min(1, dt * 16), 26, W - 26);
      player.tilt += (clamp(diff * 0.012, -0.22, 0.22) - player.tilt) * Math.min(1, dt * 12);
    } else {
      player.tilt += (0 - player.tilt) * Math.min(1, dt * 10);
    }

    // Auto-fire.
    fireTimer -= dt;
    if (fireTimer <= 0) {
      fireTimer = Math.max(0.14, 0.23 - level * 0.006);
      const dual = level >= 4;
      bullets.push({ x: player.x + (dual ? -7 : 0), y: player.y - 20, vy: -590, r: 4 });
      if (dual) bullets.push({ x: player.x + 7, y: player.y - 20, vy: -590, r: 4 });
      shotCount += 1;
      if (shotCount % 2 === 0) sfx("laser");
    }

    // Engine exhaust.
    exhaustTimer -= dt;
    if (exhaustTimer <= 0) {
      exhaustTimer = 0.045;
      canvasBurst(particles, player.x + (Math.random() - 0.5) * 8, player.y + 17, {
        count: 1,
        colors: ["#57c7f2", "#ffc93c", "#ff5a47"],
        speed: 46,
        size: 3.2,
        life: 0.34,
        gravity: 30,
        spread: 0.7,
        angle: Math.PI / 2
      });
    }

    // Spawn waves.
    spawnTimer -= dt;
    if (spawnTimer <= 0) {
      spawnEnemy();
      spawnTimer = Math.max(0.36, 1.05 - level * 0.065) * (0.75 + Math.random() * 0.5);
    }

    // Player bullets vs enemies.
    for (let i = bullets.length - 1; i >= 0; i -= 1) {
      const b = bullets[i];
      b.y += b.vy * dt;
      if (b.y < -20) {
        bullets.splice(i, 1);
        continue;
      }
      let hit = false;
      for (let j = enemies.length - 1; j >= 0; j -= 1) {
        const e = enemies[j];
        const dx = b.x - e.x;
        const dy = b.y - e.y;
        const reach = e.r + b.r + 2;
        if (dx * dx + dy * dy <= reach * reach) {
          e.hp -= 1;
          e.hitFlash = 1;
          canvasBurst(particles, b.x, b.y, {
            count: 5,
            colors: [e.accent, "#fff8ec"],
            speed: 95,
            size: 2.6,
            life: 0.25,
            gravity: 40
          });
          if (e.hp <= 0) destroyEnemy(j, e);
          hit = true;
          break;
        }
      }
      if (hit) bullets.splice(i, 1);
    }

    // Enemies move, shoot, and ram the player.
    for (let j = enemies.length - 1; j >= 0; j -= 1) {
      const e = enemies[j];
      e.age += dt;
      e.y += e.vy * dt;
      if (e.hitFlash > 0) e.hitFlash = Math.max(0, e.hitFlash - dt * 5);
      if (e.sway) {
        e.x = clamp(e.baseX + Math.sin(e.age * e.freq + e.phase) * e.sway, e.r + 8, W - e.r - 8);
      } else {
        e.x = clamp(e.x + Math.cos(e.age * 1.3 + e.phase) * 26 * dt, e.r + 8, W - e.r - 8);
      }
      if (e.shootEvery !== Infinity && e.y > 20 && e.y < H * 0.48) {
        e.shootTimer -= dt;
        if (e.shootTimer <= 0) {
          e.shootTimer = e.shootEvery * (0.85 + Math.random() * 0.4);
          enemyBullets.push({
            x: e.x,
            y: e.y + e.r * 0.6,
            vx: clamp((player.x - e.x) * 0.3, -65, 65),
            vy: 140 + level * 11,
            r: 5
          });
        }
      }
      if (e.y > H + e.r + 12) {
        enemies.splice(j, 1);
        continue;
      }
      if (player.invuln <= 0) {
        const dx = e.x - player.x;
        const dy = e.y - player.y;
        const reach = e.r + player.r - 3;
        if (dx * dx + dy * dy < reach * reach) {
          explodeVisual(e, e.type === "heavy");
          enemies.splice(j, 1);
          hitPlayer();
          if (state !== "running") return;
        }
      }
    }

    // Enemy bullets.
    for (let i = enemyBullets.length - 1; i >= 0; i -= 1) {
      const b = enemyBullets[i];
      b.x += b.vx * dt;
      b.y += b.vy * dt;
      if (b.y > H + 20 || b.x < -20 || b.x > W + 20) {
        enemyBullets.splice(i, 1);
        continue;
      }
      if (player.invuln <= 0) {
        const dx = b.x - player.x;
        const dy = b.y - player.y;
        const reach = b.r + player.r - 4;
        if (dx * dx + dy * dy < reach * reach) {
          enemyBullets.splice(i, 1);
          hitPlayer();
          if (state !== "running") return;
        }
      }
    }

    updateParticles(particles, dt);
  }

  function drawEnemy(e, t) {
    ctx.save();
    ctx.translate(e.x, e.y);
    const pulse = 1 + Math.sin(t * 6 + e.phase) * 0.04;
    ctx.scale(pulse, pulse);
    ctx.shadowColor = e.color;
    ctx.shadowBlur = 14;
    ctx.fillStyle = e.hitFlash > 0 ? "#ffffff" : e.color;
    ctx.beginPath();
    if (e.type === "basic") {
      ctx.moveTo(0, e.r);
      ctx.lineTo(-e.r * 0.92, -e.r * 0.7);
      ctx.lineTo(-e.r * 0.3, -e.r * 0.42);
      ctx.lineTo(0, -e.r * 0.82);
      ctx.lineTo(e.r * 0.3, -e.r * 0.42);
      ctx.lineTo(e.r * 0.92, -e.r * 0.7);
    } else if (e.type === "zigzag") {
      ctx.moveTo(0, e.r);
      ctx.lineTo(e.r, 0);
      ctx.lineTo(0, -e.r);
      ctx.lineTo(-e.r, 0);
    } else {
      for (let k = 0; k < 6; k += 1) {
        const a = Math.PI / 6 + (k * Math.PI) / 3;
        const px = Math.cos(a) * e.r;
        const py = Math.sin(a) * e.r;
        if (k === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
    }
    ctx.closePath();
    ctx.fill();
    ctx.shadowBlur = 0;
    ctx.fillStyle = e.accent;
    ctx.beginPath();
    ctx.arc(0, 0, e.r * 0.32, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "rgba(8, 17, 35, 0.55)";
    ctx.beginPath();
    ctx.arc(-e.r * 0.15, -e.r * 0.08, e.r * 0.13, 0, Math.PI * 2);
    ctx.fill();
    if (e.maxHp > 1) {
      const barW = e.r * 1.5;
      ctx.fillStyle = "rgba(255, 255, 255, 0.22)";
      roundRect(ctx, -barW / 2, -e.r - 12, barW, 4, 2);
      ctx.fill();
      ctx.fillStyle = e.accent;
      roundRect(ctx, -barW / 2, -e.r - 12, barW * (e.hp / e.maxHp), 4, 2);
      ctx.fill();
    }
    ctx.restore();
  }

  function draw(now = 0) {
    const t = now / 1000;

    const bg = ctx.createLinearGradient(0, 0, 0, H);
    bg.addColorStop(0, "#060a20");
    bg.addColorStop(0.55, "#0e1638");
    bg.addColorStop(1, "#1b2455");
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, W, H);

    const neb1 = ctx.createRadialGradient(W * 0.25, H * 0.28, 0, W * 0.25, H * 0.28, 230);
    neb1.addColorStop(0, "rgba(139, 108, 246, 0.24)");
    neb1.addColorStop(1, "rgba(139, 108, 246, 0)");
    ctx.fillStyle = neb1;
    ctx.fillRect(0, 0, W, H);
    const neb2 = ctx.createRadialGradient(W * 0.8, H * 0.65, 0, W * 0.8, H * 0.65, 230);
    neb2.addColorStop(0, "rgba(87, 199, 242, 0.17)");
    neb2.addColorStop(1, "rgba(87, 199, 242, 0)");
    ctx.fillStyle = neb2;
    ctx.fillRect(0, 0, W, H);

    for (const star of STARS) {
      const y = ((star.y + scroll * star.speed) % (H + 24)) - 12;
      const twinkle = 0.72 + 0.28 * Math.sin(t * 2.2 + star.tw);
      ctx.fillStyle = `rgba(214, 230, 255, ${(star.alpha * twinkle).toFixed(3)})`;
      ctx.beginPath();
      ctx.arc(star.x, y, star.r, 0, Math.PI * 2);
      ctx.fill();
    }

    // Soft horizon glow on the planet far below.
    const planet = ctx.createRadialGradient(W / 2, H + 150, 40, W / 2, H + 150, 330);
    planet.addColorStop(0, "rgba(87, 199, 242, 0.22)");
    planet.addColorStop(1, "rgba(87, 199, 242, 0)");
    ctx.fillStyle = planet;
    ctx.fillRect(0, H - 220, W, 220);

    // Player bullets.
    ctx.save();
    ctx.shadowColor = "rgba(87, 199, 242, 0.9)";
    ctx.shadowBlur = 12;
    ctx.fillStyle = "#e8fbff";
    for (const b of bullets) {
      roundRect(ctx, b.x - 2.2, b.y - 12, 4.4, 18, 2.2);
      ctx.fill();
    }
    ctx.restore();

    // Enemies.
    for (const e of enemies) drawEnemy(e, t);

    // Enemy bullets.
    for (const b of enemyBullets) {
      ctx.save();
      ctx.shadowColor = "rgba(255, 90, 71, 0.85)";
      ctx.shadowBlur = 12;
      ctx.fillStyle = "#ff8a6b";
      ctx.beginPath();
      ctx.arc(b.x, b.y, b.r, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "rgba(255, 248, 236, 0.9)";
      ctx.beginPath();
      ctx.arc(b.x - 1.4, b.y - 1.4, b.r * 0.34, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // Player ship.
    const blink = player.invuln > 0 && Math.floor(player.invuln * 16) % 2 === 0;
    if (!blink) {
      ctx.save();
      ctx.translate(player.x, player.y);
      ctx.rotate(player.tilt);

      const flame = 12 + Math.sin(t * 42) * 4;
      const fg = ctx.createLinearGradient(0, 12, 0, 20 + flame);
      fg.addColorStop(0, "rgba(87, 199, 242, 0.95)");
      fg.addColorStop(0.5, "rgba(255, 201, 60, 0.72)");
      fg.addColorStop(1, "rgba(255, 90, 71, 0)");
      ctx.fillStyle = fg;
      ctx.beginPath();
      ctx.moveTo(-7, 12);
      ctx.lineTo(0, 20 + flame);
      ctx.lineTo(7, 12);
      ctx.closePath();
      ctx.fill();

      ctx.shadowColor = "rgba(87, 199, 242, 0.85)";
      ctx.shadowBlur = 16;
      ctx.fillStyle = "#ff5a47";
      ctx.beginPath();
      ctx.moveTo(-6, 2);
      ctx.lineTo(-22, 13);
      ctx.lineTo(-10, 15);
      ctx.lineTo(-4, 9);
      ctx.closePath();
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(6, 2);
      ctx.lineTo(22, 13);
      ctx.lineTo(10, 15);
      ctx.lineTo(4, 9);
      ctx.closePath();
      ctx.fill();

      const bodyGrad = ctx.createLinearGradient(0, -20, 0, 16);
      bodyGrad.addColorStop(0, "#e8fbff");
      bodyGrad.addColorStop(0.55, "#57c7f2");
      bodyGrad.addColorStop(1, "#247bb8");
      ctx.fillStyle = bodyGrad;
      ctx.beginPath();
      ctx.moveTo(0, -21);
      ctx.quadraticCurveTo(11, -4, 9, 13);
      ctx.lineTo(-9, 13);
      ctx.quadraticCurveTo(-11, -4, 0, -21);
      ctx.closePath();
      ctx.fill();
      ctx.shadowBlur = 0;

      ctx.fillStyle = "#0e1c3d";
      ctx.beginPath();
      ctx.ellipse(0, -5, 4, 7, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "rgba(255, 255, 255, 0.65)";
      ctx.beginPath();
      ctx.ellipse(-1.2, -7, 1.4, 2.4, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#ffc93c";
      ctx.beginPath();
      ctx.arc(-18, 12, 2, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.arc(18, 12, 2, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    drawParticles(ctx, particles);

    // HUD: wave and combo.
    if (state === "running" || state === "paused" || state === "over") {
      ctx.save();
      ctx.textAlign = "left";
      ctx.fillStyle = "rgba(255, 248, 236, 0.62)";
      ctx.font = "700 11px 'Trebuchet MS', 'Segoe UI', sans-serif";
      ctx.fillText(`WAVE ${level}`, 18, 28);
      if (comboMult > 1) {
        ctx.textAlign = "right";
        ctx.fillStyle = "#ffc93c";
        ctx.shadowColor = "rgba(255, 201, 60, 0.7)";
        ctx.shadowBlur = 12;
        ctx.font = "900 22px 'Arial Black', 'Arial Bold', sans-serif";
        ctx.fillText(`COMBO x${comboMult}`, W - 18, 34);
        ctx.shadowBlur = 0;
        const pct = clamp(comboTimer / COMBO_WINDOW, 0, 1);
        ctx.fillStyle = "rgba(255, 255, 255, 0.18)";
        roundRect(ctx, W - 118, 42, 100, 5, 2.5);
        ctx.fill();
        ctx.fillStyle = "#ffc93c";
        roundRect(ctx, W - 118, 42, 100 * pct, 5, 2.5);
        ctx.fill();
      }
      ctx.restore();
    }

    // Starter hint.
    if (state === "running" && score === 0) {
      ctx.save();
      ctx.fillStyle = "rgba(8, 17, 35, 0.66)";
      roundRect(ctx, W / 2 - 152, H - 150, 304, 34, 17);
      ctx.fill();
      ctx.fillStyle = "#fff8ec";
      ctx.font = "700 13px 'Trebuchet MS', 'Segoe UI', sans-serif";
      ctx.textAlign = "center";
      ctx.fillText("Drag or use ← → to steer · auto-fire", W / 2, H - 128);
      ctx.restore();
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
  function pointerX(e) {
    const rect = canvas.getBoundingClientRect();
    if (!rect.width) return W / 2;
    return ((e.clientX - rect.left) / rect.width) * W;
  }

  function onPointerDown(e) {
    if (state !== "running") return;
    e.preventDefault();
    pointerId = e.pointerId;
    targetX = pointerX(e);
    try {
      canvas.setPointerCapture(e.pointerId);
    } catch {
      // Pointer capture can fail on some browsers; dragging still works.
    }
  }

  function onPointerMove(e) {
    if (state !== "running") return;
    if (e.pointerId === pointerId || e.pointerType === "mouse") {
      targetX = pointerX(e);
    }
  }

  function onPointerUp(e) {
    if (e.pointerId === pointerId) pointerId = null;
  }

  function onKeyDown(e) {
    if (e.altKey || e.ctrlKey || e.metaKey) return;
    const key = e.key.toLowerCase();
    if (key === "arrowleft" || key === "a") {
      if (state === "running") {
        e.preventDefault();
        keys.left = true;
      }
      return;
    }
    if (key === "arrowright" || key === "d") {
      if (state === "running") {
        e.preventDefault();
        keys.right = true;
      }
      return;
    }
    if (key === "p") {
      if (e.repeat) return;
      if (state === "running") pause();
      else if (state === "paused") resume();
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
  canvas.addEventListener("pointerdown", onPointerDown);
  canvas.addEventListener("pointermove", onPointerMove);
  canvas.addEventListener("pointerup", onPointerUp);
  canvas.addEventListener("pointercancel", onPointerUp);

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
    eyebrow: "Action arcade",
    title: "Nova Striker",
    text: "Drag or use the arrow keys to steer your ship. It fires by itself. Blast every wave, chain quick kills for a combo, and protect your three shields.",
    button: "Start game"
  });

  return function cleanup() {
    destroyed = true;
    cancelAnimationFrame(frameId);
    window.removeEventListener("keydown", onKeyDown);
    window.removeEventListener("keyup", onKeyUp);
    window.removeEventListener("blur", clearKeys);
    canvas.removeEventListener("pointerdown", onPointerDown);
    canvas.removeEventListener("pointermove", onPointerMove);
    canvas.removeEventListener("pointerup", onPointerUp);
    canvas.removeEventListener("pointercancel", onPointerUp);
  };
}
