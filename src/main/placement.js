'use strict';

/**
 * Widget placement. The saved anchor is the center x and top y of the widget
 * as it looks when collapsed. When the widget sits in the lower half of the
 * screen, the detail panel opens above it, so the bottom edge stays put and
 * the window grows upward.
 */

function opensUp(anchor, collapsedHeight, wa) {
  return anchor.y + collapsedHeight / 2 > wa.y + wa.height / 2;
}

function clamp(v, lo, hi) {
  return Math.min(Math.max(v, lo), Math.max(lo, hi));
}

/** → { x, y, up } for a window of width × height (both in screen px). */
function placeWidget({ anchor, width, height, collapsedHeight, workArea: wa }) {
  const collapsed = Math.min(collapsedHeight, height);
  const up = opensUp(anchor, collapsed, wa);
  const x = clamp(Math.round(anchor.cx - width / 2), wa.x, wa.x + wa.width - width);
  const top = up ? anchor.y + collapsed - height : anchor.y;
  const y = clamp(Math.round(top), wa.y, wa.y + wa.height - height);
  return { x, y, up };
}

/** Inverse of placeWidget: the anchor for a window the user dragged to `bounds`. */
function anchorFromBounds(bounds, collapsedHeight, up) {
  const collapsed = Math.min(collapsedHeight, bounds.height);
  return {
    cx: bounds.x + bounds.width / 2,
    y: up ? bounds.y + bounds.height - collapsed : bounds.y
  };
}

module.exports = { placeWidget, anchorFromBounds, opensUp };
