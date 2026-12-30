<script lang="ts">
  import { AsciiObject, tissue } from "@violet/desktop";
  import { prefersReducedMotion } from "svelte/motion";
  import { fly } from "svelte/transition";
  import { quintOut, cubicIn } from "svelte/easing";

  let {
    page,
    artMode,
    motion,
    palette,
    activity,
    direction,
  }: {
    page: string;
    artMode: string;
    motion: boolean;
    palette: string;
    activity: number;
    direction: number;
  } = $props();

  type Surface = (u: number, v: number) => readonly [number, number, number];
  const { sin, cos, PI } = Math,
    turn = 2 * PI;
  // Parametric surfaces use Violet's depth buffer and shaded glyph atlas.
  const shell: Surface = (u, v) => {
    const a = u * turn * 2.35,
      b = v * turn,
      r = 0.12 + 0.94 * u * u;
    const rib = (0.13 + 0.37 * u) * (1 + 0.048 * cos(74 * a));
    return [
      (r + rib * cos(b)) * cos(a),
      (r + rib * cos(b)) * sin(a),
      rib * sin(b) + u - 0.52,
    ];
  };
  const bloom: Surface = (u, v) => {
    const a = u * turn,
      r = 0.1 + v * (1.08 + 0.33 * cos(6 * a));
    return [
      r * cos(a),
      r * sin(a),
      0.78 * v * v -
        0.38 +
        0.27 * sin(6 * a + 0.7) * v +
        0.09 * cos(12 * a) * v,
    ];
  };
  const knot: Surface = (u, v) => {
    const a = u * turn,
      b = v * turn;
    const x = cos(2 * a),
      y = sin(2 * a),
      r = 0.94 + 0.43 * cos(3 * a) + 0.22 * cos(b);
    return [r * x, r * y, 0.51 * sin(3 * a) + 0.22 * sin(b)];
  };
  const twist: Surface = (u, v) => {
    const a = u * turn,
      b = v * turn + 3 * a;
    const r = 0.95 + 0.52 * cos(b) * cos(a) - 0.2 * sin(b) * sin(a);
    return [
      r * cos(a),
      r * sin(a),
      0.52 * cos(b) * sin(a) + 0.2 * sin(b) * cos(a),
    ];
  };
  const shapes: Record<string, Surface> = {
    today: tissue,
    year: shell,
    ideas: bloom,
    web: knot,
    settings: twist,
  };
  let awake = $state(true),
    visible = $state(!document.hidden);
  let timer: number;
  function wake() {
    awake = true;
    clearTimeout(timer);
    timer = window.setTimeout(() => (awake = false), 10000);
  }
  $effect(() => {
    void page;
    void activity;
    wake();
    return () => clearTimeout(timer);
  });
  const moving = $derived(motion && !prefersReducedMotion.current);
  const animate = $derived(moving && visible && awake);
</script>

<svelte:document
  onvisibilitychange={() => {
    visible = !document.hidden;
    if (visible) wake();
  }}
/>
<svelte:window onpointerdown={wake} onkeydown={wake} />
<div class="sky" aria-hidden="true">
  {#key page + artMode}
    <div
      class={["track", { home: page === "today" }]}
      in:fly={{
        x: direction * innerWidth * 0.89,
        duration: moving ? 630 : 0,
        easing: quintOut,
        opacity: 0.2,
      }}
      out:fly={{
        x: -direction * innerWidth * 0.92,
        duration: moving ? 310 : 0,
        easing: cubicIn,
        opacity: 0,
      }}
    >
      <div class={{ drift: animate, orbit: page === "web" && animate }}>
        <AsciiObject
          background
          surface={artMode === "tissue" ? tissue : shapes[page] || tissue}
          speed={page === "today" ? 0.11 : 0.21}
          wind={0.92}
          {activity}
          {palette}
          pose={{
            pitch: page === "ideas" ? 0.59 : 0.72,
            roll: -0.23,
            scale: 0.96,
          }}
          motion={animate && page !== "web"}
        />
      </div>
    </div>
  {/key}
</div>

<style>
  .sky {
    position: fixed;
    inset: 0;
    overflow: clip;
    pointer-events: none;
    z-index: 0;
  }
  .track {
    position: absolute;
    top: calc(var(--vt-safe-top) + 6em);
    left: calc(50% + min(22vw, 245px));
    width: min(36vw, 442px);
    translate: -50% -32%;
  }
  .home {
    top: calc(var(--vt-safe-top) + 8em);
  }
  .track :global(.vt-object) {
    border: 0;
    background: none;
    opacity: 1;
    padding: 0;
    width: 100%;
    display: block;
  }
  .drift {
    animation: drift 10s ease-in-out both;
  }
  .orbit {
    animation: float 10s ease-in-out both;
  }
  @keyframes float {
    0%,
    100% {
      transform: perspective(700px) rotateY(0) rotateZ(0);
    }
    50% {
      transform: perspective(700px) translateY(3%) rotateY(24deg) rotateZ(10deg)
        rotateX(8deg);
    }
  }
  @keyframes drift {
    50% {
      transform: translate3d(-4%, 3%, 0) rotate(5deg);
    }
  }
  @media (any-pointer: coarse), (max-width: 650px) {
    .track {
      left: 79%;
      top: calc(var(--vt-safe-top) + 3.65em);
      width: min(39vw, 175px);
      translate: -50% -50%;
    }
    .home {
      top: calc(var(--vt-safe-top) + 7em);
      width: min(48vw, 230px);
    }
  }
</style>
