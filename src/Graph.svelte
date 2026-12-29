<script lang="ts">
  import { onMount } from "svelte";
  import { Button, Menu } from "@violet/desktop";
  import { RotateCcw, Plus, Minus, ArrowRight } from "@lucide/svelte";
  import { colors, moods, type Entry } from "./data";
  let {
    items,
    visit,
    play,
  }: {
    items: Entry[];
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
  const active = $derived(index.get(hover || selected));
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
    choices.map((e) => ({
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
    return { nodes, edges, extent, order: [...nodes] };
  });
  function draw() {
    frame = 0;
    const ctx = canvas?.getContext("2d");
    if (!ctx || !width || !height) return;
    const ratio = Math.min(devicePixelRatio, 2);
    if (
      canvas.width !== Math.round(width * ratio) ||
      canvas.height !== Math.round(height * ratio)
    ) {
      canvas.width = Math.round(width * ratio);
      canvas.height = Math.round(height * ratio);
    }
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    ctx.clearRect(0, 0, width, height);
    const { nodes, edges, extent, order } = scene;
    const cy = Math.cos(yaw),
      sy = Math.sin(yaw),
      cp = Math.cos(pitch),
      sp = Math.sin(pitch);
    const scale = (Math.min(width, height) * 0.43 * zoom) / extent;
    for (const n of nodes) {
      const x = n.x * cy + n.z * sy,
        z = n.z * cy - n.x * sy;
      n.depth = (z * cp + n.y * sp) / extent;
      const perspective = 3 / (3 - n.depth);
      n.sx = width / 2 + x * scale * perspective;
      n.sy = height / 2 + (n.y * cp - z * sp) * scale * perspective;
      n.size = (nodes.length > 500 ? 3 : 6) * perspective * Math.sqrt(zoom);
    }
    order.sort((a, b) => a.depth - b.depth);
    const focus = hover || selected;
    for (const highlight of [false, true]) {
      if (highlight && !focus) break;
      ctx.beginPath();
      for (const [i, j] of edges) {
        const a = nodes[i],
          b = nodes[j];
        if ((a.id === focus || b.id === focus) !== highlight) continue;
        ctx.moveTo(a.sx, a.sy);
        ctx.lineTo(b.sx, b.sy);
      }
      ctx.strokeStyle = highlight
        ? "#eadbff"
        : focus
          ? "#bba0ec24"
          : "#bba0ec55";
      ctx.lineWidth = highlight ? 1.6 : 1;
      ctx.stroke();
    }
    for (const n of order) {
      const hit = focus === n.id;
      ctx.fillStyle = n.color;
      if (hit || nodes.length < 300) {
        ctx.globalAlpha = hit ? 0.28 : 0.1;
        ctx.beginPath();
        ctx.arc(n.sx, n.sy, n.size * 2.2, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = hit ? 1 : 0.76 + n.depth * 0.23;
      ctx.beginPath();
      ctx.arc(n.sx, n.sy, n.size, 0, Math.PI * 2);
      ctx.fill();
      if (hit) {
        ctx.strokeStyle = "white";
        ctx.stroke();
      }
    }
    ctx.globalAlpha = 1;
  }
  function invalidate() {
    if (!frame) frame = requestAnimationFrame(draw);
  }
  $effect(() => {
    void scene;
    void width;
    void height;
    void selected;
    void hover;
    invalidate();
  });
  onMount(() => () => cancelAnimationFrame(frame));
  function hit(e: PointerEvent) {
    let dist = e.pointerType === "touch" ? 24 : 14,
      id = "";
    for (const n of scene.nodes) {
      const d = Math.hypot(n.sx - e.offsetX, n.sy - e.offsetY);
      if (d < dist) {
        dist = d;
        id = n.id;
      }
    }
    return id;
  }
  function choose(id: string) {
    selected = id;
    hover = "";
    play("point");
  }
  function move(e: PointerEvent) {
    if (!drag) {
      hover = hit(e);
      return;
    }
    if (drag.id !== e.pointerId) return;
    const dx = e.clientX - drag.x,
      dy = e.clientY - drag.y;
    if (!drag.moved && Math.hypot(dx, dy) < 4) return;
    drag.moved = true;
    drag.x = e.clientX;
    drag.y = e.clientY;
    yaw += dx * 0.009;
    pitch -= dy * 0.009;
    invalidate();
  }
  function scale(factor: number) {
    zoom = Math.max(0.25, Math.min(10, zoom * factor));
    invalidate();
  }
  function reset() {
    zoom = 1;
    yaw = -0.3;
    pitch = 0.16;
    selected = "";
    query = "";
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
  <Button aria-label="zoom out" onclick={() => scale(0.8)}
    ><Minus size={16} /></Button
  >
  <Button aria-label="zoom in" onclick={() => scale(1.25)}
    ><Plus size={16} /></Button
  >
  <Button aria-label="reset view" onclick={reset}
    ><RotateCcw size={16} /></Button
  >
</div>
{#if !choices.length}<small>no matching entries</small>{/if}
<canvas
  tabindex="0"
  aria-label="3d thought web, use arrows to rotate"
  bind:this={canvas}
  bind:clientWidth={width}
  bind:clientHeight={height}
  onpointerdown={(e) => {
    if (e.button !== 0) return;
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
      drag = undefined;
    }
  }}
  onwheel={(e) => {
    e.preventDefault();
    scale(Math.exp(-e.deltaY * 0.001));
  }}
  onkeydown={keys}
></canvas>
<div class="row spread caption">
  {#if active}<p>{active.day} · {describe(active)}</p>
    <Button onclick={() => active && visit(active)}
      >open <ArrowRight size={14} /></Button
    >
  {:else}<p>
      {items.length} entries · drag to rotate · select a point to revisit it
    </p>{/if}
</div>

<style>
  canvas {
    display: block;
    width: 100%;
    height: clamp(260px, 53dvh, 720px);
    touch-action: none;
    cursor: grab;
    background: radial-gradient(ellipse, var(--vt-tint), transparent 72%);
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
