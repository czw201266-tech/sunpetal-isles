// sky.js — day/night cycle, weather, clouds, stars and the particle pool
// (petals, fireflies, rain, splashes and the finale fireworks).
import { clamp, lerp, mixColor, hexColor, makeRng, TAU } from './math3d.js';

const DAY_LENGTH = 420; // seconds for a full cycle, unhurried

// Keyframes around the clock: [hour, skyTop, horizon, sun, ambient, fog]
const SKY_KEYS = [
  [0.0, 0x0b1026, 0x1c2440, 0x8fa8d8, 0x2c3550, 0x1c2440],
  [5.0, 0x1c2a52, 0x5a4a6e, 0xd8a8b8, 0x3c4060, 0x4a4460],
  [6.5, 0x4a7fd0, 0xffb37a, 0xffc98a, 0x7a7280, 0xeec39c],
  [9.0, 0x1f6fd6, 0x9fd0f2, 0xfff3da, 0x93b4c6, 0xaedaf2],
  [15.5, 0x1c68c8, 0xa5d4f0, 0xfff1d2, 0x93b4c6, 0xb2dcf4],
  [17.4, 0x3d6fc0, 0xffc98f, 0xffbe78, 0xa8897c, 0xf2c79c],
  [18.2, 0x46589f, 0xff9a5c, 0xffab66, 0xa07a74, 0xefa87e],
  [19.6, 0x2a3560, 0xc46a7a, 0xe88a7a, 0x4c4460, 0x8a5f72],
  [21.0, 0x0e1430, 0x27304f, 0x8fa8d8, 0x323a55, 0x232c48],
  [24.0, 0x0b1026, 0x1c2440, 0x8fa8d8, 0x2c3550, 0x1c2440],
].map(([hour, top, horizon, sun, ambient, fog]) => ({
  hour, top: hexColor(top), horizon: hexColor(horizon),
  sun: hexColor(sun), ambient: hexColor(ambient), fog: hexColor(fog),
}));

export function createSky(startHour = 9.2) {
  const rng = makeRng(1357);
  const clouds = [];
  for (let i = 0; i < 26; i++) {
    clouds.push({
      x: (rng() - 0.5) * 820,
      y: 78 + rng() * 42,
      z: (rng() - 0.5) * 820,
      scale: 7 + rng() * 13,
      drift: 0.7 + rng() * 1.1,
    });
  }
  const stars = [];
  for (let i = 0; i < 420; i++) {
    const theta = rng() * TAU;
    const phi = Math.acos(rng() * 0.95);
    stars.push([
      Math.sin(phi) * Math.cos(theta) * 840,
      Math.cos(phi) * 840,
      Math.sin(phi) * Math.sin(theta) * 840,
    ]);
  }
  return {
    hour: startHour,
    clouds,
    stars,
    weather: 'clear',        // clear | rain
    weatherTimer: 150,
    rainAmount: 0,
    daylight: 1,
    sunDir: [0, 1, 0],
    colors: null,
    update(dt) {
      this.hour = (this.hour + (dt / DAY_LENGTH) * 24) % 24;
      this.weatherTimer -= dt;
      if (this.weatherTimer <= 0) {
        this.weather = this.weather === 'clear' && rng() > 0.45 ? 'rain' : 'clear';
        this.weatherTimer = this.weather === 'rain' ? 55 : 130 + rng() * 120;
      }
      const targetRain = this.weather === 'rain' ? 1 : 0;
      this.rainAmount = lerp(this.rainAmount, targetRain, 1 - Math.exp(-dt * 0.5));
      for (const cloud of this.clouds) {
        cloud.x += cloud.drift * dt * (1 + this.rainAmount * 1.6);
        if (cloud.x > 460) cloud.x = -460;
      }
      // Sun travels east to west; below the horizon the moon takes over.
      const sunAngle = ((this.hour - 6) / 12) * Math.PI;
      const elevation = Math.sin(sunAngle);
      const azimuth = Math.cos(sunAngle);
      const isDay = elevation > -0.08;
      const dir = isDay
        ? [azimuth * 0.72, Math.max(elevation, 0.035), -0.42]
        : [-azimuth * 0.6, Math.max(-elevation, 0.25), 0.45];
      const len = Math.hypot(dir[0], dir[1], dir[2]);
      this.sunDir = [dir[0] / len, dir[1] / len, dir[2] / len];
      this.daylight = clamp(elevation * 1.6 + 0.25, 0.06, 1);

      let a = SKY_KEYS[0];
      let b = SKY_KEYS[SKY_KEYS.length - 1];
      for (let i = 0; i < SKY_KEYS.length - 1; i++) {
        if (this.hour >= SKY_KEYS[i].hour && this.hour <= SKY_KEYS[i + 1].hour) {
          a = SKY_KEYS[i];
          b = SKY_KEYS[i + 1];
          break;
        }
      }
      const t = clamp((this.hour - a.hour) / Math.max(b.hour - a.hour, 0.001), 0, 1);
      const grey = hexColor(0x8fa3b0);
      const rainMix = this.rainAmount * 0.55 * this.daylight;
      this.colors = {
        top: mixColor(mixColor(a.top, b.top, t), grey, rainMix),
        horizon: mixColor(mixColor(a.horizon, b.horizon, t), grey, rainMix),
        sun: mixColor(a.sun, b.sun, t).map((v) => v * (0.32 + this.daylight * 0.62) * (1 - this.rainAmount * 0.55)),
        ambient: mixColor(a.ambient, b.ambient, t).map((v) => v * 0.66),
        fog: mixColor(mixColor(a.fog, b.fog, t), grey, rainMix),
        cloud: mixColor(hexColor(0xffffff), hexColor(0x39415e), 1 - this.daylight)
          .map((v) => v * (1 - this.rainAmount * 0.35)),
      };
      return this.colors;
    },
    clockLabel() {
      const h = Math.floor(this.hour);
      const m = Math.floor((this.hour - h) * 60);
      const phase = this.hour < 5 ? 'Night' : this.hour < 7.5 ? 'Dawn'
        : this.hour < 17 ? 'Day' : this.hour < 19.8 ? 'Dusk' : 'Night';
      return { text: `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`, phase };
    },
  };
}

// --- particles ---------------------------------------------------------------

export function createParticles() {
  const pool = [];
  const rng = makeRng(2468);
  function spawn(x, y, z, vx, vy, vz, life, color, size, gravity = 0) {
    if (pool.length > 1400) pool.splice(0, pool.length - 1400);
    pool.push({ x, y, z, vx, vy, vz, life, maxLife: life, color, size, gravity });
  }
  return {
    burst(x, y, z, count, color, speed = 5, life = 1.1, size = 2.2, gravity = -4) {
      for (let i = 0; i < count; i++) {
        const theta = rng() * TAU;
        const phi = Math.acos(rng() * 2 - 1);
        const v = speed * (0.35 + rng() * 0.85);
        spawn(x, y, z,
          Math.sin(phi) * Math.cos(theta) * v,
          Math.cos(phi) * v + speed * 0.35,
          Math.sin(phi) * Math.sin(theta) * v,
          life * (0.6 + rng() * 0.8), color, size, gravity);
      }
    },
    firework(x, y, z, color) {
      this.burst(x, y, z, 90, color, 13, 1.9, 2.6, -3.2);
    },
    splash(x, y, z, count = 14) {
      for (let i = 0; i < count; i++) {
        spawn(x + (rng() - 0.5) * 2.4, y, z + (rng() - 0.5) * 2.4,
          (rng() - 0.5) * 2.4, 2.4 + rng() * 2.6, (rng() - 0.5) * 2.4,
          0.65, hexColor(0xcfeef8), 1.9, -9);
      }
    },
    // Ambient motes around the player: petals by day, fireflies by night.
    ambientAround(px, py, pz, dt, daylight, rainAmount) {
      if (rainAmount > 0.25) {
        const drops = Math.floor(rainAmount * 26);
        for (let i = 0; i < drops; i++) {
          spawn(px + (rng() - 0.5) * 70, py + 26 + rng() * 8, pz + (rng() - 0.5) * 70,
            2.2, -34, 0.8, 0.85, hexColor(0xaecfe0), 1.15, 0);
        }
        return;
      }
      if (rng() > dt * 7) return;
      const night = daylight < 0.42;
      spawn(px + (rng() - 0.5) * 46, py + 0.6 + rng() * 4.5, pz + (rng() - 0.5) * 46,
        (rng() - 0.5) * 1.1, 0.25 + rng() * 0.5, (rng() - 0.5) * 1.1,
        night ? 3.4 : 4.6,
        night ? hexColor(0xd8ff9a) : hexColor(0xffd9e8),
        night ? 1.7 : 1.45, night ? 0 : -0.12);
    },
    update(dt) {
      for (let i = pool.length - 1; i >= 0; i--) {
        const p = pool[i];
        p.life -= dt;
        if (p.life <= 0) { pool.splice(i, 1); continue; }
        p.vy += p.gravity * dt;
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.z += p.vz * dt;
      }
    },
    draw(renderer) {
      const positions = [];
      const colors = [];
      const sizes = [];
      for (const p of pool) {
        const fade = clamp(p.life / Math.min(p.maxLife, 0.7), 0, 1);
        positions.push(p.x, p.y, p.z);
        colors.push(p.color[0] * fade, p.color[1] * fade, p.color[2] * fade);
        sizes.push(p.size);
      }
      renderer.drawPoints(positions, colors, sizes, 0.9);
    },
  };
}
