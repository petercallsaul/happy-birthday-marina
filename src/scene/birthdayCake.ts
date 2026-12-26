import * as THREE from "three";
import { clamp, mulberry32, smoothstep } from "./math";
import type { ResourceTracker } from "./resourceTracker";

const SPARK_COUNT = 600;
const SMOKE_COUNT = 22;

export interface BirthdayCakeSystem {
  group: THREE.Group;
  hitMeshes: THREE.Object3D[];
  isLit: () => boolean;
  setBreathLevel: (level: number) => void;
  extinguish: () => void;
  relight: () => void;
  update: (opts: {
    dt: number;
    time: number;
    storyProgress: number;
    pointerX: number;
    pointerY: number;
    aspect: number;
    reducedMotion: boolean;
  }) => void;
}

export function createBirthdayCakeSystem(tracker: ResourceTracker): BirthdayCakeSystem {
  const group = new THREE.Group();
  group.name = "BirthdayCakeStage";

  const rig = new THREE.Group();
  group.add(rig);

  // Materials — matte ivory porcelain & brushed champagne brass
  const brassMat = tracker.track(
    new THREE.MeshPhysicalMaterial({
      color: new THREE.Color(0xc99f4c),
      metalness: 0.88,
      roughness: 0.26,
      clearcoat: 0.28,
      clearcoatRoughness: 0.3,
    })
  );

  const ivoryMat = tracker.track(
    new THREE.MeshPhysicalMaterial({
      color: new THREE.Color(0xefe8dc),
      roughness: 0.58,
      metalness: 0.02,
      sheen: 0.3,
      sheenColor: new THREE.Color(0xf7e6c4),
      sheenRoughness: 0.65,
    })
  );

  const glazeMat = tracker.track(
    new THREE.MeshPhysicalMaterial({
      color: new THREE.Color(0xf6f0e6),
      roughness: 0.24,
      metalness: 0.04,
      clearcoat: 0.72,
      clearcoatRoughness: 0.2,
    })
  );

  const waxMat = tracker.track(
    new THREE.MeshPhysicalMaterial({
      color: new THREE.Color(0xf5ead2),
      roughness: 0.42,
      metalness: 0.0,
      sheen: 0.35,
      sheenColor: new THREE.Color(0xe7bd64),
    })
  );

  // Sculptural pedestal stand
  const pedestalFoot = new THREE.Mesh(tracker.track(new THREE.CylinderGeometry(0.55, 0.78, 0.14, 48)), brassMat);
  pedestalFoot.position.y = -1.16;
  rig.add(pedestalFoot);

  const pedestalStem = new THREE.Mesh(tracker.track(new THREE.CylinderGeometry(0.16, 0.26, 0.46, 36)), brassMat);
  pedestalStem.position.y = -0.88;
  rig.add(pedestalStem);

  const plate = new THREE.Mesh(tracker.track(new THREE.CylinderGeometry(1.56, 1.48, 0.09, 64)), brassMat);
  plate.position.y = -0.62;
  rig.add(plate);

  // Bottom cake tier
  const tier1 = new THREE.Mesh(tracker.track(new THREE.CylinderGeometry(1.18, 1.22, 0.78, 64)), ivoryMat);
  tier1.position.y = -0.18;
  rig.add(tier1);

  const tier1Cap = new THREE.Mesh(tracker.track(new THREE.TorusGeometry(1.16, 0.055, 16, 64)), glazeMat);
  tier1Cap.rotation.x = Math.PI / 2;
  tier1Cap.position.y = 0.2;
  rig.add(tier1Cap);

  const tier1GoldRing = new THREE.Mesh(tracker.track(new THREE.TorusGeometry(1.22, 0.018, 12, 72)), brassMat);
  tier1GoldRing.rotation.x = Math.PI / 2;
  tier1GoldRing.position.y = -0.52;
  rig.add(tier1GoldRing);

  // Top cake tier
  const tier2 = new THREE.Mesh(tracker.track(new THREE.CylinderGeometry(0.82, 0.85, 0.64, 64)), ivoryMat);
  tier2.position.y = 0.54;
  rig.add(tier2);

  const tier2Cap = new THREE.Mesh(tracker.track(new THREE.TorusGeometry(0.80, 0.048, 16, 64)), glazeMat);
  tier2Cap.rotation.x = Math.PI / 2;
  tier2Cap.position.y = 0.84;
  rig.add(tier2Cap);

  const tier2GoldRing = new THREE.Mesh(tracker.track(new THREE.TorusGeometry(0.85, 0.016, 12, 64)), brassMat);
  tier2GoldRing.rotation.x = Math.PI / 2;
  tier2GoldRing.position.y = 0.24;
  rig.add(tier2GoldRing);

  // Delicate pearl-brass beads along top edge
  const beadGeo = tracker.track(new THREE.SphereGeometry(0.036, 14, 14));
  const beadCount = 24;
  const beads = new THREE.InstancedMesh(beadGeo, brassMat, beadCount);
  const dummy = new THREE.Object3D();
  for (let i = 0; i < beadCount; i++) {
    const a = (i / beadCount) * Math.PI * 2;
    dummy.position.set(Math.cos(a) * 0.72, 0.885, Math.sin(a) * 0.72);
    dummy.scale.setScalar(1);
    dummy.updateMatrix();
    beads.setMatrixAt(i, dummy.matrix);
  }
  beads.instanceMatrix.needsUpdate = true;
  rig.add(beads);

  // Orbiting hairline brass ring framing the cake softly
  const haloRing = new THREE.Mesh(tracker.track(new THREE.TorusGeometry(2.05, 0.008, 8, 96)), brassMat);
  haloRing.position.y = 0.52;
  haloRing.rotation.set(1.22, 0.2, 0.15);
  rig.add(haloRing);

  // Candle holder, tall slender candle & wick
  const candleCup = new THREE.Mesh(tracker.track(new THREE.CylinderGeometry(0.11, 0.14, 0.08, 28)), brassMat);
  candleCup.position.y = 0.9;
  rig.add(candleCup);

  const candle = new THREE.Mesh(tracker.track(new THREE.CylinderGeometry(0.068, 0.072, 0.82, 28)), waxMat);
  candle.position.y = 1.32;
  rig.add(candle);

  const wick = new THREE.Mesh(
    tracker.track(new THREE.CylinderGeometry(0.009, 0.011, 0.09, 10)),
    tracker.track(new THREE.MeshBasicMaterial({ color: 0x1a1410 }))
  );
  wick.position.y = 1.76;
  rig.add(wick);

  // Invisible larger hit target around candle & flame for effortless click/tap
  const hitGeo = tracker.track(new THREE.CylinderGeometry(0.55, 0.55, 1.4, 16));
  const hitMat = tracker.track(new THREE.MeshBasicMaterial({ visible: false }));
  const hitCandle = new THREE.Mesh(hitGeo, hitMat);
  hitCandle.position.y = 1.75;
  hitCandle.userData.interactive = "candle";
  rig.add(hitCandle);

  // Custom GLSL volumetric candle flame
  const flameUniforms = {
    uTime: { value: 0 },
    uIntensity: { value: 1 },
    uBend: { value: 0 },
  };

  const flameMat = tracker.track(
    new THREE.ShaderMaterial({
      uniforms: flameUniforms,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      vertexShader: /* glsl */ `
        uniform float uTime;
        uniform float uBend;
        varying vec2 vUv;
        void main() {
          vUv = uv;
          vec3 p = position;
          float h = clamp((p.y + 0.28) / 0.56, 0.0, 1.0);
          float sway = sin(uTime * 6.5) * 0.025 + sin(uTime * 11.3) * 0.012;
          p.x += (sway + uBend * 0.28) * h * h;
          p.z += cos(uTime * 4.8) * 0.015 * h * h;
          // Taper gracefully into a teardrop tip
          float taper = sin(h * 3.14159) * (1.0 - 0.35 * h);
          p.xz *= taper * 1.15;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        uniform float uTime;
        uniform float uIntensity;
        varying vec2 vUv;
        void main() {
          float y = vUv.y;
          float flick = 0.9 + 0.1 * sin(uTime * 16.0);
          // Core white-gold -> champagne -> soft amber tip
          vec3 inner = vec3(1.0, 0.96, 0.84);
          vec3 mid = vec3(0.98, 0.72, 0.26);
          vec3 outer = vec3(0.88, 0.38, 0.08);
          vec3 col = mix(inner, mid, smoothstep(0.18, 0.62, y));
          col = mix(col, outer, smoothstep(0.55, 0.96, y));
          float alpha = smoothstep(0.0, 0.15, y) * (1.0 - smoothstep(0.75, 1.0, y));
          gl_FragColor = vec4(col * 1.8 * alpha * uIntensity * flick, alpha * uIntensity);
        }
      `,
    })
  );

  const flameMesh = new THREE.Mesh(tracker.track(new THREE.CylinderGeometry(0.11, 0.09, 0.56, 20, 16, true)), flameMat);
  flameMesh.position.y = 2.02;
  rig.add(flameMesh);

  // Inner bright billboard glow sprite around flame
  const glowCanvas = document.createElement("canvas");
  glowCanvas.width = 128;
  glowCanvas.height = 128;
  const gctx = glowCanvas.getContext("2d");
  if (gctx) {
    const grad = gctx.createRadialGradient(64, 64, 2, 64, 64, 62);
    grad.addColorStop(0, "rgba(255, 240, 200, 0.95)");
    grad.addColorStop(0.32, "rgba(231, 189, 100, 0.48)");
    grad.addColorStop(0.7, "rgba(180, 102, 28, 0.12)");
    grad.addColorStop(1, "rgba(0, 0, 0, 0)");
    gctx.fillStyle = grad;
    gctx.fillRect(0, 0, 128, 128);
  }
  const glowTex = tracker.track(new THREE.CanvasTexture(glowCanvas));
  glowTex.colorSpace = THREE.SRGBColorSpace;
  const glowSpriteMat = tracker.track(
    new THREE.SpriteMaterial({
      map: glowTex,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      opacity: 0.85,
    })
  );
  const flameGlow = new THREE.Sprite(glowSpriteMat);
  flameGlow.position.set(0, 2.0, 0);
  flameGlow.scale.set(1.45, 1.45, 1);
  rig.add(flameGlow);

  // Warm oscillating PointLight attached directly to flame
  const flameLight = new THREE.PointLight(0xffcb78, 14, 12, 2);
  flameLight.position.set(0, 2.2, 0.25);
  rig.add(flameLight);

  // 600 GPU-instanced celebration sparks on extinguish
  const rand = mulberry32(7731);
  const sparkGeo = tracker.track(new THREE.BufferGeometry());
  const sparkPositions = new Float32Array(SPARK_COUNT * 3);
  const sparkVel = new Float32Array(SPARK_COUNT * 3);
  const sparkLife = new Float32Array(SPARK_COUNT);
  const sparkMaxLife = new Float32Array(SPARK_COUNT);
  const sparkAlpha = new Float32Array(SPARK_COUNT);

  sparkGeo.setAttribute("position", new THREE.BufferAttribute(sparkPositions, 3));
  sparkGeo.setAttribute("aAlpha", new THREE.BufferAttribute(sparkAlpha, 1));

  const sparkUniforms = {
    uPixelRatio: { value: Math.min(window.devicePixelRatio || 1, 2) },
    uColorCore: { value: new THREE.Color(0xf7e6c4) },
    uColorGold: { value: new THREE.Color(0xe7bd64) },
  };

  const sparkMat = tracker.track(
    new THREE.ShaderMaterial({
      uniforms: sparkUniforms,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      vertexShader: /* glsl */ `
        attribute float aAlpha;
        uniform float uPixelRatio;
        varying float vAlpha;
        void main() {
          vAlpha = aAlpha;
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          gl_Position = projectionMatrix * mv;
          gl_PointSize = clamp((7.5 + aAlpha * 14.0) * uPixelRatio * (5.8 / max(1.0, -mv.z)), 2.5, 26.0);
        }
      `,
      fragmentShader: /* glsl */ `
        uniform vec3 uColorCore;
        uniform vec3 uColorGold;
        varying float vAlpha;
        void main() {
          if (vAlpha <= 0.005) discard;
          vec2 c = gl_PointCoord - 0.5;
          float d = length(c) * 2.0;
          if (d > 1.0) discard;
          float g = exp(-d * d * 4.2);
          vec3 col = mix(uColorGold, uColorCore, g);
          gl_FragColor = vec4(col * g * vAlpha * 2.15, g * vAlpha);
        }
      `,
    })
  );

  const sparks = new THREE.Points(sparkGeo, sparkMat);
  sparks.frustumCulled = false;
  rig.add(sparks);

  // Subtle curling smoke wisps when candle goes out
  const smokeGeo = tracker.track(new THREE.BufferGeometry());
  const smokePos = new Float32Array(SMOKE_COUNT * 3);
  const smokeAlpha = new Float32Array(SMOKE_COUNT);
  const smokeAge = new Float32Array(SMOKE_COUNT);
  smokeGeo.setAttribute("position", new THREE.BufferAttribute(smokePos, 3));
  smokeGeo.setAttribute("aAlpha", new THREE.BufferAttribute(smokeAlpha, 1));

  const smokeMat = tracker.track(
    new THREE.ShaderMaterial({
      uniforms: { uPixelRatio: { value: Math.min(window.devicePixelRatio || 1, 2) } },
      transparent: true,
      depthWrite: false,
      vertexShader: /* glsl */ `
        attribute float aAlpha;
        uniform float uPixelRatio;
        varying float vAlpha;
        void main() {
          vAlpha = aAlpha;
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          gl_Position = projectionMatrix * mv;
          gl_PointSize = clamp((28.0 + (1.0 - aAlpha) * 44.0) * uPixelRatio * (4.5 / max(1.0, -mv.z)), 8.0, 96.0);
        }
      `,
      fragmentShader: /* glsl */ `
        varying float vAlpha;
        void main() {
          if (vAlpha <= 0.005) discard;
          float d = length(gl_PointCoord - 0.5) * 2.0;
          if (d > 1.0) discard;
          float puff = smoothstep(1.0, 0.1, d);
          gl_FragColor = vec4(0.84, 0.8, 0.74, puff * vAlpha * 0.22);
        }
      `,
    })
  );
  const smokePoints = new THREE.Points(smokeGeo, smokeMat);
  smokePoints.frustumCulled = false;
  rig.add(smokePoints);

  let lit = true;
  let breathLevel = 0;
  let flameOpacity = 1;
  let smokeTimer = 0;

  function fireSparks(): void {
    for (let i = 0; i < SPARK_COUNT; i++) {
      const theta = rand() * Math.PI * 2;
      const phi = Math.acos(2 * rand() - 1) * 0.75;
      const speed = 1.4 + rand() * 3.8;
      sparkPositions[i * 3] = (rand() - 0.5) * 0.06;
      sparkPositions[i * 3 + 1] = 1.98 + (rand() - 0.5) * 0.08;
      sparkPositions[i * 3 + 2] = (rand() - 0.5) * 0.06;

      sparkVel[i * 3] = Math.sin(phi) * Math.cos(theta) * speed * 1.15;
      sparkVel[i * 3 + 1] = Math.abs(Math.cos(phi)) * speed * 1.25 + 1.35;
      sparkVel[i * 3 + 2] = Math.sin(phi) * Math.sin(theta) * speed * 1.15;

      sparkMaxLife[i] = 2.8 + rand() * 2.2;
      sparkLife[i] = sparkMaxLife[i];
      sparkAlpha[i] = 1;
    }
    sparkGeo.attributes.position.needsUpdate = true;
    sparkGeo.attributes.aAlpha.needsUpdate = true;
  }

  function resetSmoke(): void {
    smokeTimer = 3.6;
    for (let i = 0; i < SMOKE_COUNT; i++) {
      smokeAge[i] = -i * 0.1;
      smokePos[i * 3] = 0;
      smokePos[i * 3 + 1] = 1.82;
      smokePos[i * 3 + 2] = 0;
      smokeAlpha[i] = 0;
    }
  }

  return {
    group,
    hitMeshes: [hitCandle],
    isLit: () => lit,
    setBreathLevel(level) {
      breathLevel = clamp(level, 0, 1);
    },
    extinguish() {
      if (!lit) return;
      lit = false;
      breathLevel = 0;
      fireSparks();
      resetSmoke();
    },
    relight() {
      lit = true;
      breathLevel = 0;
      smokeTimer = 0;
    },
    update({ dt, time, storyProgress, pointerX, pointerY, aspect, reducedMotion }) {
      const enter = smoothstep(0.64, 0.71, storyProgress);
      const exit = 1.0 - smoothstep(0.83, 0.89, storyProgress);
      const vis = clamp(enter * exit, 0, 1);

      group.visible = vis > 0.008;
      if (!group.visible) return;

      const isMobile = aspect < 1.0;
      const scale = isMobile ? clamp(aspect * 0.9, 0.52, 0.72) : 0.62;
      rig.scale.setScalar(scale * (0.9 + 0.1 * vis));
      rig.position.set(0, isMobile ? -0.34 : -0.26, (1.0 - vis) * -1.6);

      // Gentle cinematic rotation + subtle pointer follow
      const targetRotY = (reducedMotion ? 0.2 : time * 0.16) + pointerX * 0.28;
      const targetRotX = 0.08 + pointerY * 0.08;
      rig.rotation.y += (targetRotY - rig.rotation.y) * Math.min(1, dt * 4.0);
      rig.rotation.x += (targetRotX - rig.rotation.x) * Math.min(1, dt * 4.0);
      haloRing.rotation.z = reducedMotion ? 0.15 : time * 0.12;

      // Flame intensity & light physics
      const targetFlame = lit ? 1.0 - breathLevel * 0.35 : 0.0;
      flameOpacity += (targetFlame - flameOpacity) * Math.min(1, dt * 9.0);
      flameUniforms.uTime.value = reducedMotion ? 0.4 : time;
      flameUniforms.uIntensity.value = flameOpacity * vis;
      flameUniforms.uBend.value = lit ? breathLevel : 0;

      const flicker = reducedMotion ? 1 : 0.9 + 0.1 * Math.sin(time * 13.0) + 0.05 * Math.cos(time * 23.0);
      flameLight.intensity = 14 * flameOpacity * vis * flicker;
      glowSpriteMat.opacity = 0.82 * flameOpacity * vis * flicker;
      flameGlow.scale.setScalar(1.32 + 0.18 * flicker);
      flameMesh.visible = flameOpacity > 0.01;
      flameGlow.visible = flameOpacity > 0.01;

      // Update sparks
      let sparkDirty = false;
      for (let i = 0; i < SPARK_COUNT; i++) {
        if (sparkLife[i] <= 0) continue;
        sparkDirty = true;
        sparkLife[i] -= dt;
        const norm = clamp(sparkLife[i] / Math.max(0.001, sparkMaxLife[i]), 0, 1);

        sparkPositions[i * 3] += sparkVel[i * 3] * dt;
        sparkPositions[i * 3 + 1] += sparkVel[i * 3 + 1] * dt;
        sparkPositions[i * 3 + 2] += sparkVel[i * 3 + 2] * dt;

        // Soft drag + gentle upward drift / gravity balance
        sparkVel[i * 3] *= Math.exp(-dt * 1.45);
        sparkVel[i * 3 + 2] *= Math.exp(-dt * 1.45);
        sparkVel[i * 3 + 1] -= dt * 1.25;
        sparkAlpha[i] = norm * norm * vis;
      }
      if (sparkDirty) {
        sparkGeo.attributes.position.needsUpdate = true;
        sparkGeo.attributes.aAlpha.needsUpdate = true;
        sparkUniforms.uPixelRatio.value = Math.min(window.devicePixelRatio || 1, 2);
      }

      // Update smoke curl
      if (smokeTimer > 0) {
        smokeTimer -= dt;
        for (let i = 0; i < SMOKE_COUNT; i++) {
          smokeAge[i] += dt;
          if (smokeAge[i] < 0) {
            smokeAlpha[i] = 0;
            continue;
          }
          const t = smokeAge[i];
          smokePos[i * 3] = Math.sin(t * 2.8 + i) * 0.16 * (1 + t * 0.4) + 0.12 * t;
          smokePos[i * 3 + 1] = 1.82 + t * 0.62;
          smokePos[i * 3 + 2] = Math.cos(t * 2.2 + i) * 0.08;
          smokeAlpha[i] = clamp(Math.sin(clamp(t / 2.2, 0, 1) * Math.PI), 0, 1) * vis;
        }
        smokeGeo.attributes.position.needsUpdate = true;
        smokeGeo.attributes.aAlpha.needsUpdate = true;
        smokeMat.uniforms.uPixelRatio.value = Math.min(window.devicePixelRatio || 1, 2);
      } else {
        for (let i = 0; i < SMOKE_COUNT; i++) smokeAlpha[i] = 0;
        smokeGeo.attributes.aAlpha.needsUpdate = true;
      }
    },
  };
}
