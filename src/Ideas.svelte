<script lang="ts">
  import { Panel, Button } from "@violet/desktop";
  import {
    Lightbulb,
    Plus,
    ArrowUp,
    ChevronRight,
    ArrowLeft,
  } from "@lucide/svelte";
  import { parse, type Entry } from "./data";
  let {
    items,
    thread = $bindable(),
    add,
  }: {
    items: Entry[];
    thread: string;
    add: (
      kind: string,
      text: string,
      mood?: number,
      parent?: string,
    ) => Promise<boolean>;
  } = $props();
  let title = $state(""),
    drafts = $state<Record<string, string>>(
      JSON.parse(localStorage.getItem("humm.ideaDrafts") || "{}"),
    );
  $effect(() => {
    localStorage.setItem("humm.ideaDrafts", JSON.stringify(drafts));
  });
  const ideas = $derived(items.filter((e) => e.kind === "idea"));
  const parts = $derived.by(() => {
    const grouped = new Map<string, Entry[]>();
    for (const item of items)
      if (item.kind === "more") {
        if (!grouped.has(item.parent)) grouped.set(item.parent, []);
        grouped.get(item.parent)!.push(item);
      }
    return grouped;
  });
  const current = $derived(ideas.find((e) => e.id === thread));
  const stamp = (d: string) =>
    parse(d)
      .toLocaleDateString("en", {
        month: "short",
        day: "numeric",
        year: "numeric",
      })
      .toLowerCase();
  let pending = $state<Entry>();
  let dialog: HTMLDialogElement;
  function confirmDelete(entry: Entry) {
    pending = entry;
    dialog.showModal();
  }
  async function remove() {
    const entry = pending;
    if (!entry) return;
    if (await add("remove", "", 0, entry.id)) {
      if (entry.kind === "idea") {
        delete drafts[entry.id];
        thread = "";
      }
      dialog.close();
    }
  }
  async function start() {
    if (!title.trim()) return;
    if (await add("idea", title)) {
      title = "";
      thread = ideas[0].id;
    }
  }
  async function extend() {
    const id = thread;
    const text = drafts[id];
    if (text?.trim() && (await add("more", text, 0, id)) && drafts[id] === text)
      drafts[id] = "";
  }
</script>

<dialog
  bind:this={dialog}
  aria-label="confirm deletion"
  onkeydown={(e) => e.stopPropagation()}
>
  {#if pending}
    <h2>
      {pending.kind === "idea"
        ? "delete this idea and all its thoughts?"
        : "delete this thought?"}
    </h2>
    <p class="prose">{pending.text}</p>
    <div class="row spread">
      <Button onclick={() => dialog.close()}>cancel</Button><Button
        variant="primary"
        onclick={remove}>delete</Button
      >
    </div>
  {/if}
</dialog>
{#if current}
  <div class="detail">
    <Button variant="quiet" onclick={() => (thread = "")}
      ><ArrowLeft size={16} /> all ideas</Button
    >
    <Panel title="idea">
      <h2>{current.text}</h2>
      <div class="row spread">
        <small>started {stamp(current.day)}</small><Button
          variant="quiet"
          onclick={() => current && confirmDelete(current)}>delete idea</Button
        >
      </div>
      <form
        onsubmit={(e) => {
          e.preventDefault();
          extend();
        }}
      >
        <textarea
          class="vt-input"
          placeholder="where did this thought take you?"
          aria-label="idea update"
          bind:value={drafts[thread]}
          onkeydown={(e) => {
            if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) {
              e.preventDefault();
              extend();
            }
          }}
        ></textarea>
        <Button
          type="submit"
          variant="primary"
          disabled={!drafts[thread]?.trim()}
          >add thought <ArrowUp size={16} /></Button
        >
      </form>
      {#each parts.get(thread) || [] as part}
        <article>
          <div class="row spread">
            <small>{stamp(part.day)}</small><Button
              variant="quiet"
              onclick={() => confirmDelete(part)}>delete thought</Button
            >
          </div>
          <div class="prose">{part.text}</div>
        </article>
      {/each}
    </Panel>
  </div>
{:else}
  <Panel title="new idea">
    <form
      class="row"
      onsubmit={(e) => {
        e.preventDefault();
        start();
      }}
    >
      <input
        class="vt-input"
        aria-label="new idea"
        placeholder="name your idea"
        bind:value={title}
      />
      <Button type="submit" variant="primary" disabled={!title.trim()}
        ><Plus size={16} />start</Button
      >
    </form>
  </Panel>
  <div class="cards">
    {#each ideas as idea (idea.id)}
      <button class="idea" onclick={() => (thread = idea.id)}>
        <div class="row spread">
          <Lightbulb size={19} /><small
            >{stamp(parts.get(idea.id)?.[0].day || idea.day)}</small
          >
        </div>
        <h2>{idea.text}</h2>
        {#if parts.has(idea.id)}<p>{parts.get(idea.id)?.[0].text}</p>{/if}
        <div class="row spread foot">
          {parts.get(idea.id)?.length || 0}
          {parts.get(idea.id)?.length === 1 ? "update" : "updates"}<ChevronRight
            size={17}
          />
        </div>
      </button>
    {:else}<p>
        give an idea a name, then come back to add thoughts as it grows.
      </p>{/each}
  </div>
{/if}

<style>
  dialog {
    background: var(--vt-panel);
    color: var(--vt-text);
    border: 1px solid var(--vt-edge);
    width: min(90vw, 420px);
    padding: 1.5em;
  }
  dialog::backdrop {
    background: #060311b8;
  }
  dialog p {
    max-height: 38dvh;
    overflow: auto;
  }
  .prose {
    white-space: pre-wrap;
    overflow-wrap: anywhere;
  }
  .cards {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(min(100%, 280px), 1fr));
    gap: 1em;
    margin-top: 1.6em;
  }
  .idea {
    display: flex;
    flex-direction: column;
    gap: 0.85em;
    align-items: stretch;
    text-align: left;
    padding: 1.25em;
    background: color-mix(in srgb, var(--vt-panel) 94%, transparent);
    border: 1px solid var(--vt-line);
    color: var(--vt-accent);
    min-height: 165px;
  }
  .idea:hover {
    border-color: var(--vt-accent);
  }
  h2 {
    font-size: 1.15em;
    color: var(--vt-text);
    margin: 0;
    overflow-wrap: anywhere;
  }
  .idea p {
    margin: 0;
    overflow: hidden;
    display: -webkit-box;
    line-clamp: 3;
    -webkit-line-clamp: 3;
    -webkit-box-orient: vertical;
  }
  .foot {
    font-size: 0.8em;
    margin-top: auto;
  }
  .detail {
    max-width: 760px;
    margin: auto;
    display: grid;
    gap: 1.8em;
    grid-template-columns: minmax(0, 1fr);
  }
  .detail :global(.vt-btn) {
    justify-self: start;
  }
  .detail form {
    display: grid;
    justify-items: end;
    gap: 0.75em;
  }
  .detail form :global(.vt-btn) {
    justify-self: end;
  }
</style>
