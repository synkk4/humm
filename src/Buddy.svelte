<script lang="ts">
  import { AsciiObject, tissue } from "@violet/desktop";
  import { prefersReducedMotion } from "svelte/motion";
  let {
    page,
    artMode,
    motion,
    palette,
    activity,
    mood,
  }: {
    page: string;
    artMode: string;
    motion: boolean;
    palette: string;
    activity: number;
    mood: number;
  } = $props();
  const lobes = [
    [-0.99, 0.19, 0.53],
    [-0.53, -0.19, 0.6],
    [0.07, -0.43, 0.73],
    [0.68, -0.12, 0.56],
    [1.06, 0.24, 0.46],
    [0, 0.28, 0.94],
  ];
  function cloud(u: number, v: number): [number, number, number] {
    const part = Math.min(lobes.length - 1, Math.floor(u * lobes.length));
    const [cx, cy, r] = lobes[part];
    const angle =
      (u * lobes.length - part) * Math.PI + 0.045 * Math.sin(v * 183);
    const radius = r * Math.sin(angle);
    return [
      cx + Math.cos(angle) * r,
      cy + radius * Math.cos(2 * Math.PI * v) * (part === 5 ? 0.55 : 1),
      radius * Math.sin(2 * Math.PI * v),
    ];
  }
  const positions: Record<string, number[]> = {
    today: [23, -26],
    ideas: [22, -30],
    year: [24, -31],
    web: [22, -33],
    settings: [22, -31],
  };
  let visible = $state(!document.hidden);
  let awake = $state(true);
  let restTimer: number;
  function wake() {
    awake = true;
    clearTimeout(restTimer);
    restTimer = window.setTimeout(() => (awake = false), 12000);
  }
  $effect(() => {
    void page;
    void activity;
    wake();
    return () => clearTimeout(restTimer);
  });
  const animate = $derived(
    motion && visible && awake && !prefersReducedMotion.current,
  );
  const position = $derived(positions[page] || positions.today);
  let track: HTMLDivElement;
  $effect(() => {
    if (!animate) return;
    // Sample the slow cloud drift independently from the graph's frame rate.
    const start = performance.now();
    const drift = () => {
      if (document.hidden) return;
      const t = (performance.now() - start) / 1000;
      track.style.transform =
        "translate3d(" +
        Math.sin(t * 0.32) * 3 +
        "vw," +
        Math.sin(t * 0.5) * 1.8 +
        "vh,0) rotate(" +
        Math.sin(t * 0.43) * 3 +
        "deg)";
      track.style.setProperty("--wave", String(Math.sin(t * 0.45)));
    };
    const timer = setInterval(drift, 100);
    return () => {
      clearInterval(timer);
      if (!motion || prefersReducedMotion.current) {
        track.style.transform = "";
        track.style.removeProperty("--wave");
      }
    };
  });
</script>

<svelte:document
  onvisibilitychange={() => {
    visible = !document.hidden;
    if (visible) wake();
  }}
/>
<svelte:window onpointerdown={wake} onkeydown={wake} />
<div class="sky" aria-hidden="true" data-animate={animate}>
  <div
    class="track"
    bind:this={track}
    style:left={position[0] + 50 + "%"}
    style:top={position[1] + 50 + "%"}
  >
    <div class="puff">
      {#if artMode === "tissue"}
        <AsciiObject
          background
          surface={tissue}
          speed={0.075}
          wind={1.05}
          {activity}
          motion={animate}
          {palette}
        />
      {:else}
        <div class="billow">
          <AsciiObject
            background
            surface={cloud}
            {activity}
            speed={0}
            pose={{ yaw: -0.22, pitch: 0, roll: 0 }}
            motion={false}
            {palette}
          />
        </div>
        <div class="expression">
          <span>{mood === 5 ? "^" : "●"}</span>
          <svg
            width="0.68em"
            height="0.54em"
            viewBox="0 0 20 16"
            aria-hidden="true"
          >
            <path
              d={mood === 1
                ? "M2 12 Q10 -1 18 12"
                : mood === 2
                  ? "M2 9 Q6 6 10 9 T18 9"
                  : "M2 5 C3 16 17 16 18 5"}
              fill="none"
              stroke="currentColor"
              stroke-width="3"
              stroke-linecap="round"
            />
          </svg>
          <span>{mood === 5 ? "^" : "●"}</span>
        </div>
      {/if}
    </div>
  </div>
</div>

<style>
  .billow {
    transform: perspective(780px) rotateY(calc(var(--wave, 0) * 12deg))
      skewX(calc(var(--wave, 0) * -2deg))
      scaleY(calc(1 + var(--wave, 0) * 0.055));
  }
  .sky {
    position: fixed;
    inset: 0;
    overflow: clip;
    pointer-events: none;
    z-index: 0;
  }
  .track {
    position: absolute;
    width: min(39vw, 540px);
    translate: -50% -50%;
  }
  .sky[data-animate="true"] .track {
    transition:
      left 0.65s ease,
      top 0.65s ease;
  }
  .puff {
    opacity: 0.92;
  }
  .puff :global(.vt-object) {
    border: 0;
    background: none;
    opacity: 1;
    padding: 0;
    width: 100%;
    display: block;
  }
  .expression {
    position: absolute;
    left: 50%;
    top: 52%;
    transform: translate(-50%, -50%);
    display: flex;
    gap: 0.35em;
    color: var(--vt-text);
    align-items: center;
    font-size: clamp(22px, 3.2vw, 52px);
    font-weight: bold;
    text-shadow:
      0 0 6px var(--vt-bg),
      0 0 12px var(--vt-bg);
  }
  .expression svg {
    filter: drop-shadow(0 0 3px var(--vt-bg));
  }
  .expression span {
    font-size: 0.68em;
  }
  @media (prefers-reduced-motion: no-preference) {
    .sky[data-animate="true"] span {
      animation: blink 6s infinite;
    }
  }
  @keyframes blink {
    0%,
    44%,
    48%,
    100% {
      transform: scaleY(1);
    }
    46% {
      transform: scaleY(0.05);
    }
  }
  @media (max-width: 650px) {
    .track {
      width: 50vw;
      margin-left: 5vw;
      margin-top: -9dvh;
    }
  }
</style>
