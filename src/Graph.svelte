<script lang="ts">
  import { onMount } from "svelte";
  import { prefersReducedMotion } from "svelte/motion";
  import { renderer, project, type Camera } from "./orbit";
  import { Button } from "@violet/desktop";
  import { RotateCcw, ArrowRight, Search, X } from "@lucide/svelte";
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
  import { layout } from "./core";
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
    travel = 1;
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
  let expanded = $state(false),
    cursor = $state(0);
  let search: HTMLInputElement;
  const results = $derived(choices.slice(0, 50));
  function selectResult(id: string) {
    expanded = false;
    search.blur();
    query = "";
    choose(id);
  }
  function findKey(e: KeyboardEvent) {
    if (e.key === "Escape") {
      e.preventDefault();
      e.stopPropagation();
      expanded = false;
      search.blur();
    }
    if (e.key === "Enter" && results[cursor]) {
      e.preventDefault();
      selectResult(results[cursor].id);
    }
    if (["ArrowUp", "ArrowDown"].includes(e.key) && results.length) {
      e.stopPropagation();
      e.preventDefault();
      expanded = true;
      cursor =
        (cursor + (e.key === "ArrowUp" ? -1 : 1) + results.length) %
        results.length;
      requestAnimationFrame(() =>
        document
          .getElementById("match-" + cursor)
          ?.scrollIntoView({ block: "nearest" }),
      );
    }
  }
  const pointers = new Map<number, { x: number; y: number }>();
  let distance = 0,
    offsetX = 0,
    offsetY = 0,
    fromZoom = 1,
    fromX = 0,
    fromY = 0;
  function span() {
    const [a, b] = pointers.values();
    return Math.max(1, Math.hypot(b.x - a.x, b.y - a.y));
  }
  function start(e: PointerEvent) {
    if (e.button !== 0 || pointers.size >= 2) return;
    canvas.setPointerCapture(e.pointerId);
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    velocityX = velocityY = 0;
    lastMove = e.timeStamp;
    hover = "";
    if (pointers.size === 2) {
      distance = span();
      if (drag) drag.moved = true;
    } else
      drag = {
        id: e.pointerId,
        x: e.clientX,
        y: e.clientY,
        moved: false,
        node: hit(e),
      };
  }
  function end(e: PointerEvent) {
    if (!pointers.delete(e.pointerId)) return;
    if (pointers.size) {
      const [id, p] = pointers.entries().next().value!;
      drag = { id, ...p, moved: true, node: "" };
      lastMove = e.timeStamp;
      return;
    }
    if (drag && !drag.moved && e.type === "pointerup") choose(drag.node);
    if (e.type !== "pointerup" || e.timeStamp - lastMove > 100)
      velocityX = velocityY = 0;
    drag = undefined;
    invalidate();
  }
  function glide(target: number) {
    fromZoom = zoom;
    fromX = offsetX;
    fromY = offsetY;
    targetZoom = target;
    last = performance.now();
    travel = 0;
    invalidate();
  }
  const scene = $derived.by(() => {
    const ids = new Map(items.map((e, i) => [e.id, i]));
    const { points, edges, extent } = layout(items);
    const nodes = items.map((e, i) => ({
      id: e.id,
      x: points[i].x,
      y: points[i].y,
      z: points[i].z,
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
            ][points[i].palette] || "#ccbaff",
    }));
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
    travel = animate ? Math.min(1, travel + dt / 0.56) : 1;
    const ease = travel * travel * (3 - 2 * travel);
    if (travel < 1) zoom = fromZoom + (targetZoom - fromZoom) * ease;
    else zoom += (targetZoom - zoom) * (animate ? 1 - Math.exp(-dt * 18) : 1);
    const easing = travel < 1 || Math.abs(targetZoom - zoom) > 0.001;
    const breathe = animate && !drag && !moving && !hover && !selected;
    if (breathe) phase += dt;
    const ratio = Math.min(
      devicePixelRatio,
      3,
      Math.sqrt(3000000 / (width * height)),
    );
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
    const pos =
      pivot === undefined
        ? null
        : project(scene.nodes[pivot], camera, scene.extent);
    camera.x = offsetX =
      fromX * (1 - ease) + (pos ? pos.x - width / 2 : 0) * ease;
    camera.y = offsetY =
      fromY * (1 - ease) + (pos ? pos.y - height / 2 : 0) * ease;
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

    selected = id;
    hover = "";
    glide(id ? 2.7 : 1);
    play("point");
    invalidate();
  }
  function move(e: PointerEvent) {
    if (!drag) {
      if (e.pointerType !== "touch") hover = hit(e);
      return;
    }
    if (!pointers.has(e.pointerId)) return;
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointers.size === 2) {
      const next = span();
      scale(next / distance);
      distance = next;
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
    yaw -= dx * 0.009;
    pitch += dy * 0.009;
    velocityX = Math.max(-5, Math.min(5, (-dx * 9) / elapsed));
    velocityY = Math.max(-5, Math.min(5, (dy * 9) / elapsed));
    invalidate();
  }
  function scale(factor: number) {
    travel = 1;
    targetZoom = Math.max(0.25, Math.min(10, targetZoom * factor));
    invalidate();
  }
  function reset() {
    velocityX = velocityY = phase = 0;
    glide(1);
    yaw = -0.3;
    pitch = 0.16;
    selected = hover = query = "";
    invalidate();
  }
  function keys(e: KeyboardEvent) {
    if (e.key === "+" || e.key === "=" || e.key === "-") {
      scale(e.key === "-" ? 0.8 : 1.25);
      return;
    }
    if (e.key === "Escape" && selected) {
      e.stopPropagation();
      reset();
      return;
    }
    if (!e.key.startsWith("Arrow")) return;
    e.preventDefault();
    e.stopPropagation();
    yaw += e.key === "ArrowLeft" ? -0.12 : e.key === "ArrowRight" ? 0.12 : 0;
    pitch += e.key === "ArrowDown" ? -0.12 : e.key === "ArrowUp" ? 0.12 : 0;
    invalidate();
  }
</script>

<div class="controls row">
  <div
    class="finder"
    onfocusout={(e) => {
      if (!e.currentTarget.contains(e.relatedTarget as Node)) expanded = false;
    }}
  >
    <Search size={16} />
    <input
      class="vt-input"
      role="combobox"
      aria-autocomplete="list"
      aria-expanded={expanded}
      aria-controls="matches"
      aria-activedescendant={expanded && results[cursor]
        ? "match-" + cursor
        : undefined}
      bind:this={search}
      placeholder="find an entry"
      aria-label="search all entries"
      bind:value={query}
      onfocus={() => {
        expanded = true;
        cursor = 0;
      }}
      oninput={() => {
        cursor = 0;
        expanded = true;
      }}
      onkeydown={findKey}
    />
    {#if expanded}<Button
        variant="quiet"
        aria-label="close search"
        onclick={() => {
          query = "";
          expanded = false;
        }}><X size={16} /></Button
      >{/if}
    {#if expanded}
      <div class="matches" id="matches" role="listbox" aria-label="entries">
        {#each results as entry, i (entry.id)}
          <button
            role="option"
            id={"match-" + i}
            aria-selected={i === cursor}
            onmousedown={(e) => e.preventDefault()}
            onclick={() => selectResult(entry.id)}
          >
            <small>{entry.day} · {labels[entry.kind]}</small>
            <span
              >{entry.text ||
                index.get(entry.parent)?.text ||
                moods[entry.mood]}</span
            >
          </button>
        {:else}<small>no matching entries</small>{/each}
      </div>
    {/if}
  </div>
  <Button variant="quiet" aria-label="reset view" onclick={reset}
    ><RotateCcw size={17} /></Button
  >
</div>
<div class={["stage", { focused: !!selected }]}>
  <canvas
    tabindex="0"
    aria-label="3d thought web, use arrows to rotate"
    bind:this={canvas}
    bind:clientWidth={width}
    bind:clientHeight={height}
    onpointerdown={start}
    onpointermove={move}
    onpointerleave={() => (hover = "")}
    onpointercancel={end}
    onpointerup={end}
    onlostpointercapture={end}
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
    {choices.length === 1 ? "entry" : "entries"}</small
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
    height: clamp(240px, 46dvh, 620px);
    touch-action: none;
    cursor: grab;
    background: radial-gradient(ellipse, var(--vt-tint), transparent 72%);
  }

  canvas:active {
    cursor: grabbing;
  }
  .finder {
    position: relative;
    display: flex;
    align-items: center;
    flex: 1;
    min-width: 0;
    gap: 0.45em;
    color: var(--vt-dim);
    border-bottom: 1px solid var(--vt-line);
  }
  .finder:focus-within {
    border-color: var(--vt-accent);
  }
  .finder input {
    flex: 1;
    min-width: 0;
    background: transparent;
    border: 0;
    padding-inline: 0;
    text-overflow: ellipsis;
  }
  .matches {
    position: absolute;
    left: 0;
    right: 0;
    top: calc(100% + 5px);
    z-index: 2;
    background: var(--vt-panel);
    border: 1px solid var(--vt-line);
    max-height: min(18rem, 34dvh);
    overflow: auto;
    overscroll-behavior: contain;
    padding: 0.35em;
    box-shadow: 0 10px 24px #0004;
  }
  .matches button {
    display: grid;
    text-align: left;
    gap: 0.14em;
    width: 100%;
    padding: 0.6em;
    color: var(--vt-text);
    grid-template-columns: minmax(0, 1fr);
  }
  .matches span {
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .matches button:is(:hover, [aria-selected="true"]) {
    background: var(--vt-tint);
  }
  .matches small {
    font-size: 0.75em;
    color: var(--vt-accent);
  }
  .caption {
    min-height: 3em;
  }
</style>
