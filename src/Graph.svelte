<script lang="ts">
  import { onMount } from "svelte";
  import { prefersReducedMotion } from "svelte/motion";
  import { renderer, project, type Camera } from "./orbit";
  import { Button, Menu } from "@violet/desktop";
  import { RotateCcw, ArrowRight } from "@lucide/svelte";
  import { colors, moods, type Entry } from "./data";
  let {
    items,
    visit,
    play,
    motion,
  }: {
    items: Entry[];
    motion: boolean;
    visit: (entry: Entry) => void;
    play: (kind: string) => void;
  } = $props();
  const labels: Record<string, string> = {
    task: "task",
    open: "reopened",
    done: "completed",
    idea: "idea",
    more: "idea update",
    note: "journal",
    why: "reflection",
    mood: "mood",
  };
  const groups = [
    "mood",
    "note",
    "why",
    "idea",
    "more",
    "task",
    "done",
    "open",
  ];
  const index = $derived(new Map(items.map((e) => [e.id, e])));
  function describe(e: Entry) {
    return [labels[e.kind], moods[e.mood], e.text || index.get(e.parent)?.text]
      .filter(Boolean)
      .join(" · ");
  }
  let canvas: HTMLCanvasElement;
  let width = $state(0),
    height = $state(0),
    selected = $state(""),
    hover = $state(""),
    query = $state("");
  let yaw = -0.3,
    pitch = 0.16,
    zoom = 1,
    frame = 0;
  let drag:
    | { id: number; x: number; y: number; moved: boolean; node: string }
    | undefined;
  const active = $derived(index.get(selected));
  const animate = $derived(motion && !prefersReducedMotion.current);
  let shown = $state(false);
  let visible = $state(!document.hidden);
  let tooltip = $state({ x: 0, y: 0 });
  let velocityX = 0,
    velocityY = 0,
    last = 0,
    idleTimer = 0,
    phase = 0,
    lastMove = 0,
    travel = 0;
  let camera: Camera = {
    width: 1,
    height: 1,
    x: 0,
    y: 0,
    ratio: 1,
    zoom: 1,
    yaw,
    pitch,
    focus: -1,
  };
  let engine: ReturnType<typeof renderer> | undefined;
  let targetZoom = 1;
  let restoring = $state(0);

  const choices = $derived(
    query.trim()
      ? items.filter((e) =>
          (e.day + " " + describe(e))
            .toLowerCase()
            .includes(query.trim().toLowerCase()),
        )
      : items,
  );
  const menuItems = $derived(
    choices.slice(0, 50).map((e) => ({
      label: e.day + " · " + describe(e).slice(0, 64),
      run: () => choose(e.id),
    })),
  );
  const scene = $derived.by(() => {
    const day = new Map<string, number>(),
      kind = new Map<string, number>(),
      ids = new Map(items.map((e, i) => [e.id, i]));
    const edges: number[][] = [];
    const nodes = items.map((e, i) => {
      const group = e.mood ? e.mood - 1 : groups.indexOf(e.kind) + 4;
      const key = e.mood ? "m" + e.mood : e.kind;
      const angle = group * 2.4;
      const phi = i * 2.39996;
      const radial = 0.1 + 0.38 * Math.sqrt(((i * 137) % 311) / 311);
      const z = Math.sin(angle * 1.7) * 0.45 + Math.sin(phi * 3.1) * 0.28;
      const parent = ids.get(e.parent);
      for (const target of new Set([day.get(e.day), kind.get(key), parent]))
        if (target !== undefined) edges.push([i, target]);
      day.set(e.day, i);
      kind.set(key, i);
      return {
        id: e.id,
        x: Math.cos(angle) * 0.52 + Math.cos(phi) * radial,
        y: Math.sin(angle) * 0.52 + Math.sin(phi) * radial,
        z,
        sx: 0,
        sy: 0,
        depth: 0,
        size: 0,
        color:
          colors[e.mood] && e.mood
            ? colors[e.mood]
            : [
                "#f4c887",
                "#bca2ff",
                "#a5bfff",
                "#ffe89e",
                "#ffb47d",
                "#82e0cb",
                "#79e29c",
                "#8ebcff",
              ][groups.indexOf(e.kind)] || "#ccbaff",
      };
    });
    // Keep the pivot at the centroid, including for sparse journals.
    for (const axis of ["x", "y", "z"] as const) {
      const center = nodes.reduce((sum, n) => sum + n[axis], 0) / nodes.length;
      for (const n of nodes) n[axis] -= center;
    }
    const extent = Math.max(
      0.45,
      nodes.reduce((d, n) => Math.max(d, Math.hypot(n.x, n.y, n.z)), 0),
    );
    return { nodes, edges, extent, ids };
  });
  function draw(now: number) {
    frame = 0;
    if (!engine || !width || !height || !shown || !visible) return;
    const dt = Math.min(0.065, Math.max(0, (now - last) / 1000));
    last = now;
    if (!animate) {
      velocityX = velocityY = 0;
      phase = 0;
    }
    if (!drag && animate) {
      yaw += velocityX * dt;
      pitch += velocityY * dt;
      const friction = Math.exp(-4.3 * dt);
      velocityX *= friction;
      velocityY *= friction;
    }
    const moving = Math.abs(velocityX) + Math.abs(velocityY) > 0.012;
    const ease = animate ? 1 - Math.exp(-dt * 12) : 1;
    zoom += (targetZoom - zoom) * ease;
    travel += ((selected ? 1 : 0) - travel) * ease;
    const easing =
      Math.abs(targetZoom - zoom) > 0.001 ||
      Math.abs((selected ? 1 : 0) - travel) > 0.001;
    const breathe = animate && !drag && !moving && !hover && !selected;
    if (breathe) phase += dt;
    const ratio = Math.min(devicePixelRatio, 2);
    if (
      canvas.width !== Math.round(width * ratio) ||
      canvas.height !== Math.round(height * ratio)
    ) {
      canvas.width = Math.round(width * ratio);
      canvas.height = Math.round(height * ratio);
    }
    camera = {
      width,
      height,
      ratio,
      yaw: yaw + Math.sin(phase * 0.27) * 0.14,
      pitch: pitch + Math.sin(phase * 0.41) * 0.055,
      zoom: zoom * (1 + 0.024 * Math.sin(phase * 1.25)),
      x: 0,
      y: 0,
      focus: scene.ids.get(hover || selected) ?? -1,
    };
    const pivot = scene.ids.get(selected);
    if (pivot !== undefined) {
      const pos = project(scene.nodes[pivot], camera, scene.extent);
      camera.x = (pos.x - width / 2) * travel;
      camera.y = (pos.y - height / 2) * travel;
    }
    engine.draw(camera);
    if (hover && camera.focus >= 0) {
      const pos = project(scene.nodes[camera.focus], camera, scene.extent);
      tooltip = {
        x: Math.max(0, Math.min(width - 210, pos.x - 100)),
        y: pos.y < 60 ? pos.y + 24 : pos.y - 57,
      };
    }
    if (moving || easing) invalidate();
    else if (breathe) idleTimer = window.setTimeout(invalidate, 38);
  }
  function invalidate() {
    clearTimeout(idleTimer);
    if (!frame) frame = requestAnimationFrame(draw);
  }
  $effect(() => {
    void restoring;
    const instance = renderer(canvas, scene);
    engine = instance;
    invalidate();
    return () => {
      instance.destroy();
      engine = undefined;
    };
  });
  $effect(() => {
    void width;
    void height;
    void selected;
    void hover;
    void animate;
    void shown;
    void visible;
    invalidate();
  });
  onMount(() => {
    canvas.addEventListener("webglcontextlost", (e) => e.preventDefault());
    canvas.addEventListener("webglcontextrestored", () => restoring++);
    const observer = new IntersectionObserver(
      ([entry]) => (shown = entry.isIntersecting),
    );
    observer.observe(canvas);
    const visibility = () => (visible = !document.hidden);
    document.addEventListener("visibilitychange", visibility);
    return () => {
      observer.disconnect();
      document.removeEventListener("visibilitychange", visibility);
      cancelAnimationFrame(frame);
      clearTimeout(idleTimer);
    };
  });
  function hit(e: PointerEvent) {
    let dist = e.pointerType === "touch" ? 24 ** 2 : 14 ** 2,
      id = "";
    for (const n of scene.nodes) {
      const pos = project(n, camera, scene.extent);
      const d = (pos.x - e.offsetX) ** 2 + (pos.y - e.offsetY) ** 2;
      if (d < dist) {
        dist = d;
        id = n.id;
      }
    }
    return id;
  }
  function choose(id: string) {
    velocityX = velocityY = 0;
    if (id !== selected) travel = 0;
    selected = id;
    hover = "";
    targetZoom = id ? 3.2 : 1;
    play("point");
    invalidate();
  }
  function move(e: PointerEvent) {
    if (!drag) {
      if (e.pointerType !== "touch") hover = hit(e);
      return;
    }
    if (drag.id !== e.pointerId) return;
    const dx = e.clientX - drag.x,
      dy = e.clientY - drag.y;
    if (!drag.moved && Math.hypot(dx, dy) < 4) return;
    const elapsed = Math.max(8, e.timeStamp - lastMove);
    lastMove = e.timeStamp;
    drag.moved = true;
    drag.x = e.clientX;
    drag.y = e.clientY;
    yaw += dx * 0.009;
    pitch -= dy * 0.009;
    velocityX = Math.max(-5, Math.min(5, (dx * 9) / elapsed));
    velocityY = Math.max(-5, Math.min(5, (-dy * 9) / elapsed));
    invalidate();
  }
  function scale(factor: number) {
    targetZoom = Math.max(0.25, Math.min(10, targetZoom * factor));
    invalidate();
  }
  function reset() {
    velocityX = velocityY = travel = phase = 0;
    targetZoom = 1;
    yaw = -0.3;
    pitch = 0.16;
    selected = hover = query = "";
    invalidate();
  }
  function keys(e: KeyboardEvent) {
    if (!e.key.startsWith("Arrow")) return;
    e.preventDefault();
    e.stopPropagation();
    yaw += e.key === "ArrowLeft" ? -0.12 : e.key === "ArrowRight" ? 0.12 : 0;
    pitch += e.key === "ArrowDown" ? -0.12 : e.key === "ArrowUp" ? 0.12 : 0;
    invalidate();
  }
</script>

<div class="controls row">
  <input
    class="vt-input"
    placeholder="search all entries"
    aria-label="search all entries"
    bind:value={query}
  />
  <Menu label="explore entries" items={menuItems} />
  <Button aria-label="reset view" onclick={reset}
    ><RotateCcw size={16} /></Button
  >
</div>
{#if !choices.length}<small>no matching entries</small>{/if}
<div class={["stage", { focused: !!selected }]}>
  <canvas
    tabindex="0"
    aria-label="3d thought web, use arrows to rotate"
    bind:this={canvas}
    bind:clientWidth={width}
    bind:clientHeight={height}
    onpointerdown={(e) => {
      if (e.button !== 0) return;
      velocityX = velocityY = 0;
      lastMove = e.timeStamp;
      canvas.setPointerCapture(e.pointerId);
      drag = {
        id: e.pointerId,
        x: e.clientX,
        y: e.clientY,
        moved: false,
        node: hit(e),
      };
      hover = "";
    }}
    onpointermove={move}
    onpointerleave={() => (hover = "")}
    onpointercancel={() => (drag = undefined)}
    onpointerup={(e) => {
      if (drag?.id === e.pointerId) {
        if (!drag.moved) choose(drag.node);
        if (e.timeStamp - lastMove > 100) velocityX = velocityY = 0;
        drag = undefined;
        invalidate();
      }
    }}
    onwheel={(e) => {
      e.preventDefault();
      scale(Math.exp(-e.deltaY * 0.001));
    }}
    onkeydown={keys}
  ></canvas>
  {#if hover}<div
      class="hint"
      style:left={tooltip.x + "px"}
      style:top={tooltip.y + "px"}
    >
      {describe(index.get(hover)!).slice(0, 70)}
    </div>{/if}
</div>
{#if active}
  <div class="caption">
    <div class="row spread">
      <small>{active.day} · {labels[active.kind]} {moods[active.mood]}</small>
      <Button onclick={() => active && visit(active)}
        >open <ArrowRight size={14} /></Button
      >
    </div>
    {#if active.parent && index.get(active.parent)}<small
        >{index.get(active.parent)?.text}</small
      >{/if}
    <div class="prose">{active.text}</div>
    {#each items.filter((item) => item.parent === selected) as child}
      <p class="prose">{child.day} · {describe(child)}</p>
    {/each}
  </div>
{:else}<small
    >{choices.length}
    {choices.length === 1 ? "entry" : "entries"}{choices.length > 50
      ? " · search to narrow the menu"
      : ""}</small
  >{/if}

<style>
  .stage {
    position: relative;
  }
  .hint {
    position: absolute;
    width: min(210px, 100%);
    padding: 0.4em 0.7em;
    background: var(--vt-bg);
    border: 1px solid var(--vt-line);
    font-size: 0.8em;
    pointer-events: none;
    white-space: nowrap;
    text-overflow: ellipsis;
    overflow: hidden;
  }
  .caption {
    border-top: 1px solid var(--vt-line);
    padding-top: 0.6em;
    overflow-wrap: anywhere;
  }

  canvas {
    display: block;
    width: 100%;
    height: clamp(260px, 53dvh, 720px);
    touch-action: none;
    cursor: grab;
    background: radial-gradient(ellipse, var(--vt-tint), transparent 72%);
  }
  .focused canvas {
    height: clamp(180px, 35dvh, 520px);
  }
  canvas:active {
    cursor: grabbing;
  }
  .controls {
    flex-wrap: wrap;
  }
  .controls input {
    flex: 1 1 140px;
  }
  .caption {
    min-height: 3em;
  }
  @media (max-width: 640px) {
    .controls input {
      flex-basis: 100%;
    }
    .controls {
      gap: 0.25em;
    }
    .controls :global(.vt-btn) {
      min-width: 36px;
      padding: 0.45em;
    }
  }
</style>
