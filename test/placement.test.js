'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { placeWidget, anchorFromBounds } = require('../src/main/placement');

const wa = { x: 0, y: 0, width: 1920, height: 1040 };

test('near the top the panel opens downward from the anchor', () => {
  const p = placeWidget({ anchor: { cx: 960, y: 0 }, width: 560, height: 480, collapsedHeight: 60, workArea: wa });
  assert.deepEqual(p, { x: 680, y: 0, up: false });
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
