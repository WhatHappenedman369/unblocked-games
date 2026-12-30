// Quick Tap — a five-round reaction time test.
import { burst, centerOf, confetti, flash, floatText, shake, sfx } from "./fx.js";

const ROUNDS = 5;

export default function mountQuickTap({ stage, api, actions }) {
  stage.dataset.game = "quicktap";
  stage.innerHTML = `
    <div class="tap-wrap">
      <button class="tap-pad" type="button" data-state="idle"
        aria-label="Reaction pad. Wait for green, then tap as fast as you can.">
        <span class="tap-big">Wait for green</span>
        <span class="tap-small">Tap the pad when it turns green.</span>
      </button>
      <div class="tap-rounds" aria-hidden="true">
        <span class="tap-rounds-label">Rounds</span>
        ${"<span class=\"tap-dot\"></span>".repeat(ROUNDS)}
      </div>
    </div>
  `;
  const pad = stage.querySelector(".tap-pad");
  const big = pad.querySelector(".tap-big");
  const small = pad.querySelector(".tap-small");
  const dots = [...stage.querySelectorAll(".tap-dot")];

  let state = "ready"; // ready | waiting | go | early | between | over
  let round = 1;
  let times = [];
  let lastTime = null;
  let best = api.getBest();
  let waitTimeout = 0;
  let goAt = 0;
  let session = 0;

  function setPad(visualState, title, hint, label) {
    pad.dataset.state = visualState;
    big.textContent = title;
    small.textContent = hint;
    pad.setAttribute("aria-label", label || `${title}. ${hint}`);
  }

  function updateStats() {
    api.setStats([
      { label: "Round", value: `${Math.min(round, ROUNDS)} / ${ROUNDS}` },
      { label: "Last", value: lastTime === null ? "—" : `${lastTime} ms` },
      { label: "Best", value: best === null ? "—" : `${best} ms` }
    ]);
  }

  function updateDots() {
    dots.forEach((dot, index) => {
      dot.classList.toggle("is-done", index < times.length);
      dot.classList.toggle("is-current", index === times.length && state !== "over");
    });
  }

  function clearWait() {
    window.clearTimeout(waitTimeout);
    waitTimeout = 0;
  }

  function start() {
    session += 1;
    clearWait();
    state = "waiting";
    round = 1;
    times = [];
    lastTime = null;
    best = api.getBest();
    updateStats();
    api.hideOverlay();
    pad.focus({ preventScroll: true });
    scheduleWait();
  }

  function scheduleWait() {
    clearWait();
    const mySession = session;
    state = "waiting";
    setPad(
      "wait",
      "Wait…",
      `Round ${round} of ${ROUNDS} · don’t tap yet`,
      `Round ${round} of ${ROUNDS}. Wait for green.`
    );
    updateStats();
    updateDots();
    const delay = 1300 + Math.random() * 2600;
    waitTimeout = window.setTimeout(() => {
      if (mySession !== session || state !== "waiting") return;
      state = "go";
      goAt = performance.now();
      setPad("go", "Tap!", "Now! Tap as fast as you can.", "Green. Tap now!");
      sfx("tick");
    }, delay);
  }

  function finish() {
    clearWait();
    state = "over";
    const average = Math.round(times.reduce((sum, value) => sum + value, 0) / times.length);
    lastTime = times[times.length - 1];
    const result = api.submitBest(average);
    best = result.best;
    updateStats();
    updateDots();
    setPad(
      "result",
      "Done!",
      `${average} ms average`,
      `Finished with an average of ${average} milliseconds.`
    );
    if (result.isNew) confetti(stage, { count: 40, duration: 2000 });
    sfx("win");
    const list = times.join(" · ");
    api.showOverlay({
      eyebrow: result.isNew ? "New best!" : "Nice reflexes!",
      title: `${average} ms average`,
      text: `Rounds: ${list} ms. Best average: ${best} ms.`,
      button: "Play again"
    });
  }

  function onPadClick() {
    if (state === "waiting") {
      clearWait();
      state = "early";
      setPad(
        "early",
        "Too soon!",
        "You tapped before green. Tap to try this round again.",
        "Too soon. Tap to try this round again."
      );
      const earlyPos = centerOf(stage, pad);
      sfx("bad");
      flash(stage, "rgba(255, 201, 60, .28)", 260);
      shake(stage, { intensity: 5, duration: 220 });
      floatText(stage, earlyPos.x, earlyPos.y - 12, "Too soon!", { color: "#c8321f", size: 18 });
      return;
    }

    if (state === "early") {
      scheduleWait();
      return;
    }

    if (state === "go") {
      const elapsed = Math.round(performance.now() - goAt);
      times.push(elapsed);
      lastTime = elapsed;
      const pos = centerOf(stage, pad);
      sfx(elapsed <= 250 ? "combo" : "score");
      burst(stage, pos.x, pos.y, { colors: ["#3ddc97", "#ffc93c", "#57c7f2", "#fff8ec"], count: 10, power: 56, size: 8 });
      floatText(stage, pos.x, pos.y - 12, `${elapsed} ms`, { color: "#14213d", size: 20 });

      if (round >= ROUNDS) {
        finish();
        return;
      }

      state = "between";
      setPad(
        "result",
        `${elapsed} ms`,
        `Round ${round} done. Tap when you are ready for round ${round + 1}.`,
        `Round ${round}: ${elapsed} milliseconds. Tap to continue.`
      );
      round += 1;
      updateStats();
      updateDots();
      return;
    }

    if (state === "between") {
      scheduleWait();
    }
  }

  function overlayAction() {
    if (state === "ready" || state === "over") start();
  }

  actions.overlay = overlayAction;
  actions.pause = () => {};
  actions.restart = () => {
    session += 1;
    clearWait();
    start();
  };

  pad.addEventListener("click", onPadClick);

  // Initial view behind the "Start game" card.
  state = "ready";
  best = api.getBest();
  updateStats();
  updateDots();
  setPad("idle", "Wait for green", "Tap the pad when it turns green.");
  api.setPause(null);
  api.setRestart("Restart");
  api.showOverlay({
    eyebrow: "Reflex test",
    title: "Quick Tap",
    text: "Tap the pad the moment it turns green. Five rounds, one average. Tap too early and you retry that round.",
    button: "Start game"
  });

  return function cleanup() {
    session += 1;
    clearWait();
  };
}
