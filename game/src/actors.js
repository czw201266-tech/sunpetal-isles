// actors.js — everything that moves: the lamplighter hero, villagers, the
// sailboat, windmill blades, lighthouse beam, collectibles and beacons.
// Dynamic parts reuse white unit meshes tinted per draw call.
import { GeoBatch } from './gl-engine.js';
import { mat4Compose, mat4Multiply, hexColor } from './math3d.js';
import { PLACES, heightAt } from './world-data.js';

export function buildUnitMeshes(renderer) {
  const make = (build) => {
    const batch = new GeoBatch();
    build(batch);
    return renderer.uploadMesh(batch);
  };
  return {
    box: make((g) => g.box(0, 0, 0, 1, 1, 1, 0xffffff)),
    cone: make((g) => g.cone(0, 0, 0, 0.5, 1, 0xffffff, 10)),
    cylinder: make((g) => g.cylinder(0, 0, 0, 0.5, 0.5, 1, 0xffffff, 12)),
    sphere: make((g) => g.sphere(0, 0, 0, 0.5, 0xffffff, 1, 12)),
    octa: make((g) => g.octahedron(0, 0, 0, 0.5, 0xffffff)),
    roof: make((g) => g.roof(0, 0, 0, 1, 1, 1, 0xffffff)),
  };
}

const tint = (hex) => hexColor(hex);

// A part placed relative to a parent transform (position + facing).
function part(renderer, units, parent, kind, x, y, z, sx, sy, sz, color, options = {}) {
  const local = mat4Compose(x, y, z, options.rotY || 0, options.rotX || 0, options.rotZ || 0, sx, sy, sz);
  const model = mat4Multiply(parent, local);
  renderer.drawMesh(units[kind], model, { tint: tint(color), emissive: options.emissive || 0, alpha: options.alpha, additive: options.additive });
}

// The hero: a travelling lamplighter with cloak, hat, scarf and lantern.
export function drawHero(renderer, units, player, time) {
  const bob = Math.abs(Math.sin(player.stride)) * 0.14 * player.moveBlend;
  const parent = mat4Compose(player.x, player.y + bob, player.z, player.heading, 0, 0, 1.18);
  const swing = Math.sin(player.stride) * 0.75 * player.moveBlend;
  const cloak = 0x1f7a7d;
  // Legs and boots, swinging against the stride.
  part(renderer, units, parent, 'box', -0.24, 0.52, 0, 0.34, 1.05, 0.4, 0x4a3a2c, { rotX: swing });
  part(renderer, units, parent, 'box', 0.24, 0.52, 0, 0.34, 1.05, 0.4, 0x4a3a2c, { rotX: -swing });
  // Cloak body and belt.
  part(renderer, units, parent, 'cone', 0, 1.62, 0, 1.55, 2.1, 1.35, cloak);
  part(renderer, units, parent, 'cylinder', 0, 1.72, 0, 0.92, 0.34, 0.92, 0x8a5a34);
  // Arms; the right one carries the lantern forward.
  part(renderer, units, parent, 'box', -0.72, 1.95, 0, 0.3, 1.15, 0.34, cloak, { rotX: -swing * 0.8, rotZ: 0.18 });
  part(renderer, units, parent, 'box', 0.72, 1.95, 0.18, 0.3, 1.15, 0.34, cloak, { rotX: -0.55, rotZ: -0.18 });
  // Lantern: frame, warm glass, little cap. It glows harder after dusk.
  const lanternGlow = 0.35 + player.lantern * 0.65;
  part(renderer, units, parent, 'box', 0.86, 1.28, 0.62, 0.44, 0.58, 0.44, 0x37424a);
  part(renderer, units, parent, 'box', 0.86, 1.28, 0.62, 0.34, 0.44, 0.34, 0xffc46b, { emissive: lanternGlow });
  part(renderer, units, parent, 'cone', 0.86, 1.68, 0.62, 0.55, 0.3, 0.55, 0x37424a);
  // Head, scarf and wide-brim hat with a feather.
  part(renderer, units, parent, 'sphere', 0, 2.95, 0, 0.78, 0.86, 0.78, 0xf0c8a0);
  part(renderer, units, parent, 'cylinder', 0, 2.62, 0, 0.88, 0.38, 0.88, 0xe06a24);
  // Scarf tail streaming behind, readable in silhouette.
  part(renderer, units, parent, 'box', 0.18, 2.42, -0.62, 0.42, 0.95, 0.14, 0xe06a24,
    { rotX: 0.5 + Math.sin(time * 3.1) * 0.08 });
  part(renderer, units, parent, 'cylinder', 0, 3.32, 0, 1.5, 0.1, 1.5, 0x8a5a34);
  part(renderer, units, parent, 'cone', 0, 3.72, 0, 0.95, 0.85, 0.95, 0xa37c50);
  part(renderer, units, parent, 'box', 0.42, 3.95, -0.1, 0.1, 0.85, 0.26, 0xc7432e, { rotZ: -0.5 });
  // Backpack roll.
  part(renderer, units, parent, 'cylinder', 0, 2.25, -0.62, 0.85, 0.5, 0.5, 0xb5502e, { rotZ: Math.PI / 2 });
}

const VILLAGER_TONES = [0xc74e6e, 0x4e8f9c, 0xe3b23c, 0x77b255, 0x9b6dd6, 0xd96c2c];

export function drawVillager(renderer, units, villager, time) {
  const bob = Math.abs(Math.sin(villager.stride)) * 0.09 * villager.moveBlend;
  const parent = mat4Compose(villager.x, villager.y + bob, villager.z, villager.heading);
  const tone = VILLAGER_TONES[villager.tone % VILLAGER_TONES.length];
  const swing = Math.sin(villager.stride) * 0.55 * villager.moveBlend;
  part(renderer, units, parent, 'box', -0.2, 0.45, 0, 0.3, 0.9, 0.36, 0x5a4a3a, { rotX: swing });
  part(renderer, units, parent, 'box', 0.2, 0.45, 0, 0.3, 0.9, 0.36, 0x5a4a3a, { rotX: -swing });
  part(renderer, units, parent, 'cone', 0, 1.45, 0, 1.3, 1.9, 1.15, tone);
  part(renderer, units, parent, 'box', -0.62, 1.8, 0, 0.26, 1.0, 0.3, tone, { rotX: -swing * 0.7, rotZ: 0.15 });
  part(renderer, units, parent, 'box', 0.62, 1.8, 0, 0.26, 1.0, 0.3, tone, { rotX: swing * 0.7, rotZ: -0.15 });
  part(renderer, units, parent, 'sphere', 0, 2.68, 0, 0.72, 0.8, 0.72, 0xf0c8a0);
  part(renderer, units, parent, 'sphere', 0, 2.92, -0.06, 0.78, 0.55, 0.78, villager.tone % 2 ? 0x4a3421 : 0xd8d2c4);
  if (villager.isElder) {
    part(renderer, units, parent, 'cylinder', 0.78, 1.5, 0.3, 0.09, 3.0, 0.09, 0x6b4a2f, { rotX: 0.12 });
    part(renderer, units, parent, 'octa', 0.78, 3.15, 0.48, 0.42, 0.62, 0.42, 0x9fe8ff, { emissive: 0.8, rotY: time * 1.4 });
  }
}

// The little sailboat moored at Brindle Harbor.
export function drawBoat(renderer, units, boat, time) {
  const bobY = Math.sin(time * 1.3 + boat.x * 0.05) * 0.16;
  const roll = Math.sin(time * 1.1) * 0.035 + boat.heel;
  const parent = mat4Compose(boat.x, 0.55 + bobY, boat.z, boat.heading, 0, roll);
  // Hull: tapered boxes fore and aft, gunwale rails, bench seats.
  part(renderer, units, parent, 'box', 0, 0.55, 0, 2.9, 1.15, 7.6, 0x8a5a34);
  part(renderer, units, parent, 'box', 0, 0.62, 4.35, 1.7, 1.0, 2.2, 0x8a5a34, { rotY: 0.0 });
  part(renderer, units, parent, 'cone', 0, 0.62, 5.6, 1.65, 1.0, 2.4, 0x77522f, { rotX: Math.PI / 2 });
  part(renderer, units, parent, 'box', -1.55, 1.18, 0, 0.28, 0.24, 8.1, 0xc7432e);
  part(renderer, units, parent, 'box', 1.55, 1.18, 0, 0.28, 0.24, 8.1, 0xc7432e);
  part(renderer, units, parent, 'box', 0, 1.12, -3.95, 3.25, 0.24, 0.3, 0xc7432e);
  part(renderer, units, parent, 'box', 0, 0.28, 0, 3.0, 0.3, 7.7, 0x4e7d8c);
  part(renderer, units, parent, 'box', 0, 1.02, -2.2, 2.5, 0.18, 0.8, 0xc9a86a);
  part(renderer, units, parent, 'box', 0, 1.02, 1.6, 2.5, 0.18, 0.8, 0xc9a86a);
  part(renderer, units, parent, 'box', 0, 0.95, -3.6, 2.2, 0.7, 0.9, 0xb5502e);
  // Mast, boom and a cream sail with a sunpetal emblem stripe.
  part(renderer, units, parent, 'cylinder', 0, 4.6, 0.7, 0.22, 7.4, 0.22, 0x6b4a2f);
  part(renderer, units, parent, 'cylinder', 0, 2.15, -1.15, 0.14, 4.6, 0.14, 0x6b4a2f, { rotX: Math.PI / 2 - 0.16 });
  const sailParent = mat4Multiply(parent, mat4Compose(0, 0, 0.7, boat.sailSwing));
  part(renderer, units, sailParent, 'box', 0.06, 5.1, -1.95, 0.07, 6.1, 4.3, 0xfaf0da, { emissive: 0.22 });
  part(renderer, units, sailParent, 'box', 0.11, 7.55, -1.95, 0.05, 1.15, 4.3, 0xc7432e);
  part(renderer, units, sailParent, 'box', 0.11, 2.75, -1.95, 0.05, 0.7, 4.3, 0x4e8f9c);
  part(renderer, units, sailParent, 'octa', 0.16, 5.0, -1.95, 0.1, 1.7, 1.7, 0xffb84d, { emissive: 0.35 });
  // Pennant at the masthead.
  part(renderer, units, parent, 'box', 0.55, 8.35, 0.7, 1.15, 0.42, 0.06, 0xc7432e,
    { rotY: Math.sin(time * 2.4) * 0.25 });
  // Stern lantern and a coil of rope.
  part(renderer, units, parent, 'box', 0, 2.0, -4.05, 0.4, 0.55, 0.4, 0xffc46b, { emissive: 0.55 });
  part(renderer, units, parent, 'cylinder', 0.9, 1.35, 2.9, 0.85, 0.28, 0.85, 0xc9a86a);
}

export function drawWindmillBlades(renderer, units, time) {
  const wm = PLACES.windmill;
  const baseY = heightAt(wm.x, wm.z);
  const parent = mat4Compose(wm.x, baseY + 14.3, wm.z + 3.7, 0, 0, time * 0.55);
  part(renderer, units, parent, 'sphere', 0, 0, 0, 1.05, 1.05, 1.05, 0x6b4a2f);
  for (let i = 0; i < 4; i++) {
    const blade = mat4Multiply(parent, mat4Compose(0, 0, 0, 0, 0, (i / 4) * Math.PI * 2));
    part(renderer, units, blade, 'box', 0, 4.4, 0, 0.38, 8.8, 0.2, 0x8a6a45);
    part(renderer, units, blade, 'box', 1.15, 6.2, -0.14, 2.1, 5.4, 0.1, 0xf6ead2);
    part(renderer, units, blade, 'box', 1.15, 8.35, -0.16, 2.1, 0.85, 0.12, 0xc7432e);
  }
}

// Rotating lighthouse beam, strongest at dusk and night.
export function drawLighthouseBeam(renderer, units, time, strength) {
  if (strength <= 0.02) return;
  const lh = PLACES.lighthouse;
  const baseY = heightAt(lh.x, lh.z) + 21.8;
  for (const flip of [0, Math.PI]) {
    const parent = mat4Compose(lh.x, baseY, lh.z, time * 0.42 + flip);
    part(renderer, units, parent, 'cone', 0, -2.5, 46, 15, 92, 15, 0xffe9a8,
      { rotX: -Math.PI / 2 + 0.055, emissive: 1, alpha: 0.13 * strength, additive: true });
  }
}

// A soft pillar of light over the current objective, visible across the isle.
export function drawObjectiveBeacon(renderer, units, target, time) {
  const pulse = 0.75 + Math.sin(time * 2.6) * 0.25;
  const parent = mat4Compose(target.x, target.y, target.z);
  part(renderer, units, parent, 'cylinder', 0, 16, 0, 1.9, 32, 1.9, 0xffd166,
    { emissive: 1, alpha: 0.09 * pulse, additive: true });
  part(renderer, units, parent, 'octa', 0, 4.6 + Math.sin(time * 2.2) * 0.5, 0, 1.5, 2.1, 1.5, 0xffd166,
    { emissive: 0.9, rotY: time * 1.8 });
  part(renderer, units, parent, 'cylinder', 0, 0.25, 0, 5.2 * pulse, 0.3, 5.2 * pulse, 0xffd166,
    { emissive: 0.8, alpha: 0.35, additive: true });
}

export function drawSunpetal(renderer, units, flower, time) {
  const bob = Math.sin(time * 2 + flower.id * 1.7) * 0.18;
  const parent = mat4Compose(flower.x, flower.h, flower.z);
  part(renderer, units, parent, 'cylinder', 0, 0.8, 0, 0.14, 1.6, 0.14, 0x4c8a44);
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 + time * 0.4;
    part(renderer, units, parent, 'sphere', Math.cos(a) * 0.62, 1.75 + bob, Math.sin(a) * 0.62,
      0.72, 0.34, 0.72, 0xffb84d, { emissive: 0.55 });
  }
  part(renderer, units, parent, 'sphere', 0, 1.85 + bob, 0, 0.62, 0.5, 0.62, 0xffe9a8, { emissive: 0.95 });
}

export function drawStarShard(renderer, units, shard, time) {
  const bob = Math.sin(time * 1.8 + shard.id * 2.3) * 0.3;
  const parent = mat4Compose(shard.x, shard.h + 1.7 + bob, shard.z);
  part(renderer, units, parent, 'octa', 0, 0, 0, 0.85, 1.35, 0.85, 0x9fe8ff,
    { emissive: 0.85, rotY: time * 2 + shard.id });
}

export function drawBrazierFlame(renderer, units, brazier, time) {
  if (!brazier.lit) return;
  const flicker = 1 + Math.sin(time * 11 + brazier.x) * 0.16 + Math.sin(time * 23) * 0.08;
  const parent = mat4Compose(brazier.x, brazier.h + 1.55, brazier.z);
  part(renderer, units, parent, 'cone', 0, 0.95 * flicker, 0, 1.5, 2.3 * flicker, 1.5, 0xff8a3c,
    { emissive: 1, alpha: 0.85, additive: true });
  part(renderer, units, parent, 'cone', 0, 0.7 * flicker, 0, 0.85, 1.6 * flicker, 0.85, 0xffd166,
    { emissive: 1, alpha: 0.9, additive: true });
}

export function drawDawnCrystal(renderer, units, crystal, time, claimed) {
  if (claimed) return;
  const y = heightAt(crystal.x, crystal.z);
  const parent = mat4Compose(crystal.x, y, crystal.z);
  part(renderer, units, parent, 'cylinder', 0, 0.6, 0, 2.6, 1.2, 2.6, 0x9a8d7c);
  part(renderer, units, parent, 'octa', 0, 2.6 + Math.sin(time * 1.6) * 0.35, 0, 1.5, 2.6, 1.5, 0xffd166,
    { emissive: 0.95, rotY: time * 1.2 });
  part(renderer, units, parent, 'cylinder', 0, 9, 0, 2.0, 18, 2.0, 0xffd166,
    { emissive: 1, alpha: 0.12, additive: true });
}

// Clouds: flattened white blobs drifting over the island.
export function drawClouds(renderer, units, clouds, tintColor) {
  for (const cloud of clouds) {
    const parent = mat4Compose(cloud.x, cloud.y, cloud.z);
    const opts = { emissive: 0.32, alpha: 0.92 };
    const draw = (x, y, z, sx, sy, sz) => {
      const local = mat4Compose(x, y, z, 0, 0, 0, sx, sy, sz);
      renderer.drawMesh(units.sphere, mat4Multiply(parent, local),
        { tint: tintColor, emissive: opts.emissive, alpha: opts.alpha });
    };
    draw(0, 0, 0, cloud.scale * 2.6, cloud.scale * 0.85, cloud.scale * 1.7);
    draw(cloud.scale * 1.5, cloud.scale * 0.22, cloud.scale * 0.3, cloud.scale * 1.8, cloud.scale * 0.75, cloud.scale * 1.4);
    draw(-cloud.scale * 1.6, cloud.scale * 0.1, -cloud.scale * 0.2, cloud.scale * 1.6, cloud.scale * 0.7, cloud.scale * 1.3);
    draw(cloud.scale * 0.4, cloud.scale * 0.55, -cloud.scale * 0.3, cloud.scale * 1.5, cloud.scale * 0.8, cloud.scale * 1.25);
    draw(-cloud.scale * 0.7, cloud.scale * 0.42, cloud.scale * 0.5, cloud.scale * 1.2, cloud.scale * 0.65, cloud.scale * 1.05);
  }
}

// Gulls wheeling over the harbour and lighthouse: two flapping wings each.
export function drawBirds(renderer, units, time) {
  const flocks = [
    { x: 60, y: 42, z: 215, r: 46, speed: 0.11, n: 7 },
    { x: 205, y: 52, z: -160, r: 58, speed: 0.09, n: 6 },
    { x: -40, y: 58, z: 40, r: 70, speed: 0.07, n: 5 },
  ];
  for (const flock of flocks) {
    for (let i = 0; i < flock.n; i++) {
      const a = time * flock.speed + (i / flock.n) * Math.PI * 2;
      const x = flock.x + Math.cos(a) * flock.r;
      const z = flock.z + Math.sin(a) * flock.r;
      const y = flock.y + Math.sin(time * 0.7 + i * 1.9) * 3;
      const heading = Math.atan2(-Math.sin(a), Math.cos(a));
      const parent = mat4Compose(x, y, z, heading);
      const flap = Math.sin(time * 7 + i * 2.3) * 0.65;
      part(renderer, units, parent, 'box', 0, 0, 0, 0.32, 0.3, 1.15, 0xf6f0e6);
      part(renderer, units, parent, 'box', -0.95, 0.12, -0.1, 1.9, 0.09, 0.62, 0xe8e2d4, { rotZ: flap });
      part(renderer, units, parent, 'box', 0.95, 0.12, -0.1, 1.9, 0.09, 0.62, 0xe8e2d4, { rotZ: -flap });
      part(renderer, units, parent, 'cone', 0, 0, 0.78, 0.2, 0.55, 0.2, 0xeaa63a, { rotX: Math.PI / 2 });
    }
  }
}
