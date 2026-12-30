// Type Sprint — type as many words as you can in 30 seconds.
import { shuffle } from "./shared.js";
import { burst, centerOf, confetti, floatText, shake, sfx } from "./fx.js";

const GAME_TIME = 30;
const WORDS = [
  "apple", "beach", "bread", "chair", "cloud", "dance", "dream", "earth",
  "flame", "flower", "forest", "ghost", "glass", "grape", "happy", "heart",
  "house", "jelly", "juice", "kite", "learn", "lemon", "light", "lucky",
  "magic", "mango", "maple", "melon", "money", "moon", "mouse", "music",
  "night", "north", "ocean", "olive", "onion", "paint", "paper", "party",
  "peach", "pearl", "piano", "pilot", "pizza", "plant", "queen", "quiet",
  "radio", "rain", "river", "robot", "round", "salad", "scale", "shark",
  "sheep", "shine", "shoe", "silver", "smile", "snake", "space", "spark",
  "spoon", "spring", "star", "stone", "storm", "sugar", "sunny", "sweet",
  "table", "tiger", "toast", "train", "treat", "trust", "tulip", "under",
  "voice", "water", "whale", "wheat", "wheel", "wind", "window", "world",
  "yellow", "zebra"
];

export default function mountTypeSprint({ stage, api, actions }) {
  stage.dataset.game = "typesprint";
  stage.innerHTML = `
    <div class="type-wrap">
      <div class="type-display">
        <span class="type-current" data-current aria-live="polite"></span>
        <span class="type-next" data-next></span>
      </div>
      <input class="type-input" data-input type="text" inputmode="text" autocomplete="off"
        autocapitalize="off" autocorrect="off" spellcheck="false" maxlength="16"
        placeholder="Type the word here…" aria-label="Type the word shown above" disabled />
      <p class="type-msg" data-msg role="status">Type the word and it moves to the next one.</p>
    </div>
  `;
  const displayEl = stage.querySelector(".type-display");
  const currentEl = stage.querySelector("[data-current]");
  const nextEl = stage.querySelector("[data-next]");
  const input = stage.querySelector("[data-input]");
  const msgEl = stage.querySelector("[data-msg]");

  let queue = [];
  let score = 0;
  let wordsDone = 0;
  let timeLeft = GAME_TIME;
  let best = api.getBest();
  let state = "ready"; // ready | running | over
  let timerId = 0;
  let session = 0;
  let lastTickAt = 0;

  function updateStats() {
    api.setStats([
      { label: "Time", value: `${Math.max(0, timeLeft)}s` },
      { label: "Letters", value: score },
      { label: "Best", value: best === null ? "—" : `${best} ${best === 1 ? "letter" : "letters"}` }
    ]);
  }

  function renderWord(typed = "") {
    const word = queue[0] || "";
    const safeTyped = word.startsWith(typed) ? typed : "";
    currentEl.innerHTML = `<span class="type-done">${safeTyped}</span>${word.slice(safeTyped.length)}`;
    nextEl.textContent = queue.length > 1 ? `Next: ${queue.slice(1, 4).join(" · ")}` : "";
  }

  function refillQueue() {
    const fresh = shuffle(WORDS).filter((word) => !queue.includes(word));
    while (queue.length < 8 && fresh.length) queue.push(fresh.pop());
    if (queue.length < 8) queue.push(...shuffle(WORDS).slice(0, 8 - queue.length));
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
    queue = shuffle(WORDS).slice(0, 8);
    score = 0;
    wordsDone = 0;
    timeLeft = GAME_TIME;
    lastTickAt = 0;
    best = api.getBest();
    state = "running";
    input.value = "";
    input.disabled = false;
    input.classList.remove("is-bad");
    msgEl.textContent = "Type the word and it moves to the next one.";
    msgEl.classList.remove("is-bad");
    updateStats();
    renderWord();
    api.hideOverlay();
    startTimer();
    window.requestAnimationFrame(() => {
      if (state === "running") input.focus({ preventScroll: true });
    });
  }

  function endGame() {
    if (state === "over") return;
    state = "over";
    stopTimer();
    input.disabled = true;
    input.blur();
    const result = score > 0 ? api.submitBest(score) : { best, isNew: false };
    best = result.best;
    updateStats();
    if (result.isNew && score > 0) confetti(stage, { count: 36, duration: 1900 });
    sfx(result.isNew && score > 0 ? "win" : score > 0 ? "pop" : "lose");
    api.showOverlay({
      eyebrow: result.isNew && score > 0 ? "New best!" : "Time is up!",
      title: score > 0 ? `${score} letters` : "Ready, set, type!",
      text:
        score > 0
          ? `You typed ${wordsDone} ${wordsDone === 1 ? "word" : "words"} in 30 seconds. Best: ${best} letters.`
          : "Type each word exactly as it appears. The timer starts as soon as you begin.",
      button: "Play again"
    });
  }

  function completeWord() {
    const word = queue.shift();
    const pos = centerOf(stage, displayEl);
    score += word.length;
    wordsDone += 1;
    input.value = "";
    input.classList.remove("is-bad");
    refillQueue();
    updateStats();
    renderWord();
    msgEl.textContent = wordsDone % 5 === 0 ? `${wordsDone} words down. Keep going!` : "Nice! Next word…";
    msgEl.classList.remove("is-bad");
    sfx(wordsDone % 5 === 0 ? "combo" : "good");
    burst(stage, pos.x, pos.y, { colors: ["#3ddc97", "#ffc93c", "#57c7f2", "#fff8ec"], count: 14, power: 60, size: 8 });
    floatText(stage, pos.x, pos.y - 8, `+${word.length}`, { color: "#1f8a5c", size: 24 });
  }

  function onInput() {
    if (state !== "running") return;
    const word = queue[0] || "";
    const typed = input.value.toLowerCase();
    if (!word.startsWith(typed)) {
      const wasBad = input.classList.contains("is-bad");
      input.classList.add("is-bad");
      msgEl.textContent = "Not quite — backspace and try again.";
      msgEl.classList.add("is-bad");
      if (!wasBad) {
        sfx("bad");
        shake(displayEl, { intensity: 3, duration: 160 });
      }
      return;
    }
    input.classList.remove("is-bad");
    msgEl.classList.remove("is-bad");
    if (typed === word) {
      completeWord();
      return;
    }
    const now = performance.now();
    if (now - lastTickAt > 45) {
      lastTickAt = now;
      sfx("tick");
    }
    msgEl.textContent = "Keep typing…";
    renderWord(typed);
  }

  function onInputKeyDown(e) {
    if (e.key === "Enter") e.preventDefault();
    if (e.altKey || e.ctrlKey || e.metaKey) return;
  }

  actions.overlay = () => {
    if (state === "ready" || state === "over") start();
  };
  actions.pause = () => {};
  actions.restart = () => {
    session += 1;
    start();
  };

  input.addEventListener("input", onInput);
  input.addEventListener("keydown", onInputKeyDown);

  // Initial view behind the "Start game" card.
  state = "ready";
  best = api.getBest();
  queue = shuffle(WORDS).slice(0, 8);
  updateStats();
  renderWord();
  api.setPause(null);
  api.setRestart("Restart");
  api.showOverlay({
    eyebrow: "Typing game",
    title: "Type Sprint",
    text: "Type each word exactly as it appears. Finish a word and the next one takes its place. Every letter counts toward your score. You have 30 seconds — ready?",
    button: "Start game"
  });

  return function cleanup() {
    session += 1;
    stopTimer();
  };
}
