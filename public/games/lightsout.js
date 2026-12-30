// Lights Out — a 5 × 5 puzzle. Every tap flips a light and its neighbors.
import { formatTime, shuffle } from "./shared.js";
import { burst, celebrate, centerOf, pulse, sfx } from "./fx.js";

const SIZE = 5;
const COUNT = SIZE * SIZE;
const PUZZLE_PRESSES = 8;

export default function mountLightsOut({ stage, api, actions }) {
  stage.dataset.game = "lightsout";
  stage.innerHTML = `
    <div class="lights-wrap">
      <div class="lights-board" role="group" aria-label="Lights Out board, five by five. Turn off every light."></div>
    </div>
  `;
  const board = stage.querySelector(".lights-board");

  const buttons = [];
  for (let i = 0; i < COUNT; i += 1) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "light-cell";
    btn.dataset.index = String(i);
    board.append(btn);
    buttons.push(btn);
  }

  let cells = Array(COUNT).fill(false);
  let moves = 0;
  let seconds = 0;
  let best = api.getBest();
  let state = "ready"; // ready | running | over
  let timerStarted = false;
  let timerId = 0;
  let winTimeout = 0;
  let session = 0;

  function isOn(r, c) {
    return cells[r * SIZE + c];
  }

  function toggleAt(r, c) {
    cells[r * SIZE + c] = !cells[r * SIZE + c];
  }

  function press(index) {
    const r = Math.floor(index / SIZE);
    const c = index % SIZE;
    toggleAt(r, c);
    if (r > 0) toggleAt(r - 1, c);
    if (r < SIZE - 1) toggleAt(r + 1, c);
    if (c > 0) toggleAt(r, c - 1);
    if (c < SIZE - 1) toggleAt(r, c + 1);
  }

  function updateStats() {
    api.setStats([
      { label: "Moves", value: moves },
      { label: "Time", value: formatTime(seconds) },
      { label: "Best", value: best ? `${best} moves` : "—" }
    ]);
  }

  function render() {
    for (let i = 0; i < COUNT; i += 1) {
      const r = Math.floor(i / SIZE);
      const c = i % SIZE;
      const btn = buttons[i];
      const on = cells[i];
      btn.classList.toggle("is-on", on);
      btn.classList.remove("is-won");
      btn.setAttribute("aria-pressed", String(on));
      btn.setAttribute("aria-label", `Row ${r + 1}, column ${c + 1}, light ${on ? "on" : "off"}`);
    }
  }

  function buildPuzzle() {
    let attempts = 0;
    do {
      cells = Array(COUNT).fill(false);
      const picks = shuffle(Array.from({ length: COUNT }, (_, i) => i)).slice(0, PUZZLE_PRESSES);
      for (const index of picks) press(index);
      attempts += 1;
    } while (!cells.some(Boolean) && attempts < 12);

    moves = 0;
    seconds = 0;
    timerStarted = false;
    render();
    updateStats();
  }

  function startTimer() {
    if (timerStarted) return;
    timerStarted = true;
    timerId = window.setInterval(() => {
      if (state !== "running") return;
      seconds += 1;
      updateStats();
    }, 1000);
  }

  function stopTimer() {
    window.clearInterval(timerId);
    timerId = 0;
  }

  function start() {
    session += 1;
    window.clearTimeout(winTimeout);
    stopTimer();
    state = "running";
    best = api.getBest();
    buildPuzzle();
    api.hideOverlay();
  }

  function win() {
    state = "over";
    stopTimer();
    const result = api.submitBest(moves);
    best = result.best;
    updateStats();
    for (const btn of buttons) btn.classList.add("is-won");
    const boardPos = centerOf(stage, board);
    celebrate(stage);
    burst(stage, boardPos.x, boardPos.y, {
      count: 24,
      power: 95,
      size: 8,
      shape: "square",
      colors: ["#ffc93c", "#fff3c4", "#57c7f2", "#3ddc97"]
    });

    const mySession = session;
    const finalMoves = moves;
    const finalTime = seconds;
    winTimeout = window.setTimeout(() => {
      if (mySession !== session) return;
      api.showOverlay({
        eyebrow: result.isNew ? "New best!" : "Lights out!",
        title: `${finalMoves} ${finalMoves === 1 ? "move" : "moves"} · ${formatTime(finalTime)}`,
        text: result.isNew
          ? "You switched off every light and set a new best. Ready for a fresh puzzle?"
          : `Every light is off. Best: ${best} moves.`,
        button: "New puzzle"
      });
    }, 420);
  }

  function onBoardClick(e) {
    const btn = e.target.closest(".light-cell");
    if (!btn || state !== "running") return;
    const index = Number(btn.dataset.index);
    if (index < 0 || index >= COUNT) return;

    if (!timerStarted) startTimer();
    press(index);
    moves += 1;
    render();
    updateStats();
    sfx("flip");
    const pos = centerOf(stage, btn);
    pulse(btn, "fx-pop");
    burst(stage, pos.x, pos.y, {
      count: 7,
      colors: ["#ffc93c", "#fff3c4", "#57c7f2"],
      power: 36,
      size: 5,
      duration: 520
    });

    if (!cells.some(Boolean)) win();
  }

  function overlayAction() {
    if (state === "ready" || state === "over") start();
  }

  actions.overlay = overlayAction;
  actions.pause = () => {};
  actions.restart = () => {
    session += 1;
    window.clearTimeout(winTimeout);
    stopTimer();
    start();
  };

  board.addEventListener("click", onBoardClick);

  // Initial view behind the "Start game" card.
  state = "ready";
  best = api.getBest();
  buildPuzzle();
  api.setPause(null);
  api.setRestart("Restart");
  api.showOverlay({
    eyebrow: "Light puzzle",
    title: "Lights Out",
    text: "Tap a light to flip it and the lights directly above, below, left, and right. Turn every light off to win.",
    button: "Start game"
  });

  return function cleanup() {
    session += 1;
    window.clearTimeout(winTimeout);
    stopTimer();
  };
}
