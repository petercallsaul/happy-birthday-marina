import * as THREE from "three";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import { createBirthdayCakeSystem, type BirthdayCakeSystem } from "./birthdayCake";
import { createFibresSystem, type FibresSystem } from "./fibres";
import { createGlassShardsSystem, type GlassShardsSystem } from "./glassShards";
import { clamp, easeOutExpo } from "./math";
import { ResourceTracker } from "./resourceTracker";

const MAX_FRAME_TIME = 0.25;

export interface ExperienceCallbacks {
  onCandleClick?: () => void;
  onGlassClick?: () => void;
}

export class BirthdayExperience {
  private readonly canvas: HTMLCanvasElement;
  private readonly callbacks: ExperienceCallbacks;

  private renderer!: THREE.WebGLRenderer;
  private scene!: THREE.Scene;
  private camera!: THREE.PerspectiveCamera;
  private tracker = new ResourceTracker();
  private pmrem?: THREE.PMREMGenerator;
  private envRT?: THREE.WebGLRenderTarget;
  private timer: THREE.Timer;

  private fibres!: FibresSystem;
  private glass!: GlassShardsSystem;
  private cake!: BirthdayCakeSystem;

  private readonly raycaster = new THREE.Raycaster();
  private readonly pointerNDC = new THREE.Vector2(0, 0);
  private pointerSmooth = new THREE.Vector2(0, 0);
  private pointerActive = false;

  private targetProgress = 0;
  private smoothProgress = 0;
  private introElapsed = 0;
  private introSkipped = false;
  private reducedMotion = false;
  private disposed = false;
  private contextLost = false;
  private rafId = 0;
  private elapsedTime = 0;

  constructor(canvas: HTMLCanvasElement, callbacks: ExperienceCallbacks = {}) {
    this.canvas = canvas;
    this.callbacks = callbacks;
    this.timer = new THREE.Timer();
    this.timer.connect(document);

    this.reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    this.initScene();
    this.bindEvents();
    this.startLoop();
  }

  private initScene(): void {
    this.tracker = new ResourceTracker();

    this.renderer = new THREE.WebGLRenderer({
      canvas: this.canvas,
      antialias: true,
      alpha: false,
      powerPreference: "high-performance",
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setSize(window.innerWidth, window.innerHeight, false);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.05;

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x0b0806);

    const aspect = window.innerWidth / Math.max(1, window.innerHeight);
    this.camera = new THREE.PerspectiveCamera(34, aspect, 0.1, 60);
    this.camera.position.set(0, 0, 7.6);
    this.camera.lookAt(0, 0, 0);

    // Subtle warm RoomEnvironment reflections for smoked glass & brushed brass
    this.pmrem = new THREE.PMREMGenerator(this.renderer);
    const roomEnv = new RoomEnvironment();
    this.envRT = this.pmrem.fromScene(roomEnv, 0.04);
    this.scene.environment = this.envRT.texture;
    this.scene.environmentIntensity = 0.55;
    roomEnv.dispose();

    // Key + Rim lighting for warm museum-grade dimensionality
    const keyLight = new THREE.DirectionalLight(0xfff1d6, 2.1);
    keyLight.position.set(-4.5, 5.5, 6.0);
    this.scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0xe7bd64, 1.35);
    rimLight.position.set(5.5, 2.2, -3.5);
    this.scene.add(rimLight);

    const fillLight = new THREE.HemisphereLight(0xf7e6c4, 0x1a130d, 0.5);
    this.scene.add(fillLight);

    // Mount all 3D chapters inside ONE shared WebGL context
    this.fibres = createFibresSystem(this.tracker);
    this.glass = createGlassShardsSystem(this.tracker);
    this.cake = createBirthdayCakeSystem(this.tracker);

    this.scene.add(this.fibres.group);
    this.scene.add(this.glass.group);
    this.scene.add(this.cake.group);

    this.handleResize();
  }

  private readonly handleResize = (): void => {
    if (this.disposed) return;
    const width = Math.max(1, window.innerWidth);
    const height = Math.max(1, window.innerHeight);
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setSize(width, height, false);
    this.camera.aspect = width / height;
    this.camera.fov = width < height ? 42 : 34;
    this.camera.updateProjectionMatrix();
  };

  private readonly handlePointerMove = (e: PointerEvent): void => {
    this.pointerActive = true;
    this.pointerNDC.x = (e.clientX / Math.max(1, window.innerWidth)) * 2 - 1;
    this.pointerNDC.y = -(e.clientY / Math.max(1, window.innerHeight)) * 2 + 1;
  };

  private readonly handlePointerLeave = (): void => {
    this.pointerActive = false;
  };

  private readonly handleCanvasClick = (e: MouseEvent): void => {
    // Only intercept clicks on interactive 3D targets when visible (ignore form/HUD buttons)
    const target = e.target as HTMLElement | null;
    if (target && target.closest("button, input, textarea, form, a, .letters-reveal.is-open")) {
      return;
    }

    const ndc = new THREE.Vector2(
      (e.clientX / Math.max(1, window.innerWidth)) * 2 - 1,
      -(e.clientY / Math.max(1, window.innerHeight)) * 2 + 1
    );
    this.raycaster.setFromCamera(ndc, this.camera);

    if (this.cake.group.visible) {
      const candleHits = this.raycaster.intersectObjects(this.cake.hitMeshes, false);
      if (candleHits.length > 0 && this.cake.isLit()) {
        this.callbacks.onCandleClick?.();
        return;
      }
    }

    if (this.glass.group.visible && !this.glass.isShattered()) {
      const glassHits = this.raycaster.intersectObjects(this.glass.hitMeshes, false);
      if (glassHits.length > 0) {
        this.callbacks.onGlassClick?.();
      }
    }
  };

  private readonly handleContextLost = (event: Event): void => {
    event.preventDefault();
    this.contextLost = true;
    cancelAnimationFrame(this.rafId);
  };

  private readonly handleContextRestored = (): void => {
    this.contextLost = false;
    this.disposeGpuOnly();
    this.initScene();
    this.timer.reset();
    this.startLoop();
  };

  private bindEvents(): void {
    window.addEventListener("resize", this.handleResize);
    window.addEventListener("pointermove", this.handlePointerMove, { passive: true });
    window.addEventListener("pointerleave", this.handlePointerLeave);
    window.addEventListener("click", this.handleCanvasClick);
    this.canvas.addEventListener("webglcontextlost", this.handleContextLost);
    this.canvas.addEventListener("webglcontextrestored", this.handleContextRestored);
  }

  private startLoop(): void {
    const tick = (): void => {
      if (this.disposed || this.contextLost) return;
      this.timer.update();
      const rawDt = this.timer.getDelta();
      const dt = Math.min(Math.max(rawDt, 0.001), MAX_FRAME_TIME);
      this.elapsedTime += dt;

      if (!this.introSkipped && !this.reducedMotion) {
        this.introElapsed += dt;
      }

      const introNorm =
        this.introSkipped || this.reducedMotion ? 1 : easeOutExpo(clamp(this.introElapsed / 2.1, 0, 1));

      if (this.reducedMotion) {
        this.smoothProgress = this.targetProgress;
      } else {
        const follow = 1.0 - Math.exp(-dt * 8.0);
        this.smoothProgress += (this.targetProgress - this.smoothProgress) * follow;
      }

      const ptrTargetX = this.pointerActive ? this.pointerNDC.x : 0;
      const ptrTargetY = this.pointerActive ? this.pointerNDC.y : 0;
      const ptrFollow = 1.0 - Math.exp(-dt * 6.0);
      this.pointerSmooth.x += (ptrTargetX - this.pointerSmooth.x) * ptrFollow;
      this.pointerSmooth.y += (ptrTargetY - this.pointerSmooth.y) * ptrFollow;

      // Subtle raycast for hovered smoked-glass shard
      let hoveredShard: THREE.Object3D | null = null;
      if (this.glass.group.visible && !this.glass.isShattered() && this.pointerActive) {
        this.raycaster.setFromCamera(this.pointerNDC, this.camera);
        const hits = this.raycaster.intersectObjects(this.glass.hitMeshes, false);
        if (hits.length > 0) {
          hoveredShard = hits[0].object;
        }
      }

      const aspect = this.camera.aspect;

      // Gentle camera dolly in on opening intro
      const introDolly = (1.0 - introNorm) * 0.85;
      this.camera.position.set(
        this.pointerSmooth.x * 0.22,
        this.pointerSmooth.y * 0.14,
        7.6 + introDolly
      );
      this.camera.lookAt(0, 0, 0);

      this.fibres.update({
        time: this.elapsedTime,
        introProgress: introNorm,
        storyProgress: this.smoothProgress,
        pointerX: this.pointerSmooth.x,
        pointerY: this.pointerSmooth.y,
        aspect,
        reducedMotion: this.reducedMotion,
      });

      this.glass.update({
        dt,
        time: this.elapsedTime,
        storyProgress: this.smoothProgress,
        pointerX: this.pointerSmooth.x,
        pointerY: this.pointerSmooth.y,
        hoveredMesh: hoveredShard,
        aspect,
        reducedMotion: this.reducedMotion,
      });

      this.cake.update({
        dt,
        time: this.elapsedTime,
        storyProgress: this.smoothProgress,
        pointerX: this.pointerSmooth.x,
        pointerY: this.pointerSmooth.y,
        aspect,
        reducedMotion: this.reducedMotion,
      });

      this.renderer.render(this.scene, this.camera);
      this.rafId = requestAnimationFrame(tick);
    };

    this.rafId = requestAnimationFrame(tick);
  }

  public setStoryProgress(progress: number): void {
    this.targetProgress = clamp(progress, 0, 1);
  }

  public skipIntro(): void {
    this.introSkipped = true;
    this.introElapsed = 10;
  }

  public setReducedMotion(value: boolean): void {
    this.reducedMotion = value;
  }

  public shatterGlass(): void {
    this.glass.setShattered(true, this.reducedMotion);
  }

  public reassembleGlass(): void {
    this.glass.setShattered(false, this.reducedMotion);
  }

  public setBreathLevel(level: number): void {
    this.cake.setBreathLevel(level);
  }

  public extinguishCandle(): void {
    this.cake.extinguish();
  }

  public relightCandle(): void {
    this.cake.relight();
  }

  public isCandleLit(): boolean {
    return this.cake.isLit();
  }

  private disposeGpuOnly(): void {
    this.tracker.disposeAll();
    this.envRT?.dispose();
    this.pmrem?.dispose();
    this.envRT = undefined;
    this.pmrem = undefined;
  }

  public dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.rafId);
    window.removeEventListener("resize", this.handleResize);
    window.removeEventListener("pointermove", this.handlePointerMove);
    window.removeEventListener("pointerleave", this.handlePointerLeave);
    window.removeEventListener("click", this.handleCanvasClick);
    this.canvas.removeEventListener("webglcontextlost", this.handleContextLost);
    this.canvas.removeEventListener("webglcontextrestored", this.handleContextRestored);
    this.timer.dispose();
    this.disposeGpuOnly();
    this.renderer.dispose();
  }
}
