// Reversi — flip the board against a computer that likes corners and mobility.
import { sfx, burst, centerOf, shake, confetti, prefersReducedMotion } from "./fx.js";

const SIZE = 8;
const PLAYER = 1;
const AI = 2;
const DIRECTIONS = [
  [-1, -1],
  [-1, 0],
  [-1, 1],
  [0, -1],
  [0, 1],
  [1, -1],
  [1, 0],
  [1, 1]
];

// Corner = great, square next to a corner = risky, edges = good.
const WEIGHTS = [
  [120, -20, 20, 5, 5, 20, -20, 120],
  [-20, -40, -5, -5, -5, -5, -40, -20],
  [20, -5, 15, 3, 3, 15, -5, 20],
  [5, -5, 3, 3, 3, 3, -5, 5],
  [5, -5, 3, 3, 3, 3, -5, 5],
  [20, -5, 15, 3, 3, 15, -5, 20],
  [-20, -40, -5, -5, -5, -5, -40, -20],
  [120, -20, 20, 5, 5, 20, -20, 120]
];

function emptyGrid() {
  return Array.from({ length: SIZE }, () => Array(SIZE).fill(0));
}

function inside(r, c) {
  return r >= 0 && r < SIZE && c >= 0 && c < SIZE;
}

function flipsFor(grid, r, c, player) {
  if (!inside(r, c) || grid[r][c] !== 0) return null;
  const opponent = player === PLAYER ? AI : PLAYER;
  const flips = [];
  for (const [dr, dc] of DIRECTIONS) {
    let rr = r + dr;
    let cc = c + dc;
    const line = [];
    while (inside(rr, cc) && grid[rr][cc] === opponent) {
      line.push([rr, cc]);
      rr += dr;
      cc += dc;
    }
    if (line.length && inside(rr, cc) && grid[rr][cc] === player) {
      for (const item of line) flips.push(item);
    }
  }
  return flips.length ? flips : null;
}

function applyMove(grid, r, c, player) {
  const flips = flipsFor(grid, r, c, player);
  if (!flips) return null;
  grid[r][c] = player;
  for (const [fr, fc] of flips) grid[fr][fc] = player;
  return flips;
}

function legalMoves(grid, player) {
  const moves = [];
  for (let r = 0; r < SIZE; r += 1) {
    for (let c = 0; c < SIZE; c += 1) {
      const flips = flipsFor(grid, r, c, player);
      if (flips) moves.push({ r, c, flips });
    }
  }
  return moves;
}

function countDiscs(grid) {
  let you = 0;
  let ai = 0;
  for (let r = 0; r < SIZE; r += 1) {
    for (let c = 0; c < SIZE; c += 1) {
      if (grid[r][c] === PLAYER) you += 1;
      else if (grid[r][c] === AI) ai += 1;
    }
  }
  return { you, ai };
}

function cloneGrid(grid) {
  return grid.map((row) => row.slice());
}

function evaluate(grid) {
  let positional = 0;
  let aiCount = 0;
  let playerCount = 0;
  for (let r = 0; r < SIZE; r += 1) {
    for (let c = 0; c < SIZE; c += 1) {
      const v = grid[r][c];
      if (v === AI) {
        positional += WEIGHTS[r][c];
        aiCount += 1;
      } else if (v === PLAYER) {
        positional -= WEIGHTS[r][c];
        playerCount += 1;
      }
    }
  }
  const aiMoves = legalMoves(grid, AI).length;
  const playerMoves = legalMoves(grid, PLAYER).length;
  return positional + (aiMoves - playerMoves) * 5 + (aiCount - playerCount) * 1.5;
}

function finalScore(grid) {
  const { you, ai } = countDiscs(grid);
  return (ai - you) * 1000;
}

// One move ahead, with the opponent's best reply in mind.
function pickAiMove(grid, moves) {
  let bestMove = moves[0];
  let bestScore = -Infinity;
  for (const move of moves) {
    const next = cloneGrid(grid);
    applyMove(next, move.r, move.c, AI);
    const replies = legalMoves(next, PLAYER);
    let score;
    if (!replies.length) {
      const more = legalMoves(next, AI);
      score = more.length ? evaluate(next) + 8 : finalScore(next);
    } else {
      let worst = Infinity;
      for (const reply of replies) {
        const after = cloneGrid(next);
        applyMove(after, reply.r, reply.c, PLAYER);
        const value = evaluate(after);
        if (value < worst) worst = value;
      }
      score = worst;
    }
    score += move.flips.length * 0.2;
    if (score > bestScore) {
      bestScore = score;
      bestMove = move;
    }
  }
  return bestMove;
}

export default function mountReversi({ stage, api, actions }) {
  stage.dataset.game = "reversi";
  stage.innerHTML = `
    <div class="rv-wrap">
      <div class="rv-scorebar" aria-label="Disc counts">
        <span class="rv-chip"><i class="rv-mini rv-mini-dark" aria-hidden="true"></i>You <b data-you>2</b></span>
        <span class="rv-chip"><i class="rv-mini rv-mini-light" aria-hidden="true"></i>Computer <b data-ai>2</b></span>
      </div>
      <p class="rv-status" data-status role="status">Your turn — place a disc on a glowing square.</p>
      <div class="rv-board" data-board role="group" aria-label="Reversi board. You are the dark discs. Only glowing squares are legal moves.">
        ${Array.from(
          { length: SIZE * SIZE },
          (_, i) => `<button class="rv-cell" type="button" data-cell="${i}"></button>`
        ).join("")}
      </div>
    </div>
  `;

  const wrap = stage.querySelector(".rv-wrap");
  const statusEl = stage.querySelector("[data-status]");
  const boardEl = stage.querySelector("[data-board]");
  const youEl = stage.querySelector("[data-you]");
  const aiEl = stage.querySelector("[data-ai]");
  const cells = [...stage.querySelectorAll(".rv-cell")];

  let grid = emptyGrid();
  let streak = 0;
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
    statusEl.className = `rv-status${tone ? ` is-${tone}` : ""}`;
  }

  function updateCounts() {
    const { you, ai } = countDiscs(grid);
    if (youEl) youEl.textContent = String(you);
    if (aiEl) aiEl.textContent = String(ai);
  }

  function updateStats() {
    const { you } = countDiscs(grid);
    api.setStats([
      { label: "Streak", value: streak },
      { label: "You", value: you },
      { label: "Best", value: best === null ? "—" : `${best} ${best === 1 ? "win" : "wins"}` }
    ]);
  }

  function cellLabel(r, c, v, legal) {
    if (v === PLAYER) return `Row ${r + 1}, column ${c + 1}, your disc`;
    if (v === AI) return `Row ${r + 1}, column ${c + 1}, computer disc`;
    return legal
      ? `Row ${r + 1}, column ${c + 1}, legal move`
      : `Row ${r + 1}, column ${c + 1}, empty`;
  }

  function renderBoard(anim = null, legal = []) {
    const legalSet = new Set(legal.map((m) => m.r * SIZE + m.c));
    for (let i = 0; i < SIZE * SIZE; i += 1) {
      const r = Math.floor(i / SIZE);
      const c = i % SIZE;
      const cell = cells[i];
      const v = grid[r][c];
      cell.classList.remove("is-win");
      let disc = cell.querySelector(".rv-disc");
      if (!v) {
        if (disc) disc.remove();
      } else {
        const base = v === PLAYER ? "rv-dark" : "rv-light";
        if (!disc) {
          disc = document.createElement("span");
          disc.className = `rv-disc ${base}`;
          cell.append(disc);
        } else if (!disc.classList.contains(base)) {
          disc.className = `rv-disc ${base}`;
        }
      }
      const legalHere = legalSet.has(i);
      cell.classList.toggle("is-legal", legalHere);
      cell.disabled = !legalHere;
      cell.setAttribute("aria-label", cellLabel(r, c, v, legalHere));
    }

    if (anim && anim.placed) {
      const disc = cells[anim.placed.r * SIZE + anim.placed.c].querySelector(".rv-disc");
      if (disc) disc.classList.add("is-placed");
    }
    if (anim && anim.flips) {
      anim.flips.forEach(([fr, fc], index) => {
        const disc = cells[fr * SIZE + fc].querySelector(".rv-disc");
        if (!disc) return;
        disc.style.setProperty("--rv-delay", `${index * 45}ms`);
        disc.classList.add("is-flipping");
      });
    }
  }

  function markWin(winner) {
    const target = winner === PLAYER ? "rv-dark" : "rv-light";
    for (const cell of cells) {
      const disc = cell.querySelector(".rv-disc");
      if (disc && disc.classList.contains(target)) cell.classList.add("is-win");
    }
  }

  function burstCell(cell, colors, count = 6) {
    if (prefersReducedMotion()) return;
    const pos = centerOf(stage, cell);
    burst(stage, pos.x, pos.y, { count, colors, power: 28, size: 5, gravity: 14 });
  }

  function start() {
    session += 1;
    clearTimers();
    grid = emptyGrid();
    grid[3][3] = PLAYER;
    grid[4][4] = PLAYER;
    grid[3][4] = AI;
    grid[4][3] = AI;
    busy = false;
    state = "running";
    best = api.getBest();
    for (const cell of cells) {
      cell.replaceChildren();
      cell.classList.remove("is-win");
    }
    api.hideOverlay();
    sfx("whoosh");
    updateStats();
    updateCounts();
    beginPlayerTurn();
  }

  function beginPlayerTurn() {
    if (state !== "running") return;
    const moves = legalMoves(grid, PLAYER);
    if (!moves.length) {
      busy = true;
      renderBoard(null, []);
      const aiMoves = legalMoves(grid, AI);
      if (aiMoves.length) {
        setStatus("You have no move — passing.");
        later(aiTurn, 820);
      } else {
        setStatus("No moves left — counting discs…");
        later(endGame, 520);
      }
      return;
    }
    busy = false;
    renderBoard(null, moves);
    setStatus("Your turn — place a disc on a glowing square.");
  }

  function aiTurn() {
    if (state !== "running") return;
    const aiMoves = legalMoves(grid, AI);
    if (!aiMoves.length) {
      beginPlayerTurn();
      return;
    }
    const move = pickAiMove(grid, aiMoves);
    const flips = applyMove(grid, move.r, move.c, AI) || [];
    sfx("place");
    if (flips.length) sfx("flip");
    renderBoard({ placed: { r: move.r, c: move.c }, flips }, []);
    updateStats();
    updateCounts();
    burstCell(cells[move.r * SIZE + move.c], ["#ffc93c", "#fff8ec"], 5);

    const playerMoves = legalMoves(grid, PLAYER);
    if (playerMoves.length) {
      beginPlayerTurn();
      return;
    }
    const moreAi = legalMoves(grid, AI);
    if (moreAi.length) {
      setStatus("You have no move — passing.");
      later(aiTurn, 760);
      return;
    }
    setStatus("No moves left — counting discs…");
    later(endGame, 560);
  }

  function endGame() {
    if (state === "over") return;
    state = "over";
    busy = true;
    const { you, ai } = countDiscs(grid);
    renderBoard(null, []);
    updateCounts();
    let spec;
    let delay = 520;

    if (you > ai) {
      streak += 1;
      const result = api.submitBest(streak);
      best = result.best;
      updateStats();
      markWin(PLAYER);
      setStatus(`You win ${you} to ${ai}!`, "win");
      sfx("good");
      if (!prefersReducedMotion()) {
        confetti(stage, { count: 46 });
        cells
          .filter((cell) => cell.classList.contains("is-win"))
          .slice(0, 8)
          .forEach((cell, index) => {
            later(() => burstCell(cell, ["#ff5a47", "#fff8ec", "#ffc93c"], 5), index * 45);
          });
      }
      spec = {
        eyebrow: result.isNew ? "New best!" : "You win!",
        title: `${you} – ${ai}`,
        text: result.isNew
          ? "You had more discs and set a new best streak. Keep it going!"
          : `You had more discs. Best streak: ${best}.`,
        button: "Play again"
      };
      delay = 720;
    } else if (you < ai) {
      streak = 0;
      updateStats();
      markWin(AI);
      setStatus(`Computer wins ${ai} to ${you}.`, "lose");
      sfx("bad");
      shake(wrap, { intensity: 5, duration: 280 });
      spec = {
        eyebrow: "Computer wins",
        title: `${you} – ${ai}`,
        text: `The computer had more discs this time. Best streak: ${best ?? 0}. Try again?`,
        button: "Play again"
      };
    } else {
      updateStats();
      setStatus(`It's a draw at ${you} each.`);
      sfx("click");
      spec = {
        eyebrow: "It's a draw",
        title: `${you} – ${ai}`,
        text: `An even board. Best streak: ${best ?? 0}. Ready for another round?`,
        button: "Play again"
      };
    }

    later(() => api.showOverlay(spec), delay);
  }

  function onBoardClick(e) {
    const cell = e.target.closest(".rv-cell");
    if (!cell || state !== "running" || busy) return;
    const index = Number(cell.dataset.cell);
    if (!Number.isInteger(index) || index < 0 || index >= SIZE * SIZE) return;
    const r = Math.floor(index / SIZE);
    const c = index % SIZE;
    const captured = flipsFor(grid, r, c, PLAYER);
    if (!captured) return;

    busy = true;
    applyMove(grid, r, c, PLAYER);
    sfx("place");
    if (captured.length) sfx("flip");
    renderBoard({ placed: { r, c }, flips: captured }, []);
    updateStats();
    updateCounts();
    burstCell(cell, ["#ff5a47", "#fff8ec", "#ffc93c"]);

    const aiMoves = legalMoves(grid, AI);
    const playerMoves = legalMoves(grid, PLAYER);
    if (!aiMoves.length && !playerMoves.length) {
      setStatus("No moves left — counting discs…");
      later(endGame, 560);
      return;
    }
    if (!aiMoves.length) {
      setStatus("Computer has no move — passing.");
      later(() => {
        if (state === "running") beginPlayerTurn();
      }, 820);
      return;
    }
    setStatus("Computer is thinking…");
    later(aiTurn, 520);
  }

  boardEl.addEventListener("click", onBoardClick);

  actions.overlay = () => {
    if (state === "ready" || state === "over") start();
  };
  actions.pause = () => {};
  actions.restart = () => {
    streak = 0;
    start();
  };

  // Initial view behind the intro card: the four starting discs.
  state = "ready";
  best = api.getBest();
  grid = emptyGrid();
  grid[3][3] = PLAYER;
  grid[4][4] = PLAYER;
  grid[3][4] = AI;
  grid[4][3] = AI;
  renderBoard(null, []);
  updateStats();
  updateCounts();
  api.setPause(null);
  api.setRestart("Restart");
  api.showOverlay({
    eyebrow: "Strategy game",
    title: "Reversi",
    text: "You play the dark discs and go first. Place a disc on a glowing square to trap and flip the computer's discs. When no moves are left, the player with more discs wins.",
    button: "Start game"
  });

  return function cleanup() {
    destroyed = true;
    session += 1;
    clearTimers();
  };
}
