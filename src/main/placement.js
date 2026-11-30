'use strict';

/**
 * Widget placement. The saved anchor is the center x and top y of the widget
 * as it looks when collapsed. When the widget sits in the lower half of the
 * screen, the detail panel opens above it, so the bottom edge stays put and
 * the window grows upward. The vertical dock opens its panel to the side
 * instead: to the right when it fits, otherwise to the left.
 */

function opensUp(anchor, collapsedHeight, wa) {
  return anchor.y + collapsedHeight / 2 > wa.y + wa.height / 2;
}

function clamp(v, lo, hi) {
  return Math.min(Math.max(v, lo), Math.max(lo, hi));
}

/** → { x, y, up, left } for a window of width × height (both in screen px). */
function placeWidget({ anchor, width, height, collapsedHeight, collapsedWidth, side, workArea: wa }) {
  if (side) {
    const cw = Math.min(collapsedWidth || width, width);
    const dockLeft = anchor.cx - cw / 2;
    const extra = width - cw;
    const left = extra > 0 && dockLeft + width > wa.x + wa.width && dockLeft - extra >= wa.x;
    const x = clamp(Math.round(left ? dockLeft - extra : dockLeft), wa.x, wa.x + wa.width - width);
    // A panel taller than the dock that would run off the bottom grows upward instead.
    const ch = Math.min(collapsedHeight, height);
    const up = height > ch && anchor.y + height > wa.y + wa.height;
    const y = clamp(Math.round(up ? anchor.y + ch - height : anchor.y), wa.y, wa.y + wa.height - height);
    return { x, y, up, left };
  }
  const collapsed = Math.min(collapsedHeight, height);
  const up = opensUp(anchor, collapsed, wa);
  const x = clamp(Math.round(anchor.cx - width / 2), wa.x, wa.x + wa.width - width);
  const top = up ? anchor.y + collapsed - height : anchor.y;
  const y = clamp(Math.round(top), wa.y, wa.y + wa.height - height);
  return { x, y, up, left: false };
}

/** Inverse of placeWidget: the anchor for a window the user dragged to `bounds`. */
function anchorFromBounds(bounds, collapsedHeight, up, side) {
  if (side) {
    const cw = Math.min(side.collapsedWidth || bounds.width, bounds.width);
    const dockLeft = side.left ? bounds.x + bounds.width - cw : bounds.x;
    return { cx: dockLeft + cw / 2, y: up ? bounds.y + bounds.height - Math.min(collapsedHeight, bounds.height) : bounds.y };
  }
  const collapsed = Math.min(collapsedHeight, bounds.height);
  return {
    cx: bounds.x + bounds.width / 2,
    y: up ? bounds.y + bounds.height - collapsed : bounds.y
  };
}

module.exports = { placeWidget, anchorFromBounds, opensUp };
