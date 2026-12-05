const workstation = (() => {
  const board = document.querySelector('#keyboard');
  const mouseBody = document.querySelector('#mouse');
  const wheel = document.querySelector('#mouse-wheel');
  const stage = document.querySelector('#stage');
  const button = document.querySelector('#pet-button');
  const canvas = document.querySelector('#arms');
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
  const hands = Array.from({ length: 2 }, () => ({ x: 0, y: 0, vx: 0, vy: 0, opacity: 0, initialized: false }));
  const palettes = {
    xiaofeiyu: {
      sleeve: '#263868', seam: '#17274b', glow: '#557de2', roots: [.344, .632, .69],
      reach: .125, sleeveOverlap: 7, sleeveWidth: 7.2,
      trim: '#b69a74', cuff: '#fff0e5', skin: '#fff0dc', outline: '#916a68',
      fingers: new Path2D('M-3 4 Q-2 4 -1.4 5.3 M1.9 5.9 Q2.4 7.1 2.1 8'),
      palm: new Path2D('M-3.5 -1.5 Q0 -3 3.5 -1 Q5 1 4.6 5 Q4.4 8 2.7 8.2 Q1.9 9.1 .8 8.4 Q-.5 9.1 -1.4 7.5 L-2.7 5.5 Q-4.8 6.1 -4.8 3 Q-4.7 1 -3.5 -1.5Z'),
      wrist: new Path2D('M-4.6 -3.6 Q0 -2.3 4.6 -3.6 L5 .3 Q4.4 1.8 2.6 1 Q1.6 2.6 0 1.4 Q-1.6 2.6 -2.6 1 Q-4.4 1.8 -5 .3Z'),
    },
    doubao: {
      sleeve: '#2d232a', seam: '#21191e', glow: '#db6871', roots: [.389, .596, .68],
      trim: '#59444a', cuff: '#38282f', skin: '#ffe1d0', outline: '#91615c',
      fingers: new Path2D('M-2.4 3.6 Q-.7 3.9 -1 5.9 M1.6 6 Q1.9 7.1 1.5 8'),
      palm: new Path2D('M-2.8 -1.8 Q.5 -2.9 3.1 -.9 Q4.2 1.1 4 4.2 Q3.7 7.7 1.5 8.1 Q.4 8.9 -.5 7.5 L-1.6 5.9 Q-3.6 6.8 -4 4 Q-4.4 1.6 -2.8 -1.8Z'),
      wrist: new Path2D('M-4.3 -3.7 Q0 -3 4.3 -3.7 L3.5 -.1 Q0 1 -3.5 -.1Z'),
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
  let lastTime = 0;
  let stompFrame;
  let fracturePieces = [];

  function center(element, box) {
    const rect = element.getBoundingClientRect();
    return { x: rect.left - box.left + rect.width / 2, y: rect.top - box.top + rect.height / 2 };
  }

  function targetKeys(now, box) {
    const targets = [null, null];
    const middle = center(board, box).x;
    strikes = strikes.filter(strike => pressed.has(strike.index) || now < strike.until);
    for (const { index } of strikes) {
      const point = center(keyCaps[index], box);
      const side = point.x > middle ? 1 : 0;
      targets[side] = point;
    }
    if (activeMouse || now < mouseUntil) {
      if (targets[0] && !targets[1]) targets[1] = targets[0];
      targets[0] = center(mouseBody, box);
    }
    return targets;
  }

  function drawArm(start, hand, side, palette, reach) {
    const end = interaction.limitReach(start, hand, reach);
    const dx = end.x - start.x;
    const dy = end.y - start.y;
    const length = Math.hypot(dx, dy);
    if (length < 4 || hand.opacity < .02) return;
    const nx = -dy / length;
    const ny = dx / length;
    const { sleeveOverlap = 0, sleeveWidth = 5.4 } = palette;
    const root = { x: start.x - dx / length * sleeveOverlap, y: start.y - dy / length * sleeveOverlap };
    const bend = Math.min(5, length * .16) * (side ? 1 : -1);
    const elbow = { x: start.x + dx * .48 + bend, y: start.y + dy * .61 - 3 };
    pen.save();
    pen.globalAlpha = hand.opacity;
    pen.lineJoin = 'round';
    pen.lineCap = 'round';
    pen.beginPath();
    pen.moveTo(root.x + nx * sleeveWidth, root.y + ny * sleeveWidth);
    pen.quadraticCurveTo(elbow.x + nx * 5.8, elbow.y + ny * 5.8, end.x + nx * 3.9, end.y + ny * 3.9);
    pen.lineTo(end.x - nx * 3.9, end.y - ny * 3.9);
    pen.quadraticCurveTo(elbow.x - nx * 5.8, elbow.y - ny * 5.8, root.x - nx * sleeveWidth, root.y - ny * sleeveWidth);
    pen.closePath();
    pen.fillStyle = palette.sleeve;
    pen.fill();
    pen.strokeStyle = palette.seam;
    pen.lineWidth = .8;
    pen.stroke();
    pen.translate(end.x, end.y);
    pen.rotate(Math.atan2(dy, dx) - Math.PI / 2);
    if (side) pen.scale(-1, 1);
    pen.fillStyle = palette.skin;
    pen.strokeStyle = palette.outline;
    pen.fill(palette.palm);
    pen.stroke(palette.palm);
    pen.lineWidth = .6;
    pen.stroke(palette.fingers);
    pen.fillStyle = palette.cuff;
    pen.strokeStyle = palette.seam;
    pen.fill(palette.wrist);
    pen.stroke(palette.wrist);
    pen.beginPath();
    pen.moveTo(-3.8, -5.2);
    pen.quadraticCurveTo(0, -4.2, 3.8, -5.2);
    pen.strokeStyle = palette.trim;
    pen.stroke();
    pen.restore();
  }

  function draw(now) {
    frame = undefined;
    const box = button.getBoundingClientRect();
    if (!box.width || !box.height) return;
    const ratio = devicePixelRatio || 1;
    const width = Math.round(box.width * ratio);
    const height = Math.round(box.height * ratio);
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width;
      canvas.height = height;
    }
    pen.setTransform(ratio, 0, 0, ratio, 0, 0);
    pen.clearRect(0, 0, box.width, box.height);
    if (canvas.hidden) {
      hands.forEach(hand => { hand.initialized = false; });
      return;
    }
    const dt = Math.min(.022, Math.max(.008, (now - lastTime) / 1000));
    lastTime = now;
    const palette = palettes[role];
    const avatar = stage.getBoundingClientRect();
    const reach = avatar.width * (palette.reach ?? .1);
    const targets = targetKeys(now, box);
    let settled = true;
    for (const [side, hand] of hands.entries()) {
      const start = { x: avatar.left - box.left + palette.roots[side] * avatar.width,
        y: avatar.top - box.top + palette.roots[2] * avatar.height };
      const target = targets[side] ? interaction.limitReach(start, targets[side], reach) : start;
      if (!hand.initialized) Object.assign(hand, start, { vx: 0, vy: 0, opacity: 0, initialized: true });
      const opacity = targets[side] ? 1 : 0;
      if (reduceMotion.matches) {
        Object.assign(hand, target, { opacity });
      } else {
        hand.vx += ((target.x - hand.x) * 820 - hand.vx * 38) * dt;
        hand.vy += ((target.y - hand.y) * 820 - hand.vy * 38) * dt;
        hand.x += hand.vx * dt;
        hand.y += hand.vy * dt;
        hand.opacity += (opacity - hand.opacity) * Math.min(1, 19 * dt);
        if (Math.hypot(target.x - hand.x, target.y - hand.y) > .25 || Math.abs(opacity - hand.opacity) > .025) settled = false;
      }
      drawArm(start, hand, side, palette, reach);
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
    if (!settled || bursts.length || strikes.some(item => now < item.until) || now < mouseUntil) repaint();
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
    strikes.push({ index, until: now + 145 });
    if (!reduceMotion.matches) bursts = [...bursts.slice(-15), { index, at: now }];
  }

  function render({ keys, keyPulse, buttons, mouse: nextMouse, scroll }) {
    const now = performance.now();
    const next = new Set(keys.filter(index => keyCaps[index]));
    for (const index of pressed) if (!next.has(index)) keyCaps[index].classList.remove('pressed');
    let struck = false;
    for (const index of next) {
      if (pressed.has(index)) continue;
      keyCaps[index].classList.add('pressed');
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
    activeMouse = buttons.some(Boolean);
    if (activeMouse || moved || scroll) mouseUntil = now + 160;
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
      if (!visible) bursts = [];
      repaint();
    },
    setRole(owner) {
      role = owner;
      button.dataset.role = owner;
      repaint();
    },
  };
})();
