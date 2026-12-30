// Memory Match — find eight pairs in as few moves as possible.
import { formatTime, shuffle } from "./shared.js";
import { burst, celebrate, centerOf, pulse, sfx } from "./fx.js";

const PAIRS = [
  { emoji: "🍕", name: "pizza" },
  { emoji: "🚀", name: "rocket" },
  { emoji: "🐸", name: "frog" },
  { emoji: "🎧", name: "headphones" },
  { emoji: "👾", name: "alien" },
  { emoji: "🌮", name: "taco" },
  { emoji: "🍩", name: "donut" },
  { emoji: "⚡", name: "lightning bolt" }
];

export default function mountMemory({ stage, api, actions }) {
  stage.dataset.game = "memory";
  stage.innerHTML = `<div class="memory-board" role="group" aria-label="Memory match board. Flip two cards at a time to find matching pairs."></div>`;
  const board = stage.querySelector(".memory-board");

  let deck = [];
  let flipped = [];
  let matchedPairs = 0;
  let moves = 0;
  let seconds = 0;
  let best = api.getBest();
  let state = "ready"; // ready | running | over
  let locked = false;
  let timerStarted = false;
  let timerId = 0;
  let flipTimeout = 0;
  let session = 0;

  function updateStats() {
    api.setStats([
      { label: "Moves", value: moves },
      { label: "Time", value: formatTime(seconds) },
      { label: "Best", value: best ? `${best} moves` : "—" }
    ]);
  }

  function deal() {
    deck = shuffle([...PAIRS, ...PAIRS].map((pair) => ({ ...pair, faceUp: false, matched: false })));
    flipped = [];
    matchedPairs = 0;
    moves = 0;
    seconds = 0;
    locked = false;
    timerStarted = false;
    renderBoard();
    updateStats();
  }

  function renderBoard() {
    const frag = document.createDocumentFragment();
    deck.forEach((card, index) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "mem-card";
      btn.dataset.index = String(index);
      btn.innerHTML = `
        <span class="mem-card-inner">
          <span class="mem-face mem-front" aria-hidden="true">?</span>
          <span class="mem-face mem-back" aria-hidden="true">${card.emoji}</span>
        </span>
      `;
      frag.append(btn);
    });
    board.replaceChildren(frag);
    updateBoard();
  }

  function updateBoard() {
    const buttons = board.children;
    for (let i = 0; i < buttons.length; i += 1) {
      const btn = buttons[i];
      const card = deck[i];
      if (!card) continue;
      const open = card.faceUp || card.matched;
      btn.classList.toggle("is-flipped", open);
      btn.classList.toggle("is-matched", card.matched);
      btn.setAttribute("aria-pressed", String(open));
      btn.setAttribute("aria-disabled", String(card.matched));
      btn.setAttribute(
        "aria-label",
        card.matched
          ? `Card ${i + 1}, ${card.name}, matched`
          : open
            ? `Card ${i + 1}, ${card.name}`
            : `Card ${i + 1}, face down`
      );
    }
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
    window.clearTimeout(flipTimeout);
    stopTimer();
    state = "running";
    best = api.getBest();
    deal();
    api.hideOverlay();
  }

  function win() {
    state = "over";
    stopTimer();
    const result = api.submitBest(moves);
    best = result.best;
    updateStats();
    const boardPos = centerOf(stage, board);
    celebrate(stage);
    burst(stage, boardPos.x, boardPos.y, {
      count: 24,
      power: 95,
      size: 9,
      shape: "square",
      colors: ["#ff5a47", "#ffc93c", "#3ddc97", "#57c7f2", "#8b6cf6", "#fff8ec"]
    });
    api.showOverlay({
      eyebrow: result.isNew ? "New best!" : "All matched!",
      title: `${moves} ${moves === 1 ? "move" : "moves"} · ${formatTime(seconds)}`,
      text: result.isNew
        ? "That is your best run yet. Think you can beat it?"
        : `You found all eight pairs. Best: ${best} moves.`,
      button: "Play again"
    });
  }

  function onBoardClick(e) {
    const btn = e.target.closest(".mem-card");
    if (!btn || state !== "running" || locked) return;
    const index = Number(btn.dataset.index);
    const card = deck[index];
    if (!card || card.faceUp || card.matched) return;

    if (!timerStarted) startTimer();

    card.faceUp = true;
    flipped.push(index);
    updateBoard();
    sfx("flip");

    if (flipped.length === 2) {
      moves += 1;
      updateStats();
      const [a, b] = flipped;
      const mySession = session;
      locked = true;

      if (deck[a].emoji === deck[b].emoji) {
        flipTimeout = window.setTimeout(() => {
          if (mySession !== session) return;
          deck[a].matched = true;
          deck[b].matched = true;
          deck[a].faceUp = false;
          deck[b].faceUp = false;
          flipped = [];
          locked = false;
          matchedPairs += 1;
          updateBoard();
          const cardEls = [...board.children];
          for (const cardIndex of [a, b]) {
            const cardEl = cardEls[cardIndex];
            if (!cardEl) continue;
            const pos = centerOf(stage, cardEl);
            burst(stage, pos.x, pos.y, {
              count: 10,
              colors: ["#3ddc97", "#ffc93c", "#fff8ec"],
              power: 46,
              size: 7
            });
          }
          sfx("good");
          if (matchedPairs === PAIRS.length) win();
        }, 420);
      } else {
        flipTimeout = window.setTimeout(() => {
          if (mySession !== session) return;
          deck[a].faceUp = false;
          deck[b].faceUp = false;
          flipped = [];
          locked = false;
          updateBoard();
          const cardEls = [...board.children];
          pulse(cardEls[a], "fx-wobble");
          pulse(cardEls[b], "fx-wobble");
          sfx("bad");
        }, 820);
      }
    }
  }

  function overlayAction() {
    if (state === "ready" || state === "over") start();
  }

  actions.overlay = overlayAction;
  actions.pause = () => {};
  actions.restart = () => {
    session += 1;
    window.clearTimeout(flipTimeout);
    stopTimer();
    start();
  };

  board.addEventListener("click", onBoardClick);

  // Initial view behind the "Start game" card.
  state = "ready";
  best = api.getBest();
  deal();
  api.setPause(null);
  api.setRestart("Restart");
  api.showOverlay({
    eyebrow: "Brain game",
    title: "Memory Match",
    text: "Flip two cards at a time. If they match, they stay face up. Find all eight pairs in as few moves as you can.",
    button: "Start game"
  });

  return function cleanup() {
    session += 1;
    window.clearTimeout(flipTimeout);
    stopTimer();
  };
}
