const workstation = (() => {
  const board = document.querySelector('#keyboard');
  const mouseBody = document.querySelector('#mouse');
  const wheel = document.querySelector('#mouse-wheel');
  const stage = document.querySelector('#stage');
  const button = document.querySelector('#pet-button');
  const sleeveCanvas = document.querySelector('#arm-bases');
  const canvas = document.querySelector('#arms');
  const sleevePen = sleeveCanvas.getContext('2d');
  const pen = canvas.getContext('2d');
  const mouseButtons = ['#mouse-left', '#mouse-right', '#mouse-wheel'].map(id => document.querySelector(id));
  const rows = [
    'Escape Digit1 Digit2 Digit3 Digit4 Digit5 Digit6 Digit7 Digit8 Digit9 Digit0 Minus Equal Backspace Delete',
    'Tab KeyQ KeyW KeyE KeyR KeyT KeyY KeyU KeyI KeyO KeyP BracketLeft BracketRight Backslash Home',
    'CapsLock KeyA KeyS KeyD KeyF KeyG KeyH KeyJ KeyK KeyL Semicolon Quote Enter End',
    'ShiftLeft KeyZ KeyX KeyC KeyV KeyB KeyN KeyM Comma Period Slash ShiftRight ArrowUp PageDown',
    'ControlLeft MetaLeft AltLeft Space AltRight MetaRight ControlRight ArrowLeft ArrowDown ArrowRight',
  ];
  const labels = {
    Escape: 'Esc', Minus: '−', Equal: '=', Backspace: '⌫', Delete: 'Del', Tab: '⇥', BracketLeft: '[', BracketRight: ']',
    Backslash: '\\', Home: 'Home', CapsLock: '⇪', Semicolon: ';', Quote: '’', Enter: '↵', End: 'End',
    ShiftLeft: '⇧', ShiftRight: '⇧', Comma: ',', Period: '.', Slash: '/', ArrowUp: '↑', PageDown: 'Pg↓',
    ControlLeft: 'Ctrl', ControlRight: 'Ctrl', MetaLeft: '⌘', MetaRight: '⌘', AltLeft: '⌥', AltRight: '⌥',
    Space: 'Space', ArrowLeft: '←', ArrowDown: '↓', ArrowRight: '→',
  };
  if (!navigator.platform.startsWith('Mac')) {
    Object.assign(labels, { MetaLeft: 'Win', MetaRight: 'Win', AltLeft: 'Alt', AltRight: 'Alt' });
  }
  const widths = { Backspace: 1.7, Tab: 1.3, Backslash: 1.2, CapsLock: 1.45, Enter: 1.6,
    ShiftLeft: 1.9, ShiftRight: 1.5, ControlLeft: 1.25, ControlRight: 1.25, Space: 5.5 };
  const keyCaps = [];

  for (const codes of rows) {
    const row = document.createElement('span');
    row.className = 'key-row';
    for (const code of codes.split(' ')) {
      const key = document.createElement('span');
      key.className = 'key';
      key.dataset.code = code;
      const label = document.createElement('b');
      label.textContent = labels[code] ?? code.replace(/^(Digit|Key)/, '');
      key.append(label);
      if (widths[code]) key.style.setProperty('--key-width', widths[code]);
      row.append(key);
      keyCaps.push(key);
    }
    board.append(row);
  }

  const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)');
  const hands = [null, null];
  const palettes = {
    xiaofeiyu: {
      sleeve: '#252e59', sleeveLight: '#364776', seam: '#151d3d', glow: '#557de2', roots: [.338, .636, .627], reach: [53, 64],
      parts: [handPart('xiaofeiyu-left', .38, 32, 35, 29, 9), handPart('xiaofeiyu-right', .38, 24, 27, 39, 8)],
    },
    doubao: {
      sleeve: '#282326', sleeveLight: '#40383d', seam: '#171417', glow: '#db6871', roots: [.391, .597, .65], reach: [57, 73],
      parts: [handPart('doubao-left', .47, 13, 42, 16, 20), handPart('doubao-right', .47, 15, 42, 15, 19)],
      grip: handPart('doubao-mouse', .36, 10, 25, 32, 17),
    },
  };
  let role = 'xiaofeiyu';
  let pressed = new Set();
  let strikes = [];
  let bursts = [];
  let mouse = [0, 0];
  let activeMouse = false;
  let mouseUntil = 0;
  let wheelTimer;
  let frame;
  let lean = 0;
  let lastTime = 0;
  let stompFrame;
  let fracturePieces = [];

  function handPart(name, scale, x, y, wristX, wristY) {
    const image = new Image();
    image.addEventListener('load', repaint, { once: true });
    image.src = `parts/${name}.png`;
    return { image, scale, x, y, angle: Math.atan2(y - wristY, x - wristX), length: Math.hypot(x - wristX, y - wristY) * scale };
  }

  function center(element, box) {
    const rect = element.getBoundingClientRect();
    return { x: rect.left - box.left + rect.width / 2, y: rect.top - box.top + rect.height / 2 };
  }

  function targetKeys(now, box, roots) {
    const targets = [null, null];
    const middle = (roots[0].x + roots[1].x) / 2;
    for (const { index, at } of strikes) {
      const point = center(keyCaps[index], box);
      const side = point.x > middle ? 1 : 0;
      targets[side] = { ...point, at, mouse: false };
    }
    if (activeMouse || now < mouseUntil) {
      if (targets[0] && !targets[1]) targets[1] = targets[0];
      targets[0] = { ...center(mouseBody, box), mouse: true };
    }
    return targets;
  }

  function keyboardEdge(box) {
    const rearRow = board.lastElementChild;
    const near = center(rearRow.lastElementChild, box);
    const far = center(rearRow.firstElementChild, box);
    const slope = (far.y - near.y) / (far.x - near.x || 1);
    return { slope, y: near.y - 5 - near.x * slope };
  }

  function deviceFront(device, box, edge) {
    const bounds = device.getBoundingClientRect();
    const left = bounds.left - box.left - 3;
    const right = bounds.right - box.left + 3;
    const bottom = bounds.bottom - box.top + 3;
    pen.beginPath();
    if (!edge) {
      const top = bounds.top - box.top + 1;
      pen.rect(left, top, right - left, bottom - top);
      pen.clip();
      return;
    }

    pen.moveTo(left, edge.y + left * edge.slope);
    pen.lineTo(right, edge.y + right * edge.slope);
    pen.lineTo(right, bottom);
    pen.lineTo(left, bottom);
    pen.closePath();
    pen.clip();
  }

  function drawSleeve(context, from, to, width, tipWidth, bend, palette) {
    const dx = to.x - from.x;
    const dy = to.y - from.y;
    const length = Math.hypot(dx, dy);
    if (length < 1) return;
    const nx = -dy / length;
    const ny = dx / length;
    const mx = (from.x + to.x) / 2;
    const my = (from.y + to.y) / 2 + bend;
    const midWidth = (width + tipWidth) / 2;
    const fabric = context.createLinearGradient(mx - nx * midWidth, my - ny * midWidth,
      mx + nx * midWidth, my + ny * midWidth);
    fabric.addColorStop(0, palette.sleeve);
    fabric.addColorStop(.35, palette.sleeveLight);
    fabric.addColorStop(1, palette.sleeve);
    context.beginPath();
    context.moveTo(from.x - nx * width, from.y - ny * width);
    context.quadraticCurveTo(mx - nx * midWidth, my - ny * midWidth, to.x - nx * tipWidth, to.y - ny * tipWidth);
    context.lineTo(to.x + nx * tipWidth, to.y + ny * tipWidth);
    context.quadraticCurveTo(mx + nx * midWidth, my + ny * midWidth, from.x + nx * width, from.y + ny * width);
    context.closePath();
    context.lineJoin = 'round';
    context.fillStyle = fabric;
    context.fill();
    context.strokeStyle = palette.seam;
    context.lineWidth = .9;
    context.stroke();
  }

  function setLean(value) {
    if (value === lean) return;
    lean = value;
    stage.style.setProperty('--reach-x', `${lean * 9}px`);
    stage.style.setProperty('--reach-y', `${Math.abs(lean) * 3}px`);
    stage.style.setProperty('--reach-angle', `${lean * 5}deg`);
  }

  function reachPose(roots, aims, reachable, dt) {
    let sought = 0;
    if (!reduceMotion.matches) {
      for (const [side, aim] of aims.entries()) {
        if (!reachable[side] || aim.mouse) continue;
        const dx = aim.x - roots[side].x;
        const amount = Math.min(1, Math.max(0, (Math.abs(dx) - 24) / 28)) * Math.sign(dx);
        if (Math.abs(amount) > Math.abs(sought)) sought = amount;
      }
      const next = lean + (sought - lean) * (1 - Math.exp(-38 * dt));
      setLean(Math.abs(next - sought) < .015 ? sought : next);
    } else {
      setLean(0);
    }
    const radians = lean * Math.PI / 36;
    const pivotX = stage.offsetLeft + stage.offsetWidth / 2;
    const pivotY = stage.offsetTop + stage.offsetHeight * .73;
    const cos = Math.cos(radians);
    const sin = Math.sin(radians);
    return roots.map(({ x, y }) => ({
      x: pivotX + (x - pivotX) * cos - (y - pivotY) * sin + lean * 9,
      y: pivotY + (x - pivotX) * sin + (y - pivotY) * cos + Math.abs(lean) * 3,
    }));
  }

  function drawArm(start, hand, side, palette, box) {
    const dx = hand.x - start.x;
    const dy = hand.y - start.y;
    const length = Math.hypot(dx, dy);
    if (length < 2) return;
    const part = (hand.mouse && palette.grip) || palette.parts[side];
    if (!part.image.naturalWidth) return;
    const sleeveLength = Math.max(0, length - (part.length - 2));
    const wrist = { x: start.x + dx * sleeveLength / length, y: start.y + dy * sleeveLength / length };
    const root = { x: start.x - dx * 4 / length, y: start.y - dy * 4 / length };

    // Keep the upper sleeve behind the hardware and join the cuff at the rear lip.
    const edge = hand.mouse ? null : keyboardEdge(box);
    const depth = edge ? wrist.y - (edge.y + wrist.x * edge.slope) : 0;
    let seam = wrist;
    if (edge && depth > 0) {
      const x = wrist.x - Math.sign(dx) * Math.min(Math.abs(wrist.x - root.x), depth * .7);
      seam = { x, y: edge.y + x * edge.slope - 1 };
    }
    drawSleeve(sleevePen, root, seam, 4.6, seam === wrist ? 2.6 : 3.6, -2, palette);

    pen.save();
    deviceFront(hand.mouse ? mouseBody : board, box, edge);
    if (seam !== wrist) drawSleeve(pen, seam, wrist, 3.6, 2.6, -1.5, palette);
    pen.translate(hand.x, hand.y);
    pen.rotate(Math.atan2(dy, dx) - part.angle);
    pen.scale(part.scale, part.scale);
    pen.drawImage(part.image, -part.x, -part.y);
    pen.restore();
  }

  function draw(now) {
    frame = undefined;
    strikes = strikes.filter(({ index, until }) => {
      if (pressed.has(index) || now < until) return true;
      keyCaps[index].classList.remove('pressed');
      return false;
    });
    const pressing = strikes.some(({ until }) => now < until);
    const box = button.getBoundingClientRect();
    if (!box.width || !box.height) return;
    const ratio = devicePixelRatio || 1;
    const width = Math.round(box.width * ratio);
    const height = Math.round(box.height * ratio);
    for (const context of [sleevePen, pen]) {
      if (context.canvas.width !== width || context.canvas.height !== height) {
        context.canvas.width = width;
        context.canvas.height = height;
      }
      context.setTransform(ratio, 0, 0, ratio, 0, 0);
      context.clearRect(0, 0, box.width, box.height);
    }
    if (canvas.hidden) {
      hands.fill(null);
      if (pressing) repaint();
      return;
    }
    const dt = Math.min(.022, Math.max(.008, (now - lastTime) / 1000));
    lastTime = now;
    const palette = palettes[role];
    const hoverLift = !reduceMotion.matches && button.matches(':hover') ? 2 : 0;
    const roots = palette.roots.slice(0, 2).map(x => ({
      x: stage.offsetLeft + x * stage.offsetWidth,
      y: stage.offsetTop + palette.roots[2] * stage.offsetHeight - hoverLift,
    }));
    const targets = targetKeys(now, box, roots);
    const reachable = targets.map((aim, side) => aim &&
      Math.hypot(aim.x - roots[side].x, aim.y - roots[side].y) <= palette.reach[side] + (aim.mouse ? 9 : 0));
    const previousLean = lean;
    const posedRoots = reachPose(roots, targets, reachable, dt);
    let settled = lean === previousLean;
    for (const [side, aim] of targets.entries()) {
      const start = posedRoots[side];
      const hand = hands[side] ??= { ...start, mouse: false };
      const inReach = reachable[side];
      const target = inReach ? aim : start;
      if (inReach) hand.mouse = aim.mouse;
      const progress = inReach && !aim.mouse ? Math.max(0, Math.min(1, (now - aim.at) / 42)) : 0;
      const lift = Math.sin(Math.PI * progress) * 2;
      if (reduceMotion.matches) {
        hand.x = target.x;
        hand.y = target.y;
      } else {
        const travel = 1 - Math.exp(-(inReach ? 68 : 48) * dt);
        hand.x += (target.x - hand.x) * travel;
        hand.y += (target.y - lift - hand.y) * travel;
        if (Math.hypot(target.x - hand.x, target.y - hand.y) > .35) settled = false;
      }
      drawArm(start, hand, side, palette, box);
    }
    bursts = bursts.filter(burst => now - burst.at < 190);
    pen.lineWidth = 1;
    for (const burst of bursts) {
      const point = center(keyCaps[burst.index], box);
      const phase = (now - burst.at) / 190;
      pen.globalAlpha = (1 - phase) * .86;
      pen.strokeStyle = palette.glow;
      pen.beginPath();
      pen.ellipse(point.x, point.y, 4 + 7 * phase, 2.4 + 4 * phase, -.14, 0, Math.PI * 2);
      pen.stroke();
      for (const angle of [3.7, 4.72, 5.75]) {
        const distance = 6 + 12 * phase;
        pen.beginPath();
        pen.moveTo(point.x + Math.cos(angle) * distance, point.y + Math.sin(angle) * distance);
        pen.lineTo(point.x + Math.cos(angle) * (distance + 3), point.y + Math.sin(angle) * (distance + 3));
        pen.stroke();
      }
    }
    pen.globalAlpha = 1;
    if (!settled || pressing || bursts.length || now < mouseUntil) repaint();
  }

  function repaint() {
    if (!frame) frame = requestAnimationFrame(draw);
  }

  function restoreKeyboard() {
    cancelAnimationFrame(stompFrame);
    board.classList.remove('fractured');
    fracturePieces.forEach(piece => piece.remove());
    fracturePieces = [];
  }

  function breakKeyboard(video, signal) {
    restoreKeyboard();
    const impacts = [.75, 34 / 24]; // The first two foot contacts in the H3 stomp clip.
    let hits = 0;

    function impact() {
      if (hits === 1) {
        for (const side of ['near', 'far']) {
          const fragment = board.cloneNode(true);
          fragment.removeAttribute('id');
          fragment.className = `keyboard-fragment ${side}`;
          board.after(fragment);
          fracturePieces.push(fragment);
        }
        board.classList.add('fractured');
      } else {
        fracturePieces.slice(0, 2).forEach(fragment => fragment.classList.add('scattered'));
      }
      if (reduceMotion.matches) return;
      const directions = hits === 1 ? [[-26, -32], [14, -39], [26, -21]] : [[-38, -24], [-15, -46], [24, -42], [42, -16]];
      directions.forEach(([x, y], index) => {
        const chip = document.createElement('span');
        chip.className = 'keyboard-chip';
        chip.style.left = `${board.offsetLeft + board.offsetWidth * .36 + index * 4}px`;
        chip.style.top = `${board.offsetTop + 22}px`;
        chip.style.setProperty('--chip-x', `${x}px`);
        chip.style.setProperty('--chip-y', `${y}px`);
        chip.style.setProperty('--chip-turn', `${x * 2}deg`);
        board.after(chip);
        fracturePieces.push(chip);
        chip.addEventListener('animationend', () => chip.remove(), { once: true });
      });
    }

    function check() {
      if (signal.aborted) return;
      while (hits < impacts.length && video.currentTime >= impacts[hits]) {
        hits++;
        impact();
      }
      if (hits < impacts.length && !video.ended) stompFrame = requestAnimationFrame(check);
    }

    stompFrame = requestAnimationFrame(check);
  }

  function strike(index, now) {
    strikes = strikes.filter(item => item.index !== index);
    strikes.push({ index, at: now, until: now + 64 });
    keyCaps[index].classList.add('pressed');
    if (!reduceMotion.matches) bursts = [...bursts.slice(-15), { index, at: now }];
  }

  function render({ keys, keyPulse, buttons, mouse: nextMouse, scroll }) {
    const now = performance.now();
    const next = new Set(keys.filter(index => keyCaps[index]));
    let struck = false;
    for (const index of next) {
      if (pressed.has(index)) continue;
      strike(index, now);
      struck = true;
    }
    if (keyPulse && !struck) strike(keys.at(-1) ?? 61, now);
    pressed = next;
    const moved = nextMouse.some(Boolean);
    if (moved || nextMouse.some((value, index) => value !== mouse[index])) {
      mouseBody.style.setProperty('--mouse-x', `${-nextMouse[0] * 6}px`);
      mouseBody.style.setProperty('--mouse-y', `${-nextMouse[1] * 4}px`);
      mouse = nextMouse;
    }
    mouseButtons.forEach((part, index) => part.classList.toggle('pressed', Boolean(buttons[index])));
    const wasMouseDown = activeMouse;
    activeMouse = buttons.some(Boolean);
    if (moved || scroll) mouseUntil = now + 135;
    else if (wasMouseDown && !activeMouse) mouseUntil = now;
    if (scroll) {
      wheel.style.setProperty('--wheel-y', `${-scroll * 3}px`);
      wheel.classList.add('scrolled');
      clearTimeout(wheelTimer);
      wheelTimer = setTimeout(() => wheel.classList.remove('scrolled'), 135);
    }
    repaint();
  }

  return {
    render,
    breakKeyboard,
    restoreKeyboard,
    showHands(visible) {
      canvas.hidden = !visible;
      sleeveCanvas.hidden = !visible;
      if (!visible) {
        bursts = [];
        setLean(0);
      }
      repaint();
    },
    setRole(owner) {
      role = owner;
      button.dataset.role = owner;
      hands.fill(null);
      repaint();
    },
  };
})();
