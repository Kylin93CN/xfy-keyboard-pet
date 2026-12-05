const interaction = (() => {
  const leaveFrequencies = Object.freeze({ off: 0, low: 30, medium: 10, high: 3 });

  function formatShift(startedAt, now) {
    const elapsed = Math.max(0, Math.floor((now - startedAt) / 1000));
    const clock = [Math.floor(elapsed / 60) % 60, elapsed % 60];
    if (elapsed >= 3600) clock.unshift(Math.floor(elapsed / 3600));
    return clock.map(part => String(part).padStart(2, '0')).join(':');
  }

  function limitReach(origin, point, maximum) {
    const dx = point.x - origin.x;
    const dy = point.y - origin.y;
    const distance = Math.hypot(dx, dy);
    if (distance <= maximum) return point;
    return { x: origin.x + dx * maximum / distance, y: origin.y + dy * maximum / distance };
  }

  function isHeadPoint(x, y, box) {
    const headX = (x - box.left) / box.width;
    const headY = (y - box.top) / box.height;
    return ((headX - .50) / .31) ** 2 + ((headY - .28) / .26) ** 2 <= 1;
  }

  function faceRubbing() {
    let previous;
    let anchor;
    let direction = 0;
    let reversals = [];
    let cooldownUntil = 0;

    function reset() {
      previous = undefined;
      anchor = undefined;
      direction = 0;
      reversals = [];
    }

    function move(x, y, at, box) {
      const faceX = (x - box.left) / box.width;
      const faceY = (y - box.top) / box.height;
      if (!Number.isFinite(faceX) || !Number.isFinite(faceY)
          || ((faceX - .48) / .145) ** 2 + ((faceY - .42) / .13) ** 2 > 1) {
        reset();
        return false;
      }
      if (at < cooldownUntil) return false;
      if (!previous || at - previous.at > 350) reset();
      if (!anchor) anchor = { x, y };
      previous = { x, y, at };
      const dx = x - anchor.x;
      if (Math.abs(dx) < 12 || Math.abs(y - anchor.y) > 25) return false;
      anchor = { x, y };
      const next = Math.sign(dx);
      reversals = reversals.filter(value => at - value < 1200);
      if (direction && next !== direction) reversals.push(at);
      direction = next;
      if (reversals.length < 3) return false;
      cooldownUntil = at + 4500;
      reset();
      return true;
    }

    return { move, reset };
  }

  return { formatShift, faceRubbing, isHeadPoint, limitReach, leaveFrequencies };
})();

if (typeof module !== 'undefined') module.exports = interaction;
