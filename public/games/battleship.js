// Battleship — sink the computer's fleet before it sinks yours.
import {
  sfx,
  burst,
  centerOf,
  shake,
  confetti,
  floatText,
  flash,
  prefersReducedMotion
} from "./fx.js";

const SIZE = 10;
const LETTERS = "ABCDEFGHIJ";
const SHIPS = [
  { name: "Carrier", size: 5 },
  { name: "Battleship", size: 4 },
  { name: "Cruiser", size: 3 },
  { name: "Submarine", size: 3 },
  { name: "Destroyer", size: 2 }
];
const NEIGHBORS = [
  [-1, 0],
  [1, 0],
  [0, -1],
  [0, 1]
];

function key(r, c) {
  return r * SIZE + c;
}

function inside(r, c) {
  return r >= 0 && r < SIZE && c >= 0 && c < SIZE;
}

function label(r, c) {
  return `${LETTERS[c]}${r + 1}`;
}

function pick(items) {
  return items[Math.floor(Math.random() * items.length)];
}

function shipCells(r, c, size, horizontal) {
  const cells = [];
  for (let i = 0; i < size; i += 1) {
    cells.push({ r: r + (horizontal ? 0 : i), c: c + (horizontal ? i : 0) });
  }
  return cells;
}

function fallbackFleet() {
  const grid = Array.from({ length: SIZE }, () => Array(SIZE).fill(-1));
  const ships = [];
  const spots = [
    { r: 0, c: 0, horizontal: true },
    { r: 2, c: 0, horizontal: true },
    { r: 4, c: 0, horizontal: false },
    { r: 0, c: 8, horizontal: false },
    { r: 8, c: 4, horizontal: true }
  ];
  SHIPS.forEach((spec, id) => {
    const spot = spots[id];
    const cells = shipCells(spot.r, spot.c, spec.size, spot.horizontal);
    for (const cell of cells) grid[cell.r][cell.c] = id;
    ships.push({ id, name: spec.name, size: spec.size, cells, hits: new Set(), sunk: false });
  });
  return { grid, ships };
}

// Random placement: build every valid spot for each ship and choose one.
function placeFleet() {
  for (let attempt = 0; attempt < 60; attempt += 1) {
    const grid = Array.from({ length: SIZE }, () => Array(SIZE).fill(-1));
    const ships = [];
    let stuck = false;
    for (let id = 0; id < SHIPS.length; id += 1) {
      const size = SHIPS[id].size;
      const options = [];
      for (let r = 0; r < SIZE; r += 1) {
        for (let c = 0; c < SIZE; c += 1) {
          for (const horizontal of [true, false]) {
            const cells = shipCells(r, c, size, horizontal);
            if (!cells.every((cell) => inside(cell.r, cell.c) && grid[cell.r][cell.c] === -1)) continue;
            options.push(cells);
          }
        }
      }
      if (!options.length) {
        stuck = true;
        break;
      }
      const cells = pick(options);
      for (const cell of cells) grid[cell.r][cell.c] = id;
      ships.push({ id, name: SHIPS[id].name, size, cells, hits: new Set(), sunk: false });
    }
    if (!stuck) return { grid, ships };
  }
  return fallbackFleet();
}

// Hunt / target AI. Never repeats a cell. Uses unsunk hits to find neighbors,
// and extends a line when two or more hits share a row or column.
function aiChooseShot(ships, shots) {
  const hot = [];
  const ends = [];

  for (const ship of ships) {
    if (ship.sunk) continue;
    const shipHits = ship.cells.filter((cell) => ship.hits.has(key(cell.r, cell.c)));
    if (!shipHits.length) continue;
    hot.push(...shipHits);
    if (shipHits.length >= 2) {
      const sameRow = shipHits.every((cell) => cell.r === shipHits[0].r);
      const sameCol = shipHits.every((cell) => cell.c === shipHits[0].c);
      if (sameRow) {
        const row = shipHits[0].r;
        const cols = shipHits.map((cell) => cell.c);
        for (const c of [Math.min(...cols) - 1, Math.max(...cols) + 1]) {
          if (inside(row, c) && !shots.has(key(row, c))) ends.push({ r: row, c });
        }
      } else if (sameCol) {
        const col = shipHits[0].c;
        const rows = shipHits.map((cell) => cell.r);
        for (const r of [Math.min(...rows) - 1, Math.max(...rows) + 1]) {
          if (inside(r, col) && !shots.has(key(r, col))) ends.push({ r, c: col });
        }
      }
    }
  }

  if (ends.length) return pick(ends);

  const candidates = [];
  const seen = new Set();
  for (const cell of hot) {
    for (const [dr, dc] of NEIGHBORS) {
      const r = cell.r + dr;
      const c = cell.c + dc;
      if (!inside(r, c)) continue;
      const k = key(r, c);
      if (shots.has(k) || seen.has(k)) continue;
      seen.add(k);
      candidates.push({ r, c });
    }
  }
  if (candidates.length) return pick(candidates);

  const parity = [];
  const rest = [];
  for (let r = 0; r < SIZE; r += 1) {
    for (let c = 0; c < SIZE; c += 1) {
      if (shots.has(key(r, c))) continue;
      const cell = { r, c };
      rest.push(cell);
      if ((r + c) % 2 === 0) parity.push(cell);
    }
  }
  const pool = parity.length ? parity : rest;
  return pool.length ? pick(pool) : null;
}

function remainingShips(fleet) {
  return fleet.ships.filter((ship) => !ship.sunk).length;
}

export default function mountBattleship({ stage, api, actions }) {
  stage.dataset.game = "battleship";
  stage.innerHTML = `
    <div class="bs-wrap">
      <p class="bs-status" data-status role="status">Your turn — fire at Enemy waters.</p>
      <div class="bs-boards">
        <section class="bs-panel">
          <header class="bs-panel-head">
            <span class="bs-panel-title">Your fleet</span>
            <span class="bs-left" data-own-left>5 ships left</span>
          </header>
          <div class="bs-board" data-board="own" role="img" aria-label="Your fleet board. Your ships and the computer's shots appear here.">
            ${Array.from({ length: SIZE * SIZE }, (_, i) => {
              const r = Math.floor(i / SIZE);
              const c = i % SIZE;
              return `<div class="bs-cell" data-r="${r}" data-c="${c}" aria-hidden="true"></div>`;
            }).join("")}
          </div>
        </section>
        <section class="bs-panel">
          <header class="bs-panel-head">
            <span class="bs-panel-title">Enemy waters</span>
            <span class="bs-left" data-enemy-left>5 ships left</span>
          </header>
          <div class="bs-board bs-board-enemy" data-board="enemy" role="group" aria-label="Enemy waters. Tap a square to fire. Columns are A to J and rows are 1 to 10.">
            ${Array.from({ length: SIZE * SIZE }, (_, i) => {
              const r = Math.floor(i / SIZE);
              const c = i % SIZE;
              return `<button class="bs-cell" type="button" data-r="${r}" data-c="${c}" aria-label="Fire at ${label(r, c)}"></button>`;
            }).join("")}
          </div>
        </section>
      </div>
    </div>
  `;

  const wrap = stage.querySelector(".bs-wrap");
  const statusEl = stage.querySelector("[data-status]");
  const ownBoardEl = stage.querySelector('[data-board="own"]');
  const enemyBoardEl = stage.querySelector('[data-board="enemy"]');
  const ownLeftEl = stage.querySelector("[data-own-left]");
  const enemyLeftEl = stage.querySelector("[data-enemy-left]");
  const ownCells = Array.from({ length: SIZE }, () => Array(SIZE).fill(null));
  const enemyCells = Array.from({ length: SIZE }, () => Array(SIZE).fill(null));

  ownBoardEl.querySelectorAll(".bs-cell").forEach((el) => {
    ownCells[Number(el.dataset.r)][Number(el.dataset.c)] = el;
  });
  enemyBoardEl.querySelectorAll(".bs-cell").forEach((el) => {
    enemyCells[Number(el.dataset.r)][Number(el.dataset.c)] = el;
  });

  let playerFleet = placeFleet();
  let enemyFleet = placeFleet();
  let aiShots = new Set();
  let playerShots = new Set();
  let streak = 0;
  let wins = 0;
  let best = api.getBest();
  let state = "ready"; // ready | running | over
  let turn = "player"; // player | ai | over
  let busy = false;
  let session = 0;
  let destroyed = false;
  const timers = new Set();

  function clearTimers() {
    for (const id of timers) window.clearTimeout(id);
    timers.clear();
  }

  function later(fn, ms) {
    const mySession = session;
    const id = window.setTimeout(() => {
      timers.delete(id);
      if (destroyed || mySession !== session) return;
      fn();
    }, ms);
    timers.add(id);
    return id;
  }

  function setStatus(text, tone = "") {
    statusEl.textContent = text;
    statusEl.className = `bs-status${tone ? ` is-${tone}` : ""}`;
  }

  function updateStats() {
    api.setStats([
      { label: "Your fleet", value: remainingShips(playerFleet) },
      { label: "Enemy fleet", value: remainingShips(enemyFleet) },
      { label: "Best", value: best === null ? "—" : `${best} ${best === 1 ? "win" : "wins"}` }
    ]);
  }

  function updateHeaders() {
    const own = remainingShips(playerFleet);
    const enemy = remainingShips(enemyFleet);
    if (ownLeftEl) ownLeftEl.textContent = `${own} ${own === 1 ? "ship" : "ships"} left`;
    if (enemyLeftEl) enemyLeftEl.textContent = `${enemy} ${enemy === 1 ? "ship" : "ships"} left`;
  }

  function renderBoards() {
    updateHeaders();
    for (let r = 0; r < SIZE; r += 1) {
      for (let c = 0; c < SIZE; c += 1) {
        const k = key(r, c);

        const ownEl = ownCells[r][c];
        const ownShipId = playerFleet.grid[r][c];
        const ownShip = ownShipId >= 0 ? playerFleet.ships[ownShipId] : null;
        const ownHit = aiShots.has(k);
        let ownClass = "bs-cell";
        if (ownShip) ownClass += " is-ship";
        if (ownHit) ownClass += ownShip ? " is-hit" : " is-miss";
        if (ownShip && ownShip.sunk) ownClass += " is-sunk";
        if (ownEl) ownEl.className = ownClass;

        const enemyEl = enemyCells[r][c];
        if (!enemyEl) continue;
        const enemyShipId = enemyFleet.grid[r][c];
        const enemyShip = enemyShipId >= 0 ? enemyFleet.ships[enemyShipId] : null;
        const fired = playerShots.has(k);
        let enemyClass = "bs-cell";
        let description = `Fire at ${label(r, c)}`;
        if (fired) {
          if (enemyShip) {
            enemyClass += " is-hit";
            if (enemyShip.sunk) {
              enemyClass += " is-sunk";
              description = `${label(r, c)}: sunk ship`;
            } else {
              description = `${label(r, c)}: hit`;
            }
          } else {
            enemyClass += " is-miss";
            description = `${label(r, c)}: miss`;
          }
        }
        enemyEl.className = enemyClass;
        enemyEl.disabled = fired || state === "over";
        enemyEl.setAttribute("aria-label", description);
      }
    }
  }

  function start() {
    session += 1;
    clearTimers();
    playerFleet = placeFleet();
    enemyFleet = placeFleet();
    aiShots = new Set();
    playerShots = new Set();
    state = "running";
    turn = "player";
    busy = false;
    best = api.getBest();
    updateStats();
    renderBoards();
    setStatus("Your turn — fire at Enemy waters.");
    api.hideOverlay();
    sfx("whoosh");
  }

  function endGame(outcome) {
    if (state === "over") return;
    state = "over";
    turn = "over";
    busy = false;
    renderBoards();
    const mySession = session;
    const shotsFired = playerShots.size;

    let spec;
    let delay = 600;

    if (outcome === "win") {
      streak += 1;
      wins += 1;
      const result = api.submitBest(streak);
      best = result.best;
      updateStats();
      setStatus("Victory! You sank the whole enemy fleet.", "win");
      sfx("win");
      if (!prefersReducedMotion()) {
        confetti(stage, { count: 48, duration: 2400 });
      }
      spec = {
        eyebrow: result.isNew ? "New best!" : "You win!",
        title: "Victory!",
        text: result.isNew
          ? `You sank all five enemy ships in ${shotsFired} shots and set a new best streak. Keep it going!`
          : `You sank all five enemy ships in ${shotsFired} shots. Best streak: ${best}.`,
        button: "Play again"
      };
      delay = 740;
    } else {
      streak = 0;
      updateStats();
      setStatus("The computer sank your whole fleet.", "lose");
      sfx("lose");
      shake(wrap, { intensity: 5, duration: 300 });
      spec = {
        eyebrow: "Computer wins",
        title: "Fleet lost",
        text: `The computer sank all five of your ships. Best streak: ${best ?? 0}. Try again?`,
        button: "Play again"
      };
    }

    renderBoards();
    later(() => {
      if (mySession !== session) return;
      api.showOverlay(spec);
    }, delay);
  }

  function fireAtEnemy(r, c) {
    if (state !== "running" || turn !== "player" || busy) return;
    if (!inside(r, c)) return;
    const k = key(r, c);
    if (playerShots.has(k)) return;

    playerShots.add(k);
    const shipId = enemyFleet.grid[r][c];
    let hit = false;
    let sunkShip = null;
    if (shipId >= 0) {
      hit = true;
      const ship = enemyFleet.ships[shipId];
      ship.hits.add(k);
      if (ship.cells.every((cell) => ship.hits.has(key(cell.r, cell.c)))) {
        ship.sunk = true;
        sunkShip = ship;
      }
    }

    renderBoards();
    const cell = enemyCells[r][c];
    const pos = centerOf(stage, cell);
    if (hit) {
      cell.classList.add(sunkShip ? "just-sunk" : "just-hit");
      burst(stage, pos.x, pos.y, {
        count: sunkShip ? 16 : 8,
        colors: ["#ff5a47", "#ffc93c", "#fff8ec"],
        power: sunkShip ? 62 : 40,
        size: 6
      });
      if (sunkShip) {
        floatText(stage, pos.x, pos.y - 12, "SUNK!", { color: "#ffc93c", size: 17 });
        sfx("combo");
        flash(stage, "rgba(255, 201, 60, 0.16)", 240);
      } else {
        floatText(stage, pos.x, pos.y - 10, "HIT!", { color: "#ffb3a8", size: 15 });
        sfx("hit");
      }
    } else {
      cell.classList.add("just-miss");
      burst(stage, pos.x, pos.y, { count: 4, colors: ["#9fd4f5", "#fff8ec"], power: 18, size: 4 });
      sfx("step");
    }

    updateStats();
    if (remainingShips(enemyFleet) === 0) {
      endGame("win");
      return;
    }

    if (sunkShip) setStatus(`You sank the enemy ${sunkShip.name}! Computer is aiming…`, "good");
    else if (hit) setStatus("Hit! Computer is aiming…", "hit");
    else setStatus("Miss. Computer is aiming…");

    turn = "ai";
    busy = true;
    later(aiTurn, 520);
  }

  function aiTurn() {
    if (state !== "running") return;
    const shot = aiChooseShot(playerFleet.ships, aiShots);
    if (!shot) {
      turn = "player";
      busy = false;
      setStatus("Your turn — fire at Enemy waters.");
      return;
    }

    aiShots.add(key(shot.r, shot.c));
    const shipId = playerFleet.grid[shot.r][shot.c];
    let hit = false;
    let sunkShip = null;
    if (shipId >= 0) {
      hit = true;
      const ship = playerFleet.ships[shipId];
      ship.hits.add(key(shot.r, shot.c));
      if (ship.cells.every((cell) => ship.hits.has(key(cell.r, cell.c)))) {
        ship.sunk = true;
        sunkShip = ship;
      }
    }

    renderBoards();
    const cell = ownCells[shot.r][shot.c];
    const pos = centerOf(stage, cell);
    if (hit) {
      cell.classList.add(sunkShip ? "just-sunk" : "just-hit");
      burst(stage, pos.x, pos.y, {
        count: sunkShip ? 16 : 9,
        colors: ["#ff5a47", "#ffc93c", "#fff8ec"],
        power: sunkShip ? 58 : 40,
        size: 6
      });
      flash(stage, sunkShip ? "rgba(255, 90, 71, 0.22)" : "rgba(255, 90, 71, 0.12)", 260);
      shake(stage, { intensity: sunkShip ? 6 : 3, duration: 260 });
      if (sunkShip) {
        floatText(stage, pos.x, pos.y - 12, "SUNK!", { color: "#ffb3a8", size: 17 });
        sfx("bad");
      } else {
        floatText(stage, pos.x, pos.y - 10, "HIT", { color: "#ffb3a8", size: 15 });
        sfx("hit");
      }
    } else {
      cell.classList.add("just-miss");
      burst(stage, pos.x, pos.y, { count: 4, colors: ["#9fd4f5", "#fff8ec"], power: 16, size: 3 });
      sfx("step");
    }

    updateStats();
    if (remainingShips(playerFleet) === 0) {
      setStatus("The computer sank your whole fleet.", "lose");
      endGame("lose");
      return;
    }

    if (sunkShip) setStatus(`The computer sank your ${sunkShip.name}!`, "bad");
    else if (hit) setStatus(`The computer hit at ${label(shot.r, shot.c)}.`, "bad");
    else setStatus(`The computer missed at ${label(shot.r, shot.c)}.`);

    turn = "player";
    busy = false;
    renderBoards();
  }

  function onEnemyClick(e) {
    const cell = e.target.closest(".bs-cell");
    if (!cell || cell.dataset.r === undefined) return;
    fireAtEnemy(Number(cell.dataset.r), Number(cell.dataset.c));
  }

  enemyBoardEl.addEventListener("click", onEnemyClick);

  actions.overlay = () => {
    if (state === "ready" || state === "over") start();
  };
  actions.pause = () => {};
  actions.restart = () => {
    streak = 0;
    wins = 0;
    start();
  };

  // Initial view behind the intro card: both fleets are already placed.
  state = "ready";
  best = api.getBest();
  playerFleet = placeFleet();
  enemyFleet = placeFleet();
  updateStats();
  renderBoards();
  api.setPause(null);
  api.setRestart("Restart");
  api.showOverlay({
    eyebrow: "Strategy game",
    title: "Battleship",
    text: "Sink all five enemy ships before the computer sinks yours. Both fleets are placed for you — tap a square in Enemy waters to fire. A red burst means a hit; a pale dot means a miss. Ships are revealed when they sink.",
    button: "Start game"
  });

  return function cleanup() {
    destroyed = true;
    session += 1;
    clearTimers();
  };
}
