// Checkers — English draughts against a careful computer.
import {
  sfx,
  burst,
  centerOf,
  shake,
  confetti,
  floatText,
  pulse,
  prefersReducedMotion
} from "./fx.js";

const SIZE = 8;
const PLAYER = 1;
const AI = 2;
const AI_DEPTH = 4;
const WIN_SCORE = 1000000;

function emptyBoard() {
  return Array.from({ length: SIZE }, () => Array(SIZE).fill(null));
}

function initialBoard() {
  const board = emptyBoard();
  for (let r = 0; r < SIZE; r += 1) {
    for (let c = 0; c < SIZE; c += 1) {
      if ((r + c) % 2 !== 1) continue;
      if (r < 3) board[r][c] = { p: AI, king: false };
      else if (r > 4) board[r][c] = { p: PLAYER, king: false };
    }
  }
  return board;
}

function cloneBoard(board) {
  return board.map((row) => row.map((piece) => (piece ? { p: piece.p, king: piece.king } : null)));
}

function inside(r, c) {
  return r >= 0 && r < SIZE && c >= 0 && c < SIZE;
}

function kingRow(player) {
  return player === PLAYER ? 0 : SIZE - 1;
}

function forward(player) {
  return player === PLAYER ? -1 : 1;
}

function dirsFor(piece) {
  return piece.king ? [-1, 1] : [forward(piece.p)];
}

function cellKey(r, c) {
  return `${r},${c}`;
}

function captureMovesFrom(board, r, c, piece) {
  const moves = [];
  if (!piece) return moves;
  for (const dr of dirsFor(piece)) {
    for (const dc of [-1, 1]) {
      const mr = r + dr;
      const mc = c + dc;
      const lr = r + dr * 2;
      const lc = c + dc * 2;
      if (!inside(lr, lc)) continue;
      const mid = board[mr][mc];
      if (!mid || mid.p === piece.p) continue;
      if (board[lr][lc]) continue;
      moves.push({
        from: { r, c },
        to: { r: lr, c: lc },
        captures: [{ r: mr, c: mc }],
        promote: lr === kingRow(piece.p)
      });
    }
  }
  return moves;
}

function simpleMovesFrom(board, r, c, piece) {
  const moves = [];
  if (!piece) return moves;
  for (const dr of dirsFor(piece)) {
    for (const dc of [-1, 1]) {
      const nr = r + dr;
      const nc = c + dc;
      if (!inside(nr, nc) || board[nr][nc]) continue;
      moves.push({
        from: { r, c },
        to: { r: nr, c: nc },
        captures: [],
        promote: nr === kingRow(piece.p)
      });
    }
  }
  return moves;
}

// Captures are compulsory. If a capture is open, only capture moves are returned.
function legalMoves(board, player) {
  const captures = [];
  const simple = [];
  for (let r = 0; r < SIZE; r += 1) {
    for (let c = 0; c < SIZE; c += 1) {
      const piece = board[r][c];
      if (!piece || piece.p !== player) continue;
      const caps = captureMovesFrom(board, r, c, piece);
      if (caps.length) captures.push(...caps);
      else simple.push(...simpleMovesFrom(board, r, c, piece));
    }
  }
  return captures.length ? captures : simple;
}

function applyStep(board, move) {
  const piece = board[move.from.r][move.from.c];
  if (!piece) return false;
  board[move.from.r][move.from.c] = null;
  for (const cap of move.captures) board[cap.r][cap.c] = null;
  const moved = { p: piece.p, king: piece.king };
  let promoted = false;
  if (!moved.king && move.to.r === kingRow(piece.p)) {
    moved.king = true;
    promoted = true;
  }
  board[move.to.r][move.to.c] = moved;
  return promoted;
}

function stepPromotes(board, move) {
  const piece = board[move.from.r][move.from.c];
  return Boolean(piece && !piece.king && move.to.r === kingRow(piece.p));
}

// Full turns for one player: simple moves are one step, captures extend until
// the piece can no longer jump (or is crowned on the back row).
function turnSequences(board, player) {
  const first = legalMoves(board, player);
  if (!first.length) return [];
  if (!first[0].captures.length) {
    return first.map((move) => {
      const next = cloneBoard(board);
      applyStep(next, move);
      return { steps: [move], board: next };
    });
  }

  const results = [];

  function explore(boardNow, steps) {
    const last = steps[steps.length - 1];
    const piece = boardNow[last.to.r][last.to.c];
    const more = piece && !last.promoted ? captureMovesFrom(boardNow, last.to.r, last.to.c, piece) : [];
    if (!more.length) {
      results.push({ steps: steps.slice(), board: boardNow });
      return;
    }
    for (const move of more) {
      const next = cloneBoard(boardNow);
      const promoted = applyStep(next, move);
      explore(next, [...steps, { ...move, promoted }]);
    }
  }

  for (const move of first) {
    const next = cloneBoard(board);
    const promoted = applyStep(next, move);
    explore(next, [{ ...move, promoted }]);
  }
  return results;
}

function captureCount(sequence) {
  let total = 0;
  for (const step of sequence.steps) total += step.captures.length;
  return total;
}

function evaluate(board) {
  let score = 0;
  for (let r = 0; r < SIZE; r += 1) {
    for (let c = 0; c < SIZE; c += 1) {
      const piece = board[r][c];
      if (!piece) continue;
      const center = c >= 2 && c <= 5 ? 2 : 0;
      if (piece.p === AI) {
        if (piece.king) {
          score += 170 + center;
        } else {
          score += 100 + r * 4 + center;
          if (r === 0) score += 6;
        }
      } else if (piece.king) {
        score -= 170 + center;
      } else {
        score -= 100 + (SIZE - 1 - r) * 4 + center;
        if (r === SIZE - 1) score -= 6;
      }
    }
  }
  const aiMobility = legalMoves(board, AI).length;
  const playerMobility = legalMoves(board, PLAYER).length;
  score += (aiMobility - playerMobility) * 2;
  return score;
}

function search(board, depth, alpha, beta, maximizing) {
  if (depth <= 0) return evaluate(board);
  const sequences = turnSequences(board, maximizing ? AI : PLAYER);
  if (!sequences.length) {
    return maximizing ? -WIN_SCORE - depth : WIN_SCORE + depth;
  }
  let best = maximizing ? -Infinity : Infinity;
  for (const sequence of sequences) {
    const value = search(sequence.board, depth - 1, alpha, beta, !maximizing);
    if (maximizing) {
      if (value > best) best = value;
      if (best > alpha) alpha = best;
    } else {
      if (value < best) best = value;
      if (best < beta) beta = best;
    }
    if (alpha >= beta) break;
  }
  return best;
}

function pickAiSequence(board, sequences) {
  const ordered = sequences
    .slice()
    .sort((a, b) => captureCount(b) - captureCount(a) || b.steps.length - a.steps.length);
  let bestValue = -Infinity;
  let bestList = [];
  for (const sequence of ordered) {
    const value = search(sequence.board, AI_DEPTH - 1, -Infinity, Infinity, false);
    if (value > bestValue) {
      bestValue = value;
      bestList = [sequence];
    } else if (value === bestValue) {
      bestList.push(sequence);
    }
  }
  return bestList[Math.floor(Math.random() * bestList.length)] || ordered[0];
}

export default function mountCheckers({ stage, api, actions }) {
  stage.dataset.game = "checkers";
  stage.innerHTML = `
    <div class="chk-wrap">
      <div class="chk-hud">
        <span class="chk-side chk-side-p1"><i class="chk-dot p1" aria-hidden="true"></i>You <b data-you>12</b></span>
        <span class="chk-turn" data-turn>Your move</span>
        <span class="chk-side chk-side-p2"><i class="chk-dot p2" aria-hidden="true"></i>CPU <b data-ai>12</b></span>
      </div>
      <p class="chk-status" data-status role="status">Tap a coral piece, then a glowing square.</p>
      <div class="chk-board" data-board role="group" aria-label="Checkers board. You are the coral pieces at the bottom. Captures are compulsory.">
        ${Array.from({ length: SIZE * SIZE }, (_, i) => {
          const r = Math.floor(i / SIZE);
          const c = i % SIZE;
          if ((r + c) % 2 !== 1) return `<span class="chk-sq is-light" aria-hidden="true"></span>`;
          return `<button class="chk-sq is-dark" type="button" data-r="${r}" data-c="${c}" aria-label="Row ${r + 1}, column ${c + 1}"></button>`;
        }).join("")}
      </div>
    </div>
  `;

  const wrap = stage.querySelector(".chk-wrap");
  const boardEl = stage.querySelector("[data-board]");
  const statusEl = stage.querySelector("[data-status]");
  const turnEl = stage.querySelector("[data-turn]");
  const youEl = stage.querySelector("[data-you]");
  const aiEl = stage.querySelector("[data-ai]");

  const squareEls = Array.from({ length: SIZE }, () => Array(SIZE).fill(null));
  stage.querySelectorAll(".chk-sq.is-dark").forEach((el) => {
    squareEls[Number(el.dataset.r)][Number(el.dataset.c)] = el;
  });

  let board = initialBoard();
  let streak = 0;
  let wins = 0;
  let best = api.getBest();
  let state = "ready"; // ready | running | over
  let turn = PLAYER;
  let busy = false;
  let selected = null;
  let chainPiece = null;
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
    statusEl.className = `chk-status${tone ? ` is-${tone}` : ""}`;
  }

  function countPieces() {
    let you = 0;
    let computer = 0;
    for (let r = 0; r < SIZE; r += 1) {
      for (let c = 0; c < SIZE; c += 1) {
        const piece = board[r][c];
        if (!piece) continue;
        if (piece.p === PLAYER) you += 1;
        else computer += 1;
      }
    }
    return { you, computer };
  }

  function updateStats() {
    api.setStats([
      { label: "Streak", value: streak },
      { label: "Wins", value: wins },
      { label: "Best", value: best === null ? "—" : `${best} ${best === 1 ? "win" : "wins"}` }
    ]);
  }

  function playerMoves() {
    if (chainPiece) {
      const piece = board[chainPiece.r][chainPiece.c];
      return piece ? captureMovesFrom(board, chainPiece.r, chainPiece.c, piece) : [];
    }
    return legalMoves(board, PLAYER);
  }

  function pieceLabel(piece) {
    if (piece.p === PLAYER) return piece.king ? "your king" : "your piece";
    return piece.king ? "computer king" : "computer piece";
  }

  function render(anim = null) {
    const counts = countPieces();
    if (youEl) youEl.textContent = String(counts.you);
    if (aiEl) aiEl.textContent = String(counts.computer);
    if (turnEl) {
      turnEl.textContent = state === "over" ? "Game over" : state === "ready" ? "Ready" : turn === PLAYER ? "Your move" : "CPU move";
    }

    let selectable = new Set();
    let targets = new Set();
    let moves = [];
    const canAct = state === "running" && turn === PLAYER && !busy;

    if (canAct) {
      moves = playerMoves();
      if (chainPiece) {
        for (const move of moves) targets.add(cellKey(move.to.r, move.to.c));
      } else {
        for (const move of moves) selectable.add(cellKey(move.from.r, move.from.c));
        if (selected) {
          for (const move of moves) {
            if (move.from.r === selected.r && move.from.c === selected.c) {
              targets.add(cellKey(move.to.r, move.to.c));
            }
          }
        }
      }
    }

    const activePiece = chainPiece || selected;
    const forcedCapture = canAct && moves.length > 0 && moves[0].captures.length > 0;

    for (let r = 0; r < SIZE; r += 1) {
      for (let c = 0; c < SIZE; c += 1) {
        const el = squareEls[r][c];
        if (!el) continue;
        const k = cellKey(r, c);
        const piece = board[r][c];
        const isSelectable = selectable.has(k);
        const isTarget = targets.has(k);
        el.className = "chk-sq is-dark";
        if (isSelectable) {
          el.classList.add("is-selectable");
          if (forcedCapture) el.classList.add("is-forced");
        }
        if (isTarget) el.classList.add("is-target");
        if (activePiece && activePiece.r === r && activePiece.c === c) el.classList.add("is-selected");
        el.replaceChildren();

        if (piece) {
          const span = document.createElement("span");
          span.className = `chk-piece ${piece.p === PLAYER ? "is-p1" : "is-p2"}`;
          if (piece.king) span.classList.add("is-king");
          if (anim && anim.to && anim.to.r === r && anim.to.c === c) span.classList.add("is-moving");
          if (anim && anim.kingAt && anim.kingAt.r === r && anim.kingAt.c === c) span.classList.add("is-new-king");
          span.setAttribute("aria-hidden", "true");
          el.append(span);
        }

        el.tabIndex = isSelectable || isTarget ? 0 : -1;
        let label;
        if (piece) {
          label = `Row ${r + 1}, column ${c + 1}: ${pieceLabel(piece)}`;
          if (isTarget) label += ", capture here";
          else if (isSelectable) label += forcedCapture ? ", must capture with this piece" : ", selectable";
        } else {
          label = isTarget ? `Row ${r + 1}, column ${c + 1}: move here` : `Row ${r + 1}, column ${c + 1}: empty square`;
        }
        el.setAttribute("aria-label", label);
      }
    }
  }

  function deny(cell, message) {
    if (message) setStatus(message);
    sfx("tap");
    if (cell) pulse(cell, "fx-wobble");
  }

  function burstAtCells(cells, opts) {
    if (prefersReducedMotion()) return;
    for (const cell of cells) {
      const el = squareEls[cell.r]?.[cell.c];
      if (!el) continue;
      const pos = centerOf(stage, el);
      burst(stage, pos.x, pos.y, opts);
    }
  }

  function start() {
    session += 1;
    clearTimers();
    board = initialBoard();
    state = "running";
    turn = PLAYER;
    busy = false;
    selected = null;
    chainPiece = null;
    best = api.getBest();
    updateStats();
    setStatus("Your turn — move a coral piece diagonally. Captures are compulsory.");
    render();
    api.hideOverlay();
    sfx("whoosh");
  }

  function endGame(outcome) {
    if (state === "over") return;
    state = "over";
    busy = false;
    selected = null;
    chainPiece = null;
    const mySession = session;

    let spec;
    let delay = 560;

    if (outcome === "win") {
      streak += 1;
      wins += 1;
      const result = api.submitBest(streak);
      best = result.best;
      updateStats();
      setStatus("You win! The computer has no moves left.", "win");
      sfx("win");
      if (!prefersReducedMotion()) {
        confetti(stage, { count: 46, duration: 2300 });
      }
      spec = {
        eyebrow: result.isNew ? "New best!" : "You win!",
        title: "Checkers champion",
        text: result.isNew
          ? "You beat the computer and set a new best streak. Keep it going!"
          : `You beat the computer. Best streak: ${best}.`,
        button: "Play again"
      };
      delay = 680;
    } else {
      streak = 0;
      updateStats();
      setStatus("You have no legal moves left.", "lose");
      sfx("lose");
      shake(wrap, { intensity: 5, duration: 280 });
      spec = {
        eyebrow: "Computer wins",
        title: "Good game",
        text: `You ran out of moves this time. Best streak: ${best ?? 0}. Try again?`,
        button: "Play again"
      };
    }

    render();
    later(() => {
      if (mySession !== session) return;
      api.showOverlay(spec);
    }, delay);
  }

  function executePlayerStep(move) {
    const isCapture = move.captures.length > 0;
    const capEls = move.captures.map((cap) => squareEls[cap.r][cap.c]).filter(Boolean);
    const capPoints = capEls.map((el) => centerOf(stage, el));
    const promoted = applyStep(board, move);
    selected = null;

    render({ to: move.to, kingAt: promoted ? move.to : null });
    updateStats();

    const destEl = squareEls[move.to.r][move.to.c];
    if (destEl && !prefersReducedMotion()) {
      const pos = centerOf(stage, destEl);
      burst(stage, pos.x, pos.y, {
        count: isCapture ? 10 : 5,
        colors: isCapture ? ["#ffc93c", "#ff5a47", "#fff8ec"] : ["#fff8ec", "#ff5a47"],
        power: isCapture ? 46 : 24,
        size: isCapture ? 6 : 5
      });
      if (promoted) floatText(stage, pos.x, pos.y - 14, "KING!", { color: "#ffc93c", size: 17 });
    }
    if (isCapture) {
      sfx("hit");
      if (prefersReducedMotion() === false) {
        for (const p of capPoints) {
          burst(stage, p.x, p.y, { count: 6, colors: ["#ff5a47", "#ffc93c"], power: 32, size: 5 });
        }
      }
    } else {
      sfx("place");
    }
    if (promoted) sfx("combo");

    if (isCapture && !promoted) {
      const piece = board[move.to.r][move.to.c];
      const more = piece ? captureMovesFrom(board, move.to.r, move.to.c, piece) : [];
      if (more.length) {
        chainPiece = { r: move.to.r, c: move.to.c };
        setStatus("Jump again! Keep capturing with the same piece.", "jump");
        render();
        return;
      }
    }

    chainPiece = null;
    finishPlayerTurn();
  }

  function finishPlayerTurn() {
    if (state !== "running") return;
    const aiMoves = turnSequences(board, AI);
    if (!aiMoves.length) {
      endGame("win");
      return;
    }
    turn = AI;
    busy = true;
    selected = null;
    setStatus("Computer is thinking…");
    render();
    later(aiTurn, 440);
  }

  function aiTurn() {
    if (state !== "running") return;
    const sequences = turnSequences(board, AI);
    if (!sequences.length) {
      endGame("win");
      return;
    }
    const sequence = pickAiSequence(board, sequences);
    let index = 0;

    function runStep() {
      if (state !== "running") return;
      const move = sequence.steps[index];
      const isCapture = move.captures.length > 0;
      const capPoints = move.captures
        .map((cap) => squareEls[cap.r][cap.c])
        .filter(Boolean)
        .map((el) => centerOf(stage, el));
      const promoted = applyStep(board, move);
      index += 1;

      render({ to: move.to, kingAt: promoted ? move.to : null });
      const destEl = squareEls[move.to.r][move.to.c];
      if (destEl && !prefersReducedMotion()) {
        const pos = centerOf(stage, destEl);
        burst(stage, pos.x, pos.y, {
          count: isCapture ? 8 : 5,
          colors: isCapture ? ["#ffc93c", "#fff8ec"] : ["#ffc93c", "#fff8ec"],
          power: isCapture ? 38 : 22,
          size: 5
        });
        if (promoted) floatText(stage, pos.x, pos.y - 12, "KING!", { color: "#ffc93c", size: 16 });
        for (const p of capPoints) {
          burst(stage, p.x, p.y, { count: 5, colors: ["#ff5a47", "#ffc93c"], power: 28, size: 4 });
        }
      }
      if (isCapture) sfx("hit");
      else sfx("place");
      if (promoted) sfx("combo");

      if (index < sequence.steps.length) {
        later(runStep, 320);
        return;
      }

      const playerNext = legalMoves(board, PLAYER);
      if (!playerNext.length) {
        endGame("lose");
        return;
      }
      turn = PLAYER;
      busy = false;
      selected = null;
      chainPiece = null;
      const mustJump = playerNext[0].captures.length > 0;
      setStatus(
        mustJump
          ? "Your turn — a capture is open. Jump with a glowing piece!"
          : "Your turn — move a coral piece."
      );
      render();
    }

    runStep();
  }

  function onBoardClick(e) {
    const cell = e.target.closest(".chk-sq.is-dark");
    if (!cell || state !== "running" || busy || turn !== PLAYER) return;
    const r = Number(cell.dataset.r);
    const c = Number(cell.dataset.c);
    if (!inside(r, c)) return;
    const piece = board[r][c];

    if (chainPiece) {
      const moves = playerMoves();
      const move = moves.find((m) => m.to.r === r && m.to.c === c);
      if (move) executePlayerStep(move);
      else deny(cell, "Keep jumping — pick a glowing landing square.");
      return;
    }

    const moves = legalMoves(board, PLAYER);
    const capturesOpen = moves.length > 0 && moves[0].captures.length > 0;

    if (selected) {
      const move = moves.find(
        (m) => m.from.r === selected.r && m.from.c === selected.c && m.to.r === r && m.to.c === c
      );
      if (move) {
        executePlayerStep(move);
        return;
      }
    }

    if (piece && piece.p === PLAYER) {
      const canMove = moves.some((m) => m.from.r === r && m.from.c === c);
      if (canMove) {
        selected = { r, c };
        sfx("select");
        setStatus(capturesOpen ? "Jump! Pick a glowing landing square." : "Piece selected. Pick a glowing square to move.");
        render();
      } else {
        deny(cell, capturesOpen ? "A capture is open — you must jump with a glowing piece." : "That piece has no legal move.");
      }
      return;
    }

    if (selected && !piece) {
      deny(cell, "Pick a glowing square.");
      return;
    }
    if (piece && piece.p === AI) {
      deny(cell, "That is the computer's piece.");
    }
  }

  boardEl.addEventListener("click", onBoardClick);

  actions.overlay = () => {
    if (state === "ready" || state === "over") start();
  };
  actions.pause = () => {};
  actions.restart = () => {
    streak = 0;
    wins = 0;
    start();
  };

  // Initial view behind the intro card: the full starting board.
  state = "ready";
  best = api.getBest();
  board = initialBoard();
  updateStats();
  render();
  api.setPause(null);
  api.setRestart("Restart");
  api.showOverlay({
    eyebrow: "Strategy game",
    title: "Checkers",
    text: "Tap a coral piece, then a glowing square to move diagonally forward. Captures are compulsory: jump over a yellow piece to take it, and keep jumping if you can. Reach the far row to crown a king that moves both ways. Beat the computer to build a win streak.",
    button: "Start game"
  });

  return function cleanup() {
    destroyed = true;
    session += 1;
    clearTimers();
  };
}
