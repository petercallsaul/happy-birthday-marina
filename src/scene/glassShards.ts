import * as THREE from "three";
import { clamp, easeInCubic, easeOutBack, mulberry32, smoothstep } from "./math";
import type { ResourceTracker } from "./resourceTracker";

interface ShardDef {
  id: string;
  points: ReadonlyArray<readonly [number, number]>;
  velocity: THREE.Vector3;
  spinAxis: THREE.Vector3;
  spinAmount: number;
  stagger: number;
}

interface ShardRuntime {
  def: ShardDef;
  group: THREE.Group;
  glassMat: THREE.MeshPhysicalMaterial;
  faceMat: THREE.MeshBasicMaterial;
  center: THREE.Vector2;
  hoverLift: number;
  hoverVel: number;
  hoverTiltX: number;
  hoverTiltY: number;
  glowUniform: { value: THREE.Vector2 };
  glowStrengthUniform: { value: number };
}

const PANEL_W = 5.4;
const PANEL_H = 3.1;
const GAP = 0.09;
const DEPTH = 0.14;

/**
 * Five smoked-glass polygons measured from the facet-glass layout,
 * shifted strictly to warm charcoal + champagne-gold brass iridescence.
 */
function buildShardDefs(): ShardDef[] {
  const rand = mulberry32(9904);
  const toWorld = (u: number, v: number): [number, number] => [
    (u - 0.5) * PANEL_W,
    (0.5 - v) * PANEL_H,
  ];

  // Outer perimeter & inner junctions (panel-normalized coordinates)
  const TL = toWorld(0, 0);
  const TR = toWorld(1, 0);
  const BL = toWorld(0, 1);
  const BR = toWorld(1, 1);
  const tAB = toWorld(0.24, 0);
  const tBC = toWorld(0.53, 0);
  const tCE = toWorld(0.82, 0);
  const bAD = toWorld(0.32, 1);
  const bDE = toWorld(0.81, 1);
  const J0 = toWorld(0.36, 0.68);
  const J1 = toWorld(0.49, 0.54);
  const J2 = toWorld(0.73, 0.44);

  const raw: Array<{ id: string; pts: Array<[number, number]>; outDir: [number, number] }> = [
    { id: "shard-a", pts: [TL, tAB, J0, bAD, BL], outDir: [-2.8, -0.6] },
    { id: "shard-b", pts: [tAB, tBC, J1, J0], outDir: [-0.9, 1.5] },
    { id: "shard-c", pts: [tBC, tCE, J2, J1], outDir: [0.8, 1.7] },
    { id: "shard-d", pts: [J0, J1, J2, bDE, bAD], outDir: [0.4, -1.9] },
    { id: "shard-e", pts: [tCE, TR, BR, bDE, J2], outDir: [3.0, 0.3] },
  ];

  return raw.map((entry, idx) => {
    const axis = new THREE.Vector3(rand() - 0.5, rand() - 0.5, rand() - 0.5).normalize();
    return {
      id: entry.id,
      points: entry.pts,
      velocity: new THREE.Vector3(entry.outDir[0], entry.outDir[1], 2.4 + rand() * 1.4),
      spinAxis: axis,
      spinAmount: 1.9 + rand() * 1.3,
      stagger: idx * 0.045,
    };
  });
}

function insetPolygon(pts: ReadonlyArray<readonly [number, number]>, amount: number): THREE.Vector2[] {
  let cx = 0;
  let cy = 0;
  for (const [x, y] of pts) {
    cx += x;
    cy += y;
  }
  cx /= pts.length;
  cy /= pts.length;

  return pts.map(([x, y]) => {
    const dx = x - cx;
    const dy = y - cy;
    const len = Math.max(0.001, Math.hypot(dx, dy));
    const scale = Math.max(0.2, (len - amount) / len);
    return new THREE.Vector2(cx + dx * scale, cy + dy * scale);
  });
}

function createRoundedShape(vertices: THREE.Vector2[], radius: number): THREE.Shape {
  const shape = new THREE.Shape();
  const n = vertices.length;
  for (let i = 0; i < n; i++) {
    const prev = vertices[(i - 1 + n) % n];
    const curr = vertices[i];
    const next = vertices[(i + 1) % n];

    const v1 = new THREE.Vector2().subVectors(prev, curr);
    const v2 = new THREE.Vector2().subVectors(next, curr);
    const l1 = v1.length();
    const l2 = v2.length();
    const r = Math.min(radius, l1 * 0.25, l2 * 0.25);

    v1.normalize().multiplyScalar(r);
    v2.normalize().multiplyScalar(r);

    const pStart = new THREE.Vector2().addVectors(curr, v1);
    const pEnd = new THREE.Vector2().addVectors(curr, v2);

    if (i === 0) shape.moveTo(pStart.x, pStart.y);
    else shape.lineTo(pStart.x, pStart.y);
    shape.quadraticCurveTo(curr.x, curr.y, pEnd.x, pEnd.y);
  }
  shape.closePath();
  return shape;
}

function createShardTypographyTexture(): THREE.CanvasTexture {
  const w = 1440;
  const h = Math.round((PANEL_H / PANEL_W) * w);
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d");

  if (ctx) {
    ctx.clearRect(0, 0, w, h);

    // Subtle internal warm brass hairline frame
    ctx.strokeStyle = "rgba(247, 230, 196, 0.14)";
    ctx.lineWidth = 2;
    ctx.strokeRect(42, 42, w - 84, h - 84);

    // Left-aligned editorial typography printed across the glass seams
    ctx.fillStyle = "rgba(231, 189, 100, 0.85)";
    ctx.font = '500 22px "DM Mono", monospace';
    ctx.letterSpacing = "4px";
    ctx.fillText("FOR MISS MARINA", 86, 138);

    ctx.fillStyle = "#f5f0e8";
    ctx.font = '400 132px "Instrument Serif", Georgia, serif';
    ctx.fillText("Words worth", 82, 315);
    ctx.fillStyle = "#f7e6c4";
    ctx.font = 'italic 400 136px "Instrument Serif", Georgia, serif';
    ctx.fillText("keeping.", 82, 455);

    ctx.fillStyle = "rgba(245, 240, 232, 0.72)";
    ctx.font = '400 25px "Manrope", sans-serif';
    ctx.fillText("Four small notes sealed", 86, 540);
    ctx.fillText("in warm smoked glass.", 86, 576);
    ctx.fillText("Patience, clarity, care.", 86, 612);

    ctx.fillStyle = "rgba(245, 240, 232, 0.45)";
    ctx.font = '400 18px "DM Mono", monospace';
    ctx.fillText("STEADY GUIDANCE", 86, h - 84);
    ctx.fillText("LASTING MARK", w - 265, h - 84);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

export interface GlassShardsSystem {
  group: THREE.Group;
  hitMeshes: THREE.Object3D[];
  isShattered: () => boolean;
  setShattered: (shattered: boolean, instant?: boolean) => void;
  update: (opts: {
    dt: number;
    time: number;
    storyProgress: number;
    pointerX: number;
    pointerY: number;
    hoveredMesh: THREE.Object3D | null;
    aspect: number;
    reducedMotion: boolean;
  }) => void;
}

export function createGlassShardsSystem(tracker: ResourceTracker): GlassShardsSystem {
  const group = new THREE.Group();
  group.name = "SmokedGlassShards";

  const slab = new THREE.Group();
  group.add(slab);

  const texture = tracker.track(createShardTypographyTexture());
  const defs = buildShardDefs();
  const shards: ShardRuntime[] = [];
  const hitMeshes: THREE.Object3D[] = [];

  // Re-draw typography once web fonts are ready so canvas displays Instrument Serif cleanly
  if (typeof document !== "undefined" && "fonts" in document) {
    document.fonts.ready.then(() => {
      const fresh = createShardTypographyTexture();
      texture.image = fresh.image;
      texture.needsUpdate = true;
      fresh.dispose();
    }).catch(() => {
      // Fallback font already drawn on initial texture
    });
  }

  for (const def of defs) {
    const inset = insetPolygon(def.points, GAP * 0.5);
    const shape = createRoundedShape(inset, 0.14);

    let cx = 0;
    let cy = 0;
    for (const v of inset) {
      cx += v.x;
      cy += v.y;
    }
    cx /= inset.length;
    cy /= inset.length;

    // Shift shape locally so shard pivots cleanly around its centroid
    const localPts = inset.map((v) => new THREE.Vector2(v.x - cx, v.y - cy));
    const localShape = createRoundedShape(localPts, 0.12);

    const extrudeGeo = tracker.track(
      new THREE.ExtrudeGeometry(localShape, {
        depth: DEPTH,
        bevelEnabled: true,
        bevelThickness: 0.032,
        bevelSize: 0.028,
        bevelSegments: 3,
      })
    );
    extrudeGeo.center();

    const glowUniform = { value: new THREE.Vector2(0, 0) };
    const glowStrengthUniform = { value: 0 };

    const glassMat = tracker.track(
      new THREE.MeshPhysicalMaterial({
        color: new THREE.Color(0x181410),
        roughness: 0.32,
        metalness: 0.15,
        clearcoat: 0.78,
        clearcoatRoughness: 0.12,
        iridescence: 0.58,
        iridescenceIOR: 1.32,
        iridescenceThicknessRange: [220, 580],
        reflectivity: 0.85,
      })
    );

    // Custom champagne-gold cursor sheen injected into PBR shader (zero lavender!)
    glassMat.customProgramCacheKey = () => "marina-gold-glass-v1";
    glassMat.onBeforeCompile = (shader) => {
      shader.uniforms.uGoldCursor = glowUniform;
      shader.uniforms.uGoldStrength = glowStrengthUniform;
      shader.vertexShader = shader.vertexShader
        .replace("#include <common>", "#include <common>\nvarying vec3 vWorldPosGlass;")
        .replace(
          "#include <worldpos_vertex>",
          "#include <worldpos_vertex>\nvWorldPosGlass = (modelMatrix * vec4(transformed, 1.0)).xyz;"
        );
      shader.fragmentShader = shader.fragmentShader
        .replace(
          "#include <common>",
          "#include <common>\nuniform vec2 uGoldCursor;\nuniform float uGoldStrength;\nvarying vec3 vWorldPosGlass;"
        )
        .replace(
          "#include <opaque_fragment>",
          `float gDist = length(vWorldPosGlass.xy - uGoldCursor);
           float gGlow = exp(-1.55 * gDist * gDist * 0.45) * uGoldStrength;
           outgoingLight += vec3(0.91, 0.74, 0.39) * 0.24 * gGlow;
           #include <opaque_fragment>`
        );
    };

    // Map planar UVs of the printed face to original panel coordinates
    const faceGeo = tracker.track(new THREE.ShapeGeometry(shape));
    const posAttr = faceGeo.getAttribute("position");
    const uvAttr = faceGeo.getAttribute("uv");
    for (let i = 0; i < posAttr.count; i++) {
      const wx = posAttr.getX(i);
      const wy = posAttr.getY(i);
      uvAttr.setXY(i, (wx + PANEL_W * 0.5) / PANEL_W, (wy + PANEL_H * 0.5) / PANEL_H);
    }
    // Recenter face vertices to match the extruded shard's local origin
    faceGeo.translate(-cx, -cy, DEPTH * 0.5 + 0.036);

    const faceMat = tracker.track(
      new THREE.MeshBasicMaterial({
        map: texture,
        transparent: true,
        opacity: 0.96,
        depthWrite: false,
      })
    );

    const shardGroup = new THREE.Group();
    shardGroup.name = def.id;
    shardGroup.position.set(cx, cy, 0);

    const bodyMesh = new THREE.Mesh(extrudeGeo, glassMat);
    bodyMesh.userData.shardId = def.id;
    const faceMesh = new THREE.Mesh(faceGeo, faceMat);
    faceMesh.userData.shardId = def.id;

    shardGroup.add(bodyMesh);
    shardGroup.add(faceMesh);
    slab.add(shardGroup);
    hitMeshes.push(bodyMesh);

    shards.push({
      def,
      group: shardGroup,
      glassMat,
      faceMat,
      center: new THREE.Vector2(cx, cy),
      hoverLift: 0,
      hoverVel: 0,
      hoverTiltX: 0,
      hoverTiltY: 0,
      glowUniform,
      glowStrengthUniform,
    });
  }

  let shatteredTarget = false;
  let shatterProgress = 0; // 0 = assembled, 1 = shattered outward
  const tmpQuat = new THREE.Quaternion();

  return {
    group,
    hitMeshes,
    isShattered: () => shatteredTarget,
    setShattered(next, instant = false) {
      shatteredTarget = next;
      if (instant) {
        shatterProgress = next ? 1 : 0;
      }
    },
    update({ dt, time, storyProgress, pointerX, pointerY, hoveredMesh, aspect, reducedMotion }) {
      // Visibility window: strictly isolated inside Chapter 3 (0.42 -> 0.60)
      const enter = smoothstep(0.41, 0.47, storyProgress);
      const exit = 1.0 - smoothstep(0.57, 0.62, storyProgress);
      const vis = clamp(enter * exit, 0, 1);

      group.visible = vis > 0.008;
      if (!group.visible) return;

      const isMobile = aspect < 1.0;
      const baseScale = isMobile ? clamp(aspect * 0.84, 0.44, 0.64) : clamp(0.7 + (aspect - 1.2) * 0.1, 0.68, 0.82);
      group.scale.setScalar(baseScale * (0.94 + 0.06 * vis));
      group.position.set(0, isMobile ? -0.32 : -0.58, (1.0 - vis) * -1.4);

      // Whole-slab subtle pointer tilt
      const tiltTargetY = reducedMotion ? -0.02 : pointerX * 0.12 - 0.02;
      const tiltTargetX = reducedMotion ? 0.015 : -pointerY * 0.085 + 0.015;
      const tiltLerp = 1.0 - Math.exp(-dt * 6.5);
      slab.rotation.y += (tiltTargetY - slab.rotation.y) * tiltLerp;
      slab.rotation.x += (tiltTargetX - slab.rotation.x) * tiltLerp;

      // Advance shatter transition
      if (reducedMotion) {
        shatterProgress = shatteredTarget ? 1 : 0;
      } else {
        const speed = shatteredTarget ? 1.45 : 1.35;
        if (shatteredTarget && shatterProgress < 1) {
          shatterProgress = Math.min(1, shatterProgress + dt * speed);
        } else if (!shatteredTarget && shatterProgress > 0) {
          shatterProgress = Math.max(0, shatterProgress - dt * speed);
        }
      }

      const worldPtrX = pointerX * PANEL_W * 0.52;
      const worldPtrY = pointerY * PANEL_H * 0.52;

      for (const s of shards) {
        const isHovered = !shatteredTarget && hoveredMesh?.userData.shardId === s.def.id;

        // Critically-damped spring for hover lift (k=170, c=24)
        const targetLift = isHovered && !reducedMotion ? 0.28 : 0;
        const accel = (targetLift - s.hoverLift) * 170 - s.hoverVel * 24;
        s.hoverVel += accel * Math.min(dt, 0.05);
        s.hoverLift += s.hoverVel * Math.min(dt, 0.05);

        const targetTiltX = isHovered && !reducedMotion ? -pointerY * 0.18 : 0;
        const targetTiltY = isHovered && !reducedMotion ? pointerX * 0.18 : 0;
        s.hoverTiltX += (targetTiltX - s.hoverTiltX) * Math.min(1, dt * 10);
        s.hoverTiltY += (targetTiltY - s.hoverTiltY) * Math.min(1, dt * 10);

        // Staggered shatter trajectory
        const localT = clamp((shatterProgress - s.def.stagger) / (1.0 - s.def.stagger * 0.7), 0, 1);
        const moveT = shatteredTarget ? easeInCubic(localT) : 1.0 - easeOutBack(1.0 - localT);
        const breathe = reducedMotion ? 0 : Math.sin(time * 0.65 + s.center.x * 1.4) * 0.025;

        const tx = s.center.x + s.def.velocity.x * moveT * 1.65;
        const ty = s.center.y + breathe + s.def.velocity.y * moveT * 1.4 - moveT * moveT * 1.8;
        const tz = s.hoverLift + s.def.velocity.z * moveT * 1.5;

        s.group.position.set(tx, ty, tz);

        tmpQuat.setFromAxisAngle(s.def.spinAxis, s.def.spinAmount * moveT);
        s.group.quaternion.copy(tmpQuat);
        s.group.rotation.x += s.hoverTiltX;
        s.group.rotation.y += s.hoverTiltY;

        // Warm gold hover emission & iridescence response
        s.glowUniform.value.set(worldPtrX, worldPtrY);
        const targetGlow = isHovered ? 1.0 : 0.25 * vis;
        s.glowStrengthUniform.value += (targetGlow - s.glowStrengthUniform.value) * Math.min(1, dt * 8);
        s.glassMat.iridescence = isHovered ? 0.95 : 0.52;
        s.glassMat.opacity = vis;
        s.glassMat.transparent = vis < 0.99;
        s.faceMat.opacity = vis * (1.0 - moveT * 0.85);
      }
    },
  };
}
