// Word Scramble — unscramble three words in a round. Hints cost 10 points.
import { shuffle } from "./shared.js";
import { burst, centerOf, confetti as confettiDrop, floatText, pulse, sfx } from "./fx.js";

const WORDS = [
  ["COFFEE", "A hot drink made from roasted beans"],
  ["PLANET", "Earth, Mars, or Jupiter, for example"],
  ["GARDEN", "A place where flowers and vegetables grow"],
  ["PUZZLE", "A brain teaser or a jigsaw"],
  ["ROCKET", "A vehicle that flies into space"],
  ["ORANGE", "A citrus fruit that is also a colour"],
  ["PENCIL", "A writing tool that can be sharpened"],
  ["CASTLE", "A grand old building with towers and walls"],
  ["DRAGON", "A fire-breathing beast from stories"],
  ["WINTER", "The coldest season of the year"],
  ["CAMERA", "A device for taking photos"],
  ["SILVER", "A shiny grey metal; second place at the Olympics"],
  ["GUITAR", "A musical instrument with six strings"],
  ["ISLAND", "A piece of land surrounded by water"],
  ["FOREST", "A large area covered in trees"],
  ["MARKET", "A place where people buy and sell things"],
  ["MIRROR", "You look into this to see yourself"],
  ["DONKEY", "An animal like a small horse with long ears"],
  ["SANDWICH", "Food between two slices of bread"],
  ["TREASURE", "Gold, jewels, and other valuable things"],
  ["PENGUIN", "A black and white bird that cannot fly"],
  ["RAINBOW", "Coloured bands in the sky after rain"],
  ["LIBRARY", "A quiet place full of books to borrow"],
  ["BICYCLE", "A two-wheeled machine you pedal"],
  ["VOLCANO", "A mountain that can erupt with lava"],
  ["MONKEY", "A playful animal that swings in trees"],
  ["COMET", "An icy space object with a bright tail"],
  ["MAGNET", "It pulls metal objects toward it"],
  ["ORBIT", "The path an object takes around a star"],
  ["PIXEL", "A tiny dot that makes up a digital image"],
  ["ROBOT", "A machine that can do tasks on its own"],
  ["TIGER", "A big striped cat"],
  ["LANTERN", "A portable light with a glass cover"],
  ["COMPASS", "A tool that points north"],
  ["BALLOON", "A rubber bag filled with air or gas"],
  ["CACTUS", "A spiky plant that lives in the desert"],
  ["DOLPHIN", "A smart sea animal that clicks and leaps"],
  ["KETCHUP", "A red sauce made from tomatoes"],
  ["OCTOPUS", "A sea animal with eight arms"],
  ["PUMPKIN", "A large orange squash"],
  ["SNOWMAN", "A figure made of snow, often with a carrot nose"],
  ["TORNADO", "A spinning funnel of wind"],
  ["WHISTLE", "You blow it to make a loud sound"],
  ["KITCHEN", "The room where food is cooked"],
  ["DESSERT", "Sweet food eaten after a meal"],
  ["ROOSTER", "A male chicken that crows"],
  ["HARVEST", "The time when crops are gathered"],
  ["MERMAID", "A mythical sea creature with a fish tail"],
  ["SUNRISE", "The moment the sun comes up"],
  ["FIREFLY", "A small insect that glows at night"]
];
const WORDS_PER_ROUND = 3;
const WORD_POINTS = 50;
const HINT_COST = 10;

function scramble(word) {
  const letters = word.split("");
  for (let i = 0; i < 24; i += 1) {
    const next = shuffle(letters).join("");
    if (next !== word) return next;
  }
  return letters.reverse().join("");
}

export default function mountWordScramble({ stage, api, actions }) {
  stage.dataset.game = "wordscramble";
  stage.innerHTML = `
    <div class="word-wrap">
      <div class="word-clue">
        <span class="word-clue-label">Clue</span>
        <p data-clue></p>
      </div>
      <div class="word-slots" data-slots role="group" aria-label="Your answer"></div>
      <div class="word-tiles" data-tiles role="group" aria-label="Scrambled letters. Tap a letter to add it to your answer."></div>
      <p class="word-msg" data-msg role="status"></p>
      <div class="word-actions">
        <button class="btn btn-small btn-ghost" type="button" data-undo>Undo</button>
        <button class="btn btn-small btn-primary" type="button" data-hint>Hint (−10)</button>
      </div>
    </div>
  `;

  const clueEl = stage.querySelector("[data-clue]");
  const slotsEl = stage.querySelector("[data-slots]");
  const tilesEl = stage.querySelector("[data-tiles]");
  const msgEl = stage.querySelector("[data-msg]");
  const undoBtn = stage.querySelector("[data-undo]");
  const hintBtn = stage.querySelector("[data-hint]");

  let roundWords = [];
  let wordIndex = 0;
  let word = "";
  let tiles = [];
  let picks = [];
  let hintUsed = false;
  let message = "";
  let wrongGuess = false;
  let totalScore = 0;
  let best = api.getBest();
  let state = "ready"; // ready | playing | solved | over

  function updateStats() {
    api.setStats([
      { label: "Word", value: `${Math.min(wordIndex + 1, WORDS_PER_ROUND)} / ${WORDS_PER_ROUND}` },
      { label: "Score", value: totalScore },
      { label: "Best", value: best === null ? "—" : `${best} pts` }
    ]);
  }

  function prefixIsCorrect() {
    return picks.every((tileId, index) => {
      const tile = tiles.find((item) => item.id === tileId);
      return tile && tile.char === word[index];
    });
  }

  function render() {
    clueEl.textContent = roundWords[wordIndex] ? roundWords[wordIndex][1] : "";

    const slots = [];
    for (let i = 0; i < word.length; i += 1) {
      const tile = picks[i] !== undefined ? tiles.find((item) => item.id === picks[i]) : null;
      slots.push(
        `<span class="word-slot${tile ? " is-filled" : ""}">${tile ? tile.char : ""}</span>`
      );
    }
    slotsEl.innerHTML = slots.join("");
    slotsEl.classList.toggle("is-wrong", wrongGuess);

    const showHint = state === "playing" && hintUsed && prefixIsCorrect() && picks.length < word.length;
    const nextChar = showHint ? word[picks.length] : null;

    tilesEl.innerHTML = tiles
      .map((tile) => {
        const used = picks.includes(tile.id);
        const glow = nextChar !== null && tile.char === nextChar && !used;
        return `<button class="word-tile${glow ? " is-hint" : ""}" type="button" data-tile="${tile.id}" aria-label="Letter ${tile.char}"${
          used || state !== "playing" ? " disabled" : ""
        }>${tile.char}</button>`;
      })
      .join("");

    msgEl.textContent = message;
    msgEl.classList.toggle("is-warn", wrongGuess);
    undoBtn.disabled = state !== "playing" || picks.length === 0;
    hintBtn.disabled = state !== "playing" || hintUsed;
  }

  function setupWord() {
    word = roundWords[wordIndex][0];
    const letters = scramble(word).split("");
    tiles = letters.map((char, id) => ({ id, char }));
    picks = [];
    hintUsed = false;
    wrongGuess = false;
    message = "Tap the letters in the right order.";
  }

  function start() {
    roundWords = shuffle(WORDS).slice(0, WORDS_PER_ROUND);
    wordIndex = 0;
    totalScore = 0;
    best = api.getBest();
    setupWord();
    state = "playing";
    updateStats();
    render();
    api.hideOverlay();
  }

  function nextWord() {
    wordIndex += 1;
    setupWord();
    state = "playing";
    updateStats();
    render();
    api.hideOverlay();
  }

  function finishWord() {
    const bonus = Math.max(10, WORD_POINTS - (hintUsed ? HINT_COST : 0));
    const slotPos = centerOf(stage, slotsEl);
    totalScore += bonus;
    wrongGuess = false;
    message = "";

    if (wordIndex >= WORDS_PER_ROUND - 1) {
      state = "over";
      const result = api.submitBest(totalScore);
      best = result.best;
      updateStats();
      render();
      sfx("win");
      confettiDrop(stage);
      burst(stage, slotPos.x, slotPos.y, {
        count: 24,
        colors: ["#ff5a47", "#ffc93c", "#3ddc97", "#57c7f2", "#fff8ec"],
        power: 96,
        size: 8,
        shape: "square"
      });
      floatText(stage, slotPos.x, slotPos.y - 10, `+${bonus}`, {
        color: "#ff5a47",
        size: 28,
        duration: 1000
      });
      api.showOverlay({
        eyebrow: result.isNew ? "New best!" : "Round complete!",
        title: `${totalScore} points`,
        text: `You unscrambled all three words. Best: ${best} points. Sixty points is a perfect word round.`,
        button: "Play again"
      });
      return;
    }

    state = "solved";
    updateStats();
    render();
    sfx("good");
    burst(stage, slotPos.x, slotPos.y, {
      count: 18,
      colors: ["#ffc93c", "#3ddc97", "#57c7f2", "#fff8ec"],
      power: 72,
      size: 7
    });
    floatText(stage, slotPos.x, slotPos.y - 10, `+${bonus}`, {
      color: "#ff5a47",
      size: 28,
      duration: 1000
    });
    api.showOverlay({
      eyebrow: `Word ${wordIndex + 1} of ${WORDS_PER_ROUND}`,
      title: "Solved!",
      text: `The word was ${word}. +${bonus} points. Total so far: ${totalScore}.`,
      button: "Next word"
    });
  }

  function checkGuess() {
    const answer = picks.map((tileId) => tiles.find((tile) => tile.id === tileId).char).join("");
    if (answer === word) {
      finishWord();
      return;
    }
    wrongGuess = true;
    message = "Not quite. Undo a letter or two and try again.";
    render();
    sfx("bad");
  }

  function onTilesClick(e) {
    const btn = e.target.closest(".word-tile");
    if (!btn || btn.disabled || state !== "playing") return;
    if (picks.length >= word.length) return;
    const id = Number(btn.dataset.tile);
    if (!Number.isInteger(id) || picks.includes(id)) return;
    if (!tiles[id]) return;

    if (wrongGuess) {
      wrongGuess = false;
      message = "Tap the letters in the right order.";
    }
    const tilePos = centerOf(stage, btn);
    picks.push(id);
    render();
    sfx("tap");
    const slotEl = slotsEl.children[picks.length - 1];
    if (slotEl) pulse(slotEl, "fx-pop");
    burst(stage, tilePos.x, tilePos.y, {
      count: 5,
      colors: ["#ffc93c", "#57c7f2", "#fff8ec"],
      power: 24,
      size: 4,
      duration: 420
    });
    if (picks.length === word.length) checkGuess();
  }

  function onUndo() {
    if (state !== "playing" || !picks.length) return;
    picks.pop();
    wrongGuess = false;
    message = hintUsed
      ? "Tap the glowing letter next, or keep going on your own."
      : "Tap the letters in the right order.";
    render();
    sfx("step");
  }

  function onHint() {
    if (state !== "playing" || hintUsed) return;
    if (!prefixIsCorrect()) {
      message = "That start is not right yet. Undo first, then use the hint.";
      wrongGuess = true;
      render();
      sfx("bad");
      return;
    }
    hintUsed = true;
    wrongGuess = false;
    message = "Hint on: tap a glowing letter. This word is now worth 40 points.";
    render();
    sfx("tick");
  }

  actions.overlay = () => {
    if (state === "solved") nextWord();
    else if (state === "ready" || state === "over") start();
  };
  actions.pause = () => {};
  actions.restart = () => {
    start();
  };

  tilesEl.addEventListener("click", onTilesClick);
  undoBtn.addEventListener("click", onUndo);
  hintBtn.addEventListener("click", onHint);

  // Initial view behind the "Start game" card.
  state = "ready";
  best = api.getBest();
  roundWords = shuffle(WORDS).slice(0, WORDS_PER_ROUND);
  wordIndex = 0;
  totalScore = 0;
  setupWord();
  updateStats();
  render();
  api.setPause(null);
  api.setRestart("Restart");
  api.showOverlay({
    eyebrow: "Word game",
    title: "Word Scramble",
    text: "Unscramble three words and earn up to 50 points for each one. Tap letters to build the word. A hint shows the next letter, but costs 10 points.",
    button: "Start game"
  });
}
