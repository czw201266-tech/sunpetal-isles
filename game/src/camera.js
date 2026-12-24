// camera.js — third-person orbit camera with smoothing, look-ahead and
// terrain collision, so landmarks stay framed while crossing the island.
import { clamp, lerp, angleLerp } from './math3d.js';
import { heightAt } from './world-data.js';

export function createCamera() {
  return {
    yaw: 0.15,             // eye south of the hero, looking north at spawn
    pitch: 0.34,
    distance: 17,
    targetDistance: 17,
    pos: [3, 14, 128],
    look: [0, 8, 112],
    fov: 1.05,
  };
}

export function updateCamera(camera, focus, velocity, input, dt, sailing) {
  camera.yaw -= input.dragX * 0.0052;
  camera.pitch = clamp(camera.pitch + input.dragY * 0.0042, 0.06, 1.25);
  camera.targetDistance = clamp(camera.targetDistance + input.wheel * 2.4, 8, 34);
  camera.distance = lerp(camera.distance, camera.targetDistance, 1 - Math.exp(-dt * 6));

  // While sailing the camera settles behind the boat unless the player drags.
  if (sailing && Math.abs(input.dragX) < 0.5) {
    camera.yaw = angleLerp(camera.yaw, focus.heading + Math.PI, 1 - Math.exp(-dt * 0.55));
  }

  const lookAhead = sailing ? 7 : 3.2;
  const lookX = focus.x + Math.sin(focus.heading) * lookAhead * focus.moveBlend;
  const lookZ = focus.z + Math.cos(focus.heading) * lookAhead * focus.moveBlend;
  const lookY = focus.y + 3.1;
  const ease = 1 - Math.exp(-dt * 7);
  camera.look[0] = lerp(camera.look[0], lookX, ease);
  camera.look[1] = lerp(camera.look[1], lookY, ease);
  camera.look[2] = lerp(camera.look[2], lookZ, ease);

  const horizontal = Math.cos(camera.pitch) * camera.distance;
  let eyeX = camera.look[0] + Math.sin(camera.yaw) * horizontal;
  let eyeZ = camera.look[2] + Math.cos(camera.yaw) * horizontal;
  let eyeY = camera.look[1] + Math.sin(camera.pitch) * camera.distance;
  // Never sink into a hillside or under the waves.
  const floor = Math.max(heightAt(eyeX, eyeZ) + 1.6, 1.7);
  if (eyeY < floor) eyeY = floor;
  const posEase = 1 - Math.exp(-dt * 9);
  camera.pos[0] = lerp(camera.pos[0], eyeX, posEase);
  camera.pos[1] = lerp(camera.pos[1], eyeY, posEase);
  camera.pos[2] = lerp(camera.pos[2], eyeZ, posEase);
  // Field of view widens a touch at speed, for a sense of travel.
  const speed = Math.hypot(velocity.x, velocity.z);
  camera.fov = lerp(camera.fov, 1.05 + clamp(speed / 26, 0, 1) * 0.13, 1 - Math.exp(-dt * 3));
}

export function snapCamera(camera, focus) {
  const horizontal = Math.cos(camera.pitch) * camera.distance;
  camera.look = [focus.x, focus.y + 3.1, focus.z];
  camera.pos = [
    camera.look[0] + Math.sin(camera.yaw) * horizontal,
    camera.look[1] + Math.sin(camera.pitch) * camera.distance,
    camera.look[2] + Math.cos(camera.yaw) * horizontal,
  ];
}
