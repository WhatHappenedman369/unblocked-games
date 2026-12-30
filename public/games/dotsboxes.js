// Dots & Boxes — local two-player hotseat game on a 4 × 4 box board.
import {
  sfx,
  burst,
  centerOf,
  floatText,
  confetti,
  pulse,
  prefersReducedMotion
} from "./fx.js";

const DOTS = 5;
const BOX = DOTS - 1; // 4 × 4 boxes
const TOTAL_LINES = 40; // 20 horizontal + 20 vertical
const P1 = "#ff5a47";
const P2 = "#2f9fe0";

function boxSides(br, bc) {
  return [`h-${br}-${bc}`, `h-${br + 1}-${bc}`, `v-${br}-${bc}`, `v-${br}-${bc + 1}`];
}

function adjacentBoxes(key) {
  const [, rs, cs] = key.split("-");
  const r = Number(rs);
  const c = Number(cs);
  const list = [];
  if (key.startsWith("h-")) {
    if (r > 0) list.push([r - 1, c]);
    if (r < BOX) list.push([r, c]);
  } else {
    if (c > 0) list.push([r, c - 1]);
    if (c < BOX) list.push([r, c]);
  }
  return list;
}

export default function mountDotsBoxes({ stage, api, actions }) {
  stage.dataset.game = "dotsboxes";

  const cells = [];
  for (let gr = 0; gr < 9; gr += 1) {
    for (let gc = 0; gc < 9; gc += 1) {
      const row = gr + 1;
      const col = gc + 1;
      if (gr % 2 === 0 && gc % 2 === 0) {
        cells.push(
          `<span class="dot-node" style="grid-row:${row};grid-column:${col}" aria-hidden="true"></span>`
        );
      } else if (gr % 2 === 1 && gc % 2 === 1) {
        const br = (gr - 1) / 2;
        const bc = (gc - 1) / 2;
        cells.push(
          `<div class="dot-box" data-box="${br}-${bc}" style="grid-row:${row};grid-column:${col}" aria-hidden="true"><span class="dot-box-tag"></span></div>`
        );
      } else if (gr % 2 === 0) {
        const r = gr / 2;
        const c = (gc - 1) / 2;
        cells.push(
          `<button class="dot-line dot-line-h" type="button" data-line="h-${r}-${c}" data-orient="h" data-row="${r}" data-col="${c}" aria-pressed="false" aria-label="Horizontal line, row ${r + 1}, column ${c + 1}"><span aria-hidden="true"></span></button>`
        );
      } else {
        const r = (gr - 1) / 2;
        const c = gc / 2;
        cells.push(
          `<button class="dot-line dot-line-v" type="button" data-line="v-${r}-${c}" data-orient="v" data-row="${r}" data-col="${c}" aria-pressed="false" aria-label="Vertical line, row ${r + 1}, column ${c + 1}"><span aria-hidden="true"></span></button>`
        );
      }
    }
  }

  stage.innerHTML = `
    <div class="dots-wrap">
      <div class="dots-head">
        <span class="dots-player is-p1 is-active" data-player-card="1"><i aria-hidden="true"></i>Player 1 <b data-p1>0</b></span>
        <span class="dots-player is-p2" data-player-card="2"><i aria-hidden="true"></i>Player 2 <b data-p2>0</b></span>
      </div>
      <p class="dots-status" data-status role="status">Player 1's turn</p>
      <div class="dots-board" data-board role="group" aria-label="Dots and Boxes board. Tap a line between two dots to draw it.">
        ${cells.join("")}
      </div>
    </div>
  `;

  const boardEl = stage.querySelector("[data-board]");
  const statusEl = stage.querySelector("[data-status]");
  const p1El = stage.querySelector("[data-p1]");
  const p2El = stage.querySelector("[data-p2]");
  const cardEls = {
    1: stage.querySelector('[data-player-card="1"]'),
    2: stage.querySelector('[data-player-card="2"]')
  };
  const boxEls = [];
  stage.querySelectorAll(".dot-box").forEach((el) => {
    const [br, bc] = el.dataset.box.split("-").map(Number);
    boxEls[br * BOX + bc] = el;
  });

  let drawn = new Map(); // line key -> player who drew it
  let owners = Array(BOX * BOX).fill(0);
  let scores = { 1: 0, 2: 0 };
  let current = 1;
  let best = api.getBest();
  let state = "ready"; // ready | running | over
  let endTimer = 0;
  let session = 0;

  function updateStats() {
    p1El.textContent = scores[1];
    p2El.textContent = scores[2];
    api.setStats([
      { label: "P1", value: scores[1] },
      { label: "P2", value: scores[2] },
      { label: "Best", value: best === null ? "—" : `${best} ${best === 1 ? "box" : "boxes"}` }
    ]);
  }

  function setStatus(text, tone = "") {
    statusEl.textContent = text;
    statusEl.className = `dots-status${tone ? ` is-${tone}` : ""}`;
  }

  function updateTurn() {
    cardEls[1].classList.toggle("is-active", current === 1);
    cardEls[2].classList.toggle("is-active", current === 2);
  }

  function drawLine(btn, player) {
    const key = btn.dataset.line;
    drawn.set(key, player);
    btn.classList.add("is-drawn", player === 1 ? "is-p1" : "is-p2");
    btn.disabled = true;
    btn.setAttribute("aria-pressed", "true");
    btn.setAttribute(
      "aria-label",
      `${btn.dataset.orient === "h" ? "Horizontal" : "Vertical"} line, row ${Number(btn.dataset.row) + 1}, column ${Number(btn.dataset.col) + 1}, drawn by Player ${player}`
    );
  }

  function claimBox(idx, player) {
    owners[idx] = player;
    const el = boxEls[idx];
    el.classList.add(player === 1 ? "is-p1" : "is-p2", "is-new");
    const tag = el.querySelector(".dot-box-tag");
    if (tag) tag.textContent = `P${player}`;
    const pos = centerOf(stage, el);
    const colors =
      player === 1 ? [P1, "#ffc93c", "#fff8ec"] : [P2, "#ffc93c", "#fff8ec"];
    if (!prefersReducedMotion()) {
      burst(stage, pos.x, pos.y, {
        count: 11,
        colors,
        power: 48,
        size: 6,
        gravity: 20
      });
      floatText(stage, pos.x, pos.y - 4, "+1", {
        color: player === 1 ? P1 : P2,
        size: 20
      });
    }
  }

  function finish() {
    state = "over";
    const p1 = scores[1];
    const p2 = scores[2];
    const top = Math.max(p1, p2);
    const result = top > 0 ? api.submitBest(top) : { best, isNew: false };
    best = result.best;
    updateStats();

    let title;
    let eyebrow;
    let text;
    if (p1 === p2) {
      title = "It's a draw";
      eyebrow = "Match complete";
      text = `Final score ${p1} – ${p2}. Nobody took more boxes this time. Best single-player haul: ${best ?? 0} ${best === 1 ? "box" : "boxes"}.`;
      setStatus(title, "draw");
      sfx("click");
    } else {
      const winner = p1 > p2 ? 1 : 2;
      title = `Player ${winner} wins!`;
      eyebrow = result.isNew ? "New best!" : "Match complete";
      text = `Final score ${p1} – ${p2} boxes. Best single-player haul: ${best} ${best === 1 ? "box" : "boxes"}.`;
      setStatus(title, "win");
      if (!prefersReducedMotion()) confetti(stage, { count: 46, duration: 2200 });
      sfx("win");
    }

    const mySession = session;
    endTimer = window.setTimeout(() => {
      if (mySession !== session) return;
      api.showOverlay({ eyebrow, title, text, button: "Play again" });
    }, 540);
  }

  function onBoardClick(e) {
    const btn = e.target.closest(".dot-line");
    if (!btn || state !== "running" || btn.disabled) return;
    const key = btn.dataset.line;
    if (!key || drawn.has(key)) return;

    const player = current;
    drawLine(btn, player);
    sfx("place");

    const claimed = [];
    for (const [br, bc] of adjacentBoxes(key)) {
      const idx = br * BOX + bc;
      if (owners[idx] !== 0) continue;
      if (boxSides(br, bc).every((side) => drawn.has(side))) {
        owners[idx] = player;
        scores[player] += 1;
        claimed.push(idx);
      }
    }

    if (claimed.length) {
      for (const idx of claimed) claimBox(idx, player);
      sfx("good");
      pulse(player === 1 ? p1El : p2El, "fx-pop");
    }

    updateStats();

    if (drawn.size === TOTAL_LINES) {
      finish();
      return;
    }

    if (claimed.length) {
      const boxesWord = claimed.length === 1 ? "a box" : `${claimed.length} boxes`;
      setStatus(`Player ${player} scored ${boxesWord} — go again!`, player === 1 ? "p1" : "p2");
      updateTurn();
    } else {
      current = 3 - player;
      updateTurn();
      setStatus(`Player ${current}'s turn`);
      sfx("step");
    }
  }

  function start() {
    session += 1;
    window.clearTimeout(endTimer);
    endTimer = 0;
    drawn = new Map();
    owners = Array(BOX * BOX).fill(0);
    scores = { 1: 0, 2: 0 };
    current = 1;
    best = api.getBest();
    state = "running";

    boardEl.querySelectorAll(".dot-line").forEach((btn) => {
      btn.disabled = false;
      btn.classList.remove("is-drawn", "is-p1", "is-p2");
      btn.setAttribute("aria-pressed", "false");
      const orient = btn.dataset.orient === "h" ? "Horizontal" : "Vertical";
      btn.setAttribute(
        "aria-label",
        `${orient} line, row ${Number(btn.dataset.row) + 1}, column ${Number(btn.dataset.col) + 1}`
      );
    });
    for (const el of boxEls) {
      el.classList.remove("is-p1", "is-p2", "is-new");
      const tag = el.querySelector(".dot-box-tag");
      if (tag) tag.textContent = "";
    }

    updateStats();
    updateTurn();
    setStatus("Player 1's turn");
    api.hideOverlay();
    sfx("whoosh");
  }

  actions.overlay = () => {
    if (state === "ready" || state === "over") start();
  };
  actions.pause = () => {};
  actions.restart = () => {
    start();
  };

  boardEl.addEventListener("click", onBoardClick);

  // Initial view behind the "Start game" card.
  state = "ready";
  best = api.getBest();
  updateStats();
  updateTurn();
  api.setPause(null);
  api.setRestart("Restart");
  api.showOverlay({
    eyebrow: "Two players · one device",
    title: "Dots & Boxes",
    text: "Take turns tapping a line between two dots. Complete the fourth side of a box to claim it and take another turn. Most boxes wins.",
    button: "Start game"
  });

  return function cleanup() {
    session += 1;
    window.clearTimeout(endTimer);
    boardEl.removeEventListener("click", onBoardClick);
  };
}
