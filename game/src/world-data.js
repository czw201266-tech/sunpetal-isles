// world-data.js — the island itself: terrain height, regions, roads,
// landmarks and where everything stands. Pure data + queries, no rendering.
import { clamp, lerp, smoothstep, makeRng, dist2d } from './math3d.js';

export const WORLD_RADIUS = 360;      // playable disc, sea beyond
export const WATER_LEVEL = 0;

// Named places the map, quests and road signs all agree on.
export const PLACES = {
  village:    { name: 'Brindle Village',        x: 0,    z: 95 },
  shrine:     { name: 'Shrine of First Light',  x: -28,  z: 14 },
  meadow:     { name: 'Sunpetal Meadow',        x: 105,  z: 55 },
  windmill:   { name: 'Windmill Hill',          x: 128,  z: -38 },
  grove:      { name: 'Ember Grove',            x: 55,   z: -118 },
  stoneCircle:{ name: 'The Listening Stones',   x: -72,  z: -42 },
  snowpeak:   { name: 'Palepeak',               x: -155, z: -125 },
  pass:       { name: 'Pilgrim Pass',           x: -116, z: -86 },
  pinewood:   { name: 'Pinewood',               x: -108, z: 38 },
  harbor:     { name: 'Brindle Harbor',         x: 38,   z: 196 },
  lighthouse: { name: 'Lighthouse Isle',        x: 228,  z: -198 },
  pond:       { name: 'Mirror Pond',            x: 85,   z: 6 },
  farm:       { name: 'Tiller Farm',            x: 58,   z: 118 },
};

export const LANDMARKS = [
  { ...PLACES.village, icon: 'village' },
  { ...PLACES.shrine, icon: 'shrine' },
  { ...PLACES.meadow, icon: 'flower' },
  { ...PLACES.windmill, icon: 'windmill' },
  { ...PLACES.grove, icon: 'grove' },
  { ...PLACES.stoneCircle, icon: 'stones' },
  { ...PLACES.snowpeak, icon: 'peak' },
  { ...PLACES.harbor, icon: 'harbor' },
  { ...PLACES.lighthouse, icon: 'lighthouse' },
  { ...PLACES.pond, icon: 'pond' },
];

// --- terrain height ---------------------------------------------------------

function hill(x, z, cx, cz, radius, height) {
  const dx = (x - cx) / radius;
  const dz = (z - cz) / radius;
  return height * Math.exp(-(dx * dx + dz * dz) * 1.55);
}

export function rawHeightAt(x, z) {
  let h = -7.5;
  h += hill(x, z, -10, -10, 305, 14.5);          // main island mass
  h += hill(x, z, -155, -125, 118, 43);          // Palepeak
  h += hill(x, z, -95, -55, 112, 15);            // western highlands
  h += hill(x, z, 128, -38, 82, 15.5);           // Windmill Hill
  h += hill(x, z, 55, -118, 92, 11);             // Ember Grove ridge
  h += hill(x, z, -28, 14, 56, 10.5);            // shrine hill
  h += hill(x, z, 228, -198, 64, 17.5);          // Lighthouse Isle
  h += hill(x, z, 105, 55, 95, 5);               // meadow swell
  h += hill(x, z, -108, 38, 85, 7);              // Pinewood rise
  h -= hill(x, z, 85, 6, 36, 8.5);               // Mirror Pond hollow
  h -= hill(x, z, 150, 130, 90, 9);              // south-east bay bite
  h -= hill(x, z, 198, -126, 80, 12);            // strait to Lighthouse Isle
  h -= hill(x, z, 222, 26, 88, 8.5);             // eastern sea lane
  // Gentle rolling detail so meadows are not billiard tables.
  h += Math.sin(x * 0.045 + z * 0.021) * Math.cos(z * 0.038 - x * 0.013) * 0.85;
  h += Math.sin(x * 0.11) * Math.sin(z * 0.09) * 0.32;
  return h;
}

// Roads are polylines through the landmarks; terrain is eased toward the
// road's own smoothed height so paths sit in the land instead of floating.
export const ROADS = [
  // Harbor -> village -> shrine -> stones -> Pilgrim Pass
  [[38, 196], [26, 162], [12, 128], [0, 95], [-12, 58], [-28, 14], [-48, -14], [-72, -42], [-94, -64], [-116, -86]],
  // Village -> farm -> meadow -> windmill -> Ember Grove
  [[0, 95], [34, 108], [58, 118], [84, 88], [105, 55], [120, 8], [128, -38], [104, -82], [55, -118]],
  // Shrine -> Pinewood
  [[-28, 14], [-62, 26], [-108, 38]],
  // Meadow -> Mirror Pond
  [[105, 55], [96, 30], [85, 12]],
];

function densifyRoad(points, step = 6) {
  const out = [];
  for (let i = 0; i < points.length - 1; i++) {
    const [ax, az] = points[i];
    const [bx, bz] = points[i + 1];
    const len = dist2d(ax, az, bx, bz);
    const n = Math.max(1, Math.round(len / step));
    for (let k = 0; k < n; k++) out.push([lerp(ax, bx, k / n), lerp(az, bz, k / n)]);
  }
  out.push(points[points.length - 1]);
  return out;
}

export const ROAD_PATHS = ROADS.map((pts) => {
  const dense = densifyRoad(pts);
  const heights = dense.map(([x, z]) => rawHeightAt(x, z));
  for (let pass = 0; pass < 3; pass++) {
    for (let i = 1; i < heights.length - 1; i++) {
      heights[i] = (heights[i - 1] + heights[i] * 2 + heights[i + 1]) / 4;
    }
  }
  return dense.map(([x, z], i) => ({ x, z, h: Math.max(heights[i], 1.1) }));
});

function nearestRoadPoint(x, z) {
  let best = null;
  let bestD = Infinity;
  for (const path of ROAD_PATHS) {
    for (const p of path) {
      const d = (p.x - x) * (p.x - x) + (p.z - z) * (p.z - z);
      if (d < bestD) { bestD = d; best = p; }
    }
  }
  return { point: best, distance: Math.sqrt(bestD) };
}

export function heightAt(x, z) {
  let h = rawHeightAt(x, z);
  // Village green and harbour apron are levelled for buildings and docks.
  const villageD = dist2d(x, z, PLACES.village.x, PLACES.village.z);
  h = lerp(5.6, h, smoothstep(26, 52, villageD));
  const harborD = dist2d(x, z, PLACES.harbor.x, PLACES.harbor.z);
  h = lerp(2.4, h, smoothstep(18, 40, harborD));
  const farmD = dist2d(x, z, PLACES.farm.x, PLACES.farm.z);
  h = lerp(6.4, h, smoothstep(20, 42, farmD));
  // Ease the land into the road bed.
  const road = nearestRoadPoint(x, z);
  if (road.distance < 11) {
    h = lerp(road.point.h, h, smoothstep(3.2, 11, road.distance));
  }
  return h;
}

export function slopeAt(x, z) {
  const e = 2.2;
  const dx = heightAt(x + e, z) - heightAt(x - e, z);
  const dz = heightAt(x, z + e) - heightAt(x, z - e);
  return Math.hypot(dx, dz) / (2 * e);
}

export function isOnRoad(x, z) {
  return nearestRoadPoint(x, z).distance < 3.4;
}

// --- scatter: trees, rocks, flowers, placed once with a fixed seed ---------

const rng = makeRng(20261224);

function scatter(count, accept) {
  const out = [];
  let guard = count * 40;
  while (out.length < count && guard-- > 0) {
    const angle = rng() * Math.PI * 2;
    const radius = Math.sqrt(rng()) * 330;
    const x = Math.cos(angle) * radius;
    const z = Math.sin(angle) * radius - 10;
    const item = accept(x, z);
    if (item) out.push(item);
  }
  return out;
}

function clearOfPlaces(x, z, pad) {
  for (const key of Object.keys(PLACES)) {
    const p = PLACES[key];
    if (dist2d(x, z, p.x, p.z) < pad) return false;
  }
  return true;
}

export const PINE_TREES = scatter(460, (x, z) => {
  const h = heightAt(x, z);
  const inPinewood = dist2d(x, z, PLACES.pinewood.x, PLACES.pinewood.z) < 105;
  const inHighlands = x < -40 && z < 20;
  if (!inPinewood && !inHighlands && rng() > 0.12) return null;
  if (h < 1.6 || h > 30 || slopeAt(x, z) > 0.85) return null;
  if (isOnRoad(x, z) || !clearOfPlaces(x, z, 17)) return null;
  return { x, z, h, scale: 0.8 + rng() * 0.9, lean: (rng() - 0.5) * 0.09, tone: rng() };
});

export const LEAF_TREES = scatter(320, (x, z) => {
  const h = heightAt(x, z);
  const inGrove = dist2d(x, z, PLACES.grove.x, PLACES.grove.z) < 95;
  if (h < 1.8 || h > 19 || slopeAt(x, z) > 0.7) return null;
  if (isOnRoad(x, z) || !clearOfPlaces(x, z, 15)) return null;
  return { x, z, h, scale: 0.75 + rng() * 0.85, tone: rng(), ember: inGrove };
});

export const ROCKS = scatter(200, (x, z) => {
  const h = heightAt(x, z);
  if (h < 0.4 || slopeAt(x, z) < 0.18 && rng() > 0.25) return null;
  if (isOnRoad(x, z)) return null;
  return { x, z, h, scale: 0.5 + rng() * 2.1, rot: rng() * Math.PI * 2, tone: rng() };
});

export const FLOWER_PATCHES = scatter(380, (x, z) => {
  const h = heightAt(x, z);
  if (h < 1.7 || h > 16 || slopeAt(x, z) > 0.55) return null;
  if (isOnRoad(x, z)) return null;
  return { x, z, h, tone: rng(), count: 5 + Math.floor(rng() * 7) };
});

export const GRASS_TUFTS = scatter(1200, (x, z) => {
  const h = heightAt(x, z);
  if (h < 1.5 || h > 22 || slopeAt(x, z) > 0.8) return null;
  return { x, z, h, tone: rng(), scale: 0.6 + rng() * 0.9 };
});

// Village houses: [x, z, facing, wallTone, roofTone]
export const HOUSES = [
  [-14, 82, 0.5, 0, 0], [13, 80, -0.4, 1, 1], [-18, 104, 1.2, 2, 2],
  [16, 106, -1.1, 0, 2], [-6, 118, 0.1, 1, 0], [24, 92, -1.5, 2, 1],
  [-26, 92, 1.6, 1, 2], [58, 112, -0.8, 0, 1], [66, 126, 0.9, 2, 0],
  [30, 188, 0.3, 1, 1], [48, 186, -0.6, 0, 2],
];

// Things the player cannot walk through: {x, z, radius}
export const COLLIDERS = [
  ...HOUSES.map(([x, z]) => ({ x, z, radius: 5.2 })),
  { x: PLACES.windmill.x, z: PLACES.windmill.z, radius: 4.6 },
  { x: PLACES.lighthouse.x, z: PLACES.lighthouse.z, radius: 4.8 },
  { x: PLACES.shrine.x - 4, z: PLACES.shrine.z, radius: 1.4 },
  { x: PLACES.shrine.x + 4, z: PLACES.shrine.z, radius: 1.4 },
  ...PINE_TREES.filter((t) => t.scale > 1.15).map((t) => ({ x: t.x, z: t.z, radius: 0.9 })),
  ...ROCKS.filter((r) => r.scale > 1.7).map((r) => ({ x: r.x, z: r.z, radius: r.scale * 0.95 })),
];

export function pushOutOfColliders(pos, radius = 0.85) {
  for (const c of COLLIDERS) {
    const dx = pos.x - c.x;
    const dz = pos.z - c.z;
    const min = c.radius + radius;
    const d2 = dx * dx + dz * dz;
    if (d2 > 0.0001 && d2 < min * min) {
      const d = Math.sqrt(d2);
      pos.x = c.x + (dx / d) * min;
      pos.z = c.z + (dz / d) * min;
    }
  }
}

// Sunpetals for the second quest stage, spread over the eastern meadow.
export const SUNPETALS = [
  [92, 44], [104, 62], [118, 48], [98, 74], [122, 70],
  [88, 58], [112, 34], [128, 58],
].map(([x, z], i) => ({ id: i, x, z, h: heightAt(x, z), taken: false }));

// Optional star shards hidden at scenic spots, for explorers.
export const STAR_SHARDS = [
  [-28, 8], [128, -30], [55, -110], [-72, -36], [-140, -112], [228, -190],
  [85, 0], [58, 118], [38, 214], [-108, 30], [105, 48], [0, 78],
  [-116, -80], [160, -70], [-180, -60], [70, 150], [-40, 150], [190, -150],
  [-20, -60], [20, -140], [-150, 90], [140, 110], [96, -20], [-88, -120],
].map(([x, z], i) => ({ id: i, x, z, h: Math.max(heightAt(x, z), 0.6), taken: false }));

export const BRAZIERS = [
  { id: 'windmill', name: 'Windmill Hill brazier', x: 120, z: -30, lit: false },
  { id: 'grove', name: 'Ember Grove brazier', x: 48, z: -110, lit: false },
  { id: 'pass', name: 'Pilgrim Pass brazier', x: -110, z: -80, lit: false },
].map((b) => ({ ...b, h: heightAt(b.x, b.z) }));

export const ELDER = { name: 'Elder Maren', x: 4, z: 88 };
export const DOCK = { x: 38, z: 224 };
export const BOAT_HOME = { x: 38, z: 238, heading: Math.PI };
export const CRYSTAL = { x: 220, z: -190 };
export const SHRINE_ALTAR = { x: PLACES.shrine.x, z: PLACES.shrine.z - 2 };

export const VILLAGERS = [
  { name: 'Pip', x: -8, z: 96, tone: 0 },
  { name: 'Sella', x: 10, z: 100, tone: 1 },
  { name: 'Tam', x: 2, z: 110, tone: 2 },
  { name: 'Wick', x: 44, z: 196, tone: 3 },
  { name: 'Odile', x: 62, z: 120, tone: 4 },
  { name: 'Bram', x: -16, z: 88, tone: 5 },
];

export const clampToWorld = (pos) => {
  const d = Math.hypot(pos.x, pos.z + 10);
  if (d > WORLD_RADIUS) {
    pos.x *= WORLD_RADIUS / d;
    pos.z = (pos.z + 10) * (WORLD_RADIUS / d) - 10;
  }
  return pos;
};

export { clamp };
