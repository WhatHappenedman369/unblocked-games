// Mind Reader — rock, paper, scissors against a computer that learns your habits.
import { burst, centerOf, confetti, flash, floatText, pulse, shake, sfx } from "./fx.js";

const MOVES = [
  { name: "Rock", icon: "✊" },
  { name: "Paper", icon: "✋" },
  { name: "Scissors", icon: "✌️" }
];
const BEATS = [2, 0, 1]; // Rock beats Scissors, Paper beats Rock, Scissors beats Paper.

export default function mountMindReader({ stage, api, actions }) {
  stage.dataset.game = "mindreader";
  stage.innerHTML = `
    <div class="rps-wrap">
      <div class="rps-arena">
        <div class="rps-side">
          <span class="rps-label">You</span>
          <span class="rps-hand" data-you aria-hidden="true">?</span>
        </div>
        <span class="rps-vs" aria-hidden="true">VS</span>
        <div class="rps-side">
          <span class="rps-label">Mind Reader</span>
          <span class="rps-hand" data-ai aria-hidden="true">?</span>
        </div>
      </div>
      <p class="rps-result" data-result role="status">Pick a move. I will try to read you.</p>
      <div class="rps-moves" role="group" aria-label="Choose your move">
        ${MOVES.map(
          (move, index) =>
            `<button class="rps-move" type="button" data-move="${index}" aria-label="${move.name}"><span aria-hidden="true">${move.icon}</span><small>${move.name}</small></button>`
        ).join("")}
      </div>
      <p class="rps-note">It learns your habits. Change your pattern to keep it guessing.</p>
    </div>
  `;
  const youEl = stage.querySelector("[data-you]");
  const aiEl = stage.querySelector("[data-ai]");
  const resultEl = stage.querySelector("[data-result]");
  const arenaEl = stage.querySelector(".rps-arena");
  const moveBtns = [...stage.querySelectorAll(".rps-move")];

  let history = [];
  let streak = 0;
  let wins = 0;
  let losses = 0;
  let draws = 0;
  let best = api.getBest();
  let state = "ready"; // ready | running

  function updateStats() {
    api.setStats([
      { label: "Streak", value: streak },
      { label: "Best", value: best === null ? "—" : `${best} ${best === 1 ? "win" : "wins"}` },
      { label: "Wins", value: wins }
    ]);
  }

  function mostCommon(list) {
    const counts = [0, 0, 0];
    for (const move of list) counts[move] += 1;
    let pick = 0;
    for (let m = 1; m < 3; m += 1) if (counts[m] > counts[pick]) pick = m;
    return pick;
  }

  // Guess the player's next move from their habits, then play the move that beats it.
  function predictCounter() {
    if (!history.length) return Math.floor(Math.random() * 3);
    if (history.length >= 2) {
      const last = history[history.length - 1];
      const followers = [];
      for (let i = 0; i < history.length - 1; i += 1) {
        if (history[i] === last) followers.push(history[i + 1]);
      }
      if (followers.length) {
        const expected = mostCommon(followers);
        return (expected + 1) % 3;
      }
    }
    return (mostCommon(history) + 1) % 3;
  }

  function chooseAiMove() {
    // Keep it human: most rounds use the prediction, some rounds are a pure guess.
    if (Math.random() < 0.3) return Math.floor(Math.random() * 3);
    return predictCounter();
  }

  function start() {
    history = [];
    streak = 0;
    wins = 0;
    losses = 0;
    draws = 0;
    best = api.getBest();
    state = "running";
    youEl.textContent = "?";
    aiEl.textContent = "?";
    resultEl.textContent = "Pick a move. I will try to read you.";
    resultEl.className = "rps-result";
    updateStats();
    api.hideOverlay();
  }

  function playRound(playerMove) {
    if (state !== "running") return;
    const aiMove = chooseAiMove();
    history.push(playerMove);
    youEl.textContent = MOVES[playerMove].icon;
    aiEl.textContent = MOVES[aiMove].icon;
    const playerName = MOVES[playerMove].name;
    const aiName = MOVES[aiMove].name;

    let outcome;
    let newBest = false;
    if (playerMove === aiMove) {
      draws += 1;
      outcome = "draw";
      resultEl.textContent = `We both picked ${playerName}. A tie — try to surprise me.`;
    } else if (BEATS[playerMove] === aiMove) {
      wins += 1;
      streak += 1;
      outcome = "win";
      resultEl.textContent = `I played ${aiName}. You win this round! That is ${streak} in a row.`;
      const result = api.submitBest(streak);
      best = result.best;
      newBest = result.isNew;
    } else {
      losses += 1;
      streak = 0;
      outcome = "lose";
      resultEl.textContent = `I played ${aiName}. I read you this time. Change your pattern!`;
    }

    resultEl.className = `rps-result is-${outcome}`;
    updateStats();
    // A little bounce so every round feels alive.
    for (const el of [youEl, aiEl]) {
      if (typeof el.animate === "function") {
        el.animate(
          [
            { transform: "scale(1)" },
            { transform: "scale(1.22) rotate(-6deg)" },
            { transform: "scale(1)" }
          ],
          { duration: 260, easing: "ease-out" }
        );
      }
    }

    const centre = centerOf(stage, arenaEl);
    if (outcome === "win") {
      sfx(newBest ? "win" : "good");
      burst(stage, centre.x, centre.y, { colors: ["#3ddc97", "#ffc93c", "#fff8ec"], count: 14, power: 62, size: 8 });
      floatText(stage, centre.x, centre.y - 16, "WIN!", { color: "#3ddc97", size: 28 });
      pulse(arenaEl, "fx-pop");
      if (newBest || streak === 3) confetti(stage, { count: 30, duration: 1900 });
    } else if (outcome === "lose") {
      sfx("bad");
      flash(stage, "rgba(255, 90, 71, .2)", 240);
      shake(stage, { intensity: 5, duration: 240 });
      floatText(stage, centre.x, centre.y - 16, "LOSE", { color: "#ff8b7b", size: 24 });
    } else {
      sfx("tap");
      burst(stage, centre.x, centre.y, { colors: ["#ffc93c", "#fff8ec"], count: 8, power: 40, size: 6 });
      floatText(stage, centre.x, centre.y - 16, "DRAW", { color: "#ffc93c", size: 22 });
    }
  }

  actions.overlay = () => {
    if (state === "ready") start();
  };
  actions.pause = () => {};
  actions.restart = () => {
    start();
  };

  moveBtns.forEach((btn) => {
    btn.addEventListener("click", () => playRound(Number(btn.dataset.move)));
  });

  // Initial view behind the "Start game" card.
  state = "ready";
  best = api.getBest();
  updateStats();
  api.setPause(null);
  api.setRestart("New match");
  api.showOverlay({
    eyebrow: "Bluffing game",
    title: "Mind Reader",
    text: "Rock, paper, scissors — but your opponent learns your habits and predicts your next move. Win rounds to build a streak. Keep changing your pattern to stay ahead.",
    button: "Start game"
  });
}
