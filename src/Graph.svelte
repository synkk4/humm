<script lang="ts">
  import { Button } from "@violet/desktop";
  import { colors, moods, type Entry } from "./data";
  let { items, visit }: { items: Entry[]; visit: (day: string) => void } =
    $props();
  let zoom = $state(1),
    x = $state(0),
    y = $state(0),
    selected = $state(""),
    hover = $state("");
  let drag: { id: string; x: number; y: number; moved: boolean } | undefined;
  let moved = $state<Record<string, { x: number; y: number }>>({});
  let width = $state(500),
    height = $state(500);
  const fit = $derived(
    Math.min(
      1,
      width / (380 + 26 * Math.sqrt(items.length)),
      height / (350 + 26 * Math.sqrt(items.length)),
    ),
  );
  const factor = $derived(zoom * fit);
  const nodes = $derived.by(() => {
    const counts = [0, 0, 0, 0, 0, 0];
    return items.map((item) => {
      const i = counts[item.mood]++,
        angle = (item.mood * Math.PI) / 3,
        r = 22 * Math.sqrt(i + 1);
      return {
        ...item,
        ...(moved[item.id] ?? {
          x: Math.cos(angle) * 145 + Math.cos(i * 2.4) * r,
          y: Math.sin(angle) * 145 + Math.sin(i * 2.4) * r,
        }),
      };
    });
  });
  const active = $derived(nodes.find((n) => n.id === (hover || selected)));
  const links = $derived.by(() => {
    const days = new Map<string, string>();
    const index = new Map(nodes.map((n) => [n.id, n]));
    return nodes.map((n) => {
      const target = index.get(n.parent) || index.get(days.get(n.day) || "");
      days.set(n.day, n.id);
      return { n, target };
    });
  });
  function begin(e: PointerEvent, id = "") {
    const svg = e.currentTarget as SVGSVGElement;
    svg.setPointerCapture(e.pointerId);
    drag = { id, x: e.clientX, y: e.clientY, moved: false };
  }
  function move(e: PointerEvent) {
    if (!drag) return;
    const dx = e.clientX - drag.x,
      dy = e.clientY - drag.y;
    if (!dx && !dy) return;
    drag.x = e.clientX;
    drag.y = e.clientY;
    drag.moved = true;
    const node = nodes.find((n) => n.id === drag?.id);
    if (node)
      moved[node.id] = { x: node.x + dx / factor, y: node.y + dy / factor };
    else {
      x += dx;
      y += dy;
    }
  }
  function scale(value: number) {
    zoom = Math.max(0.08, Math.min(6, value));
  }
</script>

<div class="row">
  <Button onclick={() => scale(zoom / 1.3)} aria-label="zoom out">−</Button>
  <Button
    onclick={() => {
      zoom = 1;
      x = y = 0;
      moved = {};
    }}>reset</Button
  >
  <Button onclick={() => scale(zoom * 1.3)} aria-label="zoom in">+</Button>
  <select aria-label="explore entries" bind:value={selected}
    ><option value="">explore entries</option>{#each items as item}<option
        value={item.id}>{item.day} · {item.text || moods[item.mood]}</option
      >{/each}</select
  >
</div>
<svg
  bind:clientWidth={width}
  bind:clientHeight={height}
  role="application"
  aria-label="thought web"
  onpointerdown={(e) =>
    begin(e, (e.target as Element).getAttribute("data-id") || "")}
  onpointermove={move}
  onpointercancel={() => (drag = undefined)}
  onpointerup={() => {
    if (drag && !drag.moved) selected = drag.id;
    drag = undefined;
    hover = "";
  }}
  onwheel={(e) => {
    e.preventDefault();
    scale(zoom * Math.exp(-e.deltaY * 0.001));
  }}
>
  <svg x="50%" y="50%" overflow="visible">
    <g transform={"translate(" + x + " " + y + ") scale(" + factor + ")"}>
      {#each links as { n, target }}
        <line
          x1={n.x}
          y1={n.y}
          x2={Math.cos((n.mood * Math.PI) / 3) * 145}
          y2={Math.sin((n.mood * Math.PI) / 3) * 145}
          stroke={colors[n.mood] || "white"}
          opacity=".45"
        />
        {#if target}<line
            x1={n.x}
            y1={n.y}
            x2={target.x}
            y2={target.y}
            stroke="var(--vt-accent)"
            opacity={active === n || active === target ? 1 : 0.3}
          />{/if}
      {/each}
      {#each ["thoughts", ...moods.slice(1)] as label, i}
        {#if items.some((n) => n.mood === i)}<text
            x={Math.cos((i * Math.PI) / 3) * 145}
            y={Math.sin((i * Math.PI) / 3) * 145}
            fill={colors[i] && i ? colors[i] : "white"}
            text-anchor="middle">{label}</text
          >{/if}
      {/each}
      {#each nodes as n (n.id)}
        <circle
          role="img"
          aria-label={n.text || moods[n.mood]}
          data-id={n.id}
          cx={n.x}
          cy={n.y}
          r={(active === n ? 12 : n.kind === "idea" ? 10 : 8) /
            Math.max(0.65, fit)}
          fill={colors[n.mood] && n.mood ? colors[n.mood] : "var(--vt-accent)"}
          onpointerenter={() => (hover = n.id)}
          onpointerleave={() => (hover = "")}
        />
      {/each}
    </g></svg
  ></svg
>
{#if active}<p>{active.day} · {moods[active.mood]} {active.text}</p>
  <Button onclick={() => visit(active.day)}>open day</Button>
{:else}<p>
    drag to move · tap a point to revisit it · lines connect moods, shared days
    and ideas
  </p>{/if}

<style>
  svg[role] {
    width: 100%;
    height: 55vh;
    touch-action: none;
    cursor: grab;
    background: radial-gradient(circle, var(--vt-tint), transparent 67%);
  }
  circle {
    cursor: pointer;
    stroke: var(--vt-bg);
    stroke-width: 2;
  }
  text {
    font: 14px var(--vt-font);
    pointer-events: none;
  }
  select {
    min-width: 0;
    flex: 1;
  }
  @media (prefers-reduced-motion: no-preference) {
    :global([data-motion="true"]) circle {
      animation: pulse 4s infinite alternate;
    }
    circle:nth-child(odd) {
      animation-delay: -2s;
    }
  }
  @keyframes pulse {
    to {
      filter: drop-shadow(0 0 5px var(--vt-accent));
    }
  }
</style>
