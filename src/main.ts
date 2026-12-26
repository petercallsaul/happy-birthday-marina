import "./styles/main.css";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import Lenis from "lenis";
import { MusicBoxAudio } from "./audio/musicBox";
import { BirthdayExperience } from "./scene/experience";
import { clamp } from "./scene/math";
import { initWishWall } from "./wishWall";

gsap.registerPlugin(ScrollTrigger);

const TOTAL_CHAPTERS = 5;
// Normalized scroll stops matching the 5 chapters smoothly
const CHAPTER_STOPS = [0.0, 0.27, 0.52, 0.74, 1.0] as const;
const CHAPTER_NAMES = [
  "Opening",
  "A tribute of gratitude",
  "Smoked-glass letters",
  "Birthday cake and candle",
  "Wish wall",
] as const;

function getChapterFromProgress(p: number): number {
  if (p < 0.16) return 0;
  if (p < 0.40) return 1;
  if (p < 0.63) return 2;
  if (p < 0.85) return 3;
  return 4;
}

function bootstrap(): void {
  const canvas = document.getElementById("webgl-canvas") as HTMLCanvasElement | null;
  if (!canvas) return;

  const liveRegion = document.getElementById("live-region");
  const announce = (msg: string): void => {
    if (!liveRegion) return;
    liveRegion.textContent = "";
    requestAnimationFrame(() => {
      liveRegion.textContent = msg;
    });
  };

  const reducedMotionQuery = window.matchMedia("(prefers-reduced-motion: reduce)");
  let reducedMotion = reducedMotionQuery.matches;

  const audio = new MusicBoxAudio();
  const chapters = Array.from(document.querySelectorAll<HTMLElement>(".chapter"));
  const pagerReadout = document.getElementById("pager-readout");
  const pagerPrev = document.getElementById("pager-prev") as HTMLButtonElement | null;
  const pagerNext = document.getElementById("pager-next") as HTMLButtonElement | null;
  const skipIntroBtn = document.getElementById("skip-intro") as HTMLButtonElement | null;
  const soundToggle = document.getElementById("sound-toggle") as HTMLButtonElement | null;
  const soundLabel = document.getElementById("sound-label");
  const soundIconOff = document.getElementById("sound-icon-off");
  const soundIconOn = document.getElementById("sound-icon-on");

  const glassIntroUI = document.getElementById("glass-intro-ui");
  const lettersReveal = document.getElementById("letters-reveal");
  const shatterBtn = document.getElementById("shatter-btn") as HTMLButtonElement | null;
  const reassembleBtn = document.getElementById("reassemble-btn") as HTMLButtonElement | null;
  const lettersNextBtn = document.getElementById("letters-next-btn") as HTMLButtonElement | null;

  const cakeHeading = document.getElementById("cake-heading");
  const cakeSubcopy = document.getElementById("cake-subcopy");
  const cakeStatus = document.getElementById("cake-status");
  const wishBtn = document.getElementById("wish-btn") as HTMLButtonElement | null;
  const relightBtn = document.getElementById("relight-btn") as HTMLButtonElement | null;
  const breathFill = document.getElementById("breath-meter-fill");

  const brandHome = document.getElementById("brand-home");
  const beginBtn = document.getElementById("begin-journey");
  const jumpCakeBtn = document.getElementById("jump-cake");
  const replayAllBtn = document.getElementById("replay-all");

  let activeChapter = -1;
  let lettersOpen = false;
  let introTimer: ReturnType<typeof setTimeout> | null = null;

  // Interactive candle blow state
  let holdActive = false;
  let breathLevel = 0;
  let holdRaf = 0;
  let lastHoldTime = 0;

  const setLettersOpen = (open: boolean): void => {
    lettersOpen = open;
    if (open) {
      experience.shatterGlass();
      glassIntroUI?.classList.add("is-shattered");
      lettersReveal?.classList.add("is-open");
      lettersReveal?.setAttribute("aria-hidden", "false");
      audio.playGlassChime(true);
      announce("Glass shattered. Four tribute letters are now open.");
    } else {
      experience.reassembleGlass();
      glassIntroUI?.classList.remove("is-shattered");
      lettersReveal?.classList.remove("is-open");
      lettersReveal?.setAttribute("aria-hidden", "true");
      audio.playGlassChime(false);
      announce("Glass reassembled.");
    }
  };

  const triggerExtinguish = (): void => {
    if (!experience.isCandleLit()) return;
    holdActive = false;
    breathLevel = 0;
    if (breathFill) breathFill.style.transform = "scaleX(0)";
    experience.extinguishCandle();
    audio.playCandleWish();

    wishBtn?.classList.add("is-hidden");
    relightBtn?.classList.remove("is-hidden");
    if (cakeHeading) {
      cakeHeading.textContent = "Wish sent.";
    }
    if (cakeSubcopy) {
      cakeSubcopy.textContent = "May every good thing you hope for this year find its way to you, Miss Marina.";
    }
    if (cakeStatus) {
      cakeStatus.textContent = "Golden sparks released. Relight anytime.";
    }
    announce("Candle extinguished and golden sparks released.");
  };

  const triggerRelight = (): void => {
    experience.relightCandle();
    wishBtn?.classList.remove("is-hidden");
    relightBtn?.classList.add("is-hidden");
    if (cakeHeading) {
      cakeHeading.textContent = "Close your eyes and ";
      const em = document.createElement("em");
      em.textContent = "make a wish.";
      cakeHeading.appendChild(em);
    }
    if (cakeSubcopy) {
      cakeSubcopy.textContent = "Hold or press the button below, or tap the candle flame directly, to send up a shower of golden sparks.";
    }
    if (cakeStatus) {
      cakeStatus.textContent = "Press and hold, click, or press Space.";
    }
    announce("Candle relit.");
  };

  const experience = new BirthdayExperience(canvas, {
    onCandleClick: () => triggerExtinguish(),
    onGlassClick: () => setLettersOpen(true),
  });

  const wishWall = initWishWall(announce);

  // Smooth scrolling via Lenis (strictly disabled when reduced-motion is preferred)
  let lenis: Lenis | null = null;
  let lenisRaf = 0;

  const startLenis = (): void => {
    if (reducedMotion || lenis) return;
    lenis = new Lenis({
      lerp: 0.085,
      smoothWheel: true,
      wheelMultiplier: 0.95,
    });
    lenis.on("scroll", ScrollTrigger.update);
    const raf = (time: number): void => {
      lenis?.raf(time);
      lenisRaf = requestAnimationFrame(raf);
    };
    lenisRaf = requestAnimationFrame(raf);
  };

  const stopLenis = (): void => {
    cancelAnimationFrame(lenisRaf);
    lenis?.destroy();
    lenis = null;
  };

  startLenis();

  const updateActiveChapter = (index: number): void => {
    if (index === activeChapter && pagerReadout?.textContent === `${index + 1} / ${TOTAL_CHAPTERS}`) {
      return;
    }
    activeChapter = index;
    chapters.forEach((section, i) => {
      const active = i === index;
      section.classList.toggle("is-active", active);
      section.setAttribute("aria-hidden", active ? "false" : "true");
    });

    if (pagerReadout) pagerReadout.textContent = `${index + 1} / ${TOTAL_CHAPTERS}`;
    if (pagerPrev) pagerPrev.disabled = index <= 0;
    if (pagerNext) pagerNext.disabled = index >= TOTAL_CHAPTERS - 1;
    announce(`Chapter ${index + 1} of ${TOTAL_CHAPTERS}: ${CHAPTER_NAMES[index]}`);
  };

  const scrollToChapter = (chapterIndex: number): void => {
    const safeIdx = clamp(chapterIndex, 0, TOTAL_CHAPTERS - 1);
    const maxScroll = Math.max(1, document.documentElement.scrollHeight - window.innerHeight);
    const y = CHAPTER_STOPS[safeIdx] * maxScroll;

    if (lenis && !reducedMotion) {
      lenis.scrollTo(y, { duration: 1.05 });
    } else {
      window.scrollTo({ top: y, behavior: reducedMotion ? "auto" : "smooth" });
    }
  };

  // GSAP scope with clean revert
  const gsapCtx = gsap.context(() => {
    // Opening masked text rise
    const masks = document.querySelectorAll<HTMLElement>(".opening-title .mask-inner");
    const subItems = document.querySelectorAll<HTMLElement>(".opening-sub, .opening-actions, .scroll-cue");

    if (!reducedMotion) {
      skipIntroBtn?.classList.add("is-visible");
      gsap.from(masks, {
        yPercent: 108,
        duration: 1.05,
        stagger: 0.11,
        ease: "power4.out",
        clearProps: "transform",
      });
      gsap.from(subItems, {
        opacity: 0,
        y: 18,
        duration: 0.85,
        delay: 0.45,
        stagger: 0.08,
        ease: "power3.out",
        clearProps: "transform,opacity",
      });
      introTimer = setTimeout(() => {
        skipIntroBtn?.classList.remove("is-visible");
      }, 2400);
    }

    // Master ScrollTrigger syncing vertical track -> 3D WebGL experience + chapter UI
    ScrollTrigger.create({
      trigger: "#track",
      start: "top top",
      end: "bottom bottom",
      scrub: true,
      onUpdate: (self) => {
        const p = clamp(self.progress, 0, 1);
        experience.setStoryProgress(p);
        const chapterIdx = getChapterFromProgress(p);
        if (chapterIdx !== activeChapter) {
          updateActiveChapter(chapterIdx);
        }
      },
    });
  });

  // Set initial chapter state
  updateActiveChapter(0);

  // Breath hold loop for interactive candle blow
  const stepBreath = (now: number): void => {
    if (!holdActive || !experience.isCandleLit()) {
      breathLevel = Math.max(0, breathLevel - 0.05);
      experience.setBreathLevel(breathLevel);
      if (breathFill) breathFill.style.transform = `scaleX(${breathLevel})`;
      if (breathLevel > 0.01) {
        holdRaf = requestAnimationFrame(stepBreath);
      }
      return;
    }

    const dt = Math.min(0.08, (now - lastHoldTime) / 1000);
    lastHoldTime = now;
    breathLevel = clamp(breathLevel + dt * 1.45, 0, 1);
    experience.setBreathLevel(breathLevel);
    if (breathFill) breathFill.style.transform = `scaleX(${breathLevel})`;

    if (breathLevel >= 1) {
      triggerExtinguish();
      return;
    }
    holdRaf = requestAnimationFrame(stepBreath);
  };

  let holdStartStamp = 0;

  const startHold = (): void => {
    if (!experience.isCandleLit()) return;
    holdActive = true;
    holdStartStamp = performance.now();
    lastHoldTime = holdStartStamp;
    cancelAnimationFrame(holdRaf);
    holdRaf = requestAnimationFrame(stepBreath);
  };

  const endHold = (): void => {
    if (!holdActive) return;
    const heldMs = performance.now() - holdStartStamp;
    holdActive = false;
    // Also support a crisp single click/tap so no visitor gets stuck
    if (heldMs < 350 && experience.isCandleLit()) {
      triggerExtinguish();
    }
  };

  // Event bindings
  skipIntroBtn?.addEventListener("click", () => {
    experience.skipIntro();
    gsap.killTweensOf(".opening-title .mask-inner, .opening-sub, .opening-actions, .scroll-cue");
    gsap.set(".opening-title .mask-inner, .opening-sub, .opening-actions, .scroll-cue", {
      clearProps: "all",
    });
    skipIntroBtn.classList.remove("is-visible");
    if (introTimer !== null) clearTimeout(introTimer);
  });

  soundToggle?.addEventListener("click", async () => {
    const enabled = await audio.toggle();
    soundToggle.setAttribute("aria-pressed", String(enabled));
    soundToggle.setAttribute("aria-label", enabled ? "Mute music box audio" : "Enable gentle music box audio");
    if (soundLabel) soundLabel.textContent = enabled ? "Sound on" : "Sound off";
    soundIconOff?.classList.toggle("is-hidden", enabled);
    soundIconOn?.classList.toggle("is-hidden", !enabled);
    announce(enabled ? "Music box audio enabled." : "Audio muted.");
  });

  shatterBtn?.addEventListener("click", () => setLettersOpen(true));
  reassembleBtn?.addEventListener("click", () => setLettersOpen(false));
  lettersNextBtn?.addEventListener("click", () => scrollToChapter(3));

  wishBtn?.addEventListener("pointerdown", startHold);
  window.addEventListener("pointerup", endHold);
  wishBtn?.addEventListener("click", (e) => {
    // Support keyboard activation (Enter/Space on button produces detail === 0)
    if (e.detail === 0) triggerExtinguish();
  });
  relightBtn?.addEventListener("click", triggerRelight);

  pagerPrev?.addEventListener("click", () => scrollToChapter(activeChapter - 1));
  pagerNext?.addEventListener("click", () => scrollToChapter(activeChapter + 1));
  brandHome?.addEventListener("click", () => scrollToChapter(0));
  beginBtn?.addEventListener("click", () => scrollToChapter(1));
  jumpCakeBtn?.addEventListener("click", () => scrollToChapter(3));
  replayAllBtn?.addEventListener("click", () => {
    setLettersOpen(false);
    triggerRelight();
    scrollToChapter(0);
  });

  const handleKeyDown = (e: KeyboardEvent): void => {
    const tag = (document.activeElement?.tagName ?? "").toLowerCase();
    const isTyping = tag === "input" || tag === "textarea" || tag === "select";
    if (isTyping) return;

    if (e.key === "ArrowDown" || e.key === "PageDown") {
      e.preventDefault();
      scrollToChapter(activeChapter + 1);
    } else if (e.key === "ArrowUp" || e.key === "PageUp") {
      e.preventDefault();
      scrollToChapter(activeChapter - 1);
    } else if (e.key === " " && activeChapter === 3) {
      e.preventDefault();
      if (experience.isCandleLit()) triggerExtinguish();
      else triggerRelight();
    } else if (e.key === "Escape" && activeChapter === 2 && lettersOpen) {
      setLettersOpen(false);
    }
  };
  window.addEventListener("keydown", handleKeyDown);

  const handleMotionChange = (event: MediaQueryListEvent): void => {
    reducedMotion = event.matches;
    experience.setReducedMotion(reducedMotion);
    if (reducedMotion) stopLenis();
    else startLenis();
  };
  reducedMotionQuery.addEventListener("change", handleMotionChange);

  window.addEventListener("pagehide", (event) => {
    if (event.persisted) return;
    if (introTimer !== null) clearTimeout(introTimer);
    cancelAnimationFrame(holdRaf);
    window.removeEventListener("pointerup", endHold);
    window.removeEventListener("keydown", handleKeyDown);
    reducedMotionQuery.removeEventListener("change", handleMotionChange);
    gsapCtx.revert();
    stopLenis();
    wishWall.dispose();
    audio.dispose();
    experience.dispose();
  });
}

bootstrap();
