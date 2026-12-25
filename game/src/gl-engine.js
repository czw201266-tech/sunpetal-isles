// gl-engine.js — a tiny WebGL renderer: one lit shader for the whole world,
// plus sky, water and particle shaders, and a geometry batch builder that
// merges thousands of low-poly shapes into single draw calls.
import { mat4Compose, transformPoint, transformNormal, hexColor } from './math3d.js';

const LIT_VERTEX = `
attribute vec3 aPos;
attribute vec3 aNormal;
attribute vec3 aColor;
uniform mat4 uModel;
uniform mat4 uViewProj;
varying vec3 vColor;
varying vec3 vNormal;
varying vec3 vWorld;
void main() {
  vec4 world = uModel * vec4(aPos, 1.0);
  vWorld = world.xyz;
  vNormal = normalize(mat3(uModel) * aNormal);
  vColor = aColor;
  gl_Position = uViewProj * world;
}`;

const LIT_FRAGMENT = `
precision mediump float;
varying vec3 vColor;
varying vec3 vNormal;
varying vec3 vWorld;
uniform vec3 uSunDir;
uniform vec3 uSunColor;
uniform vec3 uAmbient;
uniform vec3 uFogColor;
uniform vec2 uFogRange;
uniform vec3 uCamPos;
uniform float uEmissive;
uniform float uAlpha;
uniform vec3 uTint;
void main() {
  vec3 n = normalize(vNormal);
  if (!gl_FrontFacing) n = -n;
  vec3 viewDir = normalize(uCamPos - vWorld);
  float diff = max(dot(n, uSunDir), 0.0);
  float wrap = max(dot(n, uSunDir) * 0.5 + 0.5, 0.0);
  vec3 base = vColor * uTint;
  // Hemisphere ambient: cool sky bounce from above, warm ground bounce below.
  vec3 hemi = uAmbient * mix(vec3(0.72, 0.62, 0.5), vec3(0.85, 0.95, 1.12), n.y * 0.5 + 0.5);
  vec3 lit = base * (hemi + uSunColor * (diff * 0.95 + wrap * wrap * 0.22));
  // Soft rim light separates silhouettes from the sky at golden hour.
  float rim = pow(1.0 - max(dot(n, viewDir), 0.0), 3.0);
  lit += uSunColor * rim * 0.16 * max(uSunDir.y, 0.0);
  lit = mix(lit, base * 1.65, uEmissive);
  // Storybook grade: richer saturation so terrain, roofs and landmarks
  // stay readable at a distance and in small screenshot cells.
  float luma = dot(lit, vec3(0.299, 0.587, 0.114));
  lit = mix(vec3(luma), lit, 1.24);
  lit *= vec3(1.05, 1.0, 0.96);
  float fog = smoothstep(uFogRange.x, uFogRange.y, distance(uCamPos, vWorld));
  gl_FragColor = vec4(mix(lit, uFogColor, fog), uAlpha);
}`;

const SKY_VERTEX = `
attribute vec3 aPos;
uniform mat4 uViewProj;
varying vec3 vDir;
void main() {
  vDir = aPos;
  vec4 clip = uViewProj * vec4(aPos, 1.0);
  gl_Position = clip.xyww;
}`;

const SKY_FRAGMENT = `
precision mediump float;
varying vec3 vDir;
uniform vec3 uTopColor;
uniform vec3 uHorizonColor;
uniform vec3 uSunDir;
uniform vec3 uSunTint;
void main() {
  vec3 d = normalize(vDir);
  float t = pow(clamp(d.y * 1.55 + 0.14, 0.0, 1.0), 0.72);
  vec3 col = mix(uHorizonColor, uTopColor, t);
  // Warm band hugging the horizon so sea and sky meet in light, not a seam.
  col += uSunTint * pow(1.0 - abs(d.y), 9.0) * 0.22;
  float sunAmount = max(dot(d, uSunDir), 0.0);
  col += uSunTint * (pow(sunAmount, 900.0) * 1.15 + pow(sunAmount, 90.0) * 0.34
    + pow(sunAmount, 7.0) * 0.13);
  gl_FragColor = vec4(col, 1.0);
}`;

const WATER_VERTEX = `
attribute vec3 aPos;
uniform mat4 uViewProj;
varying vec3 vWorld;
void main() {
  vWorld = aPos;
  gl_Position = uViewProj * vec4(aPos, 1.0);
}`;

const WATER_FRAGMENT = `
precision mediump float;
varying vec3 vWorld;
uniform float uTime;
uniform vec3 uDeepColor;
uniform vec3 uShallowColor;
uniform vec3 uFogColor;
uniform vec2 uFogRange;
uniform vec3 uCamPos;
uniform vec3 uSunDir;
void main() {
  float wave = sin(vWorld.x * 0.32 + uTime * 1.25) * sin(vWorld.z * 0.27 - uTime * 0.9);
  float ripple = sin(vWorld.x * 0.9 - uTime * 1.6 + sin(vWorld.z * 0.7) * 2.2)
    * sin(vWorld.z * 0.8 + uTime * 1.3);
  float sparkle = smoothstep(0.82, 1.0, sin(vWorld.x * 1.7 + uTime * 2.2) * sin(vWorld.z * 1.45 - uTime * 1.7));
  vec3 viewDir = normalize(uCamPos - vWorld);
  float fresnel = pow(1.0 - max(viewDir.y, 0.0), 2.0);
  vec3 col = mix(uDeepColor, uShallowColor, 0.42 + wave * 0.34 + ripple * 0.14);
  col = mix(col, uFogColor * 1.04, fresnel * 0.45);
  // Sun glitter path: specular streak toward the sun azimuth.
  vec3 halfVec = normalize(viewDir + uSunDir);
  float glitter = pow(max(halfVec.y, 0.0), 90.0) * (0.55 + sparkle * 0.9);
  col += vec3(1.0, 0.88, 0.66) * glitter * max(uSunDir.y, 0.0) * 0.85;
  col += sparkle * 0.16 * max(uSunDir.y, 0.0);
  float fog = smoothstep(uFogRange.x, uFogRange.y, distance(uCamPos, vWorld));
  gl_FragColor = vec4(mix(col, uFogColor, fog), 0.86);
}`;

const POINTS_VERTEX = `
attribute vec3 aPos;
attribute vec3 aColor;
attribute float aSize;
uniform mat4 uViewProj;
varying vec3 vColor;
void main() {
  vColor = aColor;
  vec4 clip = uViewProj * vec4(aPos, 1.0);
  gl_PointSize = clamp(aSize * 46.0 / max(1.0, clip.w), 1.0, 30.0);
  gl_Position = clip;
}`;

const POINTS_FRAGMENT = `
precision mediump float;
varying vec3 vColor;
uniform float uAlpha;
void main() {
  vec2 d = gl_PointCoord - 0.5;
  float fall = smoothstep(0.5, 0.05, length(d));
  gl_FragColor = vec4(vColor, fall * uAlpha);
}`;

function compileProgram(gl, vertexSrc, fragmentSrc) {
  const make = (type, src) => {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, src);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
      throw new Error('shader: ' + gl.getShaderInfoLog(shader));
    }
    return shader;
  };
  const program = gl.createProgram();
  gl.attachShader(program, make(gl.VERTEX_SHADER, vertexSrc));
  gl.attachShader(program, make(gl.FRAGMENT_SHADER, fragmentSrc));
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    throw new Error('program: ' + gl.getProgramInfoLog(program));
  }
  const uniforms = {};
  const count = gl.getProgramParameter(program, gl.ACTIVE_UNIFORMS);
  for (let i = 0; i < count; i++) {
    const info = gl.getActiveUniform(program, i);
    uniforms[info.name] = gl.getUniformLocation(program, info.name);
  }
  return { program, uniforms };
}

export function createRenderer(canvas) {
  const gl = canvas.getContext('webgl', { antialias: true, alpha: false });
  if (!gl) throw new Error('WebGL is not available in this browser.');
  const lit = compileProgram(gl, LIT_VERTEX, LIT_FRAGMENT);
  const sky = compileProgram(gl, SKY_VERTEX, SKY_FRAGMENT);
  const water = compileProgram(gl, WATER_VERTEX, WATER_FRAGMENT);
  const points = compileProgram(gl, POINTS_VERTEX, POINTS_FRAGMENT);
  gl.enable(gl.DEPTH_TEST);
  gl.disable(gl.CULL_FACE);

  const frame = {
    viewProj: null, camPos: [0, 0, 0], sunDir: [0, 1, 0],
    sunColor: [1, 1, 1], ambient: [0.4, 0.4, 0.45],
    fogColor: [0.75, 0.85, 0.95], fogRange: [140, 520], time: 0,
  };

  function uploadMesh(batch) {
    const makeBuffer = (data) => {
      const buffer = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(data), gl.STATIC_DRAW);
      return buffer;
    };
    return {
      pos: makeBuffer(batch.positions),
      normal: makeBuffer(batch.normals),
      color: makeBuffer(batch.colors),
      count: batch.positions.length / 3,
    };
  }

  function bindAttribs(program, mesh) {
    // Programs share attribute locations; clear leftovers from other shaders
    // (e.g. the particle size attribute) before binding this mesh.
    for (let i = 0; i < 8; i++) gl.disableVertexAttribArray(i);
    const bind = (name, buffer, size) => {
      const loc = gl.getAttribLocation(program, name);
      if (loc < 0) return;
      gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
      gl.enableVertexAttribArray(loc);
      gl.vertexAttribPointer(loc, size, gl.FLOAT, false, 0, 0);
    };
    bind('aPos', mesh.pos, 3);
    bind('aNormal', mesh.normal, 3);
    bind('aColor', mesh.color, 3);
  }

  function drawMesh(mesh, model, options = {}) {
    if (!mesh || mesh.count === 0) return;
    gl.useProgram(lit.program);
    const u = lit.uniforms;
    gl.uniformMatrix4fv(u.uModel, false, model);
    gl.uniformMatrix4fv(u.uViewProj, false, frame.viewProj);
    gl.uniform3fv(u.uSunDir, frame.sunDir);
    gl.uniform3fv(u.uSunColor, frame.sunColor);
    gl.uniform3fv(u.uAmbient, frame.ambient);
    gl.uniform3fv(u.uFogColor, frame.fogColor);
    gl.uniform2fv(u.uFogRange, frame.fogRange);
    gl.uniform3fv(u.uCamPos, frame.camPos);
    gl.uniform1f(u.uEmissive, options.emissive || 0);
    gl.uniform1f(u.uAlpha, options.alpha === undefined ? 1 : options.alpha);
    gl.uniform3fv(u.uTint, options.tint || [1, 1, 1]);
    if (options.additive) {
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE);
      gl.depthMask(false);
    } else if (options.alpha !== undefined && options.alpha < 1) {
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
      gl.depthMask(false);
    }
    bindAttribs(lit.program, mesh);
    gl.drawArrays(gl.TRIANGLES, 0, mesh.count);
    gl.depthMask(true);
    gl.disable(gl.BLEND);
  }

  function drawSky(skyMesh, topColor, horizonColor, sunTint) {
    gl.useProgram(sky.program);
    const u = sky.uniforms;
    gl.uniformMatrix4fv(u.uViewProj, false, frame.viewProj);
    gl.uniform3fv(u.uTopColor, topColor);
    gl.uniform3fv(u.uHorizonColor, horizonColor);
    gl.uniform3fv(u.uSunDir, frame.sunDir);
    gl.uniform3fv(u.uSunTint, sunTint);
    gl.depthMask(false);
    bindAttribs(sky.program, skyMesh);
    gl.drawArrays(gl.TRIANGLES, 0, skyMesh.count);
    gl.depthMask(true);
    gl.clear(gl.DEPTH_BUFFER_BIT);
  }

  function drawWater(waterMesh, deepColor, shallowColor) {
    gl.useProgram(water.program);
    const u = water.uniforms;
    gl.uniformMatrix4fv(u.uViewProj, false, frame.viewProj);
    gl.uniform1f(u.uTime, frame.time);
    gl.uniform3fv(u.uDeepColor, deepColor);
    gl.uniform3fv(u.uShallowColor, shallowColor);
    gl.uniform3fv(u.uFogColor, frame.fogColor);
    gl.uniform2fv(u.uFogRange, frame.fogRange);
    gl.uniform3fv(u.uCamPos, frame.camPos);
    gl.uniform3fv(u.uSunDir, frame.sunDir);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    gl.depthMask(false);
    bindAttribs(water.program, waterMesh);
    gl.drawArrays(gl.TRIANGLES, 0, waterMesh.count);
    gl.depthMask(true);
    gl.disable(gl.BLEND);
  }

  // positions/colors/sizes are plain arrays rebuilt each frame by particles.
  function drawPoints(positions, colors, sizes, alpha = 1) {
    if (positions.length === 0) return;
    gl.useProgram(points.program);
    const u = points.uniforms;
    gl.uniformMatrix4fv(u.uViewProj, false, frame.viewProj);
    gl.uniform1f(u.uAlpha, alpha);
    for (let i = 0; i < 8; i++) gl.disableVertexAttribArray(i);
    const bindDynamic = (name, data, size) => {
      const loc = gl.getAttribLocation(points.program, name);
      const buffer = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(data), gl.DYNAMIC_DRAW);
      gl.enableVertexAttribArray(loc);
      gl.vertexAttribPointer(loc, size, gl.FLOAT, false, 0, 0);
      return buffer;
    };
    const buffers = [
      bindDynamic('aPos', positions, 3),
      bindDynamic('aColor', colors, 3),
      bindDynamic('aSize', sizes, 1),
    ];
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE);
    gl.depthMask(false);
    gl.drawArrays(gl.POINTS, 0, positions.length / 3);
    gl.depthMask(true);
    gl.disable(gl.BLEND);
    for (const b of buffers) gl.deleteBuffer(b);
  }

  return { gl, frame, uploadMesh, drawMesh, drawSky, drawWater, drawPoints };
}

// --- geometry batch ---------------------------------------------------------

const asColor = (c) => (typeof c === 'number' ? hexColor(c) : c);

export class GeoBatch {
  constructor() {
    this.positions = [];
    this.normals = [];
    this.colors = [];
  }

  vertex(x, y, z, nx, ny, nz, color) {
    this.positions.push(x, y, z);
    this.normals.push(nx, ny, nz);
    this.colors.push(color[0], color[1], color[2]);
  }

  triangle(a, b, c, color, normal = null) {
    const col = asColor(color);
    let n = normal;
    if (!n) {
      const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2];
      const vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
      let nx = uy * vz - uz * vy;
      let ny = uz * vx - ux * vz;
      let nz = ux * vy - uy * vx;
      const len = Math.hypot(nx, ny, nz) || 1;
      n = [nx / len, ny / len, nz / len];
    }
    this.vertex(a[0], a[1], a[2], n[0], n[1], n[2], col);
    this.vertex(b[0], b[1], b[2], n[0], n[1], n[2], col);
    this.vertex(c[0], c[1], c[2], n[0], n[1], n[2], col);
  }

  quad(a, b, c, d, color) {
    this.triangle(a, b, c, color);
    this.triangle(a, c, d, color);
  }

  // Stamp a unit primitive (built by `build`) through a compose transform.
  stamp(build, x, y, z, rotY = 0, rotX = 0, rotZ = 0, sx = 1, sy = sx, sz = sx) {
    const m = mat4Compose(x, y, z, rotY, rotX, rotZ, sx, sy, sz);
    const inner = new GeoBatch();
    build(inner);
    for (let i = 0; i < inner.positions.length; i += 3) {
      const p = transformPoint(m, inner.positions[i], inner.positions[i + 1], inner.positions[i + 2]);
      const n = transformNormal(m, inner.normals[i], inner.normals[i + 1], inner.normals[i + 2]);
      this.vertex(p[0], p[1], p[2], n[0], n[1], n[2],
        [inner.colors[i], inner.colors[i + 1], inner.colors[i + 2]]);
    }
    return this;
  }

  box(x, y, z, w, h, d, color, rotY = 0, rotX = 0, rotZ = 0) {
    const col = asColor(color);
    return this.stamp((g) => {
      const a = [-0.5, -0.5, -0.5], b = [0.5, -0.5, -0.5], c = [0.5, 0.5, -0.5], dd = [-0.5, 0.5, -0.5];
      const e = [-0.5, -0.5, 0.5], f = [0.5, -0.5, 0.5], gg = [0.5, 0.5, 0.5], hh = [-0.5, 0.5, 0.5];
      g.quad(e, f, gg, hh, col);       // front +z
      g.quad(b, a, dd, c, col);        // back -z
      g.quad(f, b, c, gg, col);        // right +x
      g.quad(a, e, hh, dd, col);       // left -x
      g.quad(hh, gg, c, dd, col);      // top +y
      g.quad(a, b, f, e, col);         // bottom -y
    }, x, y, z, rotY, rotX, rotZ, w, h, d);
  }

  cone(x, y, z, radius, height, color, segments = 8, rotY = 0, rotX = 0, rotZ = 0) {
    const col = asColor(color);
    return this.stamp((g) => {
      for (let i = 0; i < segments; i++) {
        const a0 = (i / segments) * Math.PI * 2;
        const a1 = ((i + 1) / segments) * Math.PI * 2;
        const p0 = [Math.cos(a0) * 0.5, -0.5, Math.sin(a0) * 0.5];
        const p1 = [Math.cos(a1) * 0.5, -0.5, Math.sin(a1) * 0.5];
        g.triangle(p0, p1, [0, 0.5, 0], col);
        g.triangle(p1, p0, [0, -0.5, 0], col);
      }
    }, x, y, z, rotY, rotX, rotZ, radius * 2, height, radius * 2);
  }

  cylinder(x, y, z, radiusTop, radiusBottom, height, color, segments = 10, rotY = 0, rotX = 0, rotZ = 0) {
    const col = asColor(color);
    const rt = radiusTop / Math.max(radiusBottom, 0.001) * 0.5;
    return this.stamp((g) => {
      for (let i = 0; i < segments; i++) {
        const a0 = (i / segments) * Math.PI * 2;
        const a1 = ((i + 1) / segments) * Math.PI * 2;
        const b0 = [Math.cos(a0) * 0.5, -0.5, Math.sin(a0) * 0.5];
        const b1 = [Math.cos(a1) * 0.5, -0.5, Math.sin(a1) * 0.5];
        const t0 = [Math.cos(a0) * rt, 0.5, Math.sin(a0) * rt];
        const t1 = [Math.cos(a1) * rt, 0.5, Math.sin(a1) * rt];
        g.quad(b0, b1, t1, t0, col);
        g.triangle(t1, t0, [0, 0.5, 0], col);
        g.triangle(b0, b1, [0, -0.5, 0], col);
      }
    }, x, y, z, rotY, rotX, rotZ, radiusBottom * 2, height, radiusBottom * 2);
  }

  sphere(x, y, z, radius, color, squashY = 1, segments = 9) {
    const col = asColor(color);
    return this.stamp((g) => {
      const rings = 6;
      for (let r = 0; r < rings; r++) {
        const phi0 = (r / rings) * Math.PI;
        const phi1 = ((r + 1) / rings) * Math.PI;
        for (let i = 0; i < segments; i++) {
          const th0 = (i / segments) * Math.PI * 2;
          const th1 = ((i + 1) / segments) * Math.PI * 2;
          const pt = (phi, th) => [
            Math.sin(phi) * Math.cos(th) * 0.5,
            Math.cos(phi) * 0.5,
            Math.sin(phi) * Math.sin(th) * 0.5,
          ];
          g.quad(pt(phi0, th0), pt(phi0, th1), pt(phi1, th1), pt(phi1, th0), col);
        }
      }
    }, x, y, z, 0, 0, 0, radius * 2, radius * 2 * squashY, radius * 2);
  }

  // Triangular prism: a house roof, ridge along local z.
  roof(x, y, z, w, h, d, color, rotY = 0) {
    const col = asColor(color);
    return this.stamp((g) => {
      const l0 = [-0.5, -0.5, -0.5], r0 = [0.5, -0.5, -0.5], t0 = [0, 0.5, -0.5];
      const l1 = [-0.5, -0.5, 0.5], r1 = [0.5, -0.5, 0.5], t1 = [0, 0.5, 0.5];
      g.quad(l0, t0, t1, l1, col);
      g.quad(t0, r0, r1, t1, col);
      g.triangle(r0, l0, t0, col);
      g.triangle(l1, r1, t1, col);
      g.quad(l1, l0, r0, r1, col);
    }, x, y, z, rotY, 0, 0, w, h, d);
  }

  octahedron(x, y, z, radius, color, rotY = 0) {
    const col = asColor(color);
    return this.stamp((g) => {
      const top = [0, 0.5, 0], bot = [0, -0.5, 0];
      const ring = [[0.5, 0, 0], [0, 0, 0.5], [-0.5, 0, 0], [0, 0, -0.5]];
      for (let i = 0; i < 4; i++) {
        const a = ring[i], b = ring[(i + 1) % 4];
        g.triangle(a, b, top, col);
        g.triangle(b, a, bot, col);
      }
    }, x, y, z, rotY, 0, 0, radius * 2, radius * 2, radius * 2);
  }
}
