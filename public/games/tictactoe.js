// Tic Tac Toe — beat a careful computer. Build the longest win streak.
import { burst, centerOf, confetti, flash, floatText, shake, sfx } from "./fx.js";

const LINES = [
  [0, 1, 2],
  [3, 4, 5],
  [6, 7, 8],
  [0, 3, 6],
  [1, 4, 7],
  [2, 5, 8],
  [0, 4, 8],
  [2, 4, 6]
];

function findWinner(board) {
  for (const line of LINES) {
    const [a, b, c] = line;
    if (board[a] && board[a] === board[b] && board[a] === board[c]) {
      return { mark: board[a], line };
    }
  }
  if (board.every(Boolean)) return { mark: "draw", line: [] };
  return null;
}

export default function mountTicTacToe({ stage, api, actions }) {
  stage.dataset.game = "tictactoe";
  stage.innerHTML = `
    <div class="ttt-wrap">
      <p class="ttt-status" data-status role="status">Your turn — you are X.</p>
      <div class="ttt-board" data-board role="group" aria-label="Tic Tac Toe board. You are X. Tap an empty square to play.">
        ${Array.from(
          { length: 9 },
          (_, index) =>
            `<button class="ttt-cell" type="button" data-cell="${index}" aria-label="Square ${index + 1}, empty"></button>`
        ).join("")}
      </div>
    </div>
  `;
  const boardEl = stage.querySelector("[data-board]");
  const statusEl = stage.querySelector("[data-status]");
  const cells = [...stage.querySelectorAll(".ttt-cell")];

  let board = Array(9).fill(null);
  let streak = 0;
  let wins = 0;
  let best = api.getBest();
  let state = "ready"; // ready | running | over
  let busy = false;
  let aiTimeout = 0;
  let session = 0;

  function updateStats() {
    api.setStats([
      { label: "Streak", value: streak },
      { label: "Best", value: best === null ? "—" : `${best} ${best === 1 ? "win" : "wins"}` },
      { label: "Wins", value: wins }
    ]);
  }

  function render(winLine = [], placedIndex = -1) {
    for (let i = 0; i < 9; i += 1) {
      const cell = cells[i];
      const mark = board[i];
      cell.textContent = mark || "";
      cell.className = "ttt-cell";
      if (mark) cell.classList.add(mark === "X" ? "is-x" : "is-o");
      if (i === placedIndex) cell.classList.add("ttt-pop");
      if (winLine.includes(i)) cell.classList.add("is-win");
      const row = Math.floor(i / 3) + 1;
      const col = (i % 3) + 1;
      cell.setAttribute(
        "aria-label",
        mark ? `Row ${row}, column ${col}: ${mark === "X" ? "your X" : "computer O"}` : `Row ${row}, column ${col}: empty`
      );
    }
  }

  function start() {
    session += 1;
    window.clearTimeout(aiTimeout);
    board = Array(9).fill(null);
    best = api.getBest();
    busy = false;
    state = "running";
    statusEl.textContent = "Your turn — you are X.";
    statusEl.className = "ttt-status";
    updateStats();
    render();
    api.hideOverlay();
  }

  function finish(outcome, line = [], placedIndex = -1) {
    state = "over";
    busy = false;
    let spec;
    if (outcome === "win") {
      streak += 1;
      wins += 1;
      const result = api.submitBest(streak);
      best = result.best;
      updateStats();
      statusEl.textContent = "You got three in a row!";
      const centre = centerOf(stage, boardEl);
      sfx("win");
      confetti(stage, { count: 42, duration: 2100 });
      burst(stage, centre.x, centre.y, { colors: ["#ffc93c", "#ff5a47", "#3ddc97", "#fff8ec"], count: 16, power: 84, size: 9 });
      floatText(stage, centre.x, centre.y - 22, "WIN!", { color: "#1f8a5c", size: 28 });
      flash(stage, "rgba(61, 220, 151, .16)", 300);
      spec = {
        eyebrow: result.isNew ? "New best!" : "You win!",
        title: `Streak: ${streak}`,
        text: result.isNew
          ? "You beat the computer and set a new best streak. Keep it going!"
          : `You beat the computer. Best streak: ${best}.`,
        button: "Play again"
      };
    } else if (outcome === "lose") {
      streak = 0;
      updateStats();
      statusEl.textContent = "The computer got three in a row.";
      sfx("bad");
      shake(stage, { intensity: 5, duration: 240 });
      spec = {
        eyebrow: "Computer wins",
        title: "Good game",
        text: `The computer got three in a row this time. Best streak: ${best ?? 0}. Try again?`,
        button: "Play again"
      };
    } else {
      updateStats();
      statusEl.textContent = "It's a draw.";
      sfx("tap");
      spec = {
        eyebrow: "It's a draw",
        title: "So close",
        text: `Nobody got three in a row. Best streak: ${best ?? 0}. Ready for another round?`,
        button: "Play again"
      };
    }
    render(line, placedIndex);
    api.showOverlay(spec);
  }

  function emptyCells() {
    const list = [];
    for (let i = 0; i < 9; i += 1) if (!board[i]) list.push(i);
    return list;
  }

  function winningMove(mark) {
    for (const i of emptyCells()) {
      board[i] = mark;
      const won = findWinner(board)?.mark === mark;
      board[i] = null;
      if (won) return i;
    }
    return -1;
  }

  function chooseAiMove() {
    const win = winningMove("O");
    if (win >= 0) return win;
    const block = winningMove("X");
    if (block >= 0) return block;
    if (!board[4]) return 4;
    const corners = [0, 2, 6, 8].filter((i) => !board[i]);
    if (corners.length) return corners[Math.floor(Math.random() * corners.length)];
    const edges = [1, 3, 5, 7].filter((i) => !board[i]);
    return edges[Math.floor(Math.random() * edges.length)];
  }

  function aiTurn() {
    if (state !== "running") return;
    const move = chooseAiMove();
    if (move === undefined || move < 0) return;
    board[move] = "O";
    render([], move);
    sfx("step");
    const oPos = centerOf(stage, cells[move]);
    burst(stage, oPos.x, oPos.y, { colors: ["#2f7fb8", "#57c7f2", "#fff8ec"], count: 7, power: 34, size: 5 });
    const result = findWinner(board);
    if (result) {
      if (result.mark === "O") finish("lose", result.line, move);
      else finish("draw", [], move);
      return;
    }
    busy = false;
    statusEl.textContent = "Your turn — you are X.";
    statusEl.className = "ttt-status";
  }

  function onCellClick(e) {
    const cell = e.target.closest(".ttt-cell");
    if (!cell || state !== "running" || busy) return;
    const index = Number(cell.dataset.cell);
    if (!Number.isInteger(index) || index < 0 || index >= 9 || board[index]) return;

    board[index] = "X";
    render([], index);
    sfx("place");
    const xPos = centerOf(stage, cell);
    burst(stage, xPos.x, xPos.y, { colors: ["#ff5a47", "#ffc93c", "#fff8ec"], count: 8, power: 38, size: 6 });
    const result = findWinner(board);
    if (result) {
      if (result.mark === "X") finish("win", result.line, index);
      else finish("draw", [], index);
      return;
    }

    busy = true;
    statusEl.textContent = "Computer is thinking…";
    const mySession = session;
    aiTimeout = window.setTimeout(() => {
      if (mySession !== session) return;
      aiTurn();
    }, 340);
  }

  actions.overlay = () => {
    if (state === "ready" || state === "over") start();
  };
  actions.pause = () => {};
  actions.restart = () => {
    streak = 0;
    wins = 0;
    start();
  };

  boardEl.addEventListener("click", onCellClick);

  // Initial view behind the "Start game" card.
  state = "ready";
  best = api.getBest();
  updateStats();
  render();
  api.setPause(null);
  api.setRestart("Restart");
  api.showOverlay({
    eyebrow: "Classic brain game",
    title: "Tic Tac Toe",
    text: "You are X and you go first. Get three in a row before the computer does. Win again and again to build your streak — the computer blocks and attacks, so plan two moves ahead.",
    button: "Start game"
  });

  return function cleanup() {
    session += 1;
    window.clearTimeout(aiTimeout);
  };
}
