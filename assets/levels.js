/*
 * Codebot Quest - level data.
 * Coordinates: x = column (left -> right), y = row (top -> bottom).
 * "solution" is one best (par) program; "prefilled" is the buggy starter code
 * used in the Bug Busters chapter.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.Levels = factory();
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  var CHAPTERS = [
    { id: 1, name: 'First Steps', sub: 'Sequencing', icon: '👣' },
    { id: 2, name: 'Turn & Solve', sub: 'Paths & rocks', icon: '🧭' },
    { id: 3, name: 'Loop Power', sub: 'Repeat it!', icon: '🔁' },
    { id: 4, name: 'Bug Busters', sub: 'Fix the code', icon: '🐞' }
  ];

  var R = function (x, y) { return { x: x, y: y }; };
  var C = function (d, n) { return { d: d, n: n || 1 }; };

  var LEVELS = [
    // ---------------- Chapter 1: First Steps ----------------
    {
      id: 1, chapter: 1, name: 'Ready, Set, Go!',
      cols: 5, rows: 5,
      start: { x: 0, y: 2, dir: 'E' },
      goal: R(4, 2),
      gems: [R(1, 2), R(2, 2), R(3, 2)],
      walls: [],
      loops: false, par: 4,
      prefilled: null,
      solution: [C('E'), C('E'), C('E'), C('E')],
      intro: 'Tap ➡️ four times, then press Run!'
    },
    {
      id: 2, chapter: 1, name: 'Up and Over',
      cols: 5, rows: 5,
      start: { x: 0, y: 4, dir: 'N' },
      goal: R(4, 0),
      gems: [R(0, 3), R(0, 1), R(2, 0)],
      walls: [],
      loops: false, par: 8,
      prefilled: null,
      solution: [C('N'), C('N'), C('N'), C('N'), C('E'), C('E'), C('E'), C('E')],
      intro: 'Go up to the top, then turn right!'
    },
    {
      id: 3, chapter: 1, name: 'Zig Zag',
      cols: 5, rows: 5,
      start: { x: 0, y: 0, dir: 'E' },
      goal: R(4, 4),
      gems: [R(1, 0), R(2, 2), R(3, 2), R(4, 3)],
      walls: [],
      loops: false, par: 8,
      prefilled: null,
      solution: [C('E'), C('E'), C('S'), C('S'), C('E'), C('E'), C('S'), C('S')],
      intro: 'Follow the stars all the way down!'
    },

    // ---------------- Chapter 2: Turn & Solve ----------------
    {
      id: 4, chapter: 2, name: 'Rock Block',
      cols: 5, rows: 5,
      start: { x: 0, y: 2, dir: 'E' },
      goal: R(4, 2),
      gems: [R(1, 2), R(1, 4), R(3, 4), R(4, 3)],
      walls: [R(2, 0), R(2, 1), R(2, 2), R(2, 3)],
      loops: false, par: 8,
      prefilled: null,
      solution: [C('E'), C('S'), C('S'), C('E'), C('E'), C('E'), C('N'), C('N')],
      intro: 'Rocks are in the way. Go around them!'
    },
    {
      id: 5, chapter: 2, name: 'Star Garden',
      cols: 6, rows: 6,
      start: { x: 0, y: 4, dir: 'E' },
      goal: R(5, 0),
      gems: [R(1, 4), R(2, 4), R(3, 3), R(3, 2), R(3, 1), R(4, 0)],
      walls: [R(4, 4), R(5, 4), R(5, 3), R(5, 2), R(5, 1), R(0, 1), R(1, 0)],
      loops: false, par: 9,
      prefilled: null,
      solution: [C('E'), C('E'), C('E'), C('N'), C('N'), C('N'), C('N'), C('E'), C('E')],
      intro: 'Pick up every star, then fly to the rocket.'
    },
    {
      id: 6, chapter: 2, name: 'Twisty Trail',
      cols: 6, rows: 6,
      start: { x: 0, y: 0, dir: 'E' },
      goal: R(5, 5),
      gems: [R(1, 0), R(2, 2), R(3, 2), R(4, 2), R(5, 4)],
      walls: [R(0, 1), R(1, 1), R(3, 1), R(4, 1), R(5, 1),
              R(0, 3), R(1, 3), R(3, 4), R(4, 4)],
      loops: false, par: 10,
      prefilled: null,
      solution: [C('E'), C('E'), C('S'), C('S'), C('E'), C('E'), C('E'), C('S'), C('S'), C('S')],
      intro: 'Find the gap in the rocks!'
    },

    // ---------------- Chapter 3: Loop Power ----------------
    {
      id: 7, chapter: 3, name: 'Loop Lane',
      cols: 6, rows: 6,
      start: { x: 0, y: 2, dir: 'E' },
      goal: R(5, 5),
      gems: [R(1, 2), R(3, 2), R(5, 3), R(5, 4)],
      walls: [R(0, 1), R(0, 3), R(2, 0), R(3, 0), R(2, 4), R(3, 4)],
      loops: true, par: 2,
      prefilled: null,
      solution: [C('E', 5), C('S', 3)],
      intro: 'NEW! Tap ×5, then ➡️, and ×3, then ⬇️. Two cards make 8 moves!'
    },
    {
      id: 8, chapter: 3, name: 'Loop the Loop',
      cols: 5, rows: 5,
      start: { x: 0, y: 0, dir: 'E' },
      goal: R(0, 1),
      gems: [R(2, 0), R(4, 2), R(2, 4), R(0, 3)],
      walls: [R(2, 1), R(2, 2), R(2, 3)],
      loops: true, par: 4,
      prefilled: null,
      solution: [C('E', 4), C('S', 4), C('W', 4), C('N', 3)],
      intro: 'Make a big square loop around the rocks!'
    },
    {
      id: 9, chapter: 3, name: 'Rocket Run',
      cols: 6, rows: 6,
      start: { x: 0, y: 0, dir: 'E' },
      goal: R(5, 5),
      gems: [R(2, 0), R(5, 1), R(4, 2), R(2, 4), R(4, 5)],
      walls: [R(0, 1), R(1, 1), R(2, 1), R(3, 1), R(4, 1),
              R(3, 3), R(4, 3), R(5, 3),
              R(0, 4), R(1, 4), R(3, 4), R(4, 4), R(5, 4),
              R(0, 5), R(1, 5)],
      loops: true, par: 5,
      prefilled: null,
      solution: [C('E', 5), C('S', 2), C('W', 3), C('S', 3), C('E', 3)],
      intro: 'Snake through the rocks with repeat cards!'
    },

    // ---------------- Chapter 4: Bug Busters ----------------
    {
      id: 10, chapter: 4, name: 'Fix the Bug',
      cols: 5, rows: 5,
      start: { x: 0, y: 2, dir: 'E' },
      goal: R(4, 2),
      gems: [R(1, 2), R(3, 2)],
      walls: [R(2, 0), R(2, 1), R(2, 3), R(2, 4)],
      loops: true, par: 1,
      prefilled: [C('E'), C('E'), C('N'), C('E'), C('E')],
      solution: [C('E', 4)],
      intro: 'Uh-oh! The code has a bug. Tap a wrong card to remove it, then press Run!'
    },
    {
      id: 11, chapter: 4, name: 'Star Rescue',
      cols: 6, rows: 6,
      start: { x: 0, y: 5, dir: 'N' },
      goal: R(5, 0),
      gems: [R(0, 3), R(0, 2), R(2, 1), R(4, 1)],
      walls: [R(1, 2), R(2, 2), R(3, 2), R(4, 2), R(5, 2),
              R(2, 3), R(3, 3), R(4, 3), R(2, 4), R(3, 4)],
      loops: true, par: 3,
      prefilled: [C('N', 3), C('E', 4), C('N', 1)],
      solution: [C('N', 4), C('E', 5), C('N', 1)],
      intro: 'The repeat numbers are wrong! Fix the cards to collect every star.'
    },
    {
      id: 12, chapter: 4, name: 'Final Mission',
      cols: 7, rows: 7,
      start: { x: 0, y: 6, dir: 'N' },
      goal: R(6, 0),
      gems: [R(0, 5), R(2, 3), R(4, 3), R(5, 2), R(5, 1)],
      walls: [R(0, 2), R(0, 1), R(0, 0), R(1, 2), R(2, 2), R(3, 2), R(4, 2),
              R(6, 2), R(6, 1),
              R(2, 4), R(3, 4), R(4, 4), R(2, 5), R(3, 5), R(4, 5)],
      loops: true, par: 4,
      prefilled: [C('N', 3), C('E', 4), C('N', 3), C('E', 1)],
      solution: [C('N', 3), C('E', 5), C('N', 3), C('E', 1)],
      intro: 'Last mission! Find the bug, fix it, and launch the rocket!'
    }
  ];

  return { LEVELS: LEVELS, CHAPTERS: CHAPTERS, MAX_REPEAT: 5 };
});
