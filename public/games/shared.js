// Small helpers shared by all games.

export function readBest(key) {
  try {
    const raw = localStorage.getItem(`bta.best.${key}`);
    if (raw === null || raw === "") return null;
    const value = Number(raw);
    return Number.isFinite(value) && value > 0 ? value : null;
  } catch {
    return null;
  }
}

export function writeBest(key, value) {
  try {
    localStorage.setItem(`bta.best.${key}`, String(value));
  } catch {
    // Private browsing or blocked storage: the game still works, scores just do not save.
  }
}

// mode: "high" = bigger is better, "low" = smaller is better.
export function submitBest(key, value, mode = "high") {
  const current = readBest(key);
  const isBetter =
    current === null || (mode === "high" ? value > current : value < current);
  if (isBetter) writeBest(key, value);
  return { best: isBetter ? value : current, isNew: isBetter };
}

export function formatTime(totalSeconds) {
  const seconds = Math.max(0, Math.floor(totalSeconds));
  const minutes = Math.floor(seconds / 60);
  const rest = seconds % 60;
  return `${minutes}:${String(rest).padStart(2, "0")}`;
}

export function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

export function shuffle(items) {
  const list = items.slice();
  for (let i = list.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [list[i], list[j]] = [list[j], list[i]];
  }
  return list;
}

export function roundRect(ctx, x, y, width, height, radius) {
  const r = Math.min(radius, width / 2, height / 2);
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + width - r, y);
  ctx.quadraticCurveTo(x + width, y, x + width, y + r);
  ctx.lineTo(x + width, y + height - r);
  ctx.quadraticCurveTo(x + width, y + height, x + width - r, y + height);
  ctx.lineTo(x + r, y + height);
  ctx.quadraticCurveTo(x, y + height, x, y + height - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}
