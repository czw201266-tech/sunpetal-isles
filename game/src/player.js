// player.js — movement with weight: acceleration, slope effort, sprint
// stamina, swimming, jumping, and sailing the harbour boat.
import { clamp, lerp, angleLerp, dist2d } from './math3d.js';
import { heightAt, slopeAt, pushOutOfColliders, clampToWorld, BOAT_HOME } from './world-data.js';

export function createPlayer() {
  return {
    x: 0, y: heightAt(0, 112), z: 112,
    vx: 0, vy: 0, vz: 0,
    heading: Math.PI,
    stride: 0,
    moveBlend: 0,
    grounded: true,
    swimming: false,
    stamina: 1,
    lantern: 0,
    sailing: false,
    stepDistance: 0,
  };
}

export function createBoat() {
  return {
    x: BOAT_HOME.x, z: BOAT_HOME.z,
    heading: BOAT_HOME.heading,
    speed: 0,
    heel: 0,
    sailSwing: 0,
  };
}

const WALK_SPEED = 8.2;
const RUN_SPEED = 14.5;
const SWIM_SPEED = 4.6;

export function updatePlayerOnFoot(player, input, cameraYaw, dt, events) {
  const axes = input.moveAxes();
  const moving = Math.hypot(axes.x, axes.y) > 0.08;
  const groundHere = heightAt(player.x, player.z);
  player.swimming = groundHere < -1.15 && player.y < 0.4;

  const wantRun = (input.down('shift') || input.down('shiftleft')) && moving && !player.swimming;
  if (wantRun && player.stamina > 0.02) {
    player.stamina = clamp(player.stamina - dt * 0.24, 0, 1);
  } else {
    player.stamina = clamp(player.stamina + dt * 0.17, 0, 1);
  }
  const running = wantRun && player.stamina > 0.02;

  let targetVx = 0;
  let targetVz = 0;
  if (moving) {
    // Camera-relative wish direction; the hero turns into it smoothly.
    const sin = Math.sin(cameraYaw);
    const cos = Math.cos(cameraYaw);
    const wishX = -sin * axes.y + cos * axes.x;
    const wishZ = -cos * axes.y - sin * axes.x;
    const wishLen = Math.hypot(wishX, wishZ) || 1;
    const slope = slopeAt(player.x, player.z);
    const uphill = clamp(1 - slope * 0.42, 0.42, 1);
    const speed = (player.swimming ? SWIM_SPEED : running ? RUN_SPEED : WALK_SPEED) * uphill;
    targetVx = (wishX / wishLen) * speed * Math.min(1, Math.hypot(axes.x, axes.y));
    targetVz = (wishZ / wishLen) * speed * Math.min(1, Math.hypot(axes.x, axes.y));
    const targetHeading = Math.atan2(wishX, wishZ);
    player.heading = angleLerp(player.heading, targetHeading, 1 - Math.exp(-dt * 11));
  }

  const accel = player.grounded || player.swimming ? 9 : 2.6;
  const blend = 1 - Math.exp(-dt * accel);
  player.vx = lerp(player.vx, targetVx, blend);
  player.vz = lerp(player.vz, targetVz, blend);

  if (input.justPressed(' ') && player.grounded && !player.swimming) {
    player.vy = 8.6;
    player.grounded = false;
    events.onJump();
  }
  player.vy -= 23 * dt;
  player.x += player.vx * dt;
  player.z += player.vz * dt;
  player.y += player.vy * dt;
  clampToWorld(player);
  pushOutOfColliders(player);

  const ground = heightAt(player.x, player.z);
  const floorY = ground < -1.15 ? -0.55 : ground;
  if (player.y <= floorY) {
    if (!player.grounded && player.vy < -7) events.onLand(player.swimming);
    player.y = floorY;
    player.vy = 0;
    player.grounded = true;
  } else if (player.y > floorY + 0.05) {
    player.grounded = false;
  }
  if (player.swimming) {
    player.y = -0.55 + Math.sin(performance.now() * 0.0022) * 0.12;
    player.vy = 0;
    player.grounded = true;
  }

  const speedNow = Math.hypot(player.vx, player.vz);
  player.moveBlend = lerp(player.moveBlend, clamp(speedNow / WALK_SPEED, 0, 1.6), 1 - Math.exp(-dt * 8));
  player.stride += speedNow * dt * (running ? 1.55 : 1.35);
  player.stepDistance += speedNow * dt;
  if (player.grounded && speedNow > 1.4 && player.stepDistance > (running ? 4.6 : 3.4)) {
    player.stepDistance = 0;
    events.onStep(running, player.swimming);
  }
  player.speedNow = speedNow;
  player.running = running;
}

export function updateBoat(boat, player, input, dt, events) {
  const axes = input.moveAxes();
  const thrust = axes.y > 0.1 ? 1 : axes.y < -0.1 ? -0.45 : 0;
  boat.speed = lerp(boat.speed, thrust * 17.5, 1 - Math.exp(-dt * (thrust ? 0.55 : 0.35)));
  const steer = -axes.x;
  boat.heading += steer * dt * (0.32 + Math.abs(boat.speed) * 0.028) * Math.sign(boat.speed || 1);
  boat.heel = lerp(boat.heel, steer * clamp(Math.abs(boat.speed) / 17, 0, 1) * 0.14, 1 - Math.exp(-dt * 3));
  boat.sailSwing = lerp(boat.sailSwing, steer * 0.5 + Math.sin(performance.now() * 0.0009) * 0.08, 1 - Math.exp(-dt * 2));

  const nextX = boat.x + Math.sin(boat.heading) * boat.speed * dt;
  const nextZ = boat.z + Math.cos(boat.heading) * boat.speed * dt;
  // The hull needs water under it; grounding slows her to a stop.
  if (heightAt(nextX, nextZ) < -1.5) {
    boat.x = nextX;
    boat.z = nextZ;
  } else {
    boat.speed *= Math.exp(-dt * 2.4);
    if (Math.abs(boat.speed) > 3) events.onGrounding();
  }
  const fromCenter = Math.hypot(boat.x, boat.z + 10);
  if (fromCenter > 345) {
    boat.x *= 345 / fromCenter;
    boat.z = (boat.z + 10) * (345 / fromCenter) - 10;
  }

  // The hero stands at the tiller.
  player.x = boat.x - Math.sin(boat.heading) * 2.6;
  player.z = boat.z - Math.cos(boat.heading) * 2.6;
  player.y = 1.55;
  player.heading = boat.heading;
  player.moveBlend = lerp(player.moveBlend, 0.12, 1 - Math.exp(-dt * 4));
  player.speedNow = Math.abs(boat.speed);
  if (Math.abs(boat.speed) > 4 && Math.random() < dt * 6) {
    events.onWake(boat.x - Math.sin(boat.heading) * 4.4, boat.z - Math.cos(boat.heading) * 4.4);
  }
}

export function nearestInteractable(player, quest, boat, elderPos, braziers, crystal, altar) {
  const near = (x, z, range) => dist2d(player.x, player.z, x, z) < range;
  if (player.sailing) {
    const shoreNear = heightAt(player.x, player.z) > -2.6 || near(boat.x, boat.z, 1);
    const dockNear = dist2d(boat.x, boat.z, 38, 230) < 22;
    const isleNear = dist2d(boat.x, boat.z, crystal.x, crystal.z) < 46;
    if (dockNear || isleNear || shoreNear) return { id: 'disembark', label: 'Step ashore' };
    return null;
  }
  if (near(elderPos.x, elderPos.z, 5.2)) return { id: 'elder', label: 'Talk to Elder Maren' };
  for (const brazier of braziers) {
    if (!brazier.lit && near(brazier.x, brazier.z, 5.4)) {
      return { id: 'brazier', label: `Light the ${brazier.name}`, brazier };
    }
  }
  if (!quest.hasCrystal && quest.stageIndex >= 3 && near(crystal.x, crystal.z, 6)) {
    return { id: 'crystal', label: 'Claim the Dawn Crystal' };
  }
  if (quest.hasCrystal && near(altar.x, altar.z, 6.5)) {
    return { id: 'altar', label: 'Set the Dawn Crystal on the altar' };
  }
  if (near(boat.x, boat.z, 11)) return { id: 'board', label: 'Board the sailboat' };
  return null;
}
