'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { placeWidget, anchorFromBounds } = require('../src/main/placement');

const wa = { x: 0, y: 0, width: 1920, height: 1040 };

test('near the top the panel opens downward from the anchor', () => {
  const p = placeWidget({ anchor: { cx: 960, y: 0 }, width: 560, height: 480, collapsedHeight: 60, workArea: wa });
  assert.deepEqual(p, { x: 680, y: 0, up: false, left: false });
});

test('near the bottom the panel opens upward and the bar stays put', () => {
  const anchor = { cx: 960, y: 980 };
  const collapsed = placeWidget({ anchor, width: 560, height: 60, collapsedHeight: 60, workArea: wa });
  const open = placeWidget({ anchor, width: 560, height: 480, collapsedHeight: 60, workArea: wa });
  assert.equal(collapsed.up, true);
  assert.equal(open.up, true);
  assert.equal(open.y + 480, collapsed.y + 60);
  assert.equal(open.y, 560);
});

test('an upward panel is kept on screen', () => {
  const p = placeWidget({ anchor: { cx: 960, y: 600 }, width: 560, height: 900, collapsedHeight: 60, workArea: wa });
  assert.equal(p.up, true);
  assert.equal(p.y, 0);
});

test('anchorFromBounds undoes placeWidget', () => {
  const anchor = { cx: 960, y: 980 };
  const p = placeWidget({ anchor, width: 560, height: 480, collapsedHeight: 60, workArea: wa });
  assert.deepEqual(anchorFromBounds({ x: p.x, y: p.y, width: 560, height: 480 }, 60, p.up), anchor);
  assert.deepEqual(anchorFromBounds({ x: 100, y: 40, width: 560, height: 480 }, 60, false), { cx: 380, y: 40 });
});

test('vertical dock opens its panel to the right when it fits', () => {
  const p = placeWidget({ anchor: { cx: 100, y: 200 }, width: 560, height: 430, collapsedHeight: 430, collapsedWidth: 88, side: true, workArea: wa });
  assert.deepEqual(p, { x: 56, y: 200, up: false, left: false });
});

test('vertical dock near the right edge opens its panel to the left, dock stays put', () => {
  const anchor = { cx: 1870, y: 200 };
  const p = placeWidget({ anchor, width: 560, height: 430, collapsedHeight: 430, collapsedWidth: 88, side: true, workArea: wa });
  assert.equal(p.left, true);
  assert.equal(p.x + 560 - 88 / 2, 1870); // dock's center is unchanged
  assert.deepEqual(anchorFromBounds({ x: p.x, y: p.y, width: 560, height: 430 }, 430, p.up, { collapsedWidth: 88, left: true }), anchor);
});

test('vertical dock low on the screen grows its side panel upward', () => {
  const anchor = { cx: 100, y: 800 };
  const p = placeWidget({ anchor, width: 560, height: 480, collapsedHeight: 200, collapsedWidth: 88, side: true, workArea: wa });
  assert.equal(p.up, true);
  assert.equal(p.y + 480, 800 + 200);
  assert.deepEqual(anchorFromBounds({ x: p.x, y: p.y, width: 560, height: 480 }, 200, p.up, { collapsedWidth: 88, left: false }), anchor);
});
