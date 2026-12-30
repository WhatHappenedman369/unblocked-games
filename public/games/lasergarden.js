// Laser Garden — turn mirrors to guide a beam through every flower bud.
// Each run has five generated gardens. Fewer mirror turns means a better score.
import { burst, centerOf, confetti as confettiDrop, pulse, sfx } from "./fx.js";

const RUN_LENGTH = 5;
const SIZES = [5, 5, 6, 6, 7];
const TURNS = [
  [2, 3],
  [3, 4],
  [3, 4],
  [4, 5],
  [4, 6]
];

const keyOf = (x, y) => `${x},${y}`;
const inGrid = (x, y, n) => x >= 0 && y >= 0 && x < n && y < n;

// A mirror turns a beam: "/" and "\" swap the two direction parts.
function reflect(dx, dy, orient) {
  return orient === "/" ? [-dy, -dx] : [dy, dx];
}

function orientationFor(dx, dy, ox, oy) {
  const slash = reflect(dx, dy, "/");
  return slash[0] === ox && slash[1] === oy ? "/" : "\\";
}

/* ---------- Puzzle generation ---------- */
function buildPath(n, startRow, minTurns, maxTurns) {
  let nodes = 0;
  const limit = 1200;

  function walk(x, y, dx, dy, turns, sinceTurn, path, visited, mirrors) {
    if (nodes > limit) return null;
    nodes += 1;

    const cellKey = keyOf(x, y);
    path.push({ x, y });
    visited.add(cellKey);

    const nx = x + dx;
    const ny = y + dy;
    const canGoStraight = inGrid(nx, ny, n) && !visited.has(keyOf(nx, ny));
    const exitsNext = !inGrid(nx, ny, n);

    if (exitsNext) {
      const result =
        turns >= minTurns && turns <= maxTurns
          ? { path: path.slice(), mirrors: new Map(mirrors), exitDir: [dx, dy] }
          : null;
      path.pop();
      visited.delete(cellKey);
      return result;
    }

    const options = [];
    if (canGoStraight) options.push({ kind: "straight", weight: exitsNext ? 1 : 1.1 });
    if (turns < maxTurns && sinceTurn >= 1) {
      for (const [ox, oy] of [
        [-dy, dx],
        [dy, -dx]
      ]) {
        const tx = x + ox;
        const ty = y + oy;
        if (inGrid(tx, ty, n) && !visited.has(keyOf(tx, ty))) {
          options.push({ kind: "turn", ox, oy, weight: 1 });
        }
      }
    }

    // If the beam is about to leave the board too early, only turns can save it.
    if (!canGoStraight && turns < minTurns) options.sort((a, b) => (a.kind === "turn" ? -1 : 1));
    // Shuffle lightly, then try every option (turns first when we still need some).
    for (let i = options.length - 1; i > 0; i -= 1) {
      const j = Math.floor(Math.random() * (i + 1));
      [options[i], options[j]] = [options[j], options[i]];
    }
    if (turns < minTurns) {
      options.sort((a, b) => (a.kind === "turn" ? -1 : b.kind === "turn" ? 1 : 0));
    }

    for (const option of options) {
      if (option.kind === "straight") {
        const result = walk(nx, ny, dx, dy, turns, sinceTurn + 1, path, visited, mirrors);
        if (result) return result;
      } else {
        const orient = orientationFor(dx, dy, option.ox, option.oy);
        mirrors.set(cellKey, { orient, solution: orient });
        const result = walk(x + option.ox, y + option.oy, option.ox, option.oy, turns + 1, 0, path, visited, mirrors);
        mirrors.delete(cellKey);
        if (result) return result;
      }
    }

    path.pop();
    visited.delete(cellKey);
    return null;
  }

  return walk(0, startRow, 1, 0, 0, 0, [], new Set(), new Map());
}

function trace(n, startRow, mirrorCells, orientations) {
  const mirrorAt = new Map();
  mirrorCells.forEach((cell, index) => mirrorAt.set(keyOf(cell.x, cell.y), index));

  let x = 0;
  let y = startRow;
  let dx = 1;
  let dy = 0;
  const visited = [];
  const seen = new Set();
  let steps = 0;

  while (inGrid(x, y, n) && steps < n * n * 4) {
    const k = keyOf(x, y);
    if (seen.has(k)) break;
    seen.add(k);
    visited.push(k);
    steps += 1;

    const mirrorIndex = mirrorAt.get(k);
    if (mirrorIndex !== undefined) [dx, dy] = reflect(dx, dy, orientations[mirrorIndex]);

    x += dx;
    y += dy;
  }

  return { visited, seen, exitDir: [dx, dy] };
}

function generatePuzzle(level) {
  const n = SIZES[level];
  const [minTurns, maxTurns] = TURNS[level];

  for (let attempt = 0; attempt < 500; attempt += 1) {
    const startRow = Math.floor(Math.random() * n);
    const built = buildPath(n, startRow, minTurns, maxTurns);
    if (!built) continue;

    const mirrorCells = [];
    for (const [k, value] of built.mirrors) {
      const [x, y] = k.split(",").map(Number);
      mirrorCells.push({ x, y, solution: value.solution });
    }
    if (mirrorCells.length < 2) continue;

    const startKey = keyOf(0, startRow);
    const candidates = built.path
      .map((cell) => keyOf(cell.x, cell.y))
      .filter((k) => k !== startKey && !built.mirrors.has(k));
    if (candidates.length < 2) continue;

    const solution = mirrorCells.map((cell) => cell.solution);
    const solved = trace(n, startRow, mirrorCells, solution);
    const targetCount = Math.min(candidates.length, 2 + (Math.random() < 0.45 ? 1 : 0));
    const chosen = [];
    const pool = candidates.slice();
    while (chosen.length < targetCount && pool.length) {
      const index = Math.floor(Math.random() * pool.length);
      chosen.push(pool.splice(index, 1)[0]);
    }
    if (!chosen.every((k) => solved.seen.has(k))) continue;

    // Scramble the mirrors. Make sure the puzzle does not start solved.
    let orientations = solution.map((o) => (Math.random() < 0.62 ? (o === "/" ? "\\" : "/") : o));
    if (orientations.every((o, i) => o === solution[i])) {
      const flipAt = Math.floor(Math.random() * orientations.length);
      orientations[flipAt] = orientations[flipAt] === "/" ? "\\" : "/";
    }
    let guard = 0;
    while (chosen.every((k) => trace(n, startRow, mirrorCells, orientations).seen.has(k)) && guard < 12) {
      const index = Math.floor(Math.random() * orientations.length);
      orientations[index] = orientations[index] === "/" ? "\\" : "/";
      guard += 1;
    }
    const check = trace(n, startRow, mirrorCells, orientations);
    if (chosen.every((k) => check.seen.has(k))) continue;

    return { n, startRow, mirrorCells, orientations, targets: chosen };
  }

  // Very unlikely fallback: a tiny open board.
  return generatePuzzle(level);
}

/* ---------- Game ---------- */
export default function mountLaserGarden({ stage, api, actions }) {
  stage.dataset.game = "lasergarden";
  stage.innerHTML = `<div class="laser-wrap"></div>`;
  const wrap = stage.querySelector(".laser-wrap");

  let puzzle = null;
  let puzzleIndex = 0;
  let totalMoves = 0;
  let puzzleMoves = 0;
  let best = api.getBest();
  let state = "ready"; // ready | running | solved | over

  function updateStats() {
    api.setStats([
      { label: "Garden", value: `${Math.min(puzzleIndex + 1, RUN_LENGTH)} / ${RUN_LENGTH}` },
      { label: "Moves", value: totalMoves },
      { label: "Best", value: best === null ? "—" : `${best} ${best === 1 ? "move" : "moves"}` }
    ]);
  }

  function allLit() {
    const result = trace(puzzle.n, puzzle.startRow, puzzle.mirrorCells, puzzle.orientations);
    return puzzle.targets.every((k) => result.seen.has(k));
  }

  function flowerMarkup() {
    return `
      <span class="laser-petals" aria-hidden="true">
        <i></i><i></i><i></i><i></i><i></i><i></i>
      </span>
      <span class="laser-core" aria-hidden="true"></span>
    `;
  }

  function buildBoard() {
    const { n, startRow, mirrorCells, orientations, targets } = puzzle;
    wrap.innerHTML = `
      <div class="laser-board" style="--n:${n}">
        <div class="laser-rail">
          <span class="laser-emitter" style="top:${(startRow / n) * 100}%; height:${100 / n}%">
            <i aria-hidden="true"></i>
          </span>
        </div>
        <svg class="laser-beam" viewBox="0 0 ${n} ${n}" preserveAspectRatio="none" aria-hidden="true">
          <polyline points=""></polyline>
        </svg>
        <div class="laser-grid" role="group" aria-label="Laser Garden board, ${n} by ${n}. Turn the mirrors to light every flower bud."></div>
      </div>
    `;

    const grid = wrap.querySelector(".laser-grid");
    const mirrorLookup = new Map();
    mirrorCells.forEach((cell, index) => mirrorLookup.set(keyOf(cell.x, cell.y), index));
    const targetSet = new Set(targets);

    for (let y = 0; y < n; y += 1) {
      for (let x = 0; x < n; x += 1) {
        const k = keyOf(x, y);
        const mirrorIndex = mirrorLookup.get(k);
        if (mirrorIndex !== undefined) {
          const btn = document.createElement("button");
          btn.type = "button";
          btn.className = "laser-cell is-mirror";
          btn.dataset.mirror = String(mirrorIndex);
          btn.innerHTML = `
            <span class="mirror-glass" aria-hidden="true">
              <svg viewBox="0 0 40 40"><line x1="8" y1="32" x2="32" y2="8"/></svg>
            </span>
          `;
          grid.append(btn);
        } else if (targetSet.has(k)) {
          const cell = document.createElement("span");
          cell.className = "laser-cell";
          cell.innerHTML = `<span class="laser-flower" data-target="${k}">${flowerMarkup()}</span>`;
          grid.append(cell);
        } else {
          const cell = document.createElement("span");
          cell.className = "laser-cell";
          cell.setAttribute("aria-hidden", "true");
          grid.append(cell);
        }
      }
    }
  }

  function beamPoints(result) {
    const { n, startRow } = puzzle;
    const points = [`0,${(startRow + 0.5).toFixed(2)}`];
    const visited = result.visited;
    if (!visited.length) return points.join(" ");

    // Start at the left edge of the first cell, then pass through each cell centre.
    points[0] = `0,${(startRow + 0.5).toFixed(2)}`;
    for (const k of visited) {
      const [x, y] = k.split(",").map(Number);
      points.push(`${(x + 0.5).toFixed(2)},${(y + 0.5).toFixed(2)}`);
    }

    // If the beam left the board, run the line out to the edge.
    const last = visited[visited.length - 1].split(",").map(Number);
    const [dx, dy] = result.exitDir;
    const endX = last[0] + dx;
    const endY = last[1] + dy;
    if (!inGrid(endX, endY, n)) {
      points.push(`${(last[0] + 0.5 + dx * 0.5).toFixed(2)},${(last[1] + 0.5 + dy * 0.5).toFixed(2)}`);
    }
    return points.join(" ");
  }

  function render() {
    const result = trace(puzzle.n, puzzle.startRow, puzzle.mirrorCells, puzzle.orientations);

    wrap.querySelectorAll(".laser-cell.is-mirror").forEach((btn) => {
      const index = Number(btn.dataset.mirror);
      const orient = puzzle.orientations[index];
      const cell = puzzle.mirrorCells[index];
      btn.dataset.orient = orient === "/" ? "slash" : "backslash";
      btn.setAttribute(
        "aria-label",
        `Mirror at row ${cell.y + 1}, column ${cell.x + 1}. Turn to change its angle.`
      );
    });

    wrap.querySelectorAll(".laser-flower").forEach((flower) => {
      flower.classList.toggle("is-lit", result.seen.has(flower.dataset.target));
    });

    const line = wrap.querySelector(".laser-beam polyline");
    if (line) line.setAttribute("points", beamPoints(result));
    wrap.classList.toggle("is-solved", allLit());
  }

  function confetti() {
    wrap.querySelectorAll(".laser-flower.is-lit").forEach((flower) => {
      flower.classList.remove("is-bloom");
      void flower.offsetWidth;
      flower.classList.add("is-bloom");
    });
  }

  function loadPuzzle(index) {
    puzzle = generatePuzzle(index);
    puzzleMoves = 0;
    buildBoard();
    render();
  }

  function startRun() {
    puzzleIndex = 0;
    totalMoves = 0;
    best = api.getBest();
    state = "running";
    loadPuzzle(0);
    updateStats();
    api.hideOverlay();
  }

  function nextPuzzle() {
    puzzleIndex += 1;
    state = "running";
    loadPuzzle(puzzleIndex);
    updateStats();
    api.hideOverlay();
  }

  function finishPuzzle() {
    confetti();
    const gridEl = wrap.querySelector(".laser-grid") || wrap;
    const bloomPos = centerOf(stage, gridEl);
    if (puzzleIndex >= RUN_LENGTH - 1) {
      state = "over";
      const result = api.submitBest(totalMoves);
      best = result.best;
      updateStats();
      sfx("win");
      confettiDrop(stage);
      burst(stage, bloomPos.x, bloomPos.y, {
        count: 26,
        colors: ["#ffd23f", "#ff5a47", "#3ddc97", "#57c7f2", "#fff8ec"],
        power: 110,
        size: 8,
        shape: "square"
      });
      api.showOverlay({
        eyebrow: result.isNew ? "New best!" : "Every garden in bloom!",
        title: `${totalMoves} ${totalMoves === 1 ? "move" : "moves"}`,
        text: result.isNew
          ? "You solved all five gardens and set a new best. Ready to grow another set?"
          : `You solved all five gardens. Best: ${best} moves.`,
        button: "Play again"
      });
      return;
    }

    state = "solved";
    sfx("good");
    confettiDrop(stage, { count: 22 });
    burst(stage, bloomPos.x, bloomPos.y, {
      count: 18,
      colors: ["#ffd23f", "#ff5a47", "#3ddc97", "#fff8ec"],
      power: 78,
      size: 7
    });
    api.showOverlay({
      eyebrow: `Garden ${puzzleIndex + 1} in bloom!`,
      title: "Lights on",
      text: `You used ${puzzleMoves} ${puzzleMoves === 1 ? "move" : "moves"} here. Total so far: ${totalMoves}.`,
      button: "Next garden"
    });
  }

  function onGridClick(e) {
    if (state !== "running") return;
    const btn = e.target.closest(".laser-cell.is-mirror");
    if (!btn) {
      if (e.target.closest(".laser-cell")) sfx("tap");
      return;
    }
    const index = Number(btn.dataset.mirror);
    if (!Number.isInteger(index) || !puzzle || !puzzle.orientations[index]) return;

    puzzle.orientations[index] = puzzle.orientations[index] === "/" ? "\\" : "/";
    totalMoves += 1;
    puzzleMoves += 1;
    const beforeLit = new Set(
      [...wrap.querySelectorAll(".laser-flower.is-lit")].map((flower) => flower.dataset.target)
    );
    updateStats();
    render();
    sfx("laser");
    pulse(btn, "fx-pop");
    const mirrorPos = centerOf(stage, btn);
    burst(stage, mirrorPos.x, mirrorPos.y, {
      count: 6,
      colors: ["#ffe37a", "#57c7f2", "#fff8ec"],
      power: 30,
      size: 5,
      duration: 480
    });

    let fresh = 0;
    wrap.querySelectorAll(".laser-flower.is-lit").forEach((flower) => {
      if (beforeLit.has(flower.dataset.target)) return;
      fresh += 1;
      const pos = centerOf(stage, flower);
      burst(stage, pos.x, pos.y, {
        count: 12,
        colors: ["#ffd23f", "#ff5a47", "#fff8ec"],
        power: 52,
        size: 7
      });
    });

    if (allLit()) finishPuzzle();
    else if (fresh) sfx("good");
  }

  actions.overlay = () => {
    if (state === "ready" || state === "over") startRun();
    else if (state === "solved") nextPuzzle();
  };
  actions.pause = () => {};
  actions.restart = () => {
    startRun();
  };

  wrap.addEventListener("click", onGridClick);

  // Initial view behind the "Start game" card.
  state = "ready";
  best = api.getBest();
  loadPuzzle(0);
  updateStats();
  api.setPause(null);
  api.setRestart("Restart");
  api.showOverlay({
    eyebrow: "Light puzzle",
    title: "Laser Garden",
    text: "Tap a mirror to turn it. Guide the light through every flower bud to make it bloom. Solve five gardens using as few moves as you can.",
    button: "Start game"
  });
}
