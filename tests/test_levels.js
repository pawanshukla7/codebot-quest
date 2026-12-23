/*
 * Node test-suite for Codebot Quest.
 * Run: node tests/test_levels.js
 * Validates level geometry, solutions, par values (via BFS solver),
 * the star-rating rules, and the intentionally buggy starter code.
 */
'use strict';

const assert = require('assert');
const path = require('path');
const Engine = require(path.join(__dirname, '..', 'assets', 'engine.js'));
const { LEVELS, CHAPTERS } = require(path.join(__dirname, '..', 'assets', 'levels.js'));

const key = Engine.key;

// Minimum number of program cards needed to collect every gem and reach the goal.
function minCards(level) {
  const walls = Engine.getWalls(level);
  const gems = level.gems || [];
  const gemIndex = new Map(gems.map((g, i) => [key(g.x, g.y), i]));
  const fullMask = (1 << gems.length) - 1;
  const maxRep = level.loops ? Engine.MAX_REPEAT : 1;

  const startMask = gemIndex.has(key(level.start.x, level.start.y))
    ? (1 << gemIndex.get(key(level.start.x, level.start.y))) : 0;
  const startState = `${level.start.x},${level.start.y},${startMask}`;
  const dist = new Map([[startState, 0]]);
  const queue = [{ x: level.start.x, y: level.start.y, mask: startMask }];
  let head = 0;

  while (head < queue.length) {
    const cur = queue[head++];
    const curDist = dist.get(`${cur.x},${cur.y},${cur.mask}`);

    for (const dir of Object.keys(Engine.DIRS)) {
      const d = Engine.DIRS[dir];
      let x = cur.x, y = cur.y, mask = cur.mask;
      for (let k = 1; k <= maxRep; k++) {
        const nx = x + d.dx, ny = y + d.dy;
        if (!Engine.inBounds(level, nx, ny) || walls.has(key(nx, ny))) break;
        x = nx; y = ny;
        if (gemIndex.has(key(x, y))) mask |= (1 << gemIndex.get(key(x, y)));
        if (x === level.goal.x && y === level.goal.y) {
          // Reaching the rocket ends the run immediately.
          if (mask === fullMask) return curDist + 1;
          break;
        }
        const state = `${x},${y},${mask}`;
        if (!dist.has(state)) {
          dist.set(state, curDist + 1);
          queue.push({ x, y, mask });
        }
      }
    }
  }
  return Infinity;
}

let checks = 0;
function ok(cond, msg) {
  checks++;
  assert.ok(cond, msg);
}

// --- Basic data sanity ---
ok(LEVELS.length === 12, 'expected 12 levels');
ok(CHAPTERS.length === 4, 'expected 4 chapters');
ok(new Set(LEVELS.map(l => l.id)).size === LEVELS.length, 'level ids unique');

for (let i = 0; i < LEVELS.length; i++) {
  const l = LEVELS[i];
  const tag = `Level ${l.id} (${l.name})`;
  ok(l.id === i + 1, `${tag}: ids sequential`);
  ok(l.cols === l.rows && l.cols >= 5 && l.cols <= 7, `${tag}: square board 5-7`);
  ok(Engine.canStand(l, l.start.x, l.start.y), `${tag}: start is walkable`);
  ok(Engine.canStand(l, l.goal.x, l.goal.y), `${tag}: goal is walkable`);
  ok(!(l.start.x === l.goal.x && l.start.y === l.goal.y), `${tag}: start != goal`);
  ok(Engine.DIRS[l.start.dir], `${tag}: valid start direction`);
  ok(Array.isArray(l.gems) && l.gems.length >= 1, `${tag}: has gems`);
  ok(typeof l.par === 'number' && l.par >= 1, `${tag}: par set`);

  const seen = new Set([key(l.start.x, l.start.y), key(l.goal.x, l.goal.y)]);
  for (const g of l.gems) {
    ok(Engine.canStand(l, g.x, g.y), `${tag}: gem ${g.x},${g.y} walkable`);
    ok(!seen.has(key(g.x, g.y)), `${tag}: gem ${g.x},${g.y} not overlapping start/goal/other gem`);
    seen.add(key(g.x, g.y));
  }
  for (const w of l.walls) {
    ok(Engine.inBounds(l, w.x, w.y), `${tag}: wall in bounds`);
    ok(!seen.has(key(w.x, w.y)), `${tag}: wall ${w.x},${w.y} not on start/goal/gem`);
    assert.ok(!l.gems.some(g => g.x === w.x && g.y === w.y), `${tag}: duplicate wall/gem`);
  }

  // Solution shape
  ok(Array.isArray(l.solution) && l.solution.length > 0, `${tag}: has solution`);
  for (const c of l.solution) {
    ok(Engine.DIRS[c.d], `${tag}: solution dir valid`);
    ok(c.n >= 1 && c.n <= (l.loops ? Engine.MAX_REPEAT : 1),
      `${tag}: solution repeat ${c.d}x${c.n} allowed (loops=${l.loops})`);
  }
  const sim = Engine.simulate(l, l.solution);
  ok(sim.ok && sim.won, `${tag}: stored solution reaches the rocket`);
  ok(sim.allGems, `${tag}: stored solution collects all gems`);
  ok(l.solution.length === l.par, `${tag}: par (${l.par}) equals solution cards (${l.solution.length})`);
  ok(Engine.rating(l, l.solution, sim) === 3, `${tag}: optimal solution earns 3 stars`);

  // Par must be the true minimum according to the solver
  const best = minCards(l);
  ok(best === l.par, `${tag}: par ${l.par} is minimal (solver says ${best})`);

  // Prefilled code (Bug Busters) must actually be buggy
  if (l.chapter === 4) {
    ok(Array.isArray(l.prefilled) && l.prefilled.length > 0, `${tag}: bug level has prefilled code`);
    const buggy = Engine.simulate(l, l.prefilled);
    ok(!(buggy.ok && buggy.won), `${tag}: prefilled code should not solve the level`);
  } else {
    ok(l.prefilled === null || l.prefilled === undefined, `${tag}: only bug levels have prefilled code`);
  }
}

// --- Engine unit tests ---
const L1 = LEVELS[0];
let r = Engine.stepRobot(L1, { x: 0, y: 2 }, 'E');
ok(r.moved && r.x === 1 && r.y === 2, 'step east works');
r = Engine.stepRobot(L1, { x: 0, y: 0 }, 'N');
ok(!r.moved && r.reason === 'edge', 'outer edge blocks movement');
const L4 = LEVELS[3];
r = Engine.stepRobot(L4, { x: 1, y: 2 }, 'E');
ok(!r.moved && r.reason === 'wall', 'rock blocks movement');
ok(Engine.expandProgram([{ d: 'E', n: 3 }, { d: 'S', n: 2 }]).length === 5, 'expandProgram expands repeats');
ok(Engine.expandProgram([{ d: 'E', n: 99 }]).length === Engine.MAX_REPEAT, 'repeats capped at 5');

// Bump stops execution before later cards
const bumpSim = Engine.simulate(L4, [{ d: 'E', n: 3 }, { d: 'S', n: 1 }]);
ok(!bumpSim.ok && bumpSim.reason === 'wall' && bumpSim.cardIndex === 0 && bumpSim.steps === 1,
  'simulate reports wall bump at the right card');

// Reaching the rocket stops early, even with cards left
const earlySim = Engine.simulate(L1, [{ d: 'E', n: 5 }, { d: 'S', n: 4 }]);
ok(earlySim.ok && earlySim.won && earlySim.steps === 4 && earlySim.allGems, 'goal stops run early');

// Star rating
const missGems = Engine.simulate(L1, [{ d: 'E', n: 4 }, { d: 'N', n: 1 }]);
ok(missGems.won && missGems.allGems, 'extra card after reaching goal still wins');
const partial = { ok: true, won: true, allGems: false };
ok(Engine.rating(L1, [{ d: 'E', n: 4 }], partial) === 2, 'no gems => 2 stars at par');
ok(Engine.rating(L1, [{ d: 'E' }, { d: 'E' }, { d: 'E' }, { d: 'E' }, { d: 'S' }], partial) === 1,
  'no gems over par => 1 star');
ok(Engine.rating(L1, [{ d: 'E', n: 4 }], { ok: true, won: true, allGems: true }) === 3,
  'gems + par => 3 stars');

// Bug level end-to-end: fix L10 by removing the N card
const L10 = LEVELS[9];
const fixed = L10.prefilled.filter(c => c.d !== 'N');
const fixedSim = Engine.simulate(L10, fixed);
ok(fixedSim.ok && fixedSim.won && fixedSim.allGems, 'L10 fixed by deleting the N card');
ok(Engine.rating(L10, fixed, fixedSim) === 2, 'L10 plain fix earns 2 stars (not par)');

// Every level is reachable by progressively unlocking
ok(LEVELS.every((l, i) => i === 0 || l.chapter >= LEVELS[i - 1].chapter), 'levels ordered by chapter');

console.log(`All ${checks} checks passed for ${LEVELS.length} levels.`);
for (const l of LEVELS) {
  console.log(`  L${String(l.id).padStart(2)} [${l.cols}x${l.rows}] ${l.name.padEnd(15)} par ${l.par}  gems ${l.gems.length}`);
}
