// Whack-a-Bot — tap the bots, skip the bombs. Thirty seconds on the clock.
import { clamp } from "./shared.js";
import { burst, centerOf, confetti, flash, floatText, shake, sfx } from "./fx.js";

const HOLES = 9;
const GAME_TIME = 30;

export default function mountWhackABot({ stage, api, actions }) {
  stage.dataset.game = "whackabot";
  stage.innerHTML = `
    <div class="whack-wrap">
      <div class="whack-board" role="group" aria-label="Whack-a-Bot board with nine holes. Tap the bots and leave the bombs alone.">
        ${Array.from(
          { length: HOLES },
          (_, index) =>
            `<button class="whack-hole" type="button" data-hole="${index}" aria-label="Hole ${index + 1}, empty"><span class="whack-bot" aria-hidden="true"></span></button>`
        ).join("")}
      </div>
      <p class="whack-msg" data-msg role="status">Tap the bots. Leave the bombs alone!</p>
    </div>
  `;
  const board = stage.querySelector(".whack-board");
  const msgEl = stage.querySelector("[data-msg]");
  const cells = [...stage.querySelectorAll(".whack-hole")];
  const bots = cells.map((cell) => cell.querySelector(".whack-bot"));

  let active = Array(HOLES).fill(null); // { kind: "bot" | "bomb", ttl }
  let score = 0;
  let hits = 0;
  let best = api.getBest();
  let elapsed = 0;
  let timeLeft = GAME_TIME;
  let lastWhole = GAME_TIME;
  let spawnAcc = 0;
  let state = "ready"; // ready | running | paused | over
  let frameId = 0;
  let lastTime = 0;
  let destroyed = false;

  function updateStats() {
    api.setStats([
      { label: "Time", value: `${Math.ceil(Math.max(0, timeLeft))}s` },
      { label: "Score", value: score },
      { label: "Best", value: best ?? "—" }
    ]);
  }

  function paintCell(index) {
    const cell = cells[index];
    const item = active[index];
    cell.classList.remove("is-up", "is-bot", "is-bomb");
    bots[index].textContent = "";
    if (!item) {
      cell.setAttribute("aria-label", `Hole ${index + 1}, empty`);
      return;
    }
    cell.classList.add("is-up", item.kind === "bot" ? "is-bot" : "is-bomb");
    bots[index].textContent = item.kind === "bot" ? "🤖" : "💣";
    cell.setAttribute("aria-label", `Hole ${index + 1}, ${item.kind === "bot" ? "bot" : "bomb"}`);
  }

  function clearAllCells() {
    active = Array(HOLES).fill(null);
    for (let i = 0; i < HOLES; i += 1) paintCell(i);
  }

  function start() {
    cancelAnimationFrame(frameId);
    score = 0;
    hits = 0;
    elapsed = 0;
    timeLeft = GAME_TIME;
    lastWhole = GAME_TIME;
    spawnAcc = 0.35;
    best = api.getBest();
    clearAllCells();
    state = "running";
    msgEl.textContent = "Tap the bots. Leave the bombs alone!";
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
      text: "The bots are frozen. Jump back in before the clock runs out.",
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
    clearAllCells();
    const result = score > 0 ? api.submitBest(score) : { best, isNew: false };
    best = result.best;
    updateStats();
    if (result.isNew && score > 0) confetti(stage, { count: 36, duration: 1900 });
    sfx(result.isNew && score > 0 ? "win" : score > 0 ? "pop" : "lose");
    api.setPause(null);
    api.showOverlay({
      eyebrow: result.isNew && score > 0 ? "New best!" : "Time is up!",
      title: score > 0 ? `${score} points` : "No points yet",
      text:
        score > 0
          ? `You whacked ${hits} ${hits === 1 ? "bot" : "bots"} in 30 seconds. Best: ${best} points. Ready for another round?`
          : "Tap the bots as soon as they pop up, and leave the bombs alone. You have 30 seconds.",
      button: "Play again"
    });
  }

  function spawn() {
    const free = [];
    for (let i = 0; i < HOLES; i += 1) if (!active[i]) free.push(i);
    if (!free.length) return;
    const index = free[Math.floor(Math.random() * free.length)];
    const bombChance = 0.12 + Math.min(0.1, elapsed * 0.004);
    const kind = Math.random() < bombChance ? "bomb" : "bot";
    const ttl =
      kind === "bot" ? clamp(0.98 - elapsed * 0.013, 0.55, 0.98) : 0.85;
    active[index] = { kind, ttl };
    paintCell(index);
  }

  function frame(now) {
    if (destroyed || state !== "running") return;
    const dt = Math.min(now - lastTime, 50) / 1000;
    lastTime = now;

    elapsed += dt;
    timeLeft -= dt;
    spawnAcc += dt;

    const every = clamp(0.72 - elapsed * 0.018, 0.4, 0.72);
    while (spawnAcc >= every) {
      spawnAcc -= every;
      spawn();
    }

    for (let i = 0; i < HOLES; i += 1) {
      if (!active[i]) continue;
      active[i].ttl -= dt;
      if (active[i].ttl <= 0) {
        active[i] = null;
        paintCell(i);
      }
    }

    const whole = Math.ceil(Math.max(0, timeLeft));
    if (whole !== lastWhole) {
      lastWhole = whole;
      updateStats();
    }

    if (timeLeft <= 0) {
      endGame();
      return;
    }
    frameId = requestAnimationFrame(frame);
  }

  function onBoardClick(e) {
    const cell = e.target.closest(".whack-hole");
    if (!cell || state !== "running") return;
    const index = Number(cell.dataset.hole);
    if (!Number.isInteger(index) || index < 0 || index >= HOLES) return;
    const item = active[index];
    if (!item) return;

    const pos = centerOf(stage, cell);
    active[index] = null;
    paintCell(index);
    if (typeof cell.animate === "function") {
      cell.animate([{ transform: "scale(1.08)" }, { transform: "scale(1)" }], {
        duration: 180,
        easing: "ease-out"
      });
    }

    if (item.kind === "bot") {
      score += 10;
      hits += 1;
      msgEl.textContent = hits % 5 === 0 ? `Great run! ${hits} bots whacked.` : "Nice whack! +10";
      msgEl.classList.remove("is-bad");
      sfx("hit");
      if (hits % 5 === 0) sfx("combo");
      burst(stage, pos.x, pos.y, { colors: ["#3ddc97", "#ffc93c", "#fff8ec"], count: 12, power: 56, size: 8 });
      floatText(stage, pos.x, pos.y - 6, "+10", { color: "#1f8a5c", size: 22 });
    } else {
      score = Math.max(0, score - 15);
      msgEl.textContent = "Ouch! That was a bomb. −15 points.";
      msgEl.classList.add("is-bad");
      sfx("bad");
      flash(stage, "rgba(255, 90, 71, .26)", 260);
      shake(stage, { intensity: 6, duration: 260 });
      burst(stage, pos.x, pos.y, {
        colors: ["#ff5a47", "#ff8a4c", "#fff8ec"],
        count: 12,
        power: 58,
        size: 8,
        shape: "square"
      });
      floatText(stage, pos.x, pos.y - 6, "−15", { color: "#c8321f", size: 22 });
    }
    updateStats();
  }

  function togglePause() {
    if (state === "running") pause();
    else if (state === "paused") resume();
  }

  function onKeyDown(e) {
    if (e.altKey || e.ctrlKey || e.metaKey) return;
    if (e.key.toLowerCase() !== "p") return;
    if (e.repeat) return;
    if (state === "running" || state === "paused") togglePause();
  }

  actions.overlay = () => {
    if (state === "paused") resume();
    else if (state === "ready" || state === "over") start();
  };
  actions.pause = togglePause;
  actions.restart = () => {
    start();
  };

  board.addEventListener("click", onBoardClick);
  window.addEventListener("keydown", onKeyDown);

  // Initial view behind the "Start game" card.
  state = "ready";
  best = api.getBest();
  clearAllCells();
  updateStats();
  api.setPause(null);
  api.setRestart("Restart");
  api.showOverlay({
    eyebrow: "Reflex arcade",
    title: "Whack-a-Bot",
    text: "Bots pop out of the holes for a few seconds. Tap a bot for 10 points. Tapping a bomb costs 15 points, so look before you tap. You have 30 seconds.",
    button: "Start game"
  });

  return function cleanup() {
    destroyed = true;
    cancelAnimationFrame(frameId);
    window.removeEventListener("keydown", onKeyDown);
  };
}
