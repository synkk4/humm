<script lang="ts">
  import { AsciiObject, followTrack, tissue } from "@violet/desktop";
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
  const path = $derived.by(() => {
    const [x, y] = positions[page] || positions.today;
    return (seconds: number) => {
      return {
        x: x + Math.sin(seconds * 0.32) * 3,
        y: y + Math.sin(seconds * 0.5) * 1.8,
        scale: 1 + 0.02 * Math.sin(seconds * 1.5),
        rotation: Math.sin(seconds * 0.43) * 3,
      };
    };
  });
</script>

<div class="sky" aria-hidden="true">
  <div
    class="track"
    {@attach (node) =>
      followTrack(node, () => ({
        path,
        motion: motion && !prefersReducedMotion.current,
        paused: false,
      }))}
  >
    <div class="puff">
      {#if artMode === "tissue"}
        <AsciiObject
          background
          surface={tissue}
          speed={0.075}
          wind={1.05}
          {activity}
          {motion}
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
          <span>{mood === 5 ? "^" : "●"}</span>{mood === 1
            ? "︵"
            : mood === 2
              ? "﹏"
              : "ᴗ"}<span>{mood === 5 ? "^" : "●"}</span>
        </div>
      {/if}
    </div>
  </div>
</div>

<style>
  .billow {
    display: block;
  }
  @media (prefers-reduced-motion: no-preference) {
    :global([data-motion="true"]) .billow {
      animation: wave 9s ease-in-out infinite alternate;
    }
  }
  @keyframes wave {
    0% {
      transform: perspective(780px) rotateY(-13deg) skewX(3deg) scaleY(0.94);
    }
    50% {
      transform: perspective(780px) rotateY(4deg) skewX(-2deg) scaleY(1.06);
    }
    100% {
      transform: perspective(780px) rotateY(13deg) skewX(2deg) scaleY(0.96);
    }
  }
  .sky,
  .track {
    position: fixed;
    inset: 0;
    overflow: clip;
    pointer-events: none;
  }
  .sky {
    z-index: 0;
  }
  .track {
    overflow: visible;
  }
  .puff {
    position: absolute;
    width: min(39vw, 540px);
    top: 50%;
    left: 50%;
    translate: -50% -50%;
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
  .expression span {
    font-size: 0.68em;
  }
  @media (prefers-reduced-motion: no-preference) {
    :global([data-motion="true"]) span {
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
    .puff {
      width: 50vw;
      left: 55%;
      top: calc(50% - 9dvh);
    }
  }
</style>
