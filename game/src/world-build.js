// world-build.js — turns world-data into merged low-poly meshes: terrain,
// roads, forests, the village and every landmark, each one draw call.
import { GeoBatch } from './gl-engine.js';
import { clamp, lerp, smoothstep, mixColor, hexColor, hashNoise, makeRng } from './math3d.js';
import {
  PLACES, ROAD_PATHS, PINE_TREES, LEAF_TREES, ROCKS, FLOWER_PATCHES,
  GRASS_TUFTS, HOUSES, BRAZIERS, heightAt, slopeAt,
} from './world-data.js';

const PALETTE = {
  sand: hexColor(0xeccf96), grassLow: hexColor(0x4c9440), grassHigh: hexColor(0x37703a),
  meadow: hexColor(0x7fb84f), pineFloor: hexColor(0x2f5c3a), emberFloor: hexColor(0xb06a30),
  rock: hexColor(0x8d8676), rockDark: hexColor(0x655e52), snow: hexColor(0xf7fafd),
  seabed: hexColor(0x7fb08e), road: hexColor(0xc7a468), plaza: hexColor(0xd8c08e),
  dryGrass: hexColor(0xa9b85c), lushGrass: hexColor(0x47954f),
};

function terrainColor(x, z, h, slope, jitter) {
  let col;
  if (h < 0.4) col = mixColor(PALETTE.seabed, PALETTE.sand, smoothstep(-3, 0.4, h));
  else if (h < 1.7) col = PALETTE.sand;
  else {
    const meadowNear = 1 - smoothstep(30, 95, Math.hypot(x - PLACES.meadow.x, z - PLACES.meadow.z));
    const pineNear = 1 - smoothstep(35, 110, Math.hypot(x - PLACES.pinewood.x, z - PLACES.pinewood.z));
    const emberNear = 1 - smoothstep(30, 100, Math.hypot(x - PLACES.grove.x, z - PLACES.grove.z));
    col = mixColor(PALETTE.grassLow, PALETTE.grassHigh, smoothstep(4, 20, h));
    // Broad sun-dry and lush patches so meadows read as living ground.
    const patch = Math.sin(x * 0.021 + 1.7) * Math.cos(z * 0.017 - 0.6)
      + Math.sin((x + z) * 0.008) * 0.7;
    col = mixColor(col, PALETTE.dryGrass, smoothstep(0.45, 1.25, patch) * 0.5);
    col = mixColor(col, PALETTE.lushGrass, smoothstep(0.45, 1.25, -patch) * 0.45);
    col = mixColor(col, PALETTE.meadow, meadowNear * 0.75);
    col = mixColor(col, PALETTE.pineFloor, pineNear * 0.7);
    col = mixColor(col, PALETTE.emberFloor, emberNear * 0.55);
  }
  col = mixColor(col, PALETTE.rock, smoothstep(0.5, 0.95, slope));
  col = mixColor(col, PALETTE.rockDark, smoothstep(24, 36, h) * 0.6);
  col = mixColor(col, PALETTE.snow, smoothstep(33, 40, h) * (1 - smoothstep(0.75, 1.15, slope)));
  const j = 0.9 + jitter * 0.2;
  return [col[0] * j, col[1] * j, col[2] * j];
}

export function buildTerrainMesh(renderer) {
  const size = 760;
  const cells = 168;
  const step = size / cells;
  const batch = new GeoBatch();
  const rng = makeRng(777);
  const heightGrid = [];
  for (let j = 0; j <= cells; j++) {
    heightGrid.push([]);
    for (let i = 0; i <= cells; i++) {
      heightGrid[j].push(heightAt(-size / 2 + i * step, -size / 2 + j * step));
    }
  }
  for (let j = 0; j < cells; j++) {
    for (let i = 0; i < cells; i++) {
      const x0 = -size / 2 + i * step;
      const z0 = -size / 2 + j * step;
      const a = [x0, heightGrid[j][i], z0];
      const b = [x0 + step, heightGrid[j][i + 1], z0];
      const c = [x0 + step, heightGrid[j + 1][i + 1], z0 + step];
      const d = [x0, heightGrid[j + 1][i], z0 + step];
      const midX = x0 + step / 2;
      const midZ = z0 + step / 2;
      const midH = (a[1] + b[1] + c[1] + d[1]) / 4;
      const slope = slopeAt(midX, midZ);
      const colA = terrainColor(midX, midZ, midH, slope, rng());
      const colB = terrainColor(midX, midZ, midH, slope, rng());
      batch.triangle(a, c, b, colA);
      batch.triangle(a, d, c, colB);
    }
  }
  return renderer.uploadMesh(batch);
}

export function buildRoadMesh(renderer) {
  const batch = new GeoBatch();
  for (const path of ROAD_PATHS) {
    for (let i = 0; i < path.length - 1; i++) {
      const p = path[i];
      const q = path[i + 1];
      const dx = q.x - p.x;
      const dz = q.z - p.z;
      const len = Math.hypot(dx, dz) || 1;
      const nx = (-dz / len) * 2.1;
      const nz = (dx / len) * 2.1;
      const y = (x, z) => heightAt(x, z) + 0.09;
      const a = [p.x + nx, y(p.x + nx, p.z + nz), p.z + nz];
      const b = [p.x - nx, y(p.x - nx, p.z - nz), p.z - nz];
      const c = [q.x - nx, y(q.x - nx, q.z - nz), q.z - nz];
      const d = [q.x + nx, y(q.x + nx, q.z + nz), q.z + nz];
      const tone = 0.95 + hashNoise(p.x, p.z) * 0.1;
      const col = PALETTE.road.map((v) => v * tone);
      batch.triangle(a, b, c, col);
      batch.triangle(a, c, d, col);
    }
  }
  // Village plaza disc and harbour apron.
  const disc = (cx, cz, radius, color) => {
    const segments = 26;
    for (let i = 0; i < segments; i++) {
      const a0 = (i / segments) * Math.PI * 2;
      const a1 = ((i + 1) / segments) * Math.PI * 2;
      const p0 = [cx + Math.cos(a0) * radius, heightAt(cx + Math.cos(a0) * radius, cz + Math.sin(a0) * radius) + 0.09, cz + Math.sin(a0) * radius];
      const p1 = [cx + Math.cos(a1) * radius, heightAt(cx + Math.cos(a1) * radius, cz + Math.sin(a1) * radius) + 0.09, cz + Math.sin(a1) * radius];
      batch.triangle([cx, heightAt(cx, cz) + 0.09, cz], p1, p0, color);
    }
  };
  disc(PLACES.village.x, PLACES.village.z, 15, PALETTE.plaza);
  disc(PLACES.harbor.x, PLACES.harbor.z, 11, PALETTE.plaza);
  disc(PLACES.shrine.x, PLACES.shrine.z, 8, PALETTE.plaza);
  return renderer.uploadMesh(batch);
}

const WALL_TONES = [0xf6e7c8, 0xf0d9ac, 0xfaf0da, 0xf3dfc0];
const ROOF_TONES = [0xc0502c, 0x96603a, 0x4e7d8c, 0xa8434e, 0x5f8a52];

function buildHouse(batch, glow, x, z, facing, wallTone, roofTone, scale = 1) {
  const ground = heightAt(x, z);
  const w = 7.5 * scale, h = 4.6 * scale, d = 6.4 * scale;
  const wall = WALL_TONES[wallTone % WALL_TONES.length];
  const roofCol = ROOF_TONES[roofTone % ROOF_TONES.length];
  batch.box(x, ground + h / 2, z, w, h, d, wall, facing);
  // Stone footing and timber framing give walls structure at a glance.
  batch.box(x, ground + 0.45 * scale, z, w + 0.35 * scale, 0.9 * scale, d + 0.35 * scale, 0x9a8d7c, facing);
  const fx = Math.sin(facing), fz = Math.cos(facing);
  const rx = Math.cos(facing), rz = -Math.sin(facing);
  const front = d / 2 + 0.07;
  for (const side of [-w / 2 + 0.3, -1.6, 1.6, w / 2 - 0.3]) {
    batch.box(x + fx * front + rx * side * scale, ground + h / 2, z + fz * front + rz * side * scale,
      0.3 * scale, h, 0.14, 0x6b4a2f, facing);
  }
  batch.box(x + fx * front, ground + h - 0.35 * scale, z + fz * front,
    w, 0.32 * scale, 0.14, 0x6b4a2f, facing);
  batch.roof(x, ground + h + 1.7 * scale, z, w + 1.5 * scale, 3.4 * scale, d + 1.5 * scale, roofCol, facing);
  // Ridge beam and gable finials.
  batch.box(x, ground + h + 3.45 * scale, z, 0.34 * scale, 0.3 * scale, d + 1.7 * scale, 0x6b4a2f, facing);
  batch.box(x + Math.sin(facing) * 2.2 * scale, ground + h + 3.1 * scale, z + Math.cos(facing) * 2.2 * scale,
    0.9 * scale, 2.2 * scale, 0.9 * scale, 0x9a8d7c, facing);
  // Door, step and glowing windows with flower boxes on the front face.
  batch.box(x + fx * front, ground + 1.5 * scale, z + fz * front, 1.3 * scale, 3 * scale, 0.16, 0x5f7d5a, facing);
  batch.box(x + fx * (front + 0.45 * scale), ground + 0.18 * scale, z + fz * (front + 0.45 * scale),
    1.9 * scale, 0.36 * scale, 0.9 * scale, 0x9a8d7c, facing);
  for (const side of [-2.3, 2.3]) {
    const wx = x + fx * front + rx * side * scale;
    const wz = z + fz * front + rz * side * scale;
    batch.box(wx, ground + 2.7 * scale, wz, 1.5 * scale, 1.5 * scale, 0.1, 0x6b4a2f, facing);
    glow.box(wx, ground + 2.7 * scale, wz, 1.2 * scale, 1.2 * scale, 0.16, 0xffd98a, facing);
    batch.box(x + fx * (front + 0.22 * scale) + rx * side * scale, ground + 1.85 * scale,
      z + fz * (front + 0.22 * scale) + rz * side * scale, 1.6 * scale, 0.34 * scale, 0.42 * scale, 0x8a5a34, facing);
    for (const dx of [-0.5, 0, 0.5]) {
      batch.octahedron(x + fx * (front + 0.3 * scale) + rx * (side + dx) * scale,
        ground + 2.2 * scale,
        z + fz * (front + 0.3 * scale) + rz * (side + dx) * scale,
        0.26 * scale, dx === 0 ? 0xff8fb3 : 0xffd166, dx * 2);
    }
  }
}

function buildPine(batch, tree) {
  const s = tree.scale;
  batch.cylinder(tree.x, tree.h + 1.1 * s, tree.z, 0.32 * s, 0.48 * s, 2.2 * s, 0x5f4128, 6);
  const greens = [0x2a6b3e, 0x35784a, 0x25603e, 0x3d8552];
  const base = greens[Math.floor(tree.tone * 4) % 4];
  const tip = greens[(Math.floor(tree.tone * 4) + 1) % 4];
  batch.cone(tree.x, tree.h + (2.2 + 1.9) * s, tree.z, 2.3 * s, 4.8 * s, base, 9, tree.lean * 4);
  batch.cone(tree.x, tree.h + (2.2 + 3.9) * s, tree.z, 1.65 * s, 4.1 * s, base, 9, tree.lean * 4 + 0.4);
  batch.cone(tree.x, tree.h + (2.2 + 5.7) * s, tree.z, 1.0 * s, 3.3 * s, tip, 9, tree.lean * 4 + 0.8);
  // Snow-dusted crown on high pines.
  if (tree.h > 17) batch.cone(tree.x, tree.h + 9.6 * s, tree.z, 0.55 * s, 1.5 * s, 0xf4f7fb, 9, tree.lean * 4);
}

function buildLeafTree(batch, tree) {
  const s = tree.scale;
  batch.cylinder(tree.x, tree.h + 1.5 * s, tree.z, 0.3 * s, 0.55 * s, 3 * s, 0x6e4a2a, 7);
  // Two leaning branches into the canopy.
  batch.cylinder(tree.x + 0.7 * s, tree.h + 3.1 * s, tree.z, 0.16 * s, 0.26 * s, 2.2 * s, 0x6e4a2a, 6, 0, 0, -0.6);
  batch.cylinder(tree.x - 0.7 * s, tree.h + 3.2 * s, tree.z + 0.3 * s, 0.15 * s, 0.24 * s, 2.0 * s, 0x6e4a2a, 6, 0, 0.4, 0.6);
  const emberTones = [0xe06a24, 0xc74e2a, 0xeaa63a, 0xb83a2e];
  const greenTones = [0x559c42, 0x6fae4e, 0x478a44, 0x8cbc52];
  const blossomTones = [0xf08bb4, 0xf6b8cd, 0xe573a4, 0xf9cede];
  // A few blossom trees near the village and meadow punctuate the green.
  const blossom = !tree.ember && tree.tone > 0.86;
  const tones = tree.ember ? emberTones : blossom ? blossomTones : greenTones;
  const main = tones[Math.floor(tree.tone * 4) % 4];
  const alt = tones[Math.floor(tree.tone * 7 + 1) % 4];
  batch.sphere(tree.x, tree.h + 5.1 * s, tree.z, 2.15 * s, main, 0.92, 8);
  batch.sphere(tree.x + 1.35 * s, tree.h + 4.2 * s, tree.z + 0.7 * s, 1.5 * s, alt, 0.9, 8);
  batch.sphere(tree.x - 1.25 * s, tree.h + 4.5 * s, tree.z - 0.75 * s, 1.4 * s, main, 0.9, 8);
  batch.sphere(tree.x + 0.25 * s, tree.h + 6.3 * s, tree.z - 0.35 * s, 1.25 * s, alt, 0.9, 8);
}

function buildLampPost(batch, glow, x, z) {
  const ground = heightAt(x, z);
  batch.cylinder(x, ground + 1.9, z, 0.11, 0.14, 3.8, 0x4a4238, 6);
  batch.cone(x, ground + 4.25, z, 0.55, 0.6, 0x37424a, 6);
  glow.sphere(x, ground + 3.85, z, 0.34, 0xffd98a, 1, 8);
}

export function buildPropsMesh(renderer) {
  const batch = new GeoBatch();
  const glow = new GeoBatch();
  const rng = makeRng(4242);

  for (const tree of PINE_TREES) buildPine(batch, tree);
  for (const tree of LEAF_TREES) buildLeafTree(batch, tree);
  for (const rock of ROCKS) {
    const tone = rock.tone > 0.6 ? 0x97907f : 0x7e7768;
    batch.octahedron(rock.x, rock.h + rock.scale * 0.42, rock.z, rock.scale, tone, rock.rot);
  }
  const flowerTones = [0xff8fb3, 0xffd166, 0xc39bff, 0xff7a59, 0xf6f0ff];
  for (const patch of FLOWER_PATCHES) {
    for (let i = 0; i < patch.count; i++) {
      const x = patch.x + (rng() - 0.5) * 3.4;
      const z = patch.z + (rng() - 0.5) * 3.4;
      const h = heightAt(x, z);
      batch.box(x, h + 0.24, z, 0.08, 0.48, 0.08, 0x4c8a44);
      batch.octahedron(x, h + 0.58, z, 0.21, flowerTones[Math.floor(rng() * flowerTones.length)], rng() * 3);
    }
  }
  for (const tuft of GRASS_TUFTS) {
    const s = tuft.scale;
    const col = tuft.tone > 0.66 ? 0x8cbc52 : tuft.tone > 0.33 ? 0x6fae4e : 0x559c42;
    batch.triangle([tuft.x - 0.55 * s, tuft.h, tuft.z], [tuft.x + 0.55 * s, tuft.h, tuft.z],
      [tuft.x, tuft.h + 1.15 * s, tuft.z], col);
    batch.triangle([tuft.x, tuft.h, tuft.z - 0.55 * s], [tuft.x, tuft.h, tuft.z + 0.55 * s],
      [tuft.x, tuft.h + 1.0 * s, tuft.z], col);
    batch.triangle([tuft.x - 0.4 * s, tuft.h, tuft.z - 0.4 * s], [tuft.x + 0.4 * s, tuft.h, tuft.z + 0.4 * s],
      [tuft.x, tuft.h + 0.85 * s, tuft.z], col);
  }
  // Berry bushes scattered off the roads for mid-ground texture.
  for (let i = 0; i < 160; i++) {
    const x = (rng() - 0.5) * 560;
    const z = (rng() - 0.5) * 560 - 10;
    const h = heightAt(x, z);
    if (h < 1.8 || h > 20) continue;
    const s = 0.7 + rng() * 0.9;
    const col = rng() > 0.92 ? 0xd98a34 : rng() > 0.5 ? 0x4c8a44 : 0x3d7a48;
    batch.sphere(x, h + 0.75 * s, z, 1.15 * s, col, 0.78, 8);
    batch.sphere(x + 0.8 * s, h + 0.55 * s, z + 0.4 * s, 0.8 * s, col, 0.78, 8);
    if (rng() > 0.55) {
      for (let b = 0; b < 4; b++) {
        batch.octahedron(x + (rng() - 0.5) * 1.8 * s, h + (0.8 + rng() * 0.7) * s,
          z + (rng() - 0.5) * 1.8 * s, 0.17, 0xc7432e, rng() * 3);
      }
    }
  }

  for (const [x, z, facing, wall, roof] of HOUSES) buildHouse(batch, glow, x, z, facing, wall, roof);

  // Village well, market stalls and lamp posts.
  const well = { x: 0, z: 95 };
  const wellH = heightAt(well.x, well.z);
  batch.cylinder(well.x, wellH + 0.7, well.z, 1.7, 1.9, 1.4, 0x9a8d7c, 10);
  batch.box(well.x - 1.7, wellH + 2.2, well.z, 0.28, 3.4, 0.28, 0x6b4a2f);
  batch.box(well.x + 1.7, wellH + 2.2, well.z, 0.28, 3.4, 0.28, 0x6b4a2f);
  batch.roof(well.x, wellH + 4.4, well.z, 4.6, 1.6, 3.4, 0xb5502e, Math.PI / 2);
  for (const [x, z, tone] of [[-10, 88, 0xd96c2c], [11, 102, 0x4e8f9c], [-12, 102, 0xc74e6e]]) {
    const h = heightAt(x, z);
    batch.box(x, h + 1.05, z, 4.4, 0.24, 2.4, 0x8a6a45);
    batch.box(x, h + 0.5, z, 4.2, 1, 2.2, 0xa37c50);
    batch.roof(x, h + 3.1, z, 5.2, 1.7, 3.4, tone, 0);
    // Striped awning valance along the stall front.
    for (let sIdx = 0; sIdx < 6; sIdx++) {
      batch.box(x - 2.2 + sIdx * 0.88, h + 2.55, z + 1.78, 0.86, 0.62, 0.08,
        sIdx % 2 ? 0xf6ead2 : tone);
    }
    for (const dx of [-1.9, 1.9]) batch.box(x + dx, h + 1.6, z, 0.22, 3.2, 0.22, 0x6b4a2f);
    batch.sphere(x - 1.2, h + 1.55, z, 0.55, 0xe39a35, 0.85, 8);
    batch.sphere(x + 0.2, h + 1.55, z + 0.4, 0.5, 0xc74e2a, 0.85, 8);
    batch.sphere(x + 1.4, h + 1.55, z - 0.3, 0.52, 0x77b255, 0.85, 8);
  }
  for (const [x, z] of [[-7, 90], [8, 90], [-7, 101], [8, 101], [0, 82], [34, 160], [24, 128], [-20, 40], [88, 74], [118, -16]]) {
    buildLampPost(batch, glow, x, z);
  }

  // Festival bunting strung across the village plaza and harbour lane.
  const flagTones = [0xc7432e, 0xeaa63a, 0x4e8f9c, 0xf2a7c3, 0x77b255, 0xf6ead2];
  const bunting = (x0, z0, x1, z1) => {
    const y0 = heightAt(x0, z0) + 6.4;
    const y1 = heightAt(x1, z1) + 6.4;
    const n = 14;
    for (let i = 0; i <= n; i++) {
      const t = i / n;
      const x = lerp(x0, x1, t);
      const z = lerp(z0, z1, t);
      const y = lerp(y0, y1, t) - Math.sin(t * Math.PI) * 1.5;
      if (i < n) {
        const t2 = (i + 1) / n;
        const nx = lerp(x0, x1, t2);
        const nz = lerp(z0, z1, t2);
        const ny = lerp(y0, y1, t2) - Math.sin(t2 * Math.PI) * 1.5;
        batch.triangle([x, y, z], [nx, ny, nz],
          [(x + nx) / 2, (y + ny) / 2 - 1.05, (z + nz) / 2], flagTones[i % flagTones.length]);
      }
    }
    for (const [px, pz] of [[x0, z0], [x1, z1]]) {
      batch.cylinder(px, heightAt(px, pz) + 3.2, pz, 0.13, 0.17, 6.4, 0x6b4a2f, 6);
      glow.sphere(px, heightAt(px, pz) + 6.7, pz, 0.3, 0xffd98a, 1, 8);
    }
  };
  bunting(-13, 86, 13, 86);
  bunting(-13, 104, 13, 104);
  bunting(-13, 86, -13, 104);
  bunting(13, 86, 13, 104);
  bunting(30, 196, 46, 196);

  // Tiller Farm crop rows and scarecrow.
  for (let row = 0; row < 7; row++) {
    for (let colI = 0; colI < 9; colI++) {
      const x = 46 + colI * 2.6;
      const z = 128 + row * 2.4;
      const h = heightAt(x, z);
      batch.cone(x, h + 0.55, z, 0.75, 1.1, (row + colI) % 3 === 0 ? 0xe3b23c : 0x77b255, 6);
    }
  }
  const scareH = heightAt(56, 136);
  batch.cylinder(56, scareH + 1.6, 136, 0.12, 0.14, 3.2, 0x6b4a2f, 6);
  batch.box(56, scareH + 2.5, 136, 2.6, 0.2, 0.2, 0x6b4a2f);
  batch.sphere(56, scareH + 3.5, 136, 0.55, 0xe8cf9f, 1, 8);
  batch.cone(56, scareH + 4.15, 136, 0.95, 0.7, 0xe3b23c, 8);

  // Windmill tower (blades are dynamic, drawn by actors.js).
  const wm = PLACES.windmill;
  const wmH = heightAt(wm.x, wm.z);
  batch.cylinder(wm.x, wmH + 7.5, wm.z, 2.7, 4.4, 15, 0xf6e7c8, 14);
  batch.cylinder(wm.x, wmH + 0.6, wm.z, 4.7, 5.1, 1.2, 0x9a8d7c, 14);
  batch.cone(wm.x, wmH + 16.9, wm.z, 3.9, 3.8, 0xa8434e, 14);
  batch.box(wm.x, wmH + 1.9, wm.z + 4.15, 1.7, 3.8, 0.3, 0x5f7d5a);
  glow.box(wm.x, wmH + 10.6, wm.z + 3.15, 1.15, 1.5, 0.2, 0xffd98a);
  glow.box(wm.x - 3.3, wmH + 6.4, wm.z, 0.2, 1.3, 1.05, 0xffd98a);
  glow.box(wm.x + 3.3, wmH + 6.4, wm.z, 0.2, 1.3, 1.05, 0xffd98a);

  // Lighthouse: red and white bands, gallery, lamp room, keeper cottage.
  const lh = PLACES.lighthouse;
  const lhH = heightAt(lh.x, lh.z);
  const bandH = 3.9;
  for (let i = 0; i < 5; i++) {
    const rBottom = lerp(3.6, 2.5, i / 5);
    const rTop = lerp(3.6, 2.5, (i + 1) / 5);
    batch.cylinder(lh.x, lhH + bandH * (i + 0.5), lh.z, rTop, rBottom, bandH,
      i % 2 === 0 ? 0xf6f0e6 : 0xc7432e, 14);
  }
  batch.cylinder(lh.x, lhH + bandH * 5 + 0.5, lh.z, 3.3, 3.3, 1, 0x37424a, 14);
  glow.cylinder(lh.x, lhH + bandH * 5 + 2.3, lh.z, 1.9, 1.9, 2.6, 0xffe9a8, 10);
  batch.cone(lh.x, lhH + bandH * 5 + 4.9, lh.z, 2.7, 2.8, 0x37424a, 12);
  batch.box(lh.x, lhH + 1.7, lh.z + 3.55, 1.5, 3.4, 0.3, 0x4a3421);
  buildHouse(batch, glow, lh.x - 11, lh.z + 7, 0.7, 2, 0, 0.85);

  // Shrine of First Light: platform, twin pillars, lintel, altar.
  const sh = PLACES.shrine;
  const shH = heightAt(sh.x, sh.z);
  batch.cylinder(sh.x, shH + 0.45, sh.z, 8.2, 9.0, 0.9, 0xb8ab90, 16);
  batch.cylinder(sh.x, shH + 0.95, sh.z, 6.4, 7.0, 0.35, 0xcabfa2, 16);
  for (const dx of [-4.6, 4.6]) {
    batch.cylinder(sh.x + dx, shH + 5.4, sh.z, 0.95, 1.15, 10, 0xa33d2a, 12);
    batch.cylinder(sh.x + dx, shH + 0.7, sh.z, 1.5, 1.7, 1.4, 0x9a8d7c, 10);
  }
  batch.box(sh.x, shH + 10.9, sh.z, 14.5, 1.25, 1.9, 0xa33d2a);
  batch.box(sh.x, shH + 8.8, sh.z, 11, 0.9, 1.35, 0xb5502e);
  // Hanging banners and paper lanterns under the lintel.
  for (const dx of [-3.4, 0, 3.4]) {
    batch.box(sh.x + dx, shH + 7.3, sh.z + 0.75, 1.15, 2.6, 0.1, dx === 0 ? 0xeaa63a : 0xc7432e);
    glow.sphere(sh.x + dx * 1.55, shH + 8.1, sh.z + 0.9, 0.52, 0xffd98a, 0.9, 9);
  }
  batch.box(sh.x, shH + 1.5, sh.z - 2, 3.2, 1.4, 2.2, 0x9a8d7c);
  glow.octahedron(sh.x, shH + 3.1, sh.z - 2, 0.65, 0x9fe8ff);

  // The Listening Stones.
  const sc = PLACES.stoneCircle;
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    const x = sc.x + Math.cos(a) * 10;
    const z = sc.z + Math.sin(a) * 10;
    const h = heightAt(x, z);
    batch.box(x, h + 3.4, z, 2.5, 7.4 + (i % 3) * 1.3, 1.6, i % 2 ? 0x8a8578 : 0x97907f, -a, 0, (i % 3 - 1) * 0.06);
    glow.octahedron(x * 0.92 + sc.x * 0.08, h + 4.6, z * 0.92 + sc.z * 0.08, 0.3, 0x9fe8ff, a);
  }
  batch.cylinder(sc.x, heightAt(sc.x, sc.z) + 0.5, sc.z, 3.4, 3.8, 1, 0xb8ab90, 12);

  // Harbour dock, crates, barrels and mooring posts.
  for (let i = 0; i < 9; i++) {
    const z = 206 + i * 3.4;
    batch.box(38, 1.15, z, 5.6, 0.35, 3.1, i % 2 ? 0x8a6a45 : 0x9a774e);
    for (const dx of [-2.5, 2.5]) batch.cylinder(38 + dx, 0.2, z, 0.32, 0.36, 2.6, 0x6b4a2f, 7);
  }
  for (const [x, z, s] of [[31, 202, 1.7], [33, 204, 1.3], [45, 203, 1.5], [44, 200, 1.1]]) {
    batch.box(x, heightAt(x, z) + s / 2, z, s, s, s, 0xa37c50, x * 0.7);
  }
  for (const [x, z] of [[29, 206], [47, 207], [35, 230]]) {
    batch.cylinder(x, 1.9, z, 0.85, 0.95, 1.9, 0x77522f, 9);
  }
  buildLampPost(batch, glow, 35, 222);
  buildLampPost(batch, glow, 41, 222);

  // Braziers (flames are dynamic).
  for (const b of BRAZIERS) {
    batch.cylinder(b.x, b.h + 0.9, b.z, 1.35, 0.8, 1.1, 0x5a5348, 9);
    batch.cylinder(b.x, b.h + 0.25, b.z, 0.55, 0.8, 0.6, 0x6d675c, 8);
    glow.octahedron(b.x, b.h + 1.75, b.z, 0.42, 0xffb84d);
  }

  // Road signposts at the junctions.
  for (const [x, z, rot] of [[4, 86, 0.6], [-16, 44, -0.8], [96, 66, 1.9], [118, -22, 2.6], [30, 176, 0.2]]) {
    const h = heightAt(x, z);
    batch.cylinder(x, h + 1.7, z, 0.13, 0.16, 3.4, 0x6b4a2f, 6);
    batch.box(x, h + 3.1, z, 3.0, 0.62, 0.18, 0xa37c50, rot);
    batch.box(x, h + 2.35, z, 2.5, 0.55, 0.18, 0x8a6a45, rot + 1.4);
  }

  // Fences along the farm and village edge.
  const fenceRun = (x0, z0, x1, z1) => {
    const len = Math.hypot(x1 - x0, z1 - z0);
    const posts = Math.floor(len / 3);
    for (let i = 0; i <= posts; i++) {
      const x = lerp(x0, x1, i / posts);
      const z = lerp(z0, z1, i / posts);
      batch.box(x, heightAt(x, z) + 0.75, z, 0.24, 1.5, 0.24, 0x8a6a45);
    }
    const mx = (x0 + x1) / 2, mz = (z0 + z1) / 2;
    const rot = Math.atan2(x1 - x0, z1 - z0);
    batch.box(mx, heightAt(mx, mz) + 1.15, mz, 0.16, 0.2, len, 0xa37c50, rot);
    batch.box(mx, heightAt(mx, mz) + 0.6, mz, 0.16, 0.18, len, 0xa37c50, rot);
  };
  fenceRun(42, 124, 72, 124);
  fenceRun(42, 146, 72, 146);
  fenceRun(-30, 78, -30, 112);
  fenceRun(28, 80, 28, 112);

  // Rocky islets on the horizon so every coast looks out on somewhere.
  const islet = (x, z, s, pines) => {
    batch.cone(x, 1.2 * s, z, 13 * s, 7 * s, 0x7e7768, 9, x * 0.13);
    batch.cone(x + 5 * s, 0.8 * s, z + 3 * s, 8 * s, 5 * s, 0x8d8676, 8, z * 0.17);
    batch.cylinder(x, 4.4 * s, z, 6.5 * s, 8.5 * s, 1.6 * s, 0x57a047, 10);
    for (let i = 0; i < pines; i++) {
      const px = x + (rng() - 0.5) * 9 * s;
      const pz = z + (rng() - 0.5) * 9 * s;
      buildPine(batch, { x: px, z: pz, h: 4.9 * s, scale: (0.9 + rng() * 0.7) * s, lean: 0, tone: rng() });
    }
  };
  islet(-300, 150, 1.5, 6);
  islet(320, 90, 1.25, 5);
  islet(300, -320, 1.7, 7);
  islet(-330, -230, 1.4, 6);
  islet(60, 350, 1.15, 4);
  islet(-210, 300, 0.95, 4);

  return {
    props: renderer.uploadMesh(batch),
    glowWindows: renderer.uploadMesh(glow),
  };
}

export function buildSkyMesh(renderer) {
  const batch = new GeoBatch();
  batch.sphere(0, 0, 0, 900, 0xffffff, 1, 18);
  return renderer.uploadMesh(batch);
}

export function buildWaterMesh(renderer) {
  const batch = new GeoBatch();
  const size = 1500;
  batch.quad([-size, 0, -size], [size, 0, -size], [size, 0, size], [-size, 0, size], 0xffffff);
  return renderer.uploadMesh(batch);
}

export { clamp };
