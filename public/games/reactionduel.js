// Reaction Duel — local two-player reflex battle. P1: A, P2: L (or tap your pad).
import {
  sfx,
  burst,
  centerOf,
  floatText,
  flash,
  shake,
  confetti,
  pulse,
  prefersReducedMotion
} from "./fx.js";

const TARGET = 5;
const WAIT_MIN = 1500;
const WAIT_MAX = 4000;
const RESULT_MS = 1150;
const P1_COLOR = "#ff5a47";
const P2_COLOR = "#57c7f2";

export default function mountReactionDuel({ stage, api, actions }) {
  stage.dataset.game = "reactionduel";
  stage.innerHTML = `
    <div class="duel-wrap" data-phase="ready">
      <div class="duel-arena" data-arena data-phase="ready">
        <div class="duel-side duel-side-p1">
          <span class="duel-name">Player 1</span>
          <b class="duel-score" data-score="1">0</b>
          <span class="duel-key" aria-hidden="true">A</span>
        </div>
        <div class="duel-center">
          <p class="duel-status" data-status role="status">First to 5 wins</p>
          <p class="duel-result" data-result></p>
        </div>
        <div class="duel-side duel-side-p2">
          <span class="duel-name">Player 2</span>
          <b class="duel-score" data-score="2">0</b>
          <span class="duel-key" aria-hidden="true">L</span>
        </div>
      </div>
      <div class="duel-pads">
        <button class="duel-pad duel-pad-p1" type="button" data-player="1" aria-label="Player 1 tap pad">Player 1 <small>Key A</small></button>
        <button class="duel-pad duel-pad-p2" type="button" data-player="2" aria-label="Player 2 tap pad">Player 2 <small>Key L</small></button>
      </div>
    </div>
  `;

  const wrap = stage.querySelector(".duel-wrap");
  const arena = stage.querySelector("[data-arena]");
  const statusEl = stage.querySelector("[data-status]");
  const resultEl = stage.querySelector("[data-result]");
  const padsEl = stage.querySelector(".duel-pads");
  const scoreEls = {
    1: stage.querySelector('[data-score="1"]'),
    2: stage.querySelector('[data-score="2"]')
  };
  const sideEls = {
    1: stage.querySelector(".duel-side-p1"),
    2: stage.querySelector(".duel-side-p2")
  };

  let scores = { 1: 0, 2: 0 };
  let phase = "ready"; // ready | wait | go | result | over
  let state = "ready"; // ready | running | over
  let fastest = null;
  let best = api.getBest();
  let goAt = 0;
  let session = 0;
  const timers = new Set();

  function clearTimers() {
    for (const id of timers) window.clearTimeout(id);
    timers.clear();
  }

  function later(fn, ms) {
    const mySession = session;
    const id = window.setTimeout(() => {
      timers.delete(id);
      if (mySession !== session) return;
      fn();
    }, ms);
    timers.add(id);
    return id;
  }

  function setPhase(next, statusText, resultText) {
    phase = next;
    arena.dataset.phase = next;
    wrap.dataset.phase = next;
    if (statusText !== undefined) statusEl.textContent = statusText;
    if (resultText !== undefined) resultEl.textContent = resultText;
  }

  function updateStats() {
    api.setStats([
      { label: "P1", value: scores[1] },
      { label: "P2", value: scores[2] },
      { label: "Best", value: best === null ? "—" : `${best} ms` }
    ]);
  }

  function updateScores(bumpPlayer) {
    scoreEls[1].textContent = String(scores[1]);
    scoreEls[2].textContent = String(scores[2]);
    if (bumpPlayer) pulse(scoreEls[bumpPlayer], "fx-pop");
  }

  function scheduleRound() {
    if (state !== "running") return;
    setPhase("wait", "Wait for green…", "");
    const wait = WAIT_MIN + Math.random() * (WAIT_MAX - WAIT_MIN);
    later(() => {
      if (state === "running" && phase === "wait") beginGo();
    }, wait);
  }

  function beginGo() {
    phase = "go";
    goAt = performance.now();
    arena.dataset.phase = "go";
    wrap.dataset.phase = "go";
    statusEl.textContent = "GO!";
    resultEl.textContent = "";
    pulse(statusEl, "fx-pop");
    sfx("tick");
  }

  function afterPoint() {
    if (scores[1] >= TARGET || scores[2] >= TARGET) {
      later(() => {
        if (state === "running") endMatch(scores[1] > scores[2] ? 1 : 2);
      }, 900);
      return;
    }
    later(() => {
      if (state === "running") scheduleRound();
    }, RESULT_MS);
  }

  function press(player) {
    if (state !== "running") return;
    if (phase !== "wait" && phase !== "go") return;

    if (phase === "wait") {
      const other = 3 - player;
      scores[other] += 1;
      setPhase(
        "result",
        "Too soon!",
        `Player ${player} jumped early — point to Player ${other}.`
      );
      updateStats();
      updateScores(other);
      sfx("bad");
      flash(stage, "rgba(255, 90, 71, 0.3)", 280);
      shake(wrap, { intensity: 7, duration: 280 });
      const pos = centerOf(stage, sideEls[player]);
      floatText(stage, pos.x, pos.y, "TOO SOON", { color: "#ff5a47", size: 17 });
      afterPoint();
      return;
    }

    const elapsed = Math.max(1, Math.round(performance.now() - goAt));
    scores[player] += 1;
    if (fastest === null || elapsed < fastest) fastest = elapsed;
    setPhase(
      "result",
      `${elapsed} ms!`,
      `Player ${player} wins the round in ${elapsed} ms.`
    );
    updateStats();
    updateScores(player);
    sfx("good");
    const pos = centerOf(stage, sideEls[player]);
    if (!prefersReducedMotion()) {
      burst(stage, pos.x, pos.y, {
        count: 14,
        colors: player === 1 ? [P1_COLOR, "#ffc93c", "#fff8ec"] : [P2_COLOR, "#ffc93c", "#fff8ec"],
        power: 58,
        size: 7
      });
      floatText(stage, pos.x, pos.y, `${elapsed} ms`, {
        color: player === 1 ? "#ffb1a6" : "#b9e7fb",
        size: 18
      });
    }
    afterPoint();
  }

  function endMatch(winner) {
    clearTimers();
    state = "over";
    setPhase(
      "over",
      `Player ${winner} wins!`,
      fastest === null ? "No clean reactions this time" : `Fastest reaction: ${fastest} ms`
    );

    let result = { best, isNew: false };
    if (fastest !== null) {
      result = api.submitBest(fastest);
      best = result.best;
    }
    updateStats();

    if (fastest !== null && result.isNew && !prefersReducedMotion()) {
      confetti(stage, { count: 44, duration: 2100 });
    }
    sfx("win");
    api.setPause(null);
    api.showOverlay({
      eyebrow: result.isNew && fastest !== null ? "New best time!" : "Match over",
      title: `Player ${winner} wins!`,
      text:
        `Final score ${scores[1]} – ${scores[2]}.` +
        (fastest === null
          ? " No clean reactions this time — wait for green!"
          : ` Fastest clean reaction: ${fastest} ms. Best: ${best} ms.`),
      button: "Play again"
    });
  }

  function start() {
    session += 1;
    clearTimers();
    scores = { 1: 0, 2: 0 };
    fastest = null;
    best = api.getBest();
    state = "running";
    updateStats();
    updateScores();
    api.hideOverlay();
    api.setPause(null);
    setPhase("wait", "Wait for green…", "");
    scheduleRound();
  }

  function onKeyDown(e) {
    if (e.altKey || e.ctrlKey || e.metaKey || e.repeat) return;
    const key = e.key.toLowerCase();
    if (key === "a") press(1);
    else if (key === "l") press(2);
  }

  function onPadPointerDown(e) {
    const pad = e.target.closest(".duel-pad");
    if (!pad) return;
    e.preventDefault();
    press(Number(pad.dataset.player));
  }

  function onPadClick(e) {
    const pad = e.target.closest(".duel-pad");
    if (!pad) return;
    // Keyboard activation (Enter/Space) sends a click with detail 0.
    // Pointer presses are already handled on pointerdown.
    if (e.detail === 0) press(Number(pad.dataset.player));
  }

  actions.overlay = () => {
    if (state === "ready" || state === "over") start();
  };
  actions.pause = () => {};
  actions.restart = () => {
    start();
  };

  window.addEventListener("keydown", onKeyDown);
  padsEl.addEventListener("pointerdown", onPadPointerDown);
  padsEl.addEventListener("click", onPadClick);

  // Initial view behind the "Start game" card.
  state = "ready";
  best = api.getBest();
  updateStats();
  updateScores();
  api.setPause(null);
  api.setRestart("Restart");
  api.showOverlay({
    eyebrow: "Two players · one device",
    title: "Reaction Duel",
    text: "Wait for green, then be first to press. Player 1: A · Player 2: L. Tap your pad on touch screens. Tap too soon and your rival gets the point. First to 5 wins.",
    button: "Start game"
  });

  return function cleanup() {
    session += 1;
    clearTimers();
    window.removeEventListener("keydown", onKeyDown);
    padsEl.removeEventListener("pointerdown", onPadPointerDown);
    padsEl.removeEventListener("click", onPadClick);
  };
}
