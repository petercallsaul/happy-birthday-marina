import * as THREE from "three";
import { clamp, createMonotoneTrack, mulberry32, smoothstep } from "./math";
import type { ResourceTracker } from "./resourceTracker";

const STRAND_COUNT = 320;
const SEGMENTS = 56;
const BOKEH_COUNT = 36;
const DUST_COUNT = 220;

const fanWeightTrack = createMonotoneTrack([
  [0.0, 1.0],
  [0.2, 0.85],
  [0.34, 0.0],
  [1.0, 0.0],
]);

const hourglassWeightTrack = createMonotoneTrack([
  [0.0, 0.0],
  [0.14, 0.08],
  [0.28, 1.0],
  [0.39, 0.92],
  [0.52, 0.0],
  [1.0, 0.0],
]);

const haloWeightTrack = createMonotoneTrack([
  [0.0, 0.0],
  [0.39, 0.04],
  [0.52, 0.5],
  [0.74, 0.8],
  [0.88, 1.0],
  [1.0, 1.0],
]);

const globalOpacityTrack = createMonotoneTrack([
  [0.0, 0.72],
  [0.18, 0.66],
  [0.27, 0.42],
  [0.38, 0.42],
  [0.5, 0.28],
  [0.64, 0.3],
  [0.74, 0.34],
  [0.88, 0.52],
  [1.0, 0.58],
]);

export interface FibresSystem {
  group: THREE.Group;
  update: (opts: {
    time: number;
    introProgress: number;
    storyProgress: number;
    pointerX: number;
    pointerY: number;
    aspect: number;
    reducedMotion: boolean;
  }) => void;
}

export function createFibresSystem(tracker: ResourceTracker): FibresSystem {
  const group = new THREE.Group();
  group.name = "GoldenFibres";

  const rand = mulberry32(20261226);

  // Build instanced ribbon strip geometry (SEGMENTS quads per strand)
  const vertexCount = (SEGMENTS + 1) * 2;
  const positions = new Float32Array(vertexCount * 3);
  const uvs = new Float32Array(vertexCount * 2);
  const indices: number[] = [];

  for (let i = 0; i <= SEGMENTS; i++) {
    const s = i / SEGMENTS;
    const base = i * 2;
    positions[base * 3] = s;
    positions[base * 3 + 1] = -1;
    positions[base * 3 + 2] = 0;
    positions[(base + 1) * 3] = s;
    positions[(base + 1) * 3 + 1] = 1;
    positions[(base + 1) * 3 + 2] = 0;

    uvs[base * 2] = s;
    uvs[base * 2 + 1] = -1;
    uvs[(base + 1) * 2] = s;
    uvs[(base + 1) * 2 + 1] = 1;

    if (i < SEGMENTS) {
      const a = base;
      const b = base + 1;
      const c = base + 2;
      const d = base + 3;
      indices.push(a, b, c, b, d, c);
    }
  }

  const geometry = tracker.track(new THREE.InstancedBufferGeometry());
  geometry.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute("uv", new THREE.BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  geometry.instanceCount = STRAND_COUNT;

  const seedA = new Float32Array(STRAND_COUNT * 4);
  const seedB = new Float32Array(STRAND_COUNT * 4);

  for (let i = 0; i < STRAND_COUNT; i++) {
    const u = i / STRAND_COUNT;
    // Cluster slightly toward 7 loose layered fan bands (from energy-fibres)
    const layer = Math.floor(rand() * 7) / 6;
    const bandAngle = rand() < 0.55 ? layer + (rand() - 0.5) * 0.08 : rand();
    seedA[i * 4] = clamp(bandAngle, 0, 1); // angle distribution
    seedA[i * 4 + 1] = rand(); // thickness/depth
    seedA[i * 4 + 2] = rand(); // wave phase
    seedA[i * 4 + 3] = rand(); // brightness

    seedB[i * 4] = u; // ordered ring index for woven hourglass
    seedB[i * 4 + 1] = rand(); // speed/freq
    seedB[i * 4 + 2] = rand(); // curl/droop
    seedB[i * 4 + 3] = rand(); // length variance
  }

  geometry.setAttribute("aSeedA", new THREE.InstancedBufferAttribute(seedA, 4));
  geometry.setAttribute("aSeedB", new THREE.InstancedBufferAttribute(seedB, 4));

  const uniforms = {
    uTime: { value: 0 },
    uIntro: { value: 0 },
    uFan: { value: 1 },
    uHourglass: { value: 0 },
    uHalo: { value: 0 },
    uOpacity: { value: 1 },
    uTwist: { value: 1.65 },
    uPointer: { value: new THREE.Vector2(0, 0) },
    uAspect: { value: 1.6 },
    uColorCore: { value: new THREE.Color(0xf7e6c4) },
    uColorGold: { value: new THREE.Color(0xe7bd64) },
    uColorDeep: { value: new THREE.Color(0xa56e36) },
  };

  const material = tracker.track(
    new THREE.ShaderMaterial({
      uniforms,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      vertexShader: /* glsl */ `
        attribute vec4 aSeedA;
        attribute vec4 aSeedB;

        uniform float uTime;
        uniform float uIntro;
        uniform float uFan;
        uniform float uHourglass;
        uniform float uHalo;
        uniform float uTwist;
        uniform vec2 uPointer;
        uniform float uAspect;

        varying float vAcross;
        varying float vAlong;
        varying float vBright;
        varying float vReveal;
        varying float vTipFade;

        vec3 evalFan(float s, vec4 sA, vec4 sB, float t) {
          float spread = 1.9;
          float angle = mix(-0.82, 0.92, sA.x) * spread;
          float isMobile = step(uAspect, 1.0);
          float originX = mix(4.65, 2.35, isMobile);
          float originY = mix(0.28, 0.65, isMobile);
          float len = mix(9.2, 6.2, isMobile) * (0.76 + 0.34 * sB.w);

          // Flowing wave + graceful trumpet droop
          float waveEnv = smoothstep(0.0, 0.38, s);
          float freq = mix(1.9, 3.8, sB.y);
          float wave = sin(s * freq * 3.14159 + sA.z * 6.28318 - t * mix(0.55, 1.25, sB.y)) * 0.14 * waveEnv;
          float curl = (sB.z - 0.35) * 0.52 * s * s;
          float heading = angle * 0.56 + wave + curl;

          vec3 p;
          p.x = originX - s * len * cos(heading * 0.42);
          p.y = originY + s * len * sin(heading) - s * s * 0.58 * sB.z;
          p.z = (sA.y - 0.5) * 2.8 - s * 1.4;

          // Subtle parallax from pointer
          p.x += uPointer.x * 0.28 * s;
          p.y += uPointer.y * 0.22 * s;
          return p;
        }

        vec3 evalHourglass(float s, vec4 sA, vec4 sB, float t) {
          // Ruled hyperboloid hourglass (woven straight fibres between twisted rings)
          float ordered = floor(sB.x * 72.0) / 72.0;
          float phi = ordered * 6.2831853 + t * 0.14;
          float twist = uTwist + sin(t * 0.45 + sA.z * 6.2831) * 0.06;
          float rTop = mix(0.72, 0.86, sA.y * 0.25);
          float rBot = rTop;
          float h = 1.32;
          float angle = mix(phi - twist * 0.5, phi + twist * 0.5, s);
          vec3 pTop = vec3(cos(phi + twist * 0.5) * rTop, h, sin(phi + twist * 0.5) * rTop);
          vec3 pBot = vec3(cos(phi - twist * 0.5) * rBot, -h, sin(phi - twist * 0.5) * rBot);
          vec3 p = mix(pBot, pTop, s);

          // Subtle vertical breathing on each strand
          p.x += sin(s * 6.2831 + sA.z * 6.2831 + t * 0.65) * 0.024;
          p.z += cos(s * 6.2831 + sA.z * 6.2831 + t * 0.65) * 0.024;

          // Frame cleanly inside the right viewport half without touching copy or edge
          float isMobile = step(uAspect, 1.0);
          p.x += mix(1.62, 0.0, isMobile) + uPointer.x * 0.18;
          p.y += mix(0.0, 0.72, isMobile) + uPointer.y * 0.14;
          p.z -= 0.75;
          // Gentle axial tilt for sculptural silhouette
          float tilt = 0.18;
          float cy = cos(tilt);
          float sy = sin(tilt);
          float nx = p.x * cy - p.y * sy;
          float ny = p.x * sy + p.y * cy;
          p.x = mix(p.x, nx, 0.28);
          p.y = mix(p.y, ny, 0.28);
          p.z += sin(angle) * 0.02;
          return p;
        }

        vec3 evalHalo(float s, vec4 sA, vec4 sB, float t) {
          float phi = sB.x * 6.2831853 + sA.z * 0.22 + t * 0.045;
          float waveR = 0.08 * sin(phi * 5.0 - t * 0.7);
          float innerR = mix(1.75, 1.45, sA.y * 0.35) + waveR;
          float outerR = innerR + mix(0.68, 2.35, sB.w);
          float r = mix(innerR, outerR, s);
          float isMobile = step(uAspect, 1.0);
          float scale = mix(1.15, 0.82, isMobile);
          vec3 p = vec3(cos(phi) * r * scale, sin(phi) * r * scale, -1.6 + (sA.y - 0.5) * 1.15);
          p.y += mix(0.0, 0.65, isMobile);
          p.x += uPointer.x * 0.18 * s;
          p.y += uPointer.y * 0.15 * s;
          return p;
        }

        vec3 evalCurve(float s, vec4 sA, vec4 sB, float t) {
          vec3 pf = evalFan(s, sA, sB, t);
          vec3 ph = evalHourglass(s, sA, sB, t);
          vec3 pi = evalHalo(s, sA, sB, t);
          float sum = max(0.0001, uFan + uHourglass + uHalo);
          return (pf * uFan + ph * uHourglass + pi * uHalo) / sum;
        }

        void main() {
          float s = position.x;
          float side = position.y;
          float sEff = s * mix(0.02, 1.0, uIntro);

          // Sample neighbour positions to compute camera-facing ribbon normal
          vec3 p0 = evalCurve(sEff, aSeedA, aSeedB, uTime);
          vec3 pPrev = evalCurve(max(0.0, sEff - 0.018), aSeedA, aSeedB, uTime);
          vec3 pNext = evalCurve(min(1.0, sEff + 0.018), aSeedA, aSeedB, uTime);

          vec4 mv0 = modelViewMatrix * vec4(p0, 1.0);
          vec4 mvPrev = modelViewMatrix * vec4(pPrev, 1.0);
          vec4 mvNext = modelViewMatrix * vec4(pNext, 1.0);

          vec2 sc0 = mv0.xy / max(0.25, -mv0.z);
          vec2 scDir = (mvNext.xy / max(0.25, -mvNext.z)) - (mvPrev.xy / max(0.25, -mvPrev.z));
          float dirLen = length(scDir);
          vec2 tangent = dirLen > 0.00001 ? scDir / dirLen : vec2(1.0, 0.0);
          vec2 normal = vec2(-tangent.y, tangent.x);

          // Subtle depth-of-field width expansion when far from focus plane
          float focusZ = -6.0;
          float dof = abs(mv0.z - focusZ) * 0.006;
          float baseWidth = mix(0.007, 0.022, aSeedA.y) * (1.0 + uHourglass * 0.16);
          float halfWidth = baseWidth + dof;

          vec4 viewPos = mv0;
          viewPos.xy += normal * side * halfWidth * max(1.0, -mv0.z * 0.16);

          gl_Position = projectionMatrix * viewPos;

          vAcross = side;
          vAlong = s;
          vBright = mix(0.45, 1.35, aSeedA.w);
          // Progressive arc-length reveal during intro
          float strandStart = aSeedB.y * 0.35;
          vReveal = smoothstep(strandStart, strandStart + 0.55, uIntro);
          // Soft tip and base fades so strands melt into obsidian
          vTipFade = smoothstep(0.0, 0.08, s) * (1.0 - smoothstep(0.84, 1.0, s));
          // Slight attenuation when broadened by DoF
          vBright *= baseWidth / max(baseWidth, halfWidth * 0.9);
          // Suppress unused warning cleanly
          vBright *= 0.95 + 0.05 * sign(sc0.x + 10.0);
        }
      `,
      fragmentShader: /* glsl */ `
        uniform float uOpacity;
        uniform float uFan;
        uniform float uHourglass;
        uniform float uHalo;
        uniform vec3 uColorCore;
        uniform vec3 uColorGold;
        uniform vec3 uColorDeep;

        varying float vAcross;
        varying float vAlong;
        varying float vBright;
        varying float vReveal;
        varying float vTipFade;

        void main() {
          float x = abs(vAcross);
          float body = exp(-x * x * 3.0);
          float core = exp(-x * x * 18.0);

          // Hot ivory near waist/origin, warm gold mid, deep bronze at outer tails
          float waist = 1.0 - abs(vAlong * 2.0 - 1.0);
          float heat = mix(1.0 - vAlong * 0.85, waist * 0.95, uHourglass);
          heat = mix(heat, 1.0 - vAlong * 0.72, uHalo);

          vec3 col = mix(uColorDeep, uColorGold, smoothstep(0.08, 0.58, heat));
          col = mix(col, uColorCore, core * 0.85 + smoothstep(0.75, 1.0, heat) * 0.45);

          float intensity = (body * 0.16 + core * 0.34) * vBright * vReveal * vTipFade * uOpacity;
          vec3 finalCol = col * intensity;
          // Filmic exponential tone curve prevents clipping to flat white
          finalCol = vec3(1.0) - exp(-finalCol * 0.88);

          gl_FragColor = vec4(finalCol, 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }
      `,
    })
  );

  const strandsMesh = new THREE.Mesh(geometry, material);
  strandsMesh.frustumCulled = false;
  group.add(strandsMesh);

  // Soft depth-of-field golden bokeh discs
  const bokehGeo = tracker.track(new THREE.BufferGeometry());
  const bokehPos = new Float32Array(BOKEH_COUNT * 3);
  const bokehSize = new Float32Array(BOKEH_COUNT);
  const bokehPhase = new Float32Array(BOKEH_COUNT);

  for (let i = 0; i < BOKEH_COUNT; i++) {
    bokehPos[i * 3] = (rand() - 0.5) * 11.5;
    bokehPos[i * 3 + 1] = (rand() - 0.5) * 6.5;
    bokehPos[i * 3 + 2] = -1.5 - rand() * 3.8;
    bokehSize[i] = 18 + Math.pow(rand(), 2) * 118;
    bokehPhase[i] = rand() * Math.PI * 2;
  }

  bokehGeo.setAttribute("position", new THREE.BufferAttribute(bokehPos, 3));
  bokehGeo.setAttribute("aSize", new THREE.BufferAttribute(bokehSize, 1));
  bokehGeo.setAttribute("aPhase", new THREE.BufferAttribute(bokehPhase, 1));

  const bokehUniforms = {
    uTime: { value: 0 },
    uOpacity: { value: 0 },
    uPixelRatio: { value: Math.min(window.devicePixelRatio || 1, 2) },
    uColor: { value: new THREE.Color(0xe7bd64) },
  };

  const bokehMat = tracker.track(
    new THREE.ShaderMaterial({
      uniforms: bokehUniforms,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      vertexShader: /* glsl */ `
        attribute float aSize;
        attribute float aPhase;
        uniform float uTime;
        uniform float uPixelRatio;
        varying float vTwinkle;
        void main() {
          vec3 p = position;
          p.y += sin(uTime * 0.28 + aPhase) * 0.22;
          p.x += cos(uTime * 0.19 + aPhase * 1.3) * 0.18;
          vec4 mv = modelViewMatrix * vec4(p, 1.0);
          gl_Position = projectionMatrix * mv;
          gl_PointSize = clamp(aSize * uPixelRatio * (5.5 / max(1.0, -mv.z)), 4.0, 140.0);
          vTwinkle = 0.55 + 0.45 * sin(uTime * 0.7 + aPhase);
        }
      `,
      fragmentShader: /* glsl */ `
        uniform float uOpacity;
        uniform vec3 uColor;
        varying float vTwinkle;
        void main() {
          vec2 c = gl_PointCoord - 0.5;
          float d = length(c) * 2.0;
          if (d > 1.0) discard;
          float disc = smoothstep(1.0, 0.25, d) * 0.14;
          float rim = smoothstep(0.95, 0.72, d) * smoothstep(0.55, 0.78, d) * 0.08;
          gl_FragColor = vec4(uColor * (disc + rim) * vTwinkle * uOpacity, 1.0);
        }
      `,
    })
  );

  const bokehPoints = new THREE.Points(bokehGeo, bokehMat);
  bokehPoints.frustumCulled = false;
  group.add(bokehPoints);

  // Fine drifting gold dust embers throughout the entire experience
  const dustGeo = tracker.track(new THREE.BufferGeometry());
  const dustPos = new Float32Array(DUST_COUNT * 3);
  const dustSpeed = new Float32Array(DUST_COUNT);
  const dustPhase = new Float32Array(DUST_COUNT);

  for (let i = 0; i < DUST_COUNT; i++) {
    dustPos[i * 3] = (rand() - 0.5) * 14.0;
    dustPos[i * 3 + 1] = (rand() - 0.5) * 8.0;
    dustPos[i * 3 + 2] = (rand() - 0.5) * 6.0 - 0.8;
    dustSpeed[i] = 0.12 + rand() * 0.28;
    dustPhase[i] = rand() * Math.PI * 2;
  }

  dustGeo.setAttribute("position", new THREE.BufferAttribute(dustPos, 3));
  dustGeo.setAttribute("aSpeed", new THREE.BufferAttribute(dustSpeed, 1));
  dustGeo.setAttribute("aPhase", new THREE.BufferAttribute(dustPhase, 1));

  const dustUniforms = {
    uTime: { value: 0 },
    uPixelRatio: { value: Math.min(window.devicePixelRatio || 1, 2) },
    uColor: { value: new THREE.Color(0xf7e6c4) },
    uOpacity: { value: 0.75 },
  };

  const dustMat = tracker.track(
    new THREE.ShaderMaterial({
      uniforms: dustUniforms,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      vertexShader: /* glsl */ `
        attribute float aSpeed;
        attribute float aPhase;
        uniform float uTime;
        uniform float uPixelRatio;
        varying float vAlpha;
        void main() {
          vec3 p = position;
          p.y = mod(p.y + uTime * aSpeed + 4.0, 8.0) - 4.0;
          p.x += sin(uTime * 0.35 + aPhase) * 0.25;
          vec4 mv = modelViewMatrix * vec4(p, 1.0);
          gl_Position = projectionMatrix * mv;
          gl_PointSize = clamp(2.8 * uPixelRatio * (5.2 / max(1.0, -mv.z)), 1.5, 6.5);
          float edgeY = smoothstep(-4.0, -2.5, p.y) * (1.0 - smoothstep(2.5, 4.0, p.y));
          vAlpha = edgeY * (0.45 + 0.55 * sin(uTime * 1.4 + aPhase * 3.0));
        }
      `,
      fragmentShader: /* glsl */ `
        uniform vec3 uColor;
        uniform float uOpacity;
        varying float vAlpha;
        void main() {
          vec2 c = gl_PointCoord - 0.5;
          float d = length(c) * 2.0;
          if (d > 1.0) discard;
          float glow = exp(-d * d * 4.5);
          gl_FragColor = vec4(uColor * glow * vAlpha * uOpacity, 1.0);
        }
      `,
    })
  );

  const dustPoints = new THREE.Points(dustGeo, dustMat);
  dustPoints.frustumCulled = false;
  group.add(dustPoints);

  return {
    group,
    update({ time, introProgress, storyProgress, pointerX, pointerY, aspect, reducedMotion }) {
      const animTime = reducedMotion ? 0.6 : time;
      const p = clamp(storyProgress, 0, 1);

      uniforms.uTime.value = animTime;
      uniforms.uIntro.value = reducedMotion ? 1.0 : clamp(introProgress, 0.05, 1.0);
      uniforms.uFan.value = fanWeightTrack(p);
      uniforms.uHourglass.value = hourglassWeightTrack(p);
      uniforms.uHalo.value = haloWeightTrack(p);
      uniforms.uOpacity.value = globalOpacityTrack(p);
      uniforms.uTwist.value = 1.45 + smoothstep(0.18, 0.36, p) * 1.15;
      uniforms.uPointer.value.set(reducedMotion ? 0 : pointerX, reducedMotion ? 0 : pointerY);
      uniforms.uAspect.value = aspect;

      bokehUniforms.uTime.value = animTime;
      bokehUniforms.uPixelRatio.value = Math.min(window.devicePixelRatio || 1, 2);
      const bokehFade =
        smoothstep(0.25, 0.85, introProgress) * (1.0 - smoothstep(0.32, 0.5, p) * 0.55);
      bokehUniforms.uOpacity.value = bokehFade * (reducedMotion ? 0.5 : 0.85);

      dustUniforms.uTime.value = animTime;
      dustUniforms.uPixelRatio.value = Math.min(window.devicePixelRatio || 1, 2);
      dustUniforms.uOpacity.value = smoothstep(0.1, 0.6, introProgress) * 0.65;
    },
  };
}
