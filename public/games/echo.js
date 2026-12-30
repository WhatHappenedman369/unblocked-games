// Colour Echo — watch the pads light up, then repeat the pattern in order.
import { burst, centerOf, confetti, flash, shake, sfx } from "./fx.js";

const PAD_NAMES = ["Coral", "Gold", "Mint", "Sky"];
const PAD_COLORS = ["#ff5a47", "#ffc93c", "#3ddc97", "#57c7f2"];
const LIT_MS = 430;
const GAP_MS = 190;

export default function mountEcho({ stage, api, actions }) {
  stage.dataset.game = "echo";
  stage.innerHTML = `
    <div class="echo-wrap">
      <div class="echo-pads" role="group" aria-label="Colour pads">
        ${PAD_NAMES.map(
          (name, index) =>
            `<button class="echo-pad echo-pad-${index}" type="button" data-pad="${index}" aria-label="${name} pad"></button>`
        ).join("")}
      </div>
      <p class="echo-status" data-status role="status">Watch the pattern.</p>
    </div>
  `;
  const padEls = [...stage.querySelectorAll(".echo-pad")];
  const statusEl = stage.querySelector("[data-status]");

  let sequence = [];
  let inputIndex = 0;
  let score = 0;
  let best = api.getBest();
  let state = "ready"; // ready | showing | input | between | over
  let playTimeout = 0;
  let session = 0;

  function updateStats() {
    api.setStats([
      { label: "Score", value: score },
      { label: "Pattern", value: sequence.length || "—" },
      { label: "Best", value: best === null ? "—" : `${best} steps` }
    ]);
  }

  function clearPlayback() {
    window.clearTimeout(playTimeout);
    playTimeout = 0;
    padEls.forEach((pad) => pad.classList.remove("is-lit"));
  }

  function randomPad() {
    return Math.floor(Math.random() * padEls.length);
  }

  function playSequence() {
    clearPlayback();
    state = "showing";
    inputIndex = 0;
    statusEl.textContent = "Watch the pattern…";
    const mySession = session;
    let step = 0;

    function nextPad() {
      if (mySession !== session || state !== "showing") return;
      if (step >= sequence.length) {
        state = "input";
        statusEl.textContent = "Your turn!";
        return;
      }
      const padIndex = sequence[step];
      step += 1;
      padEls[padIndex].classList.add("is-lit");
      sfx("select");
      playTimeout = window.setTimeout(() => {
        if (mySession !== session) return;
        padEls[padIndex].classList.remove("is-lit");
        playTimeout = window.setTimeout(nextPad, GAP_MS);
      }, LIT_MS);
    }

    playTimeout = window.setTimeout(nextPad, 420);
  }

  function endGame() {
    clearPlayback();
    state = "over";
    const result = score > 0 ? api.submitBest(score) : { best, isNew: false };
    best = result.best;
    updateStats();
    statusEl.textContent = "Not quite.";
    sfx(result.isNew && score > 0 ? "win" : "lose");
    if (result.isNew && score > 0) confetti(stage, { count: 38, duration: 2000 });
    api.showOverlay({
      eyebrow: result.isNew && score > 0 ? "New best!" : "Good try!",
      title: score > 0 ? `${score} in a row` : "So close!",
      text:
        score > 0
          ? `You remembered ${score} ${score === 1 ? "step" : "steps"} in a row. Best: ${best} steps. Ready to try a longer pattern?`
          : "Tap the pads in the same order they lit up. Start with one step and build from there.",
      button: "Play again"
    });
  }

  function completeRound() {
    score = sequence.length;
    updateStats();
    state = "between";
    statusEl.textContent = "Nice! Get ready…";
    sfx("good");
    flash(stage, "rgba(61, 220, 151, .2)", 320);
    const mySession = session;
    playTimeout = window.setTimeout(() => {
      if (mySession !== session) return;
      sequence.push(randomPad());
      updateStats();
      playSequence();
    }, 780);
  }

  function start() {
    session += 1;
    clearPlayback();
    sequence = [randomPad()];
    inputIndex = 0;
    score = 0;
    best = api.getBest();
    state = "showing";
    updateStats();
    api.hideOverlay();
    playSequence();
  }

  function onPadClick(e) {
    const btn = e.target.closest(".echo-pad");
    if (!btn || state !== "input") return;
    const index = Number(btn.dataset.pad);
    if (!Number.isInteger(index) || index < 0 || index >= padEls.length) return;

    const pos = centerOf(stage, btn);
    btn.classList.add("is-lit");
    window.setTimeout(() => btn.classList.remove("is-lit"), 170);

    if (index === sequence[inputIndex]) {
      sfx("pop");
      burst(stage, pos.x, pos.y, { colors: [PAD_COLORS[index], "#fff8ec"], count: 10, power: 46, size: 7 });
      inputIndex += 1;
      if (inputIndex >= sequence.length) completeRound();
    } else {
      sfx("bad");
      flash(stage, "rgba(255, 90, 71, .25)", 260);
      shake(stage, { intensity: 5, duration: 240 });
      endGame();
    }
  }

  actions.overlay = () => {
    if (state === "ready" || state === "over") start();
  };
  actions.pause = () => {};
  actions.restart = () => {
    session += 1;
    start();
  };

  stage.querySelector(".echo-pads").addEventListener("click", onPadClick);

  // Initial view behind the "Start game" card.
  state = "ready";
  best = api.getBest();
  sequence = [];
  updateStats();
  api.setPause(null);
  api.setRestart("Restart");
  api.showOverlay({
    eyebrow: "Memory game",
    title: "Colour Echo",
    text: "Watch the pads light up, then tap them in the same order. Each round adds one more step to the pattern. One wrong tap ends the run.",
    button: "Start game"
  });

  return function cleanup() {
    session += 1;
    clearPlayback();
  };
}
