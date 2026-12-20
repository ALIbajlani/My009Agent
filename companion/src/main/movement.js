'use strict';
// Desktop movement: where the taskbar is, and a walker that keeps the window inside the work area.

// The taskbar edge, found from the gap between the full screen bounds and the work area.
// 'none' when there is no gap (auto-hidden taskbar, or none on this screen).
function taskbarEdge(bounds, work) {
  if (work.y > bounds.y) { return 'top'; }
  if (work.x > bounds.x) { return 'left'; }
  if (work.y + work.height < bounds.y + bounds.height) { return 'bottom'; }
  if (work.x + work.width < bounds.x + bounds.width) { return 'right'; }
  return 'none';
}

// The window's y so the character stands on the bottom edge of the work area,
// which is the top of a bottom taskbar.
function restingY(work, windowHeight) {
  return work.y + work.height - windowHeight;
}

// Walks left and right along the work area, with short pauses. Deterministic when given `random`.
class Walker {
  constructor(options) {
    const o = options || {};
    this.area = o.area;
    this.width = o.width;
    this.speed = o.speed === undefined ? 40 : o.speed;
    this.direction = o.direction === -1 ? -1 : 1;
    this.wander = o.wander !== false;
    this.pinned = !!o.pinned;
    this.dragging = !!o.dragging;
    this.random = o.random || Math.random;
    this.pauseLeft = 0;
    this.turns = 0;
    this.walking = false;
    this.x = this.clamp(o.x === undefined ? this.area.x : o.x);
  }

  get minX() { return this.area.x; }
  get maxX() { return this.area.x + Math.max(0, this.area.width - this.width); }

  clamp(x) {
    return Math.min(this.maxX, Math.max(this.minX, x));
  }

  setArea(area) {
    this.area = area;
    this.x = this.clamp(this.x);
  }

  setWidth(width) {
    this.width = width;
    this.x = this.clamp(this.x);
  }

  // Advances by dtMs. Returns the new x.
  step(dtMs) {
    if (!this.wander || this.speed <= 0 || this.pinned || this.dragging) {
      this.walking = false;
      return this.x;
    }
    if (this.pauseLeft > 0) {
      this.pauseLeft -= dtMs;
      this.walking = false;
      return this.x;
    }
    this.walking = true;
    this.x += this.direction * this.speed * dtMs / 1000;
    if (this.x >= this.maxX) { this.x = this.maxX; this.direction = -1; this.turns++; }
    if (this.x <= this.minX) { this.x = this.minX; this.direction = 1; this.turns++; }
    // Now and then stop for a few seconds, so the walk looks natural and costs less.
    if (this.random() < 0.004 * dtMs / 33) {
      this.pauseLeft = 2000 + this.random() * 5000;
      this.walking = false;
    }
    return this.x;
  }
}

module.exports = { taskbarEdge, restingY, Walker };
