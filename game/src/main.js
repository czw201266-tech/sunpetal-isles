// main.js — Sunpetal Isles boot and game loop: wires input, player, quests,
// sky, audio and HUD together and renders the island every frame.
import { createRenderer } from './gl-engine.js';
import { mat4Perspective, mat4LookAt, mat4Multiply, mat4Compose, clamp, hexColor } from './math3d.js';
import {
  PLACES, ELDER, BRAZIERS, CRYSTAL, SHRINE_ALTAR, SUNPETALS, STAR_SHARDS,
  VILLAGERS, heightAt,
} from './world-data.js';
import { buildTerrainMesh, buildRoadMesh, buildPropsMesh, buildSkyMesh, buildWaterMesh } from './world-build.js';
import {
  buildUnitMeshes, drawHero, drawVillager, drawBoat, drawWindmillBlades,
  drawLighthouseBeam, drawObjectiveBeacon, drawSunpetal, drawStarShard,
  drawBrazierFlame, drawDawnCrystal, drawClouds, drawBirds,
} from './actors.js';
import { createInput } from './input.js';
import { createCamera, updateCamera, snapCamera } from './camera.js';
import { createPlayer, createBoat, updatePlayerOnFoot, updateBoat, nearestInteractable } from './player.js';
import { createQuestState, currentStage, objectiveTarget } from './quests.js';
import { createSky, createParticles } from './sky.js';
import { createAudio } from './audio.js';
import { createHud } from './hud.js';

const canvas = document.getElementById('game-canvas');
const renderer = createRenderer(canvas);
const input = createInput(canvas);
const hud = createHud();
const audio = createAudio();
const camera = createCamera();
const player = createPlayer();
const boat = createBoat();
const quest = createQuestState();
const sky = createSky(9.2);
const particles = createParticles();

const terrainMesh = buildTerrainMesh(renderer);
const roadMesh = buildRoadMesh(renderer);
const { props: propsMesh, glowWindows: glowMesh } = buildPropsMesh(renderer);
const skyMesh = buildSkyMesh(renderer);
const waterMesh = buildWaterMesh(renderer);
const units = buildUnitMeshes(renderer);

let started = false;
let shardsCollected = 0;
let finaleTimer = 0;
let elapsed = 0;

const villagers = VILLAGERS.map((v, i) => ({
  ...v,
  y: heightAt(v.x, v.z),
  heading: i * 1.1,
  stride: i * 2.4,
  moveBlend: 0,
  homeX: v.x,
  homeZ: v.z,
  targetX: v.x,
  targetZ: v.z,
  wait: i * 1.7,
  isElder: false,
}));
const elder = {
  name: ELDER.name, x: ELDER.x, z: ELDER.z, y: heightAt(ELDER.x, ELDER.z),
  heading: Math.PI, stride: 0, moveBlend: 0, tone: 4, isElder: true,
};

function resize() {
  const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
  canvas.width = Math.floor(window.innerWidth * dpr);
  canvas.height = Math.floor(window.innerHeight * dpr);
  renderer.gl.viewport(0, 0, canvas.width, canvas.height);
}
window.addEventListener('resize', resize);
resize();

document.getElementById('start-button').addEventListener('click', () => {
  started = true;
  hud.hideStart();
  audio.unlock();
  hud.toast('Follow the golden beacon to Elder Maren');
});

// --- quest interactions ------------------------------------------------------

function advanceQuest(bannerTitle, bannerText) {
  quest.stageIndex++;
  audio.questComplete();
  hud.showBanner(bannerTitle, bannerText);
  const stage = currentStage(quest);
  hud.toast(stage.objective, 4.6);
}

function interactWithElder() {
  audio.talk();
  if (quest.stageIndex === 0) {
    hud.dialogue('Elder Maren',
      'Wren, thank the dawn you came. The beacon atop Lighthouse Isle has gone dark, '
      + 'and a dimming creeps over the isles. Gather five sunpetals from the eastern meadow — '
      + 'their light will kindle the three wayward braziers.');
    advanceQuest('The Dimming', 'Gather five sunpetals in Sunpetal Meadow');
  } else if (quest.stageIndex < 5) {
    hud.dialogue('Elder Maren', 'The golden beacon will guide you, child. The isles believe in you.');
  } else {
    hud.dialogue('Elder Maren', 'Look at that sunrise. You did that, Wren. The isles are yours to wander.');
  }
}

function handleInteract(action) {
  if (!action) return;
  if (action.id === 'elder') interactWithElder();
  else if (action.id === 'brazier') {
    action.brazier.lit = true;
    quest.braziersLit++;
    audio.brazierLit();
    particles.burst(action.brazier.x, action.brazier.h + 2.4, action.brazier.z, 42, hexColor(0xffb84d), 5.5, 1.3, 2.4, -1.5);
    if (quest.stageIndex === 2 && quest.braziersLit >= 3) {
      advanceQuest('Wayward Flames', 'Sail from Brindle Harbor to Lighthouse Isle');
    } else {
      hud.toast(`${action.brazier.name} lit — ${quest.braziersLit} of 3`);
    }
  } else if (action.id === 'board') {
    player.sailing = true;
    audio.splash();
    hud.toast('W to sail · A/D to steer · E to step ashore near land');
  } else if (action.id === 'disembark') {
    player.sailing = false;
    boat.speed = 0;
    // Step onto the nearest dry ground beside the boat.
    let best = null;
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2;
      const x = boat.x + Math.cos(a) * 7;
      const z = boat.z + Math.sin(a) * 7;
      const h = heightAt(x, z);
      if (h > 0.4 && (!best || h > best.h)) best = { x, z, h };
    }
    if (best) {
      player.x = best.x;
      player.z = best.z;
      player.y = best.h;
    }
    audio.splash();
  } else if (action.id === 'crystal') {
    quest.hasCrystal = true;
    audio.questComplete();
    particles.burst(CRYSTAL.x, heightAt(CRYSTAL.x, CRYSTAL.z) + 3, CRYSTAL.z, 70, hexColor(0xffd166), 7, 1.6, 2.6, -2);
    if (quest.stageIndex === 3) {
      advanceQuest('The Dawn Crystal', 'Carry it home to the Shrine of First Light');
    }
  } else if (action.id === 'altar') {
    quest.hasCrystal = false;
    quest.finished = true;
    quest.finishedAt = performance.now();
    finaleTimer = 14;
    audio.finale();
    advanceQuest('Dawn Restored', 'The beacon burns again over Sunpetal Isles');
    const minutes = Math.floor((quest.finishedAt - quest.startedAt) / 60000);
    const seconds = Math.floor(((quest.finishedAt - quest.startedAt) % 60000) / 1000);
    hud.dialogue('Elder Maren',
      `Dawn, returned by your own two feet and one brave little boat. `
      + `Journey time ${minutes}m ${seconds}s · ${shardsCollected} star shards found. `
      + 'The isles are yours, Wren.', 9);
  }
}

function collectNearby() {
  if (player.sailing) return;
  for (const petal of SUNPETALS) {
    if (petal.taken) continue;
    if (Math.hypot(player.x - petal.x, player.z - petal.z) < 2.6) {
      petal.taken = true;
      if (quest.stageIndex === 1) {
        quest.petals++;
        audio.collect(quest.petals);
        particles.burst(petal.x, petal.h + 2, petal.z, 26, hexColor(0xffd166), 4, 1.1, 2.2, -1);
        if (quest.petals >= 5) {
          advanceQuest('Sunpetals', 'Light the three wayward braziers');
        } else {
          hud.toast(`Sunpetal gathered — ${quest.petals} of 5`);
        }
      } else {
        audio.collect(2);
        hud.toast('A sunpetal, warm as morning');
      }
    }
  }
  for (const shard of STAR_SHARDS) {
    if (shard.taken) continue;
    if (Math.hypot(player.x - shard.x, player.z - shard.z) < 2.8) {
      shard.taken = true;
      shardsCollected++;
      audio.shard();
      particles.burst(shard.x, shard.h + 2.2, shard.z, 30, hexColor(0x9fe8ff), 4.6, 1.2, 2.2, -1);
      hud.toast(`Star shard found — ${shardsCollected} of 24`);
    }
  }
}

function updateVillagers(dt) {
  for (const villager of villagers) {
    villager.wait -= dt;
    const dx = villager.targetX - villager.x;
    const dz = villager.targetZ - villager.z;
    const distance = Math.hypot(dx, dz);
    if (distance < 1.2) {
      villager.moveBlend = Math.max(0, villager.moveBlend - dt * 3);
      if (villager.wait <= 0) {
        villager.wait = 2.5 + Math.random() * 4;
        villager.targetX = villager.homeX + (Math.random() - 0.5) * 26;
        villager.targetZ = villager.homeZ + (Math.random() - 0.5) * 26;
      }
    } else {
      const speed = 2.1;
      villager.heading = Math.atan2(dx, dz);
      villager.x += (dx / distance) * speed * dt;
      villager.z += (dz / distance) * speed * dt;
      villager.stride += speed * dt * 1.5;
      villager.moveBlend = Math.min(1, villager.moveBlend + dt * 3);
    }
    villager.y = heightAt(villager.x, villager.z);
  }
  elder.heading = Math.atan2(player.x - elder.x, player.z - elder.z);
}

// --- photo spots: ?shot=cover|boat|map|dusk frames the game for screenshots --

function applyShotPreset(name) {
  started = true;
  hud.hideStart();
  if (name === 'cover') {
    // Festival plaza cover: hero entering Brindle Village under the bunting,
    // market stalls and timber houses mid-ground, shrine gate on the horizon.
    quest.stageIndex = 1;
    quest.petals = 2;
    player.x = 6; player.z = 108; player.y = heightAt(6, 108);
    player.heading = Math.atan2(-0.18, -0.98);
    camera.yaw = 0.06; camera.pitch = 0.18; camera.distance = 11; camera.targetDistance = 11;
    sky.hour = 10.4;
  } else if (name === 'boat') {
    quest.stageIndex = 3;
    player.sailing = true;
    boat.x = 214; boat.z = -150;
    boat.heading = Math.atan2(PLACES.lighthouse.x - boat.x, PLACES.lighthouse.z - boat.z);
    boat.speed = 7;
    player.x = boat.x; player.z = boat.z; player.y = 1.55; player.heading = boat.heading;
    camera.yaw = boat.heading + Math.PI + 0.5;
    camera.pitch = 0.22; camera.distance = 15; camera.targetDistance = 15;
    sky.hour = 15.9;
  } else if (name === 'map') {
    quest.stageIndex = 2;
    quest.braziersLit = 1;
    BRAZIERS[0].lit = true;
    player.x = PLACES.village.x; player.z = PLACES.village.z + 14;
    player.y = heightAt(player.x, player.z);
    player.heading = Math.PI;
    camera.yaw = 0.15; camera.pitch = 0.36; camera.distance = 20; camera.targetDistance = 20;
    sky.hour = 10.6;
    hud.toggleMap(true);
  } else if (name === 'dusk') {
    quest.stageIndex = 4;
    quest.hasCrystal = true;
    quest.braziersLit = 3;
    for (const brazier of BRAZIERS) brazier.lit = true;
    player.x = PLACES.shrine.x + 10; player.z = PLACES.shrine.z + 17;
    player.y = heightAt(player.x, player.z);
    player.heading = Math.atan2(-0.5, -0.86);
    camera.yaw = 0.52; camera.pitch = 0.22; camera.distance = 13; camera.targetDistance = 13;
    sky.hour = 17.7;
  }
  if (name === 'hero') {
    player.x = 0; player.z = 100; player.y = heightAt(0, 100);
    player.heading = 0.4;
    camera.yaw = 0.4; camera.pitch = 0.16; camera.distance = 10; camera.targetDistance = 10;
    sky.hour = 10;
  }
  snapCamera(camera, player);
}

const urlParams = new URLSearchParams(window.location.search);
const shotName = urlParams.get('shot');
// Photo-mode helper: ?hide=hero,boat,beacon,particles,clouds,villagers
const hiddenLayers = new Set((urlParams.get('hide') || '').split(',').filter(Boolean));
if (shotName) applyShotPreset(shotName);
else snapCamera(camera, player);
// Photo framing overrides for composing screenshots: &x=&z=&yaw=&pitch=&dist=&hour=
if (shotName) {
  const num = (key) => {
    const v = parseFloat(urlParams.get(key));
    return Number.isFinite(v) ? v : null;
  };
  if (num('x') !== null && num('z') !== null && !player.sailing) {
    player.x = num('x'); player.z = num('z'); player.y = heightAt(player.x, player.z);
  }
  if (num('yaw') !== null) camera.yaw = num('yaw');
  if (num('pitch') !== null) camera.pitch = num('pitch');
  if (num('dist') !== null) { camera.distance = num('dist'); camera.targetDistance = num('dist'); }
  if (num('hour') !== null) sky.hour = num('hour');
  snapCamera(camera, player);
  // Exposed for composing screenshots from the dev console.
  window.__photo = { player, camera, sky, snap: () => snapCamera(camera, player), heightAt };
}

// --- main loop ----------------------------------------------------------------

let lastTime = performance.now();
let fireworkTimer = 0;

function frame(now) {
  requestAnimationFrame(frame);
  const dt = clamp((now - lastTime) / 1000, 0.001, 0.05);
  lastTime = now;
  elapsed += dt;

  if (input.interacted) audio.unlock();
  if (input.justPressed('m')) hud.toggleMap();
  if (input.justPressed('h')) hud.toggleHelp();
  if (input.justPressed('p')) document.getElementById('hud').classList.toggle('photo-mode');
  if (input.justPressed('n')) hud.toast(audio.toggleMute() ? 'Sound off' : 'Sound on');
  if (input.justPressed('r') && started) {
    player.sailing = false;
    player.x = 0; player.z = 112; player.y = heightAt(0, 112);
    player.vx = 0; player.vz = 0;
    hud.toast('Back in Brindle Village');
  }

  const colors = sky.update(started ? dt : dt * 0.25);
  player.lantern = clamp(1 - sky.daylight * 1.5, 0, 1);

  if (!started) {
    // Slow establishing orbit behind the title card.
    camera.yaw += dt * 0.045;
    camera.pitch = 0.36;
    camera.distance = 30;
    updateCamera(camera, player, { x: 0, z: 0 }, { dragX: 0, dragY: 0, wheel: 0 }, dt, false);
  } else if (!hud.mapOpen) {
    if (player.sailing) {
      updateBoat(boat, player, input, dt, {
        onWake: (x, z) => particles.splash(x, 0.25, z, 5),
        onGrounding: () => { audio.splash(); hud.toast('Shallow water — steer for the deep blue'); },
      });
    } else {
      updatePlayerOnFoot(player, input, camera.yaw, dt, {
        onJump: () => audio.jump(),
        onLand: (inWater) => { if (inWater) { audio.splash(); particles.splash(player.x, 0.2, player.z); } },
        onStep: (running, inWater) => {
          if (inWater) { audio.splash(); particles.splash(player.x, 0.15, player.z, 6); }
          else audio.footstep(running);
        },
      });
    }
    updateCamera(camera, player, player, input, dt, player.sailing);
    collectNearby();
  }

  updateVillagers(dt);
  const action = started && !hud.mapOpen
    ? nearestInteractable(player, quest, boat, elder, BRAZIERS, CRYSTAL, SHRINE_ALTAR)
    : null;
  hud.setInteract(action ? action.label : null);
  if (action && input.justPressed('e')) handleInteract(action);

  if (finaleTimer > 0) {
    finaleTimer -= dt;
    fireworkTimer -= dt;
    if (fireworkTimer <= 0) {
      fireworkTimer = 0.55;
      const tones = [0xffd166, 0xff8fb3, 0x9fe8ff, 0xc6e265, 0xffb84d];
      particles.firework(
        PLACES.shrine.x + (Math.random() - 0.5) * 60,
        heightAt(PLACES.shrine.x, PLACES.shrine.z) + 34 + Math.random() * 18,
        PLACES.shrine.z + (Math.random() - 0.5) * 60,
        hexColor(tones[Math.floor(Math.random() * tones.length)]),
      );
    }
  }
  particles.ambientAround(player.x, player.y, player.z, dt, sky.daylight, sky.rainAmount);
  particles.update(dt);
  audio.update(dt, sky.daylight);

  // --- render ---------------------------------------------------------------
  const gl = renderer.gl;
  const aspect = canvas.width / Math.max(canvas.height, 1);
  const projection = mat4Perspective(camera.fov, aspect, 0.3, 1600);
  const view = mat4LookAt(camera.pos, camera.look, [0, 1, 0]);
  renderer.frame.viewProj = mat4Multiply(projection, view);
  renderer.frame.camPos = camera.pos;
  renderer.frame.sunDir = sky.sunDir;
  renderer.frame.sunColor = colors.sun;
  renderer.frame.ambient = colors.ambient;
  renderer.frame.fogColor = colors.fog;
  const fogFar = 500 - sky.rainAmount * 180 - (1 - sky.daylight) * 110;
  renderer.frame.fogRange = [115, fogFar];
  renderer.frame.time = elapsed;

  gl.clearColor(colors.horizon[0], colors.horizon[1], colors.horizon[2], 1);
  gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);

  const identity = mat4Compose(0, 0, 0);
  renderer.drawSky(skyMesh, colors.top, colors.horizon, colors.sun);
  if (sky.daylight < 0.45) {
    const positions = [];
    const starColors = [];
    const sizes = [];
    const brightness = clamp((0.45 - sky.daylight) * 2.4, 0, 1);
    for (const star of sky.stars) {
      positions.push(camera.pos[0] + star[0], star[1], camera.pos[2] + star[2]);
      starColors.push(brightness, brightness, brightness * 1.05);
      sizes.push(1.6);
    }
    renderer.drawPoints(positions, starColors, sizes, 0.9);
  }
  renderer.drawMesh(terrainMesh, identity);
  renderer.drawMesh(roadMesh, identity);
  renderer.drawMesh(propsMesh, identity);
  const windowGlow = clamp(1.15 - sky.daylight * 1.7, 0.06, 1);
  renderer.drawMesh(glowMesh, identity, { emissive: windowGlow });
  if (!hiddenLayers.has('clouds')) drawClouds(renderer, units, sky.clouds, colors.cloud);
  if (!hiddenLayers.has('birds')) drawBirds(renderer, units, elapsed);
  renderer.drawWater(waterMesh,
    [0.03 * sky.daylight + 0.015, 0.26 * sky.daylight + 0.04, 0.46 * sky.daylight + 0.08],
    [0.16 * sky.daylight + 0.03, 0.58 * sky.daylight + 0.07, 0.66 * sky.daylight + 0.09]);

  drawWindmillBlades(renderer, units, elapsed);
  drawLighthouseBeam(renderer, units, elapsed, clamp(1.2 - sky.daylight * 1.6, 0, 1));
  for (const brazier of BRAZIERS) drawBrazierFlame(renderer, units, brazier, elapsed);
  for (const petal of SUNPETALS) if (!petal.taken) drawSunpetal(renderer, units, petal, elapsed);
  for (const shard of STAR_SHARDS) if (!shard.taken) drawStarShard(renderer, units, shard, elapsed);
  drawDawnCrystal(renderer, units, CRYSTAL, elapsed, quest.hasCrystal || quest.finished);
  if (!hiddenLayers.has('boat')) drawBoat(renderer, units, boat, elapsed);
  if (!hiddenLayers.has('villagers')) {
    for (const villager of villagers) drawVillager(renderer, units, villager, elapsed);
    drawVillager(renderer, units, elder, elapsed);
  }
  if (!hiddenLayers.has('hero')) drawHero(renderer, units, player, elapsed);

  const target = objectiveTarget(quest, player);
  if (started && quest.stageIndex < 5 && !hiddenLayers.has('beacon')) {
    drawObjectiveBeacon(renderer, units, target, elapsed);
  }
  if (!hiddenLayers.has('particles')) particles.draw(renderer);

  hud.update(dt, {
    quest, player, target,
    shards: shardsCollected,
    clock: sky.clockLabel(),
    cameraYaw: camera.yaw,
    time: elapsed,
    raining: sky.rainAmount > 0.4,
  });
  input.endFrame();
}

requestAnimationFrame(frame);
