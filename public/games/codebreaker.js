// Code Cracker — find the secret four-peg colour code in eight guesses or fewer.
import { burst, celebrate, centerOf, pulse, sfx, shake } from "./fx.js";

const COLORS = [
  { id: "coral", name: "Coral", hex: "#ff5a47" },
  { id: "gold", name: "Gold", hex: "#ffc93c" },
  { id: "mint", name: "Mint", hex: "#3ddc97" },
  { id: "sky", name: "Sky", hex: "#57c7f2" },
  { id: "violet", name: "Violet", hex: "#8b6cf6" },
  { id: "ivory", name: "Ivory", hex: "#fffdf8" }
];
const COLOR_BY_ID = Object.fromEntries(COLORS.map((color) => [color.id, color]));
const LENGTH = 4;
const MAX_TRIES = 8;

function evaluate(guess, secret) {
  let exact = 0;
  const guessCounts = {};
  const secretCounts = {};

  for (let i = 0; i < LENGTH; i += 1) {
    if (guess[i] === secret[i]) exact += 1;
    else {
      guessCounts[guess[i]] = (guessCounts[guess[i]] || 0) + 1;
      secretCounts[secret[i]] = (secretCounts[secret[i]] || 0) + 1;
    }
  }

  let near = 0;
  for (const id of Object.keys(guessCounts)) {
    near += Math.min(guessCounts[id], secretCounts[id] || 0);
  }
  return { exact, near };
}

export default function mountCodeBreaker({ stage, api, actions }) {
  stage.dataset.game = "codebreaker";
  stage.innerHTML = `
    <div class="code-wrap">
      <div class="code-top">
        <div class="code-secret" data-secret></div>
        <p class="code-legend" aria-hidden="true"><span class="fb-dot fb-exact"></span> right spot<br><span class="fb-dot fb-near"></span> wrong spot</p>
      </div>
      <div class="code-history" data-history aria-live="polite"></div>
      <div class="code-current">
        <span class="code-label">Your guess</span>
        <div class="code-slots" data-slots role="group" aria-label="Your guess"></div>
      </div>
      <div class="code-palette" data-palette role="group" aria-label="Pick a colour"></div>
      <div class="code-actions">
        <button class="btn btn-small btn-ghost" type="button" data-undo>Undo</button>
        <button class="btn btn-small btn-primary" type="button" data-check>Check code</button>
      </div>
    </div>
  `;

  const secretEl = stage.querySelector("[data-secret]");
  const historyEl = stage.querySelector("[data-history]");
  const slotsEl = stage.querySelector("[data-slots]");
  const paletteEl = stage.querySelector("[data-palette]");
  const undoBtn = stage.querySelector("[data-undo]");
  const checkBtn = stage.querySelector("[data-check]");

  let secret = [];
  let guess = [];
  let history = [];
  let used = 0;
  let lastFeedback = null;
  let revealed = false;
  let best = api.getBest();
  let state = "ready"; // ready | running | over

  function updateStats() {
    api.setStats([
      { label: "Guesses", value: `${used} / ${MAX_TRIES}` },
      { label: "Best", value: best === null ? "—" : `${best} ${best === 1 ? "guess" : "guesses"}` },
      {
        label: "Last",
        value: lastFeedback ? `${lastFeedback.exact} exact · ${lastFeedback.near} near` : "—"
      }
    ]);
  }

  function pegSpan(id, extraClass = "") {
    if (!id) return `<span class="code-peg is-empty ${extraClass}" aria-hidden="true">?</span>`;
    const color = COLOR_BY_ID[id];
    return `<span class="code-peg ${extraClass}" style="background:${color.hex}" aria-hidden="true"></span>`;
  }

  function renderSecret() {
    const pegs = Array.from({ length: LENGTH }, (_, i) => pegSpan(revealed ? secret[i] : null)).join("");
    secretEl.innerHTML = `<span class="code-label">Secret code</span><span class="code-pegs">${pegs}</span>`;
    secretEl.setAttribute(
      "aria-label",
      revealed ? `Secret code: ${secret.map((id) => COLOR_BY_ID[id].name).join(", ")}` : "Secret code is hidden"
    );
  }

  function renderHistory() {
    if (!history.length) {
      historyEl.innerHTML = `<p class="code-empty">Your checked guesses will show up here.</p>`;
      return;
    }

    historyEl.innerHTML = history
      .map((row, index) => {
        const pegs = row.guess.map((id) => pegSpan(id)).join("");
        const dots = [];
        for (let i = 0; i < row.fb.exact; i += 1) dots.push('<span class="fb-dot fb-exact"></span>');
        for (let i = 0; i < row.fb.near; i += 1) dots.push('<span class="fb-dot fb-near"></span>');
        for (let i = 0; i < LENGTH - row.fb.exact - row.fb.near; i += 1) dots.push('<span class="fb-dot fb-none"></span>');
        const names = row.guess.map((id) => COLOR_BY_ID[id].name).join(", ");
        return `
          <div class="code-row" role="listitem" aria-label="Guess ${index + 1}: ${names}. ${row.fb.exact} exact, ${row.fb.near} near.">
            <span class="code-pegs">${pegs}</span>
            <span class="code-feedback" title="${row.fb.exact} exact, ${row.fb.near} near">${dots.join("")}</span>
          </div>
        `;
      })
      .join("");

    historyEl.scrollTop = historyEl.scrollHeight;
  }

  function renderSlots() {
    const slots = [];
    for (let i = 0; i < LENGTH; i += 1) {
      const id = guess[i];
      if (id) {
        const color = COLOR_BY_ID[id];
        slots.push(
          `<button class="code-slot is-filled" type="button" data-slot="${i}" style="background:${color.hex}" aria-label="Slot ${i + 1}: ${color.name}. Tap to remove."></button>`
        );
      } else {
        slots.push(
          `<button class="code-slot" type="button" data-slot="${i}" aria-label="Slot ${i + 1}: empty" disabled></button>`
        );
      }
    }
    slotsEl.innerHTML = slots.join("");
  }

  function renderPalette() {
    paletteEl.innerHTML = COLORS.map(
      (color) =>
        `<button class="code-swatch" type="button" data-color="${color.id}" style="background:${color.hex}" aria-label="Add ${color.name}"${
          state !== "running" || guess.length >= LENGTH ? " disabled" : ""
        }></button>`
    ).join("");
  }

  function renderControls() {
    undoBtn.disabled = state !== "running" || guess.length === 0;
    checkBtn.disabled = state !== "running" || guess.length !== LENGTH;
  }

  function renderAll() {
    renderSecret();
    renderHistory();
    renderSlots();
    renderPalette();
    renderControls();
  }

  function start() {
    secret = Array.from({ length: LENGTH }, () => COLORS[Math.floor(Math.random() * COLORS.length)].id);
    guess = [];
    history = [];
    used = 0;
    lastFeedback = null;
    revealed = false;
    best = api.getBest();
    state = "running";
    updateStats();
    renderAll();
    api.hideOverlay();
  }

  function reveal() {
    revealed = true;
    renderSecret();
  }

  function win() {
    state = "over";
    const result = api.submitBest(used);
    best = result.best;
    reveal();
    updateStats();
    renderAll();
    celebrate(stage);
    const secretPos = centerOf(stage, secretEl);
    burst(stage, secretPos.x, secretPos.y, {
      count: 26,
      colors: ["#ff5a47", "#ffc93c", "#3ddc97", "#57c7f2", "#8b6cf6", "#fff8ec"],
      power: 100,
      size: 8,
      shape: "square"
    });
    const names = secret.map((id) => COLOR_BY_ID[id].name).join(" · ");
    api.showOverlay({
      eyebrow: result.isNew ? "New best!" : used === 1 ? "First try!" : "Code cracked!",
      title: `${used} ${used === 1 ? "guess" : "guesses"}`,
      text: `The secret code was ${names}. Best: ${best} ${best === 1 ? "guess" : "guesses"}.`,
      button: "Play again"
    });
  }

  function lose() {
    state = "over";
    reveal();
    renderAll();
    sfx("lose");
    shake(stage, { intensity: 5, duration: 300 });
    const names = secret.map((id) => COLOR_BY_ID[id].name).join(" · ");
    api.showOverlay({
      eyebrow: "Out of tries",
      title: "Code not cracked",
      text: `The secret code was ${names}. Give it another go — you get eight guesses.`,
      button: "Try again"
    });
  }

  function checkGuess() {
    if (state !== "running" || guess.length !== LENGTH) return;
    used += 1;
    const fb = evaluate(guess, secret);
    history.push({ guess: guess.slice(), fb });
    lastFeedback = fb;
    updateStats();

    if (fb.exact === LENGTH) {
      win();
      return;
    }
    if (used >= MAX_TRIES) {
      lose();
      return;
    }

    guess = [];
    renderAll();
    const rows = historyEl.querySelectorAll(".code-row");
    const lastRow = rows[rows.length - 1];
    if (lastRow) {
      if (fb.exact + fb.near === 0) {
        const pos = centerOf(stage, lastRow);
        burst(stage, pos.x, pos.y, {
          count: 8,
          colors: ["#6b7a99", "#fff8ec"],
          power: 36,
          size: 5,
          duration: 480
        });
      }
    }
    sfx(fb.exact + fb.near > 0 ? "good" : "bad");
  }

  function onPaletteClick(e) {
    const btn = e.target.closest(".code-swatch");
    if (!btn || btn.disabled || state !== "running") return;
    if (guess.length >= LENGTH) return;
    guess.push(btn.dataset.color);
    renderSlots();
    renderPalette();
    renderControls();
    sfx("select");
    const slotEl = slotsEl.querySelector(`[data-slot="${guess.length - 1}"]`);
    if (slotEl) {
      pulse(slotEl, "fx-pop");
      const pos = centerOf(stage, slotEl);
      burst(stage, pos.x, pos.y, {
        count: 5,
        colors: [COLOR_BY_ID[guess[guess.length - 1]].hex, "#fff8ec"],
        power: 24,
        size: 4,
        duration: 420
      });
    }
  }

  function onSlotsClick(e) {
    const btn = e.target.closest(".code-slot.is-filled");
    if (!btn || state !== "running") return;
    const index = Number(btn.dataset.slot);
    if (!Number.isInteger(index) || index < 0 || index >= guess.length) return;
    guess.splice(index, 1);
    renderSlots();
    renderPalette();
    renderControls();
    sfx("step");
  }

  function onUndo() {
    if (state !== "running" || !guess.length) return;
    guess.pop();
    renderSlots();
    renderPalette();
    renderControls();
    sfx("step");
  }

  actions.overlay = () => {
    if (state === "ready" || state === "over") start();
  };
  actions.pause = () => {};
  actions.restart = () => {
    start();
  };

  paletteEl.addEventListener("click", onPaletteClick);
  slotsEl.addEventListener("click", onSlotsClick);
  undoBtn.addEventListener("click", onUndo);
  checkBtn.addEventListener("click", checkGuess);

  // Initial view behind the "Start game" card.
  state = "ready";
  best = api.getBest();
  revealed = false;
  updateStats();
  renderAll();
  api.setPause(null);
  api.setRestart("Restart");
  api.showOverlay({
    eyebrow: "Brain game",
    title: "Code Cracker",
    text: "Guess the secret four-peg colour code in eight tries or fewer. Dark dots mean the right colour in the right spot. Hollow dots mean the right colour in the wrong spot.",
    button: "Start game"
  });
}
