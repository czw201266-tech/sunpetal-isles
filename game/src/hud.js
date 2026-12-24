// hud.js — quest tracker, compass, minimap and the big parchment map.
// The minimap is painted from the same height function as the 3D terrain,
// so the map always matches the world it describes.
import { clamp, lerp } from './math3d.js';
import { PLACES, LANDMARKS, ROAD_PATHS, heightAt, BRAZIERS } from './world-data.js';
import { currentStage, questProgressText } from './quests.js';

const MAP_EXTENT = 372; // world units from centre to map edge

function paintTerrainBase(size) {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  const image = ctx.createImageData(size, size);
  for (let py = 0; py < size; py++) {
    for (let px = 0; px < size; px++) {
      const x = (px / size - 0.5) * MAP_EXTENT * 2;
      const z = (py / size - 0.5) * MAP_EXTENT * 2 - 10;
      const h = heightAt(x, z);
      let r, g, b;
      if (h < -2.5) { r = 38; g = 96; b = 140; }
      else if (h < 0) { r = 74; g = 150; b = 178; }
      else if (h < 1.7) { r = 232; g = 210; b = 154; }
      else if (h < 9) { r = 119; g = 178; b = 85; }
      else if (h < 18) { r = 92; g = 152; b = 78; }
      else if (h < 27) { r = 138; g = 133; b = 120; }
      else if (h < 35) { r = 168; g = 162; b = 150; }
      else { r = 244; g = 247; b = 251; }
      const ember = Math.max(0, 1 - Math.hypot(x - PLACES.grove.x, z - PLACES.grove.z) / 85);
      if (h >= 1.7 && h < 18) {
        r = lerp(r, 205, ember * 0.55);
        g = lerp(g, 120, ember * 0.55);
        b = lerp(b, 58, ember * 0.55);
      }
      const idx = (py * size + px) * 4;
      image.data[idx] = r;
      image.data[idx + 1] = g;
      image.data[idx + 2] = b;
      image.data[idx + 3] = 255;
    }
  }
  ctx.putImageData(image, 0, 0);
  // Roads in packed-earth tan, exactly where they run in the world.
  const toPx = (x, z) => [
    ((x / (MAP_EXTENT * 2)) + 0.5) * size,
    (((z + 10) / (MAP_EXTENT * 2)) + 0.5) * size,
  ];
  ctx.strokeStyle = 'rgba(222,196,144,0.95)';
  ctx.lineWidth = Math.max(2, size / 130);
  ctx.lineCap = 'round';
  for (const path of ROAD_PATHS) {
    ctx.beginPath();
    path.forEach((p, i) => {
      const [px, py] = toPx(p.x, p.z);
      if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
    });
    ctx.stroke();
  }
  return canvas;
}

const ICON_GLYPHS = {
  village: '⌂', shrine: '✦', flower: '✿', windmill: '✣', grove: '♣',
  stones: '◈', peak: '▲', harbor: '⚓', lighthouse: '♜', pond: '◉',
};

export function createHud() {
  const el = (id) => document.getElementById(id);
  const questTitle = el('quest-title');
  const questObjective = el('quest-objective');
  const questProgress = el('quest-progress');
  const questDistance = el('quest-distance');
  const compassStrip = el('compass-strip');
  const staminaFill = el('stamina-fill');
  const shardCount = el('shard-count');
  const clockLabel = el('clock-label');
  const interactPrompt = el('interact-prompt');
  const toastBox = el('toast');
  const dialogueBox = el('dialogue');
  const dialogueName = el('dialogue-name');
  const dialogueText = el('dialogue-text');
  const banner = el('banner');
  const bannerTitle = el('banner-title');
  const bannerText = el('banner-text');
  const mapOverlay = el('map-overlay');
  const helpOverlay = el('help-overlay');
  const startOverlay = el('start-overlay');
  const minimap = el('minimap');
  const bigmap = el('bigmap');
  const terrainBase = paintTerrainBase(360);
  let toastTimer = 0;
  let dialogueTimer = 0;
  let bannerTimer = 0;
  let mapOpen = false;
  let helpOpen = false;

  function drawMap(canvas, player, target, time, withLabels) {
    const ctx = canvas.getContext('2d');
    const size = canvas.width;
    ctx.clearRect(0, 0, size, size);
    ctx.save();
    if (!withLabels) {
      ctx.beginPath();
      ctx.arc(size / 2, size / 2, size / 2 - 2, 0, Math.PI * 2);
      ctx.clip();
    }
    ctx.drawImage(terrainBase, 0, 0, size, size);
    const toPx = (x, z) => [
      ((x / (MAP_EXTENT * 2)) + 0.5) * size,
      (((z + 10) / (MAP_EXTENT * 2)) + 0.5) * size,
    ];
    // Route to the objective: dashed gold line the eye can follow.
    const [px, py] = toPx(player.x, player.z);
    const [tx, ty] = toPx(target.x, target.z);
    ctx.strokeStyle = 'rgba(255,209,102,0.95)';
    ctx.lineWidth = withLabels ? 3 : 2.2;
    ctx.setLineDash([7, 6]);
    ctx.lineDashOffset = -time * 26;
    ctx.beginPath();
    ctx.moveTo(px, py);
    ctx.lineTo(tx, ty);
    ctx.stroke();
    ctx.setLineDash([]);
    // Landmark glyphs and (on the big map) names.
    ctx.textAlign = 'center';
    for (const mark of LANDMARKS) {
      const [mx, my] = toPx(mark.x, mark.z);
      ctx.font = `${withLabels ? 21 : 13}px Georgia, serif`;
      ctx.fillStyle = 'rgba(43,32,20,0.9)';
      ctx.fillText(ICON_GLYPHS[mark.icon] || '•', mx, my + 5);
      if (withLabels) {
        ctx.font = '600 15px Georgia, serif';
        ctx.fillStyle = '#fff8e8';
        ctx.strokeStyle = 'rgba(43,32,20,0.85)';
        ctx.lineWidth = 3;
        ctx.strokeText(mark.name, mx, my + 24);
        ctx.fillText(mark.name, mx, my + 24);
      }
    }
    for (const brazier of BRAZIERS) {
      const [bx, by] = toPx(brazier.x, brazier.z);
      ctx.font = `${withLabels ? 18 : 12}px Georgia, serif`;
      ctx.fillStyle = brazier.lit ? '#ff9a3c' : 'rgba(70,60,50,0.75)';
      ctx.fillText('♨', bx, by + 5);
    }
    // Objective pulse.
    const pulse = 7 + Math.sin(time * 4) * 2.4;
    ctx.beginPath();
    ctx.arc(tx, ty, pulse + 5, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(255,209,102,0.35)';
    ctx.fill();
    ctx.beginPath();
    ctx.arc(tx, ty, 5.5, 0, Math.PI * 2);
    ctx.fillStyle = '#ffd166';
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = '#7a5210';
    ctx.stroke();
    // Player arrow, rotated to heading (map north is up).
    ctx.save();
    ctx.translate(px, py);
    ctx.rotate(Math.atan2(Math.sin(player.heading), -Math.cos(player.heading)) + Math.PI);
    ctx.beginPath();
    ctx.moveTo(0, -10);
    ctx.lineTo(6.5, 7);
    ctx.lineTo(0, 3.4);
    ctx.lineTo(-6.5, 7);
    ctx.closePath();
    ctx.fillStyle = '#ffffff';
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = '#1d4e5e';
    ctx.stroke();
    ctx.restore();
    ctx.restore();
    if (!withLabels) {
      ctx.beginPath();
      ctx.arc(size / 2, size / 2, size / 2 - 2, 0, Math.PI * 2);
      ctx.lineWidth = 3;
      ctx.strokeStyle = 'rgba(255,248,232,0.9)';
      ctx.stroke();
      ctx.font = '700 14px Georgia, serif';
      ctx.fillStyle = '#fff8e8';
      ctx.textAlign = 'center';
      ctx.fillText('N', size / 2, 17);
    }
  }

  return {
    get mapOpen() { return mapOpen; },
    hideStart() { startOverlay.classList.add('hidden'); },
    showStart() { startOverlay.classList.remove('hidden'); },
    toggleMap(force) {
      mapOpen = force !== undefined ? force : !mapOpen;
      mapOverlay.classList.toggle('hidden', !mapOpen);
      return mapOpen;
    },
    toggleHelp(force) {
      helpOpen = force !== undefined ? force : !helpOpen;
      helpOverlay.classList.toggle('hidden', !helpOpen);
      return helpOpen;
    },
    toast(message, seconds = 3.6) {
      toastBox.textContent = message;
      toastBox.classList.add('show');
      toastTimer = seconds;
    },
    dialogue(name, text, seconds = 6.5) {
      dialogueName.textContent = name;
      dialogueText.textContent = text;
      dialogueBox.classList.add('show');
      dialogueTimer = seconds;
    },
    showBanner(title, text, seconds = 5) {
      bannerTitle.textContent = title;
      bannerText.textContent = text;
      banner.classList.add('show');
      bannerTimer = seconds;
    },
    setInteract(label) {
      if (label) {
        interactPrompt.innerHTML = `<span class="key">E</span> ${label}`;
        interactPrompt.classList.add('show');
      } else {
        interactPrompt.classList.remove('show');
      }
    },
    update(dt, state) {
      const { quest, player, target, shards, clock, cameraYaw, time } = state;
      const stage = currentStage(quest);
      questTitle.textContent = stage.title;
      questObjective.textContent = stage.objective;
      const progress = questProgressText(quest);
      questProgress.textContent = progress;
      questProgress.style.display = progress ? 'block' : 'none';
      const distance = Math.round(Math.hypot(target.x - player.x, target.z - player.z));
      questDistance.textContent = `${target.label} · ${distance} m`;
      staminaFill.style.width = `${Math.round(player.stamina * 100)}%`;
      staminaFill.parentElement.style.opacity = player.stamina < 0.98 ? '1' : '0.35';
      shardCount.textContent = `✦ ${shards} / 24 star shards`;
      clockLabel.textContent = `${clock.phase} ${clock.text}${state.raining ? ' · Rain' : ''}`;
      // Compass: cardinal points slide with the camera.
      const headingDeg = ((-cameraYaw * 180 / Math.PI) + 360) % 360;
      compassStrip.style.transform = `translateX(${(-headingDeg * 2.2) % 792}px)`;
      drawMap(minimap, player, target, time, false);
      if (mapOpen) drawMap(bigmap, player, target, time, true);

      if (toastTimer > 0) { toastTimer -= dt; if (toastTimer <= 0) toastBox.classList.remove('show'); }
      if (dialogueTimer > 0) { dialogueTimer -= dt; if (dialogueTimer <= 0) dialogueBox.classList.remove('show'); }
      if (bannerTimer > 0) { bannerTimer -= dt; if (bannerTimer <= 0) banner.classList.remove('show'); }
    },
  };
}

export { clamp };
