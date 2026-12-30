// Odd Shade — one tile has a slightly different shade. Find it before time runs out.
import { clamp } from "./shared.js";
import { burst, centerOf, confetti, flash, floatText, shake, sfx } from "./fx.js";

const GAME_TIME = 30;
const HUES = [8, 28, 48, 96, 146, 190, 216, 262, 316, 340];

export default function mountOddShade({ stage, api, actions }) {
  stage.dataset.game = "oddshade";
  stage.innerHTML = `
    <div class="shade-wrap">
      <div class="shade-board" data-board role="group" aria-label="Find the tile with a slightly different shade."></div>
      <p class="shade-msg" data-msg role="status">One tile has a slightly different shade.</p>
    </div>
  `;
  const board = stage.querySelector("[data-board]");
  const msgEl = stage.querySelector("[data-msg]");

  let oddIndex = 0;
  let gridSize = 2;
  let level = 0;
  let score = 0;
  let timeLeft = GAME_TIME;
  let best = api.getBest();
  let state = "ready"; // ready | running | over
  let timerId = 0;
  let session = 0;

  function updateStats() {
    api.setStats([
      { label: "Time", value: `${Math.max(0, timeLeft)}s` },
      { label: "Score", value: score },
      { label: "Best", value: best === null ? "—" : `${best} pts` }
    ]);
  }

  function buildRound() {
    gridSize = clamp(2 + Math.floor(level / 2), 2, 6);
    const diff = clamp(13 - level * 0.75, 3.5, 13);
    const hue = HUES[Math.floor(Math.random() * HUES.length)];
    const lightUp = Math.random() < 0.5;
    const baseL = lightUp ? 48 : 64;
    const oddL = lightUp ? baseL + diff : baseL - diff;
    const baseColor = `hsl(${hue} 62% ${baseL}%)`;
    const oddColor = `hsl(${hue} 62% ${oddL}%)`;
    const total = gridSize * gridSize;
    oddIndex = Math.floor(Math.random() * total);

    board.style.setProperty("--cols", String(gridSize));
    const frag = document.createDocumentFragment();
    for (let i = 0; i < total; i += 1) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "shade-tile";
      btn.dataset.index = String(i);
      btn.style.background = i === oddIndex ? oddColor : baseColor;
      btn.style.animationDelay = `${Math.min(i * 8, 180)}ms`;
      btn.setAttribute("aria-label", `Colour tile ${i + 1}`);
      frag.append(btn);
    }
    board.replaceChildren(frag);
  }

  function stopTimer() {
    window.clearInterval(timerId);
    timerId = 0;
  }

  function startTimer() {
    stopTimer();
    const mySession = session;
    timerId = window.setInterval(() => {
      if (mySession !== session || state !== "running") return;
      timeLeft -= 1;
      if (timeLeft <= 0) {
        timeLeft = 0;
        updateStats();
        endGame();
        return;
      }
      updateStats();
    }, 1000);
  }

  function start() {
    session += 1;
    stopTimer();
    score = 0;
    level = 0;
    timeLeft = GAME_TIME;
    best = api.getBest();
    state = "running";
    msgEl.textContent = "One tile has a slightly different shade.";
    buildRound();
    updateStats();
    api.hideOverlay();
    startTimer();
  }

  function endGame() {
    if (state === "over") return;
    state = "over";
    stopTimer();
    const result = score > 0 ? api.submitBest(score) : { best, isNew: false };
    best = result.best;
    updateStats();
    if (result.isNew && score > 0) confetti(stage, { count: 36, duration: 1900 });
    sfx(result.isNew && score > 0 ? "win" : score > 0 ? "pop" : "lose");
    api.showOverlay({
      eyebrow: result.isNew && score > 0 ? "New best!" : "Time is up!",
      title: score > 0 ? `${score} points` : "No points yet",
      text:
        score > 0
          ? `You spotted ${level} odd ${level === 1 ? "tile" : "tiles"} in 30 seconds. Best: ${best} points. Try again for a sharper eye?`
          : "Look for the tile whose colour is a little lighter or darker than the rest. You have 30 seconds.",
      button: "Play again"
    });
  }

  function onBoardClick(e) {
    const tile = e.target.closest(".shade-tile");
    if (!tile || state !== "running") return;
    const index = Number(tile.dataset.index);
    if (!Number.isInteger(index)) return;

    if (index === oddIndex) {
      const pos = centerOf(stage, tile);
      score += 10;
      level += 1;
      msgEl.textContent = "Found it! Here comes the next one…";
      msgEl.classList.remove("is-bad");
      sfx(level % 5 === 0 ? "combo" : "good");
      burst(stage, pos.x, pos.y, { colors: ["#3ddc97", "#ffc93c", "#fff8ec"], count: 12, power: 56, size: 8 });
      floatText(stage, pos.x, pos.y - 4, "+10", { color: "#1f8a5c", size: 20 });
      updateStats();
      buildRound();
    } else {
      const pos = centerOf(stage, tile);
      score = Math.max(0, score - 5);
      msgEl.textContent = "Not that one. Look for the slightly lighter or darker tile.";
      msgEl.classList.add("is-bad");
      sfx("bad");
      flash(stage, "rgba(255, 90, 71, .16)", 220);
      shake(stage, { intensity: 4, duration: 200 });
      burst(stage, pos.x, pos.y, { colors: ["#ff5a47", "#ffc93c"], count: 8, power: 42, size: 6 });
      floatText(stage, pos.x, pos.y - 4, "−5", { color: "#c8321f", size: 18 });
      updateStats();
      if (typeof tile.animate === "function") {
        tile.animate(
          [
            { transform: "translateX(0)" },
            { transform: "translateX(-4px)" },
            { transform: "translateX(4px)" },
            { transform: "translateX(0)" }
          ],
          { duration: 220, easing: "ease-out" }
        );
      }
    }
  }

  actions.overlay = () => {
    if (state === "ready" || state === "over") start();
  };
  actions.pause = () => {};
  actions.restart = () => {
    session += 1;
    start();
  };

  board.addEventListener("click", onBoardClick);

  // Initial view behind the "Start game" card.
  state = "ready";
  best = api.getBest();
  level = 0;
  score = 0;
  buildRound();
  updateStats();
  api.setPause(null);
  api.setRestart("Restart");
  api.showOverlay({
    eyebrow: "Eyesight challenge",
    title: "Odd Shade",
    text: "One tile in the grid has a slightly different shade. Tap it to score 10 points and move on to a bigger grid. A wrong tap costs 5 points. You have 30 seconds!",
    button: "Start game"
  });

  return function cleanup() {
    session += 1;
    stopTimer();
  };
}
