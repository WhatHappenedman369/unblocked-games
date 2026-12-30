// Minesweeper — clear an 8 × 8 field with 10 hidden mines. First tap is always safe.
import { burst, celebrate, centerOf, flash, pulse, sfx, shake } from "./fx.js";

const SIZE = 8;
const COUNT = SIZE * SIZE;
const MINES = 10;
const SAFE_SQUARES = COUNT - MINES;

export default function mountMinesweeper({ stage, api, actions }) {
  stage.dataset.game = "minesweeper";
  stage.innerHTML = `
    <div class="mine-wrap">
      <div class="mine-toolbar">
        <button class="mine-flag-toggle" type="button" data-flag aria-pressed="false">
          <span aria-hidden="true">🚩</span> <span data-flag-label>Flag mode: off</span>
        </button>
        <span class="mine-hint">Right-click also flags a square</span>
      </div>
      <div class="mine-board" data-board role="grid" aria-label="Minesweeper board, 8 by 8, with 10 mines. First tap is always safe."></div>
    </div>
  `;

  const board = stage.querySelector("[data-board]");
  const flagBtn = stage.querySelector("[data-flag]");
  const flagLabel = stage.querySelector("[data-flag-label]");

  const buttons = [];
  for (let i = 0; i < COUNT; i += 1) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "mine-cell";
    btn.dataset.index = String(i);
    board.append(btn);
    buttons.push(btn);
  }

  let mines = Array(COUNT).fill(false);
  let numbers = Array(COUNT).fill(0);
  let revealed = Array(COUNT).fill(false);
  let flagged = Array(COUNT).fill(false);
  let minesPlaced = false;
  let revealedCount = 0;
  let seconds = 0;
  let best = api.getBest();
  let flagMode = false;
  let state = "ready"; // ready | running | over
  let timerId = 0;
  let endTimeout = 0;
  let session = 0;
  let explodedIndex = -1;

  function neighbors(index) {
    const r = Math.floor(index / SIZE);
    const c = index % SIZE;
    const list = [];
    for (let dr = -1; dr <= 1; dr += 1) {
      for (let dc = -1; dc <= 1; dc += 1) {
        if (dr === 0 && dc === 0) continue;
        const nr = r + dr;
        const nc = c + dc;
        if (nr >= 0 && nr < SIZE && nc >= 0 && nc < SIZE) list.push(nr * SIZE + nc);
      }
    }
    return list;
  }

  function updateStats() {
    const flags = flagged.filter(Boolean).length;
    api.setStats([
      { label: "Mines", value: Math.max(0, MINES - flags) },
      { label: "Time", value: `${seconds}s` },
      { label: "Best", value: best === null ? "—" : `${best}s` }
    ]);
  }

  function setFlagMode(on) {
    flagMode = on;
    flagBtn.setAttribute("aria-pressed", String(on));
    flagBtn.classList.toggle("is-on", on);
    flagLabel.textContent = `Flag mode: ${on ? "on" : "off"}`;
  }

  function render() {
    for (let i = 0; i < COUNT; i += 1) {
      const btn = buttons[i];
      btn.className = "mine-cell";
      btn.textContent = "";
      delete btn.dataset.num;
      const r = Math.floor(i / SIZE) + 1;
      const c = (i % SIZE) + 1;

      if (revealed[i]) {
        btn.classList.add("is-revealed");
        if (mines[i]) {
          btn.classList.add("is-mine");
          btn.textContent = i === explodedIndex ? "💥" : "💣";
          btn.setAttribute("aria-label", `Row ${r}, column ${c}: mine`);
        } else {
          const n = numbers[i];
          if (n > 0) {
            btn.textContent = String(n);
            btn.dataset.num = String(n);
            btn.setAttribute("aria-label", `Row ${r}, column ${c}: ${n} nearby ${n === 1 ? "mine" : "mines"}`);
          } else {
            btn.setAttribute("aria-label", `Row ${r}, column ${c}: empty`);
          }
        }
      } else if (flagged[i]) {
        btn.classList.add("is-flagged");
        btn.textContent = "🚩";
        btn.setAttribute("aria-label", `Row ${r}, column ${c}: flagged`);
      } else {
        btn.setAttribute("aria-label", `Row ${r}, column ${c}: hidden`);
      }
    }
  }

  function placeMines(safeIndex) {
    const blocked = new Set([safeIndex, ...neighbors(safeIndex)]);
    const pool = [];
    for (let i = 0; i < COUNT; i += 1) if (!blocked.has(i)) pool.push(i);
    for (let i = pool.length - 1; i > 0; i -= 1) {
      const j = Math.floor(Math.random() * (i + 1));
      [pool[i], pool[j]] = [pool[j], pool[i]];
    }
    const chosen = pool.slice(0, MINES);
    mines = Array(COUNT).fill(false);
    for (const index of chosen) mines[index] = true;
    numbers = Array(COUNT).fill(0);
    for (let i = 0; i < COUNT; i += 1) {
      if (mines[i]) continue;
      numbers[i] = neighbors(i).filter((n) => mines[n]).length;
    }
    minesPlaced = true;
  }

  function startTimer() {
    if (timerId) return;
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

  function reset() {
    window.clearTimeout(endTimeout);
    stopTimer();
    mines = Array(COUNT).fill(false);
    numbers = Array(COUNT).fill(0);
    revealed = Array(COUNT).fill(false);
    flagged = Array(COUNT).fill(false);
    minesPlaced = false;
    revealedCount = 0;
    seconds = 0;
    explodedIndex = -1;
    setFlagMode(false);
    render();
    updateStats();
  }

  function start() {
    session += 1;
    state = "running";
    best = api.getBest();
    reset();
    api.hideOverlay();
  }

  function finish(won, clickedIndex) {
    state = "over";
    stopTimer();
    if (!won) {
      explodedIndex = clickedIndex;
      for (let i = 0; i < COUNT; i += 1) {
        if (mines[i]) revealed[i] = true;
      }
    }
    render();
    if (!won) {
      const boomPos = centerOf(stage, buttons[clickedIndex]);
      flash(stage, "rgba(255, 90, 71, 0.5)", 340);
      shake(stage, { intensity: 8, duration: 340 });
      burst(stage, boomPos.x, boomPos.y, {
        count: 24,
        colors: ["#ff5a47", "#ffc93c", "#ff8a4c", "#14213d"],
        power: 100,
        size: 10,
        shape: "square",
        duration: 760
      });
      sfx("hit");
    }
    const finalSeconds = Math.max(1, seconds);
    let result = { best, isNew: false };
    if (won) {
      result = api.submitBest(finalSeconds);
      best = result.best;
      updateStats();
      const boardPos = centerOf(stage, board);
      celebrate(stage);
      burst(stage, boardPos.x, boardPos.y, {
        count: 24,
        colors: ["#3ddc97", "#57c7f2", "#ffc93c", "#fff8ec"],
        power: 95,
        size: 8,
        shape: "square"
      });
    }
    const mySession = session;
    const found = revealedCount;
    endTimeout = window.setTimeout(() => {
      if (mySession !== session) return;
      if (won) {
        api.showOverlay({
          eyebrow: result.isNew ? "New best!" : "Board cleared!",
          title: `${finalSeconds}s`,
          text: `You uncovered all ${SAFE_SQUARES} safe squares in ${finalSeconds} ${finalSeconds === 1 ? "second" : "seconds"}. Best: ${best}s.`,
          button: "Play again"
        });
      } else {
        api.showOverlay({
          eyebrow: "Boom!",
          title: "Mine hit",
          text: `You uncovered ${found} of ${SAFE_SQUARES} safe squares. The numbers count mines in the eight squares around them. Ready for another go?`,
          button: "Try again"
        });
      }
    }, won ? 150 : 420);
  }

  function revealAt(index) {
    if (state !== "running" || revealed[index] || flagged[index]) return;
    if (!minesPlaced) {
      placeMines(index);
      startTimer();
    }
    if (mines[index]) {
      finish(false, index);
      return;
    }

    const stack = [index];
    while (stack.length) {
      const i = stack.pop();
      if (revealed[i] || flagged[i]) continue;
      revealed[i] = true;
      revealedCount += 1;
      if (numbers[i] === 0) {
        for (const n of neighbors(i)) {
          if (!revealed[n] && !flagged[n] && !mines[n]) stack.push(n);
        }
      }
    }
    render();
    sfx("step");
    const revealPos = centerOf(stage, buttons[index]);
    burst(stage, revealPos.x, revealPos.y, {
      count: 5,
      colors: ["#57c7f2", "#fff8ec", "#3ddc97"],
      power: 24,
      size: 4,
      duration: 420
    });
    if (revealedCount === SAFE_SQUARES) finish(true, -1);
  }

  function toggleFlag(index) {
    if (state !== "running" || revealed[index]) return;
    flagged[index] = !flagged[index];
    render();
    updateStats();
    sfx(flagged[index] ? "place" : "step");
    if (flagged[index]) {
      const pos = centerOf(stage, buttons[index]);
      pulse(buttons[index], "fx-pop");
      burst(stage, pos.x, pos.y, {
        count: 6,
        colors: ["#ff5a47", "#ffc93c", "#fff8ec"],
        power: 30,
        size: 5,
        duration: 460
      });
    }
  }

  function onBoardClick(e) {
    const btn = e.target.closest(".mine-cell");
    if (!btn || state !== "running") return;
    const index = Number(btn.dataset.index);
    if (!Number.isInteger(index) || index < 0 || index >= COUNT) return;
    if (flagMode) toggleFlag(index);
    else revealAt(index);
  }

  function onBoardContext(e) {
    const btn = e.target.closest(".mine-cell");
    if (!btn) return;
    e.preventDefault();
    if (state !== "running") return;
    toggleFlag(Number(btn.dataset.index));
  }

  actions.overlay = () => {
    if (state === "ready" || state === "over") start();
  };
  actions.pause = () => {};
  actions.restart = () => {
    start();
  };

  board.addEventListener("click", onBoardClick);
  board.addEventListener("contextmenu", onBoardContext);
  flagBtn.addEventListener("click", () => {
    setFlagMode(!flagMode);
    sfx("tap");
  });

  // Initial view behind the "Start game" card.
  state = "ready";
  best = api.getBest();
  reset();
  api.setPause(null);
  api.setRestart("Restart");
  api.showOverlay({
    eyebrow: "Classic puzzle",
    title: "Minesweeper",
    text: "Clear all 54 safe squares without tapping a mine. Your first tap is always safe. Numbers tell you how many mines touch that square. Use Flag mode or right-click to mark a mine.",
    button: "Start game"
  });

  return function cleanup() {
    session += 1;
    window.clearTimeout(endTimeout);
    stopTimer();
  };
}
