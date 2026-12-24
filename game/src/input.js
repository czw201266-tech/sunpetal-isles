// input.js — keyboard, mouse-drag orbit, wheel zoom and a touch joystick.
// The game reads a plain state object each frame; nothing here knows rules.
export function createInput(canvas) {
  const state = {
    keys: new Set(),
    dragX: 0,
    dragY: 0,
    wheel: 0,
    pressed: new Set(),       // keys that went down this frame
    touchMove: { x: 0, y: 0 },
    touchButtons: new Set(),
    interacted: false,        // first gesture unlocks audio
  };

  window.addEventListener('keydown', (event) => {
    const key = event.key.toLowerCase();
    if (!state.keys.has(key)) state.pressed.add(key);
    state.keys.add(key);
    state.interacted = true;
    if ([' ', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright'].includes(key)) {
      event.preventDefault();
    }
  });
  window.addEventListener('keyup', (event) => {
    state.keys.delete(event.key.toLowerCase());
  });
  window.addEventListener('blur', () => state.keys.clear());

  let dragging = false;
  let lastX = 0;
  let lastY = 0;
  canvas.addEventListener('pointerdown', (event) => {
    dragging = true;
    lastX = event.clientX;
    lastY = event.clientY;
    state.interacted = true;
    canvas.setPointerCapture(event.pointerId);
  });
  canvas.addEventListener('pointermove', (event) => {
    if (!dragging) return;
    state.dragX += event.clientX - lastX;
    state.dragY += event.clientY - lastY;
    lastX = event.clientX;
    lastY = event.clientY;
  });
  const endDrag = () => { dragging = false; };
  canvas.addEventListener('pointerup', endDrag);
  canvas.addEventListener('pointercancel', endDrag);
  canvas.addEventListener('wheel', (event) => {
    state.wheel += Math.sign(event.deltaY);
    event.preventDefault();
  }, { passive: false });

  // Touch joystick (bottom-left) and action buttons, wired by hud.js markup.
  const stick = document.getElementById('touch-stick');
  const knob = document.getElementById('touch-knob');
  if (stick && knob) {
    let stickId = null;
    const setKnob = (dx, dy) => {
      knob.style.transform = `translate(${dx * 34}px, ${dy * 34}px)`;
    };
    stick.addEventListener('pointerdown', (event) => {
      stickId = event.pointerId;
      state.interacted = true;
      stick.setPointerCapture(event.pointerId);
    });
    stick.addEventListener('pointermove', (event) => {
      if (event.pointerId !== stickId) return;
      const rect = stick.getBoundingClientRect();
      let dx = (event.clientX - (rect.left + rect.width / 2)) / (rect.width / 2);
      let dy = (event.clientY - (rect.top + rect.height / 2)) / (rect.height / 2);
      const len = Math.hypot(dx, dy);
      if (len > 1) { dx /= len; dy /= len; }
      state.touchMove.x = dx;
      state.touchMove.y = dy;
      setKnob(dx, dy);
    });
    const release = (event) => {
      if (event.pointerId !== stickId) return;
      stickId = null;
      state.touchMove.x = 0;
      state.touchMove.y = 0;
      setKnob(0, 0);
    };
    stick.addEventListener('pointerup', release);
    stick.addEventListener('pointercancel', release);
  }
  for (const button of document.querySelectorAll('[data-touch-key]')) {
    const key = button.getAttribute('data-touch-key');
    button.addEventListener('pointerdown', (event) => {
      event.preventDefault();
      state.interacted = true;
      state.touchButtons.add(key);
      state.pressed.add(key);
    });
    const release = () => state.touchButtons.delete(key);
    button.addEventListener('pointerup', release);
    button.addEventListener('pointercancel', release);
    button.addEventListener('pointerleave', release);
  }

  state.down = (key) => state.keys.has(key) || state.touchButtons.has(key);
  state.justPressed = (key) => state.pressed.has(key);
  state.endFrame = () => {
    state.pressed.clear();
    state.dragX = 0;
    state.dragY = 0;
    state.wheel = 0;
  };
  // Movement axes in camera space: x = strafe right, y = forward.
  state.moveAxes = () => {
    let x = 0;
    let y = 0;
    if (state.down('a') || state.down('arrowleft')) x -= 1;
    if (state.down('d') || state.down('arrowright')) x += 1;
    if (state.down('w') || state.down('arrowup')) y += 1;
    if (state.down('s') || state.down('arrowdown')) y -= 1;
    x += state.touchMove.x;
    y -= state.touchMove.y;
    const len = Math.hypot(x, y);
    if (len > 1) { x /= len; y /= len; }
    return { x, y };
  };
  return state;
}
