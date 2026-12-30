// Break Time Arcade — shared sound and visual effects for all games.
// Sound is generated in the browser (no files). Effects are skipped when the
// visitor prefers reduced motion.

export const PALETTE = ["#ff5a47", "#ffc93c", "#3ddc97", "#57c7f2", "#b39cff", "#fff8ec"];

const SOUND_KEY = "bta.sound";

export function prefersReducedMotion() {
  return Boolean(
    typeof window !== "undefined" &&
      window.matchMedia &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches
  );
}

/* ---------- Sound on / off ---------- */

function readMuted() {
  try {
    return localStorage.getItem(SOUND_KEY) === "off";
  } catch {
    return false;
  }
}

let muted = readMuted();
let audioCtx = null;
let master = null;
let noiseBuffer = null;

export function soundOn() {
  return !muted;
}

function syncSoundButtons() {
  document.querySelectorAll("[data-sound-toggle]").forEach((btn) => {
    btn.setAttribute("aria-pressed", String(!muted));
    btn.setAttribute("aria-label", muted ? "Sound off. Tap to turn sound on." : "Sound on. Tap to mute.");
    btn.classList.toggle("is-muted", muted);
    const icon = btn.querySelector(".sound-icon");
    if (icon) icon.textContent = muted ? "🔇" : "🔊";
    const label = btn.querySelector(".sound-label");
    if (label) label.textContent = muted ? "Sound off" : "Sound on";
  });
}

export function setSoundOn(on) {
  muted = !on;
  try {
    localStorage.setItem(SOUND_KEY, muted ? "off" : "on");
  } catch {
    // Storage blocked: sound still toggles for this visit.
  }
  syncSoundButtons();
  if (!muted) sfx("click");
  return !muted;
}

export function toggleSound() {
  return setSoundOn(muted);
}

export function initSoundToggles(root = document) {
  syncSoundButtons();
  root.querySelectorAll("[data-sound-toggle]").forEach((btn) => {
    if (btn.dataset.soundBound) return;
    btn.dataset.soundBound = "1";
    btn.addEventListener("click", () => toggleSound());
  });
}

/* ---------- Tiny synth ---------- */

function getAudio() {
  if (muted) return null;
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return null;
  if (!audioCtx) {
    try {
      audioCtx = new AC();
      master = audioCtx.createGain();
      master.gain.value = 0.2;
      master.connect(audioCtx.destination);
    } catch {
      audioCtx = null;
      return null;
    }
  }
  if (audioCtx.state === "suspended") {
    audioCtx.resume().catch(() => {});
  }
  return audioCtx;
}

function tone({ freq = 440, to = freq, type = "sine", dur = 0.12, vol = 0.6, delay = 0 }) {
  const ac = getAudio();
  if (!ac) return;
  const t0 = ac.currentTime + delay;
  const osc = ac.createOscillator();
  const gain = ac.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, t0);
  if (to !== freq) osc.frequency.exponentialRampToValueAtTime(Math.max(20, to), t0 + dur);
  gain.gain.setValueAtTime(0.0001, t0);
  gain.gain.exponentialRampToValueAtTime(vol, t0 + 0.012);
  gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  osc.connect(gain);
  gain.connect(master);
  osc.start(t0);
  osc.stop(t0 + dur + 0.04);
}

function noise({ dur = 0.2, vol = 0.5, delay = 0, freq = 1200, to = freq, q = 0.8 }) {
  const ac = getAudio();
  if (!ac) return;
  const t0 = ac.currentTime + delay;
  if (!noiseBuffer) {
    const length = Math.floor(ac.sampleRate * 0.6);
    noiseBuffer = ac.createBuffer(1, length, ac.sampleRate);
    const data = noiseBuffer.getChannelData(0);
    for (let i = 0; i < length; i += 1) data[i] = Math.random() * 2 - 1;
  }
  const src = ac.createBufferSource();
  src.buffer = noiseBuffer;
  const filter = ac.createBiquadFilter();
  filter.type = "bandpass";
  filter.Q.value = q;
  filter.frequency.setValueAtTime(freq, t0);
  if (to !== freq) filter.frequency.exponentialRampToValueAtTime(Math.max(40, to), t0 + dur);
  const gain = ac.createGain();
  gain.gain.setValueAtTime(vol, t0);
  gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  src.connect(filter);
  filter.connect(gain);
  gain.connect(master);
  src.start(t0);
  src.stop(t0 + dur + 0.03);
}

// Sound names: tap, click, pop, flip, step, place, select, good, score, combo,
// hit, bad, laser, drop, tick, whoosh, win, lose.
export function sfx(name) {
  if (muted) return;
  switch (name) {
    case "tap":
      tone({ freq: 560, to: 470, type: "triangle", dur: 0.05, vol: 0.32 });
      break;
    case "click":
      tone({ freq: 700, to: 620, type: "sine", dur: 0.06, vol: 0.38 });
      break;
    case "pop":
      tone({ freq: 420, to: 760, type: "triangle", dur: 0.09, vol: 0.5 });
      break;
    case "flip":
      tone({ freq: 360, to: 620, type: "triangle", dur: 0.08, vol: 0.42 });
      break;
    case "step":
      tone({ freq: 290, to: 240, type: "square", dur: 0.04, vol: 0.16 });
      break;
    case "place":
      tone({ freq: 330, to: 250, type: "square", dur: 0.07, vol: 0.26 });
      noise({ dur: 0.05, vol: 0.12, freq: 700 });
      break;
    case "select":
      tone({ freq: 620, type: "sine", dur: 0.05, vol: 0.32 });
      break;
    case "good":
      tone({ freq: 660, type: "triangle", dur: 0.09, vol: 0.48 });
      tone({ freq: 880, type: "triangle", dur: 0.12, vol: 0.42, delay: 0.07 });
      break;
    case "score":
      tone({ freq: 880, to: 1320, type: "square", dur: 0.09, vol: 0.2 });
      break;
    case "combo":
      tone({ freq: 740, type: "triangle", dur: 0.08, vol: 0.44 });
      tone({ freq: 1108, type: "triangle", dur: 0.1, vol: 0.38, delay: 0.06 });
      break;
    case "hit":
      noise({ dur: 0.12, vol: 0.48, freq: 1400, to: 300 });
      tone({ freq: 170, to: 70, type: "square", dur: 0.12, vol: 0.32 });
      break;
    case "bad":
      tone({ freq: 200, to: 110, type: "sawtooth", dur: 0.24, vol: 0.32 });
      break;
    case "laser":
      tone({ freq: 1250, to: 280, type: "sawtooth", dur: 0.11, vol: 0.15 });
      break;
    case "drop":
      tone({ freq: 320, to: 130, type: "sine", dur: 0.14, vol: 0.42 });
      break;
    case "tick":
      tone({ freq: 900, type: "square", dur: 0.03, vol: 0.16 });
      break;
    case "whoosh":
      noise({ dur: 0.26, vol: 0.36, freq: 500, to: 2400, q: 1.2 });
      break;
    case "win":
      [523.25, 659.25, 783.99, 1046.5].forEach((freq, i) =>
        tone({ freq, type: "triangle", dur: 0.16, vol: 0.46, delay: i * 0.085 })
      );
      break;
    case "lose":
      [392, 329.6, 261.6, 196].forEach((freq, i) =>
        tone({ freq, type: "sawtooth", dur: 0.2, vol: 0.24, delay: i * 0.11 })
      );
      break;
    default:
      tone({});
  }
}

/* ---------- Page visuals (DOM) ---------- */

function makeHost(container) {
  if (!container) return null;
  if (window.getComputedStyle(container).position === "static") {
    container.classList.add("fx-host");
  }
  return container;
}

export function localPoint(container, event) {
  const rect = container.getBoundingClientRect();
  return { x: event.clientX - rect.left, y: event.clientY - rect.top };
}

export function centerOf(container, el) {
  const c = container.getBoundingClientRect();
  const r = el.getBoundingClientRect();
  return { x: r.left - c.left + r.width / 2, y: r.top - c.top + r.height / 2 };
}

// Small burst of coloured dots from a point inside the stage.
export function burst(container, x, y, opts = {}) {
  if (!container || prefersReducedMotion()) return;
  const {
    count = 12,
    colors = PALETTE,
    power = 62,
    spread = 360,
    size = 8,
    shape = "circle",
    gravity = 26,
    duration = 620,
    lift = 14
  } = opts;
  makeHost(container);
  const frag = document.createDocumentFragment();
  const baseAngle = Math.random() * Math.PI * 2;
  for (let i = 0; i < count; i += 1) {
    const dot = document.createElement("span");
    dot.className = "fx-dot";
    const angle = baseAngle + (i / count) * (spread * Math.PI) / 180 + (Math.random() - 0.5) * 0.5;
    const dist = power * (0.35 + Math.random() * 0.8);
    const dotSize = Math.max(3, size * (0.5 + Math.random() * 0.8));
    dot.style.left = `${x}px`;
    dot.style.top = `${y}px`;
    dot.style.width = `${dotSize}px`;
    dot.style.height = `${dotSize}px`;
    dot.style.background = colors[Math.floor(Math.random() * colors.length)];
    dot.style.setProperty("--fx-x", `${(Math.cos(angle) * dist).toFixed(1)}px`);
    dot.style.setProperty("--fx-y", `${(Math.sin(angle) * dist - lift).toFixed(1)}px`);
    dot.style.setProperty("--fx-g", `${gravity}px`);
    dot.style.setProperty("--fx-r", `${Math.round((Math.random() - 0.5) * 360)}deg`);
    dot.style.animationDuration = `${Math.round(duration + Math.random() * 220)}ms`;
    if (shape === "square" || shape === "confetti") dot.style.borderRadius = "2px";
    dot.addEventListener("animationend", () => dot.remove(), { once: true });
    frag.append(dot);
  }
  container.append(frag);
}

export function burstAtPointer(container, event, opts = {}) {
  if (!container) return;
  const { x, y } = localPoint(container, event);
  burst(container, x, y, opts);
  if (opts.ripple !== false) ripple(container, x, y, opts.rippleColor);
}

// Floating text such as "+10" or "Combo x3".
export function floatText(container, x, y, text, opts = {}) {
  if (!container || prefersReducedMotion()) return;
  const { color = "#fff8ec", size = 20, duration = 850, rise = 46, className = "" } = opts;
  makeHost(container);
  const el = document.createElement("span");
  el.className = `fx-float ${className}`.trim();
  el.textContent = text;
  el.style.left = `${x}px`;
  el.style.top = `${y}px`;
  el.style.color = color;
  el.style.fontSize = `${size}px`;
  el.style.setProperty("--fx-rise", `${rise}px`);
  el.style.animationDuration = `${duration}ms`;
  el.addEventListener("animationend", () => el.remove(), { once: true });
  container.append(el);
}

export function ripple(container, x, y, color = "rgba(255,255,255,.55)") {
  if (!container || prefersReducedMotion()) return;
  makeHost(container);
  const el = document.createElement("span");
  el.className = "fx-ripple";
  el.style.left = `${x}px`;
  el.style.top = `${y}px`;
  el.style.borderColor = color;
  el.addEventListener("animationend", () => el.remove(), { once: true });
  container.append(el);
}

export function flash(container, color = "rgba(255,255,255,.4)", duration = 260) {
  if (!container || prefersReducedMotion()) return;
  makeHost(container);
  const el = document.createElement("span");
  el.className = "fx-flash";
  el.style.background = color;
  el.style.animationDuration = `${duration}ms`;
  el.addEventListener("animationend", () => el.remove(), { once: true });
  container.append(el);
}

// Quick screen shake. Good for hits and near misses.
export function shake(el, opts = {}) {
  if (!el || prefersReducedMotion() || typeof el.animate !== "function") return;
  const { intensity = 6, duration = 260 } = opts;
  const frames = [];
  const steps = 6;
  for (let i = 0; i <= steps; i += 1) {
    const fade = 1 - i / steps;
    frames.push({
      transform: `translate(${((Math.random() * 2 - 1) * intensity * fade).toFixed(1)}px, ${(
        (Math.random() * 2 - 1) *
        intensity *
        fade
      ).toFixed(1)}px)`
    });
  }
  try {
    el.animate(frames, { duration, easing: "ease-out" });
  } catch {
    // Older browser: skip the shake.
  }
}

// Replay a CSS animation class on an element.
export function pulse(el, className = "fx-pop") {
  if (!el || prefersReducedMotion()) return;
  el.classList.remove(className);
  void el.offsetWidth;
  el.classList.add(className);
  const clear = () => {
    el.classList.remove(className);
    el.removeEventListener("animationend", clear);
  };
  el.addEventListener("animationend", clear);
}

export function confetti(container, opts = {}) {
  if (!container || prefersReducedMotion()) return;
  const { count = 44, colors = PALETTE, duration = 2400 } = opts;
  makeHost(container);
  const layer = document.createElement("div");
  layer.className = "fx-confetti";
  layer.setAttribute("aria-hidden", "true");
  const width = container.clientWidth || 400;
  for (let i = 0; i < count; i += 1) {
    const piece = document.createElement("i");
    piece.style.left = `${Math.random() * width}px`;
    piece.style.background = colors[Math.floor(Math.random() * colors.length)];
    piece.style.width = `${6 + Math.random() * 6}px`;
    piece.style.height = `${9 + Math.random() * 9}px`;
    piece.style.setProperty("--fx-x", `${((Math.random() * 2 - 1) * 90).toFixed(0)}px`);
    piece.style.setProperty("--fx-r", `${Math.round((Math.random() * 2 - 1) * 900)}deg`);
    piece.style.setProperty("--fx-d", `${Math.round(duration - 700 + Math.random() * 1200)}ms`);
    piece.style.animationDelay = `${Math.round(Math.random() * 280)}ms`;
    layer.append(piece);
  }
  container.append(layer);
  window.setTimeout(() => layer.remove(), duration + 2400);
}

export function celebrate(container, opts = {}) {
  confetti(container, opts);
  sfx("win");
}

/* ---------- Canvas particles ---------- */

// Add particles to an array. Draw + update them in the game loop.
export function canvasBurst(list, x, y, opts = {}) {
  const {
    count = 14,
    colors = PALETTE,
    speed = 180,
    size = 4,
    life = 0.55,
    gravity = 240,
    spread = Math.PI * 2,
    angle = 0,
    drag = 0.9,
    shape = "circle"
  } = opts;
  for (let i = 0; i < count; i += 1) {
    const a = angle + (Math.random() - 0.5) * spread;
    const v = speed * (0.35 + Math.random() * 0.8);
    const l = life * (0.6 + Math.random() * 0.7);
    list.push({
      x,
      y,
      vx: Math.cos(a) * v,
      vy: Math.sin(a) * v,
      life: l,
      max: l,
      size: size * (0.5 + Math.random() * 0.8),
      color: colors[Math.floor(Math.random() * colors.length)],
      gravity,
      drag,
      shape,
      rot: Math.random() * Math.PI,
      vr: (Math.random() - 0.5) * 10
    });
  }
}

// dt is in seconds (for example 1 / 60).
export function updateParticles(list, dt) {
  for (let i = list.length - 1; i >= 0; i -= 1) {
    const p = list[i];
    p.life -= dt;
    if (p.life <= 0) {
      list.splice(i, 1);
      continue;
    }
    const damp = Math.pow(p.drag, dt * 60);
    p.vx *= damp;
    p.vy = p.vy * damp + p.gravity * dt;
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.rot += p.vr * dt;
  }
  return list;
}

export function drawParticles(ctx, list) {
  for (const p of list) {
    const alpha = Math.max(0, Math.min(1, p.life / p.max));
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.fillStyle = p.color;
    if (p.shape === "square") {
      ctx.translate(p.x, p.y);
      ctx.rotate(p.rot);
      ctx.fillRect(-p.size / 2, -p.size / 2, p.size, p.size);
    } else if (p.shape === "spark") {
      ctx.translate(p.x, p.y);
      ctx.rotate(p.rot);
      ctx.fillRect(-p.size * 1.5, -p.size * 0.22, p.size * 3, p.size * 0.44);
      ctx.fillRect(-p.size * 0.22, -p.size * 1.5, p.size * 0.44, p.size * 3);
    } else {
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size * (0.4 + alpha * 0.6), 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }
}

export function clearParticles(list) {
  list.length = 0;
}
