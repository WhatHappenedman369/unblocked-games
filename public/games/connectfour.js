// Connect Four — drop discs, line up four, and beat a careful computer.
import { sfx, burst, centerOf, shake, confetti, prefersReducedMotion } from "./fx.js";

const COLS = 7;
const ROWS = 6;
const PLAYER = 1;
const AI = 2;
const DIRS = [
  [1, 0],
  [0, 1],
  [1, 1],
  [1, -1]
];
const MOVE_ORDER = [3, 2, 4, 1, 5, 0, 6];
const AI_DEPTH = 4;

const WINDOWS = (() => {
  const list = [];
  for (let c = 0; c < COLS; c += 1) {
    for (let r = 0; r < ROWS; r += 1) {
      for (const [dc, dr] of DIRS) {
        const endC = c + dc * 3;
        const endR = r + dr * 3;
        if (endC < 0 || endC >= COLS || endR < 0 || endR >= ROWS) continue;
        const cells = [];
        for (let k = 0; k < 4; k += 1) cells.push([c + dc * k, r + dr * k]);
        list.push(cells);
      }
    }
  }
  return list;
})();

function emptyBoard() {
  return Array.from({ length: COLS }, () => Array(ROWS).fill(0));
}

function findWinner(board) {
  for (let c = 0; c < COLS; c += 1) {
    for (let r = 0; r < ROWS; r += 1) {
      const p = board[c][r];
      if (!p) continue;
      for (const [dc, dr] of DIRS) {
        const cells = [[c, r]];
        for (let k = 1; k < 4; k += 1) {
          const nc = c + dc * k;
          const nr = r + dr * k;
          if (nc < 0 || nc >= COLS || nr < 0 || nr >= ROWS || board[nc][nr] !== p) break;
          cells.push([nc, nr]);
        }
        if (cells.length === 4) return { player: p, cells };
      }
    }
  }
  return null;
}

function isWinningMove(board, c, r, p) {
  for (const [dc, dr] of DIRS) {
    let count = 1;
    for (const sign of [1, -1]) {
      let nc = c + dc * sign;
      let nr = r + dr * sign;
      while (nc >= 0 && nc < COLS && nr >= 0 && nr < ROWS && board[nc][nr] === p) {
        count += 1;
        nc += dc * sign;
        nr += dr * sign;
      }
    }
    if (count >= 4) return true;
  }
  return false;
}

function boardFull(heights) {
  for (let c = 0; c < COLS; c += 1) if (heights[c] < ROWS) return false;
  return true;
}

function scoreBoard(board) {
  let score = 0;
  for (let c = 0; c < COLS; c += 1) {
    for (let r = 0; r < ROWS; r += 1) {
      if (board[c][r] === AI) {
        if (c === 3) score += 6;
        else if (c === 2 || c === 4) score += 3;
      }
    }
  }
  for (const win of WINDOWS) {
    let mine = 0;
    let theirs = 0;
    for (const [c, r] of win) {
      const v = board[c][r];
      if (v === AI) mine += 1;
      else if (v === PLAYER) theirs += 1;
    }
    if (mine && theirs) continue;
    if (mine === 4) score += 100000;
    else if (mine === 3) score += 60;
    else if (mine === 2) score += 8;
    else if (theirs === 4) score -= 100000;
    else if (theirs === 3) score -= 75;
    else if (theirs === 2) score -= 10;
  }
  return score;
}

function immediateWin(board, heights, player) {
  for (const c of MOVE_ORDER) {
    if (heights[c] >= ROWS) continue;
    const r = heights[c];
    board[c][r] = player;
    const won = isWinningMove(board, c, r, player);
    board[c][r] = 0;
    if (won) return c;
  }
  return -1;
}

function search(board, heights, depth, alpha, beta, maximizing) {
  if (depth === 0) return scoreBoard(board);
  const moves = MOVE_ORDER.filter((c) => heights[c] < ROWS);
  if (!moves.length) return scoreBoard(board);

  if (maximizing) {
    let best = -Infinity;
    for (const c of moves) {
      const r = heights[c];
      board[c][r] = AI;
      heights[c] += 1;
      const value = isWinningMove(board, c, r, AI)
        ? 1000000 + depth
        : search(board, heights, depth - 1, alpha, beta, false);
      heights[c] -= 1;
      board[c][r] = 0;
      if (value > best) best = value;
      if (best > alpha) alpha = best;
      if (alpha >= beta) break;
    }
    return best;
  }

  let best = Infinity;
  for (const c of moves) {
    const r = heights[c];
    board[c][r] = PLAYER;
    heights[c] += 1;
    const value = isWinningMove(board, c, r, PLAYER)
      ? -1000000 - depth
      : search(board, heights, depth - 1, alpha, beta, true);
    heights[c] -= 1;
    board[c][r] = 0;
    if (value < best) best = value;
    if (best < beta) beta = best;
    if (alpha >= beta) break;
  }
  return best;
}

function pickAiColumn(board, heights) {
  const b = board.map((col) => col.slice());
  const h = heights.slice();

  const winNow = immediateWin(b, h, AI);
  if (winNow >= 0) return winNow;
  const block = immediateWin(b, h, PLAYER);
  if (block >= 0) return block;

  let bestScore = -Infinity;
  let bestCols = [];
  for (const c of MOVE_ORDER) {
    if (h[c] >= ROWS) continue;
    const r = h[c];
    b[c][r] = AI;
    h[c] += 1;
    const value = search(b, h, AI_DEPTH - 1, -Infinity, Infinity, false);
    h[c] -= 1;
    b[c][r] = 0;
    if (value > bestScore + 0.001) {
      bestScore = value;
      bestCols = [c];
    } else if (Math.abs(value - bestScore) <= 0.001) {
      bestCols.push(c);
    }
  }
  if (!bestCols.length) return heights.findIndex((n) => n < ROWS);
  return bestCols[Math.floor(Math.random() * bestCols.length)];
}

export default function mountConnectFour({ stage, api, actions }) {
  stage.dataset.game = "connectfour";
  stage.innerHTML = `
    <div class="c4-wrap">
      <p class="c4-status" data-status role="status">Your turn — drop a coral disc.</p>
      <div class="c4-board" data-board>
        <div class="c4-cols" data-cols role="group" aria-label="Choose a column">
          ${Array.from(
            { length: COLS },
            (_, c) =>
              `<button class="c4-col" type="button" data-col="${c}" aria-label="Drop a disc in column ${c + 1}"><span class="c4-arrow" aria-hidden="true">▼</span></button>`
          ).join("")}
        </div>
        <div class="c4-grid" data-grid role="group" aria-label="Connect Four grid. Six rows and seven columns.">
          ${Array.from({ length: ROWS * COLS }, (_, i) => {
            const vr = Math.floor(i / COLS);
            const c = i % COLS;
            const r = ROWS - 1 - vr;
            return `<div class="c4-cell" data-col="${c}" data-row="${r}" data-slot="${c * ROWS + r}"></div>`;
          }).join("")}
        </div>
      </div>
    </div>
  `;

  const wrap = stage.querySelector(".c4-wrap");
  const statusEl = stage.querySelector("[data-status]");
  const gridEl = stage.querySelector("[data-grid]");
  const colBtns = [...stage.querySelectorAll(".c4-col")];

  const cellEls = Array.from({ length: COLS }, () => Array(ROWS).fill(null));
  stage.querySelectorAll(".c4-cell").forEach((cell) => {
    cellEls[Number(cell.dataset.col)][Number(cell.dataset.row)] = cell;
  });

  let board = emptyBoard();
  let heights = Array(COLS).fill(0);
  let streak = 0;
  let wins = 0;
  let best = api.getBest();
  let state = "ready"; // ready | running | over
  let busy = false;
  let session = 0;
  let destroyed = false;
  const timers = new Set();

  function clearTimers() {
    for (const id of timers) window.clearTimeout(id);
    timers.clear();
  }

  function later(fn, ms) {
    const mySession = session;
    const id = window.setTimeout(() => {
      timers.delete(id);
      if (destroyed || mySession !== session) return;
      fn();
    }, ms);
    timers.add(id);
    return id;
  }

  function setStatus(text, tone = "") {
    statusEl.textContent = text;
    statusEl.className = `c4-status${tone ? ` is-${tone}` : ""}`;
  }

  function updateStats() {
    api.setStats([
      { label: "Streak", value: streak },
      { label: "Wins", value: wins },
      { label: "Best", value: best === null ? "—" : `${best} ${best === 1 ? "win" : "wins"}` }
    ]);
  }

  function updateControls() {
    const canPlay = state === "running" && !busy;
    colBtns.forEach((btn, c) => {
      btn.disabled = !canPlay || heights[c] >= ROWS;
    });
  }

  function clearBoard() {
    for (let c = 0; c < COLS; c += 1) {
      for (let r = 0; r < ROWS; r += 1) {
        const cell = cellEls[c][r];
        cell.replaceChildren();
        cell.classList.remove("is-win", "is-dropping");
      }
    }
  }

  function addDisc(c, r, player) {
    const cell = cellEls[c][r];
    if (!cell) return null;
    const disc = document.createElement("span");
    disc.className = `c4-disc ${player === PLAYER ? "c4-disc-red" : "c4-disc-yellow"}`;
    if (!prefersReducedMotion()) {
      const cellHeight = cell.getBoundingClientRect().height || 40;
      const visualRow = ROWS - 1 - r;
      const fall = Math.round(cellHeight * (visualRow + 1.35));
      disc.style.setProperty("--c4-fall", `${fall}px`);
      disc.classList.add("is-dropping");
    }
    cell.append(disc);
    return disc;
  }

  function placeDisc(c, player) {
    const r = heights[c];
    if (r >= ROWS) return -1;
    board[c][r] = player;
    heights[c] += 1;
    addDisc(c, r, player);
    return r;
  }

  function highlightWin(win) {
    for (const [c, r] of win.cells) cellEls[c][r].classList.add("is-win");
  }

  function start() {
    session += 1;
    clearTimers();
    board = emptyBoard();
    heights = Array(COLS).fill(0);
    busy = false;
    state = "running";
    best = api.getBest();
    clearBoard();
    updateStats();
    setStatus("Your turn — drop a coral disc.");
    updateControls();
    api.hideOverlay();
    sfx("whoosh");
  }

  function finish(outcome, win) {
    state = "over";
    busy = false;
    updateControls();
    const mySession = session;
    let spec;
    let delay = 520;

    if (outcome === "win") {
      streak += 1;
      wins += 1;
      const result = api.submitBest(streak);
      best = result.best;
      updateStats();
      highlightWin(win);
      setStatus("You lined up four!", "win");
      sfx("good");
      if (!prefersReducedMotion()) {
        confetti(stage, { count: 46 });
        for (const [c, r] of win.cells) {
          const disc = cellEls[c][r].querySelector(".c4-disc");
          if (!disc) continue;
          const pos = centerOf(stage, disc);
          burst(stage, pos.x, pos.y, {
            count: 8,
            colors: ["#ff5a47", "#ffc93c", "#fff8ec"],
            power: 46,
            size: 7
          });
        }
      }
      spec = {
        eyebrow: result.isNew ? "New best!" : "You win!",
        title: `Streak: ${streak}`,
        text: result.isNew
          ? "You beat the computer and set a new best streak. Keep it going!"
          : `You beat the computer. Best streak: ${best}.`,
        button: "Play again"
      };
      delay = 680;
    } else if (outcome === "lose") {
      streak = 0;
      updateStats();
      if (win) highlightWin(win);
      setStatus("The computer lined up four.", "lose");
      sfx("bad");
      shake(wrap, { intensity: 5, duration: 280 });
      spec = {
        eyebrow: "Computer wins",
        title: "Good game",
        text: `The computer lined up four this time. Best streak: ${best ?? 0}. Try again?`,
        button: "Play again"
      };
    } else {
      updateStats();
      setStatus("It's a draw.", "draw");
      sfx("click");
      spec = {
        eyebrow: "It's a draw",
        title: "So close",
        text: `Nobody lined up four. Best streak: ${best ?? 0}. Ready for another round?`,
        button: "Play again"
      };
    }

    later(() => {
      if (mySession !== session) return;
      api.showOverlay(spec);
    }, delay);
  }

  function afterPlayerMove(c, r) {
    const win = findWinner(board);
    if (win) {
      finish("win", win);
      return;
    }
    if (boardFull(heights)) {
      finish("draw");
      return;
    }
    busy = true;
    updateControls();
    setStatus("Computer is thinking…");
    later(aiTurn, 380);
  }

  function aiTurn() {
    if (state !== "running") return;
    const c = pickAiColumn(board, heights);
    if (c < 0 || heights[c] >= ROWS) {
      finish("draw");
      return;
    }
    const r = placeDisc(c, AI);
    sfx("place");
    if (r >= 0) {
      const disc = cellEls[c][r].querySelector(".c4-disc");
      if (disc && !prefersReducedMotion()) {
        later(() => {
          if (disc.isConnected) {
            const pos = centerOf(stage, disc);
            burst(stage, pos.x, pos.y, {
              count: 5,
              colors: ["#ffc93c", "#fff8ec"],
              power: 26,
              size: 5,
              gravity: 14
            });
          }
        }, 260);
      }
    }
    updateStats();

    const win = findWinner(board);
    if (win) {
      finish("lose", win);
      return;
    }
    if (boardFull(heights)) {
      finish("draw");
      return;
    }
    busy = false;
    setStatus("Your turn — drop a coral disc.");
    updateControls();
  }

  function onColumnPick(c) {
    if (state !== "running" || busy) return;
    if (!Number.isInteger(c) || c < 0 || c >= COLS || heights[c] >= ROWS) return;
    busy = true;
    updateControls();
    const r = placeDisc(c, PLAYER);
    sfx("drop");
    if (r >= 0) {
      const disc = cellEls[c][r].querySelector(".c4-disc");
      if (disc && !prefersReducedMotion()) {
        const pos = centerOf(stage, cellEls[c][r]);
        burst(stage, pos.x, pos.y, {
          count: 6,
          colors: ["#ff5a47", "#fff8ec", "#ffc93c"],
          power: 30,
          size: 5,
          gravity: 18
        });
      }
    }
    updateStats();
    afterPlayerMove(c, r);
  }

  colBtns.forEach((btn) => {
    btn.addEventListener("click", () => onColumnPick(Number(btn.dataset.col)));
  });

  gridEl.addEventListener("click", (e) => {
    const cell = e.target.closest(".c4-cell");
    if (!cell) return;
    onColumnPick(Number(cell.dataset.col));
  });

  actions.overlay = () => {
    if (state === "ready" || state === "over") start();
  };
  actions.pause = () => {};
  actions.restart = () => {
    streak = 0;
    wins = 0;
    start();
  };

  // Initial view behind the intro card.
  state = "ready";
  best = api.getBest();
  updateStats();
  updateControls();
  api.setPause(null);
  api.setRestart("Restart");
  api.showOverlay({
    eyebrow: "Strategy game",
    title: "Connect Four",
    text: "Pick a column and drop a disc. Line up four in a row — across, down, or diagonally — before the computer does. Each win adds to your streak.",
    button: "Start game"
  });

  return function cleanup() {
    destroyed = true;
    session += 1;
    clearTimers();
  };
}
