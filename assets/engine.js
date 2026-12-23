/*
 * Codebot Quest - pure game rules (no DOM).
 * Shared by the browser game and the Node test-suite.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.Engine = factory();
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  var DIRS = {
    N: { dx: 0, dy: -1, deg: 0, label: 'up' },
    E: { dx: 1, dy: 0, deg: 90, label: 'right' },
    S: { dx: 0, dy: 1, deg: 180, label: 'down' },
    W: { dx: -1, dy: 0, deg: 270, label: 'left' }
  };
  var MAX_REPEAT = 5;
  var wallCache = new WeakMap();

  function key(x, y) {
    return x + ',' + y;
  }

  function getWalls(level) {
    var cached = wallCache.get(level);
    if (cached) return cached;
    var set = new Set();
    (level.walls || []).forEach(function (w) {
      set.add(key(w.x, w.y));
    });
    wallCache.set(level, set);
    return set;
  }

  function inBounds(level, x, y) {
    return x >= 0 && y >= 0 && x < level.cols && y < level.rows;
  }

  function isWall(level, x, y) {
    return getWalls(level).has(key(x, y));
  }

  function canStand(level, x, y) {
    return inBounds(level, x, y) && !isWall(level, x, y);
  }

  // Try to move one cell. Never mutates the given position.
  function stepRobot(level, pos, dir) {
    var d = DIRS[dir];
    if (!d) {
      return { moved: false, x: pos.x, y: pos.y, reason: 'dir' };
    }
    var nx = pos.x + d.dx;
    var ny = pos.y + d.dy;
    if (!inBounds(level, nx, ny)) {
      return { moved: false, x: pos.x, y: pos.y, reason: 'edge', nx: nx, ny: ny };
    }
    if (getWalls(level).has(key(nx, ny))) {
      return { moved: false, x: pos.x, y: pos.y, reason: 'wall', nx: nx, ny: ny };
    }
    return { moved: true, x: nx, y: ny };
  }

  // Turn program cards [{d:'E', n:3}, ...] into individual steps.
  function expandProgram(program) {
    var steps = [];
    for (var ci = 0; ci < program.length; ci++) {
      var card = program[ci];
      var n = Math.max(1, Math.min(MAX_REPEAT, card.n || 1));
      for (var j = 0; j < n; j++) {
        steps.push({ dir: card.d, cardIndex: ci, rep: j });
      }
    }
    return steps;
  }

  // Run a whole program instantly (used by tests and hints).
  function simulate(level, program) {
    var walls = getWalls(level);
    var gemSet = new Set((level.gems || []).map(function (g) { return key(g.x, g.y); }));
    var pos = { x: level.start.x, y: level.start.y };
    var collected = new Set();
    var path = [{ x: pos.x, y: pos.y }];
    var steps = expandProgram(program);

    if (gemSet.has(key(pos.x, pos.y))) collected.add(key(pos.x, pos.y));

    for (var i = 0; i < steps.length; i++) {
      var s = steps[i];
      var d = DIRS[s.dir];
      if (!d) {
        return { ok: false, won: false, reason: 'dir', steps: i, cardIndex: s.cardIndex,
          pos: pos, path: path, collected: collected, gemsCollected: collected.size,
          allGems: false };
      }
      var nx = pos.x + d.dx;
      var ny = pos.y + d.dy;
      if (!inBounds(level, nx, ny)) {
        return { ok: false, won: false, reason: 'edge', steps: i, cardIndex: s.cardIndex,
          pos: pos, path: path, collected: collected, gemsCollected: collected.size,
          allGems: false };
      }
      if (walls.has(key(nx, ny))) {
        return { ok: false, won: false, reason: 'wall', steps: i, cardIndex: s.cardIndex,
          pos: pos, path: path, collected: collected, gemsCollected: collected.size,
          allGems: false };
      }
      pos = { x: nx, y: ny };
      path.push({ x: nx, y: ny });
      if (gemSet.has(key(nx, ny))) collected.add(key(nx, ny));
      if (nx === level.goal.x && ny === level.goal.y) {
        return { ok: true, won: true, steps: i + 1, pos: pos, path: path,
          collected: collected, gemsCollected: collected.size,
          allGems: collected.size === gemSet.size };
      }
    }
    return { ok: true, won: false, steps: steps.length, pos: pos, path: path,
      collected: collected, gemsCollected: collected.size,
      allGems: collected.size === gemSet.size };
  }

  // 1 star for solving, +1 for all gems, +1 for matching the best card count.
  function rating(level, program, sim) {
    var allGems = !!(sim && sim.allGems);
    var efficient = program.length <= level.par;
    return 1 + (allGems ? 1 : 0) + (efficient ? 1 : 0);
  }

  return {
    DIRS: DIRS,
    MAX_REPEAT: MAX_REPEAT,
    key: key,
    getWalls: getWalls,
    inBounds: inBounds,
    isWall: isWall,
    canStand: canStand,
    stepRobot: stepRobot,
    expandProgram: expandProgram,
    simulate: simulate,
    rating: rating
  };
});
