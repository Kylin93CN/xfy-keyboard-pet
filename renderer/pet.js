const button = document.querySelector('#pet-button');
const stage = document.querySelector('#stage');
const placeholder = document.querySelector('#placeholder');
const videos = [...stage.querySelectorAll('video')];
const tools = document.querySelector('#tools');
const leaveRequest = document.querySelector('#leave-request');
const leaveSettings = document.querySelector('#leave-settings');
const leaveForm = document.querySelector('#leave-form');
const leaveFrequencyField = document.querySelector('#leave-frequency');
const leaveDelayField = document.querySelector('#leave-delay');
const leaveSettingsStatus = document.querySelector('#leave-settings-status');
const elapsed = document.querySelector('#elapsed');
const desktop = window.pet;
const names = { xiaofeiyu: '小肥鱼', doubao: '豆包' };
const idleActions = { xiaofeiyu: 'idle_rice', doubao: 'idle_coffee' };
const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)');
const faceRubbing = interaction.faceRubbing();
let role = 'xiaofeiyu';
let sound = true;
let shiftStartedAt = Date.now();
let leaveFrequency = 'medium';
let leaveDelaySeconds = 3;
let leaveDueAt;
let leaveExpiry;
let lastLeaveRequestAt = 0;
let front;
let operation;
let currentAction;
let idleTimer;
let inputHeld = false;
let pointer;
let transition = false;
let closing = false;
let audio;

const asset = (owner, action, extension) => desktop.asset(`${owner}/${action}.${extension}`);
const otherRole = () => role === 'xiaofeiyu' ? 'doubao' : 'xiaofeiyu';

function updateClock() {
  const now = Date.now();
  const value = interaction.formatShift(shiftStartedAt, now);
  if (elapsed.textContent !== value) elapsed.textContent = value;
  if (role !== 'xiaofeiyu' || closing || transition || pointer || tools.open || !leaveRequest.hidden) return;
  const minutes = interaction.leaveFrequencies[leaveFrequency];
  if (leaveDueAt === undefined && !operation && minutes > 0
      && now - Math.max(shiftStartedAt, lastLeaveRequestAt) >= minutes * 60_000) queueLeaveRequest(now);
  if (leaveDueAt !== undefined && now >= leaveDueAt && (!operation || currentAction === idle)) {
    leaveDueAt = undefined;
    showLeaveRequest();
  }
}

function syncHands() {
  workstation.showHands(!closing && !transition && !pointer?.dragging && stage.dataset.action === 'idle');
}

function setRole(owner) {
  if (role !== owner) {
    shiftStartedAt = Date.now();
    lastLeaveRequestAt = 0;
    leaveDueAt = undefined;
    dismissLeaveRequest();
  }
  role = owner;
  faceRubbing.reset();
  workstation.setRole(owner);
  placeholder.textContent = names[owner];
  updateClock();
  const hint = owner === 'xiaofeiyu' ? '点击头部互动，' : '';
  button.setAttribute('aria-label', `${names[owner]}桌宠。${hint}按住拖动，右键打开菜单。`);
}

function saveState() {
  return Promise.resolve(desktop.setState({ role, sound })).then(state => {
    if (state?.role === role && Number.isFinite(state.shiftStartedAt)) shiftStartedAt = state.shiftStartedAt;
  }).catch(console.error);
}

function waitFor(target, type, signal, timeoutMs) {
  return new Promise((resolve) => {
    const ready = () => finish(true);
    const failed = () => finish(false);
    const timeout = setTimeout(failed, timeoutMs);

    function finish(success) {
      clearTimeout(timeout);
      target.removeEventListener(type, ready);
      target.removeEventListener('error', failed);
      signal.removeEventListener('abort', failed);
      resolve(success);
    }

    target.addEventListener(type, ready, { once: true });
    target.addEventListener('error', failed, { once: true });
    signal.addEventListener('abort', failed, { once: true });
    if (signal.aborted) failed();
  });
}

async function showClip(owner, action, loop, signal) {
  if (signal.aborted) return false;
  const source = asset(owner, action, 'webm');
  if (loop && front?.getAttribute('src') === source && front.loop) return true;

  const next = videos.find(video => video !== front);
  next.muted = true;
  next.loop = loop;
  const ready = waitFor(next, 'loadeddata', signal, 1_200);
  next.src = source;
  next.load();
  if (!(await ready) || signal.aborted) return false;

  front?.classList.remove('active');
  front?.pause();
  next.dataset.owner = owner;
  next.classList.add('active');
  stage.dataset.empty = 'false';
  stage.dataset.action = action;
  syncHands();
  front = next;
  void next.play().catch(console.error);
  return true;
}

function stopCue() {
  audio?.pause();
  audio = undefined;
}

function playCue(owner, action) {
  if (!sound) return;
  stopCue();
  audio = new Audio(asset(owner, action, 'wav'));
  audio.volume = 0.4;
  void audio.play().catch(() => {});
}

async function oneShot(owner, action, signal, cue = false) {
  if (!(await showClip(owner, action, false, signal))) return false;
  if (cue) playCue(owner, action);
  if (action === 'stomp') workstation.breakKeyboard(front, signal);
  const timeout = Math.min(16_000, front.duration * 1_000 + 350) || 16_000;
  await waitFor(front, 'ended', signal, timeout);
  return !signal.aborted;
}

async function motion(frames, duration, signal, fill = 'none') {
  if (reduceMotion.matches || signal.aborted) return;
  const animation = stage.animate(frames, { duration, easing: 'ease-in-out', fill });
  const cancel = () => animation.cancel();
  signal.addEventListener('abort', cancel, { once: true });
  await animation.finished.catch(() => {});
  signal.removeEventListener('abort', cancel);
}

async function basePose(signal) {
  if (await showClip(role, 'idle', true, signal)) return;
  if (signal.aborted || front?.dataset.owner === role) return;
  front?.classList.remove('active');
  front?.pause();
  front = undefined;
  stage.dataset.empty = 'true';
}

function scheduleIdle() {
  clearTimeout(idleTimer);
  if (closing) return;
  idleTimer = setTimeout(() => {
    if (pointer || operation || inputHeld || !leaveRequest.hidden) scheduleIdle();
    else run(idle);
  }, 30_000 + Math.random() * 30_000);
}

function run(action, ...args) {
  operation?.abort();
  stopCue();
  const job = new AbortController();
  operation = job;
  currentAction = action;
  void action(job.signal, ...args).catch(console.error).finally(() => {
    if (operation !== job) return;
    operation = undefined;
    currentAction = undefined;
    scheduleIdle();
  });
}

async function idle(signal, cue = false) {
  if (!(await oneShot(role, idleActions[role], signal, cue))) {
    await oneShot(role, 'thinking', signal);
  }
  await basePose(signal);
}

function manualIdle(signal) {
  return idle(signal, true);
}

async function playJoy(signal) {
  await oneShot('xiaofeiyu', 'ojj', signal, true);
  await basePose(signal);
}

function canPlayJoy() {
  return role === 'xiaofeiyu' && !closing && !transition && !pointer && !tools.open && leaveRequest.hidden
    && currentAction !== playJoy && currentAction !== reactToRefusal;
}

async function release(signal) {
  if (!(await oneShot(role, 'drop', signal))) {
    await motion([{ transform: 'translateY(-5px) scaleY(0.98)' }, { transform: 'scaleY(1)' }], 180, signal);
  }
  await basePose(signal);
}

function queueLeaveRequest(now = Date.now()) {
  if (role !== 'xiaofeiyu' || closing || transition || !leaveRequest.hidden || leaveDueAt !== undefined) return;
  leaveDueAt = now + leaveDelaySeconds * 1_000;
}

function showLeaveRequest() {
  lastLeaveRequestAt = Date.now();
  leaveRequest.hidden = false;
  leaveExpiry = setTimeout(dismissLeaveRequest, 6_000);
  run(askToLeave);
}

function dismissLeaveRequest() {
  clearTimeout(leaveExpiry);
  leaveExpiry = undefined;
  leaveRequest.hidden = true;
}

async function askToLeave(signal) {
  await oneShot('xiaofeiyu', 'request_leave', signal, true);
  await basePose(signal);
}

async function reactToRefusal(signal) {
  try {
    await oneShot('xiaofeiyu', 'stomp', signal, true);
    await oneShot('xiaofeiyu', 'idle_upset', signal);
  } finally {
    workstation.restoreKeyboard();
  }
  await basePose(signal);
}

leaveRequest.addEventListener('click', event => {
  const choice = event.target.closest('button[data-leave]')?.dataset.leave;
  if (!choice || leaveRequest.hidden || role !== 'xiaofeiyu' || closing) return;
  dismissLeaveRequest();
  lastLeaveRequestAt = Date.now();
  if (choice === 'yes') run(handoff, true);
  else run(reactToRefusal);
});

async function handoff(signal, leaveApproved = false) {
  transition = true;
  leaveDueAt = undefined;
  dismissLeaveRequest();
  syncHands();
  const nextRole = otherRole();
  try {
    await depart(signal, leaveApproved);
    if (signal.aborted) return;
    setRole(nextRole);
    void saveState();
    await arrive(signal, !leaveApproved);
  } finally {
    transition = false;
    syncHands();
  }
}

async function arrive(signal, announce = false) {
  if (announce && role === 'doubao') playCue(role, 'handoff_in');
  if (!reduceMotion.matches) await oneShot(role, 'enter', signal);
  await basePose(signal);
}

async function depart(signal, dance) {
  if (dance) await oneShot(role, 'off_duty_dance', signal, role === 'xiaofeiyu');
  if (!reduceMotion.matches) await oneShot(role, 'exit', signal);
}

async function offDuty(signal) {
  try {
    await depart(signal, true);
  } finally {
    desktop.quit();
  }
}

function finishPointer(event, tapped = false) {
  if (!pointer || pointer.id !== event.pointerId) return;
  const { dragging, pressedHead } = pointer;
  pointer = undefined;
  button.classList.remove('dragging');
  if (dragging) {
    desktop.drag('end');
    if (!closing && !transition) run(release);
  } else if (tapped && pressedHead && canPlayJoy()
      && interaction.isHeadPoint(event.clientX, event.clientY, stage.getBoundingClientRect())) {
    run(playJoy);
  }
}

button.addEventListener('pointerdown', event => {
  if (event.button !== 0 || event.ctrlKey || !event.isPrimary || pointer || closing || transition) return;
  faceRubbing.reset();
  const pressedHead = interaction.isHeadPoint(event.clientX, event.clientY, stage.getBoundingClientRect());
  pointer = { id: event.pointerId, x: event.screenX, y: event.screenY, lastX: event.screenX,
    grab: { x: event.clientX, y: event.clientY }, dragging: false, pressedHead };
  button.setPointerCapture(event.pointerId);
  scheduleIdle();
});

button.addEventListener('pointermove', event => {
  if (!pointer) {
    if (canPlayJoy() && !event.buttons
        && faceRubbing.move(event.clientX, event.clientY, performance.now(), stage.getBoundingClientRect())) {
      run(playJoy);
    }
    return;
  }
  if (pointer.id !== event.pointerId) return;
  if (!pointer.dragging) {
    if (Math.hypot(event.screenX - pointer.x, event.screenY - pointer.y) < 4) return;
    pointer.dragging = true;
    button.classList.add('dragging');
    syncHands();
    desktop.drag('start', pointer.grab);
    run(async signal => {
      const pose = reduceMotion.matches ? 'grab' : 'flight';
      if (!(await showClip(role, pose, true, signal))) await basePose(signal);
    });
  }
  const sway = Math.max(-11, Math.min(11, (pointer.lastX - event.screenX) * .9));
  button.style.setProperty('--sway', `${sway}deg`);
  pointer.lastX = event.screenX;
  desktop.drag('move');
});

button.addEventListener('pointerup', event => finishPointer(event, true));
button.addEventListener('pointercancel', event => finishPointer(event));
button.addEventListener('lostpointercapture', event => finishPointer(event));
button.addEventListener('pointerleave', faceRubbing.reset);
button.addEventListener('click', event => {
  if (event.detail === 0 && canPlayJoy()) run(playJoy);
});

function handleAction(action) {
  if (closing) return;
  if (action === 'toggle-sound') {
    sound = !sound;
    if (!sound) stopCue();
    void saveState();
  } else if (action === 'off-duty') {
    closing = true;
    leaveDueAt = undefined;
    dismissLeaveRequest();
    if (tools.open) tools.close();
    syncHands();
    if (pointer) finishPointer({ pointerId: pointer.id });
    run(offDuty);
  } else if (action === 'request-leave') {
    queueLeaveRequest();
    updateClock();
  } else if (!transition && !pointer) {
    if (action === 'handoff') run(handoff);
    if (action === 'idle') run(manualIdle);
  }
}

function renderTools(state, includeSettings = false) {
  tools.dataset.role = role;
  tools.querySelector('#tools-title').textContent = names[role];
  tools.querySelector('#tools-handoff').firstChild.nodeValue = `交班给${names[otherRole()]} `;
  tools.querySelector('[data-command="toggle-tracking"]').setAttribute('aria-pressed', state.tracking === false ? 'false' : 'true');
  tools.querySelector('[data-command="toggle-sound"]').setAttribute('aria-pressed', String(sound));
  tools.querySelector('#tools-request').hidden = role !== 'xiaofeiyu';
  if (includeSettings) {
    leaveFrequencyField.value = state.leaveFrequency;
    leaveDelayField.value = state.leaveDelaySeconds;
    leaveSettingsStatus.textContent = '';
  }
}

async function showTools() {
  if (closing || tools.open) return;
  renderTools(await desktop.getState(), true);
  if (closing || tools.open) return;
  leaveSettings.open = false;
  tools.showModal();
}

button.addEventListener('contextmenu', event => {
  event.preventDefault();
  void showTools().catch(console.error);
});

window.addEventListener('blur', () => {
  if (tools.open) tools.close();
});

tools.addEventListener('click', event => {
  const control = event.target.closest('button[data-command]');
  if (!control) return;
  const { command } = control.dataset;
  if (command === 'toggle-sound') {
    handleAction(command);
    control.setAttribute('aria-pressed', String(sound));
    return;
  }
  if (command === 'toggle-tracking') {
    void desktop.command(command).then(renderTools).catch(console.error);
    return;
  }
  tools.close();
  if (command === 'handoff' || command === 'idle' || command === 'request-leave') handleAction(command);
  if (command === 'off-duty' || command === 'reset-position') void desktop.command(command).catch(console.error);
});

leaveForm.addEventListener('submit', event => {
  event.preventDefault();
  void desktop.setLeaveSettings({ leaveFrequency: leaveFrequencyField.value, leaveDelaySeconds: leaveDelayField.valueAsNumber }).then(state => {
    if (state.error) {
      leaveSettingsStatus.textContent = state.error;
      return;
    }
    if (leaveFrequency !== state.leaveFrequency) {
      leaveDueAt = undefined;
      lastLeaveRequestAt = Date.now();
    }
    leaveFrequency = state.leaveFrequency;
    leaveDelaySeconds = state.leaveDelaySeconds;
    renderTools(state, true);
    leaveSettingsStatus.textContent = '已保存';
  }).catch(error => { leaveSettingsStatus.textContent = error.message; });
});

desktop.onInput?.(input => {
  workstation.render(input);
  inputHeld = input.keys.length > 0 || input.buttons.some(Boolean);
  if (!input.activity || closing || transition) return;
  if (currentAction === idle) run(basePose);
  else scheduleIdle();
});

void desktop.loadAssets().then(() => {
  desktop.onAction(handleAction);
  return desktop.getState();
}).then(state => {
  sound = state.sound;
  leaveFrequency = state.leaveFrequency;
  leaveDelaySeconds = state.leaveDelaySeconds;
  setRole(state.role);
  if (Number.isFinite(state.shiftStartedAt)) shiftStartedAt = state.shiftStartedAt;
  updateClock();
  setInterval(updateClock, 250);
  run(arrive);
  return desktop.ready();
}).catch(console.error);
