// Tower of Hanoi — move all five discs to the right peg, one at a time.
import { formatTime } from "./shared.js";
import { burst, celebrate, centerOf, pulse, sfx } from "./fx.js";

const DISC_COUNT = 5;
const PEG_NAMES = ["Left peg", "Middle peg", "Right peg"];

export default function mountHanoi({ stage, api, actions }) {
  stage.dataset.game = "hanoi";
  stage.innerHTML = `
    <div class="hanoi-wrap">
      <div class="hanoi-board" role="group" aria-label="Tower of Hanoi. Move all five discs from the left peg to the right peg.">
        ${[0, 1, 2]
          .map(
            (index) => `
          <button class="hanoi-peg" type="button" data-peg="${index}">
            <span class="hanoi-stack" data-stack="${index}"></span>
            <span class="hanoi-post" aria-hidden="true"></span>
            <span class="hanoi-base" aria-hidden="true"></span>
          </button>`
          )
          .join("")}
      </div>
      <p class="hanoi-msg" data-msg role="status"></p>
    </div>
  `;

  const wrapEl = stage.querySelector(".hanoi-wrap");
  const msgEl = stage.querySelector("[data-msg]");
  const pegEls = [...stage.querySelectorAll(".hanoi-peg")];
  const stackEls = pegEls.map((peg) => peg.querySelector(".hanoi-stack"));

  let pegs = [[], [], []];
  let selected = null;
  let moves = 0;
  let seconds = 0;
  let best = api.getBest();
  let state = "ready"; // ready | running | over
  let timerStarted = false;
  let timerId = 0;
  let winTimeout = 0;
  let denyTimeout = 0;
  let session = 0;

  function updateStats() {
    api.setStats([
      { label: "Moves", value: moves },
      { label: "Time", value: formatTime(seconds) },
      { label: "Best", value: best === null ? "—" : `${best} ${best === 1 ? "move" : "moves"}` }
    ]);
  }

  function render() {
    pegs.forEach((peg, index) => {
      const stack = stackEls[index];
      stack.innerHTML = "";
      peg.forEach((size) => {
        if (size > DISC_COUNT || size < 1) return;
        const disc = document.createElement("span");
        disc.className = `hanoi-disc disc-${size}`;
        disc.style.width = `${34 + size * 11}%`;
        disc.setAttribute("aria-hidden", "true");
        stack.append(disc);
      });
      const top = peg.length ? peg[peg.length - 1] : null;
      pegEls[index].classList.toggle("is-selected", selected === index);
      pegEls[index].setAttribute(
        "aria-label",
        `${PEG_NAMES[index]}, ${peg.length} ${peg.length === 1 ? "disc" : "discs"}${
          top ? `, top disc size ${top} of ${DISC_COUNT}` : ", empty"
        }${selected === index ? ", picked up" : ""}`
      );
    });
  }

  function setMessage(text) {
    msgEl.textContent = text;
  }

  function resetBoard() {
    pegs = [[], [], []];
    for (let size = DISC_COUNT; size >= 1; size -= 1) pegs[0].push(size);
    selected = null;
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
    window.clearTimeout(winTimeout);
    window.clearTimeout(denyTimeout);
    stopTimer();
    state = "running";
    best = api.getBest();
    moves = 0;
    seconds = 0;
    timerStarted = false;
    resetBoard();
    updateStats();
    render();
    setMessage("Tap a peg to pick up its top disc.");
    api.hideOverlay();
  }

  function win() {
    state = "over";
    stopTimer();
    const result = api.submitBest(moves);
    best = result.best;
    updateStats();
    setMessage("The whole tower made it to the right peg!");
    const towerPos = centerOf(stage, stackEls[2]);
    celebrate(stage);
    burst(stage, towerPos.x, towerPos.y, {
      count: 26,
      colors: ["#8b6cf6", "#57c7f2", "#3ddc97", "#ffc93c", "#ff5a47", "#fff8ec"],
      power: 95,
      size: 8,
      shape: "square"
    });
    const mySession = session;
    const finalMoves = moves;
    const finalTime = seconds;
    winTimeout = window.setTimeout(() => {
      if (mySession !== session) return;
      api.showOverlay({
        eyebrow: result.isNew ? "New best!" : "Tower complete!",
        title: `${finalMoves} ${finalMoves === 1 ? "move" : "moves"} · ${formatTime(finalTime)}`,
        text: result.isNew
          ? "That is your best run yet. Fifteen moves is the perfect score — can you match it?"
          : `You moved all five discs. Best: ${best} moves.`,
        button: "Play again"
      });
    }, 380);
  }

  function onPegClick(e) {
    const btn = e.target.closest(".hanoi-peg");
    if (!btn || state !== "running") return;
    const index = Number(btn.dataset.peg);
    if (index < 0 || index > 2) return;

    if (selected === null) {
      if (!pegs[index].length) {
        setMessage("That peg is empty. Pick a peg with a disc on top.");
        sfx("tap");
        return;
      }
      selected = index;
      setMessage("Picked up a disc. Now tap a peg to drop it.");
      render();
      sfx("place");
      const topDisc = stackEls[index].lastElementChild;
      if (topDisc) pulse(topDisc, "fx-pop");
      return;
    }

    if (selected === index) {
      selected = null;
      setMessage("Disc put back. Tap a peg to pick up its top disc.");
      render();
      sfx("step");
      return;
    }

    const moving = pegs[selected][pegs[selected].length - 1];
    const targetTop = pegs[index].length ? pegs[index][pegs[index].length - 1] : null;

    if (targetTop !== null && moving > targetTop) {
      setMessage("A bigger disc cannot sit on a smaller disc. Try another peg.");
      const stack = stackEls[index];
      stack.classList.remove("is-denied");
      void stack.offsetWidth;
      stack.classList.add("is-denied");
      sfx("bad");
      window.clearTimeout(denyTimeout);
      denyTimeout = window.setTimeout(() => {
        stack.classList.remove("is-denied");
      }, 360);
      return;
    }

    if (!timerStarted) startTimer();
    pegs[selected].pop();
    pegs[index].push(moving);
    selected = null;
    moves += 1;
    updateStats();
    render();
    sfx("step");
    const dropPos = centerOf(stage, stackEls[index]);
    burst(stage, dropPos.x, dropPos.y, {
      count: 7,
      colors: ["#ffc93c", "#57c7f2", "#ff5a47", "#3ddc97", "#8b6cf6"],
      power: 34,
      size: 5,
      duration: 480
    });
    const droppedDisc = stackEls[index].lastElementChild;
    if (droppedDisc) pulse(droppedDisc, "fx-pop");

    if (pegs[2].length === DISC_COUNT) {
      win();
      return;
    }
    setMessage(pegs[2].length === 0 ? "Good start. Keep going." : `${pegs[2].length} of ${DISC_COUNT} discs on the right peg.`);
  }

  actions.overlay = () => {
    if (state === "ready" || state === "over") start();
  };
  actions.pause = () => {};
  actions.restart = () => {
    start();
  };

  wrapEl.addEventListener("click", onPegClick);

  // Initial view behind the "Start game" card.
  state = "ready";
  best = api.getBest();
  resetBoard();
  updateStats();
  render();
  setMessage("Tap a peg to pick up its top disc.");
  api.setPause(null);
  api.setRestart("Restart");
  api.showOverlay({
    eyebrow: "Classic puzzle",
    title: "Tower of Hanoi",
    text: "Move all five discs to the right peg. Pick up one disc at a time, and never put a bigger disc on a smaller one. Fifteen moves is perfect.",
    button: "Start game"
  });

  return function cleanup() {
    session += 1;
    window.clearTimeout(winTimeout);
    window.clearTimeout(denyTimeout);
    stopTimer();
  };
}
