<script lang="ts">
  import "@violet/desktop/theme.css";
  import "./style.css";
  import { onMount, tick } from "svelte";
  import {
    AppShell,
    Dropdown,
    Menu,
    Button,
    Panel,
    Settings,
    MobileNav,
    createPreferences,
  } from "@violet/desktop";
  import {
    BookOpen,
    CalendarDays,
    Lightbulb,
    Orbit,
    Settings2,
    ChevronLeft,
    ChevronRight,
    Plus,
    Check,
    ArrowUp,
    ArrowRight,
    Cloud,
    Feather,
  } from "@lucide/svelte";
  import { onBackButtonPress } from "@tauri-apps/api/app";
  import { invoke } from "@tauri-apps/api/core";
  import {
    native,
    date,
    parse,
    journal,
    moods,
    colors,
    sound,
    pitches,
    type Entry,
  } from "./data";
  import Graph from "./Graph.svelte";
  import Excerpt from "./Excerpt.svelte";
  import Buddy from "./Buddy.svelte";
  import Ideas from "./Ideas.svelte";
  const tabs = [
    { id: "today", icon: BookOpen },
    { id: "year", icon: CalendarDays },
    { id: "ideas", icon: Lightbulb },
    { id: "web", icon: Orbit },
    { id: "settings", icon: Settings2 },
  ].map((t) => ({ ...t, label: t.id }));
  const prefs = createPreferences("humm.appearance");
  const quotes = [
    "a little space to hear yourself.",
    "you can have a hard day and still be on your way.",
    "a small kindness to yourself counts, too.",
    "ordinary days make room for change.",
    "pause here. what helped today feel good?",
    "keep a little of this light for later.",
  ];
  const prompts = [
    "what’s on your mind?",
    "what’s one small thing you’re grateful for?",
    "picture tomorrow going well. what do you notice?",
    "what helped you feel like yourself today?",
    "what could make the first two minutes easier?",
  ];
  let page = $state("today"),
    today = $state(date()),
    day = $state(date()),
    year = $state(new Date().getFullYear());
  let entries = $state.raw<Entry[]>([]),
    error = $state(""),
    status = $state(""),
    busy = $state(false);
  let name = $state(localStorage.getItem("name") || ""),
    sounds = $state(localStorage.getItem("sound") !== "off"),
    haptics = $state(localStorage.getItem("tap") !== "off");
  let drafts = $state<Record<string, string>>(
    JSON.parse(localStorage.getItem("drafts") || "{}"),
  );
  let task = $state(""),
    feeling = $state(0),
    prompt = $state(0),
    thread = $state("");
  let host = $state(""),
    key = $state(""),
    enabled = $state(false),
    desktop = $state(true),
    syncing = false,
    syncStatus = $state("");
  let editor = $state<HTMLTextAreaElement>();
  const daily = $derived(entries.filter((e) => e.day === day));
  const checkins = $derived(daily.filter((e) => e.kind === "mood"));
  const mood = $derived(checkins[0]?.mood || 0);
  const notes = $derived(
    daily.filter((e) => ["note", "why", "idea", "more"].includes(e.kind)),
  );
  const tasks = $derived(daily.filter((e) => e.kind === "task"));
  const states = $derived(
    new Map(
      entries
        .filter((e) => ["done", "open"].includes(e.kind))
        .reverse()
        .map((e) => [e.parent, e.kind]),
    ),
  );
  const done = (t: Entry) => states.get(t.id) === "done";
  const complete = $derived(tasks.filter(done).length);
  const carried = $derived(
    new Set(entries.filter((e) => e.kind === "task").map((e) => e.parent)),
  );
  const previous = $derived(
    entries.filter(
      (e) =>
        e.kind === "task" && e.day < today && !done(e) && !carried.has(e.id),
    ),
  );
  const historyMoods = $derived(
    new Map(
      entries
        .filter((e) => e.kind === "mood")
        .reverse()
        .map((e) => [e.day, e.mood]),
    ),
  );
  const recorded = $derived(new Set(entries.map((e) => e.day)));
  let artMode = $state(localStorage.getItem("humm.object") || "cloud");
  let deleted = $state<string[]>(
    JSON.parse(localStorage.getItem("humm.deletedSounds") || "[]"),
  );
  $effect(() => {
    localStorage.setItem("humm.object", artMode);
    localStorage.setItem("humm.deletedSounds", JSON.stringify(deleted));
  });
  function play(kind: string) {
    if (deleted.includes(kind)) return;
    if (sounds) sound(kind);
  }
  function browse(e: Entry) {
    if (e.kind === "idea" || e.kind === "more") {
      go("ideas");
      thread = e.kind === "idea" ? e.id : e.parent;
    } else go("today", e.day);
  }
  function feedbackClick(e: MouseEvent) {
    const button = (e.target as Element).closest("button,summary");
    if (!button || button.closest(".effects")) return;
    if (button.closest(".faces")) play("face");
    else if (button.closest("nav")) play("nav");
    else if (button.closest(".vt-menu")) play("point");
    else play("tap");
  }
  $effect(() => {
    if (!status) return;
    const timer = setTimeout(() => (status = ""), 2200);
    return () => clearTimeout(timer);
  });
  const week = $derived(
    Array.from({ length: 7 }, (_, i) => date(i - 6, parse(day))),
  );
  let hour = $state(new Date().getHours());
  const period = $derived(
    hour < 12 ? "morning" : hour < 18 ? "afternoon" : "evening",
  );
  $effect(() => {
    localStorage.setItem("name", name);
    localStorage.setItem("sound", sounds ? "on" : "off");
    localStorage.setItem("tap", haptics ? "on" : "off");
    localStorage.setItem("drafts", JSON.stringify(drafts));
  });
  function widget(tap = false) {
    if (!native) return;
    if (/android/i.test(navigator.userAgent)) {
      if (tap && haptics) navigator.vibrate?.(14);
      return;
    }
    const list = entries.filter((e) => e.kind === "task" && e.day === today);
    const snapshot = JSON.stringify({
      day: today,
      mood: moods[historyMoods.get(today) || 0] || "check in",
      progress: list.length
        ? list.filter(done).length + " of " + list.length + " done"
        : "plan today",
      week: Array.from(
        { length: 7 },
        (_, i) => historyMoods.get(date(i - 6)) || 0,
      ),
    });
    invoke("feedback", { snapshot, tap: tap && haptics }).catch(
      (e) => (error = String(e)),
    );
  }
  let revision = 0;
  let lastCount = -1;
  async function refresh() {
    const current = ++revision;
    try {
      const count = native ? await invoke<number>("entry_count") : -1;
      if (native && count === lastCount) return;
      const result = await journal();
      if (current === revision) {
        lastCount = count;
        entries = result;
        widget();
      }
    } catch (e) {
      error = String(e);
    }
  }
  async function sync() {
    if (!native || syncing || !enabled || desktop) return;
    syncing = true;
    try {
      await invoke("sync_home");
      await refresh();
      syncStatus = "synced at " + new Date().toLocaleTimeString();
    } catch (e) {
      syncStatus = "saved locally · retrying automatically · " + e;
    } finally {
      syncing = false;
    }
  }
  async function configure(save = false) {
    try {
      const config = save ? [host.trim(), key.trim(), !enabled] : null;
      [host, key, enabled, desktop] = await invoke<
        [string, string, boolean, boolean]
      >("pairing", { config });
      syncStatus = "";
      error = "";
      await sync();
    } catch (e) {
      error = String(e);
    }
  }
  onMount(() => {
    refresh();
    if (native) configure();
    const poll = setInterval(() => {
      if (document.hidden) return;
      hour = new Date().getHours();
      if (today !== date()) {
        if (day === today) day = date();
        today = date();
      }
      if (desktop && enabled) refresh();
      else sync();
    }, 15000);
    return () => clearInterval(poll);
  });
  async function add(
    kind: string,
    text = "",
    value = 0,
    parent = "",
    when = day,
  ) {
    if (busy) return false;
    busy = true;
    error = "";
    status = "";
    play(kind);
    try {
      ++revision;
      entries = await journal({
        day: when,
        kind,
        text: text.trim(),
        mood: value,
        parent,
      });
      widget(true);
      void sync();
      status =
        kind === "done"
          ? "one step further. nicely done" + (name ? ", " + name : "") + "!"
          : kind === "mood"
            ? ""
            : kind === "open"
              ? "take your time."
              : kind === "remove"
                ? "removed"
                : "saved";
      return true;
    } catch (e) {
      error = "couldn’t save · " + e;
      return false;
    } finally {
      busy = false;
    }
  }
  async function saveNote() {
    const id = day;
    const value = drafts[id];
    if (
      value?.trim() &&
      (await add(prompt === 5 ? "why" : "note", value, feeling))
    ) {
      if (drafts[id] === value) drafts[id] = "";
      feeling = 0;
      prompt = 0;
    }
  }
  function go(target: string, when = today, push = true) {
    if (push) history.pushState({ page: target, day: when }, "");
    page = target;
    day = when;
    status = "";
    thread = "";
    feeling = prompt = 0;
    window.scrollTo(0, 0);
    tick().then(() => document.querySelector<HTMLElement>("h1")?.focus());
  }
  function monthDays(month: number) {
    return Array.from(
      { length: new Date(year, month + 1, 0).getDate() },
      (_, i) => {
        const d = date(0, new Date(year, month, i + 1));
        return { d, level: historyMoods.get(d) || 0 };
      },
    );
  }
  let sheet = $state<HTMLDialogElement | null>(null);
  onMount(() => {
    if (!native || !/android/i.test(navigator.userAgent)) return;
    const observer = new MutationObserver(
      () => (sheet = document.querySelector("dialog[open]")),
    );
    observer.observe(document.body, {
      attributes: true,
      attributeFilter: ["open"],
      subtree: true,
      childList: true,
    });
    return () => observer.disconnect();
  });
  $effect(() => {
    if (!native || !/android/i.test(navigator.userAgent) || (!sheet && !thread))
      return;
    const subscription = onBackButtonPress(() => {
      if (sheet) {
        if (sheet.classList.contains("vt-menu"))
          sheet.dispatchEvent(new Event("cancel", { cancelable: true }));
        else sheet.close();
      } else thread = "";
    });
    return () => {
      void subscription.then((handle) => handle.unregister());
    };
  });
  function keyboard(e: KeyboardEvent) {
    if (e.defaultPrevented || document.querySelector("dialog[open]")) return;
    if (e.key === "Escape") {
      if (thread) {
        thread = "";
        return;
      }
      if (page !== "today" || day !== today) {
        if (history.state?.page) history.back();
        else go("today", today, false);
      } else (document.activeElement as HTMLElement)?.blur();
    }
    if (e.ctrlKey || e.metaKey) {
      if (e.key === "Enter" && page === "today") {
        e.preventDefault();
        saveNote();
      }
      const tab = tabs[Number(e.key) - 1];
      if (tab) {
        e.preventDefault();
        go(tab.id);
      }
    }
  }
</script>

<svelte:window
  onclick={feedbackClick}
  onkeydown={keyboard}
  onpopstate={(e) => go(e.state?.page || "today", e.state?.day || today, false)}
  onfocus={() => {
    refresh();
    sync();
  }}
/>
{#snippet faces(value: number, select: (i: number) => void, small = false)}
  <div class={["faces", { small }]} data-arrow-group>
    {#each moods.slice(1) as label, i}
      <button
        type="button"
        aria-label={label}
        title={label}
        aria-pressed={value === i + 1}
        style:--face={colors[i + 1]}
        onclick={() => select(i + 1)}
      >
        <svg
          viewBox="0 0 24 24"
          width={small ? 22 : 34}
          fill="currentColor"
          aria-hidden="true"
        >
          <path d="M7 1h10v2h4v4h2v10h-2v4h-4v2H7v-2H3v-4H1V7h2V3h4z" />
          <path
            fill="#21182a"
            d={i === 4
              ? "M5 11V8h2V6h2v2h2v3H9V9H7v2zM13 11V8h2V6h2v2h2v3h-2V9h-2v2z"
              : "M6 8h3v4H6zM15 8h3v4h-3z"}
          />
          <path
            fill="#21182a"
            d={[
              "M7 18v-3h2v-2h6v2h2v3h-2v-2H9v2z",
              "M9 16h2v-2h5v2h-5v2H9z",
              "M8 15h8v2H8z",
              "M7 14h2v2h6v-2h2v2h-2v2H9v-2H7z",
              "M7 14h10v3h-2v2H9v-2H7z",
            ][i]}
          />
        </svg>
        {#if !small}{label}{/if}
      </button>
    {/each}
  </div>
{/snippet}
<AppShell preferences={prefs.values} arrows>
  {#snippet header()}
    <div class="bar">
      <strong><Cloud size={24} /> humm</strong>
      <nav class="desktop" data-arrow-group>
        {#each tabs as tab}<Button
            variant="quiet"
            aria-current={page === tab.id ? "page" : undefined}
            onclick={() => go(tab.id)}><tab.icon size={17} />{tab.label}</Button
          >{/each}
      </nav>
    </div>
  {/snippet}
  {#snippet navigation()}
    <MobileNav items={tabs} current={page} onselect={(tab) => go(tab.id)}
      >{#snippet icon(tab)}<tab.icon size={21} />{/snippet}</MobileNav
    >
  {/snippet}
  {#if prefs.values.art}<Buddy
      {page}
      {artMode}
      motion={prefs.values.motion && page !== "web"}
      palette={prefs.values.palette}
      activity={entries.length}
      {mood}
    />{/if}
  <div class="context-trigger">
    <Menu
      label="humm"
      context=".vt-shell"
      items={[
        ...tabs.map((tab) => ({ label: tab.id, run: () => go(tab.id) })),
        {
          label: sounds ? "mute sounds" : "enable sounds",
          run: () => (sounds = !sounds),
        },
      ]}
    />
  </div>
  <div class="workspace">
    {#if error}<p role="alert">{error}</p>{/if}
    {#if page === "today"}
      <section class="hero">
        <div class="intro">
          <div class="row date">
            <Button
              aria-label="previous day"
              variant="quiet"
              onclick={() => go("today", date(-1, parse(day)))}
              ><ChevronLeft size={16} /></Button
            >
            {parse(day)
              .toLocaleDateString("en-US", {
                weekday: "long",
                month: "long",
                day: "numeric",
              })
              .toLowerCase()}
            <Button
              aria-label="next day"
              variant="quiet"
              onclick={() => go("today", date(1, parse(day)))}
              ><ChevronRight size={16} /></Button
            >
          </div>
          <h1 tabindex="-1">
            {day === today
              ? "good " + period
              : day < today
                ? "looking back"
                : "looking ahead"}{name.trim() ? ", " + name.trim() : ""}.
          </h1>
          {#if day !== today}<Button onclick={() => go("today")}
              >back to today</Button
            >{:else}<p>{quotes[mood]}</p>{/if}
        </div>
      </section>
      <div class="layout">
        <div class="vt-stack">
          <Panel title="how are you feeling?">
            {@render faces(mood, (i) =>
              i === mood
                ? add("remove", "", 0, checkins[0].id)
                : add("mood", "", i),
            )}
            {#if checkins.length}<details>
                <summary>mood changes · {checkins.length}</summary>
                {#each checkins as entry}
                  <div class="row spread">
                    <span style:color={colors[entry.mood]}
                      >{moods[entry.mood]}</span
                    >
                    <Button
                      variant="quiet"
                      aria-label={"remove " + moods[entry.mood]}
                      onclick={() => add("remove", "", 0, entry.id)}
                      >remove</Button
                    >
                  </div>
                {/each}
              </details>{/if}
            {#if mood}<Button
                variant="quiet"
                onclick={() => {
                  prompt = 5;
                  feeling = mood;
                  editor?.focus();
                }}>what’s behind it? <ArrowRight size={14} /></Button
              >{/if}
          </Panel>
          <Panel title="journal">
            {#snippet tools()}<Button
                variant="quiet"
                onclick={() => {
                  prompt = (prompt + 1) % prompts.length;
                  editor?.focus();
                }}><Feather size={14} />prompt</Button
              >{/snippet}
            {#if prompt}<p>
                {prompts[prompt] || "what’s behind this feeling?"}
              </p>{/if}
            <textarea
              bind:this={editor}
              class="vt-input"
              aria-label="journal entry"
              placeholder={prompt ? "" : prompts[0]}
              bind:value={drafts[day]}
            ></textarea>
            <div class="row spread">
              {@render faces(
                feeling,
                (i) => (feeling = i === feeling ? 0 : i),
                true,
              )}
              <Button
                variant="primary"
                disabled={!drafts[day]?.trim() || busy}
                onclick={saveNote}>save <ArrowUp size={16} /></Button
              >
            </div>
            {#each notes as note (note.id)}
              <article>
                <div class="row spread">
                  <small
                    style:color={note.mood
                      ? colors[note.mood]
                      : "var(--vt-accent)"}
                    >{[
                      note.kind === "more"
                        ? "idea update"
                        : note.kind === "why"
                          ? "reflection"
                          : note.kind,
                      moods[note.mood],
                    ]
                      .filter(Boolean)
                      .join(" · ")}</small
                  >
                  {#if note.kind === "idea" || note.kind === "more"}<Button
                      variant="quiet"
                      onclick={() => browse(note)}
                      >open idea <ArrowRight size={14} /></Button
                    >{/if}
                </div>
                <Excerpt text={note.text} />
              </article>
            {/each}
          </Panel>
        </div>
        <div class="vt-stack">
          <Panel title="small steps">
            {#snippet tools()}{complete} / {tasks.length} done{/snippet}
            <progress max={tasks.length || 1} value={complete}></progress>
            {#if !tasks.length}<p>what’s one thing you’d like to do?</p>{/if}
            {#each tasks as item}
              <div class="row">
                <button
                  class={["task", { finished: done(item) }]}
                  onclick={() =>
                    add(done(item) ? "open" : "done", "", 0, item.id)}
                  ><span
                    >{#if done(item)}<Check size={16} />{/if}</span
                  >{item.text}</button
                >
                {#if !done(item) && !carried.has(item.id)}<Button
                    variant="quiet"
                    aria-label="move to tomorrow"
                    title="try tomorrow"
                    onclick={() =>
                      add("task", item.text, 0, item.id, date(1, parse(day)))}
                    ><ArrowRight size={16} /></Button
                  >{:else if carried.has(item.id)}<small>carried</small>{/if}
              </div>
            {/each}
            <form
              class="row"
              onsubmit={async (e) => {
                e.preventDefault();
                if (task.trim() && (await add("task", task))) task = "";
              }}
            >
              <input
                class="vt-input"
                aria-label="new task"
                placeholder="add a small step"
                bind:value={task}
              /><Button type="submit" aria-label="add task"
                ><Plus size={18} /></Button
              >
            </form>
            {#if tasks.length && complete === tasks.length}<p>
                you did it{name ? ", " + name : ""}! take a moment to enjoy
                that.
              </p>{/if}
            {#if day === today && previous.length}
              <details>
                <summary>another chance · {previous.length}</summary>
                <p>it’s okay to need more time. pick just one for today.</p>
                {#each previous as item}<Button
                    onclick={() => add("task", item.text, 0, item.id)}
                    >+ {item.text}</Button
                  >{/each}
              </details>
            {/if}
          </Panel>
          <Panel title="last seven days">
            {#snippet tools()}<Button variant="quiet" onclick={() => go("year")}
                >year <ArrowRight size={14} /></Button
              >{/snippet}
            <div class="row week">
              {#each week as d}<button
                  class={{ current: d === day }}
                  onclick={() => go("today", d)}
                  aria-label={d +
                    " " +
                    (moods[historyMoods.get(d) || 0] || "no mood")}
                  ><i style:background={colors[historyMoods.get(d) || 0]}
                  ></i>{parse(d)
                    .toLocaleDateString("en", { weekday: "short" })
                    .toLowerCase()}</button
                >{/each}
            </div>
          </Panel>
        </div>
      </div>
    {:else}
      <h1 tabindex="-1">{page === "web" ? "thought web" : page}</h1>
      {#if page === "year"}
        <div class="row spread">
          <Button aria-label="previous year" onclick={() => year--}>←</Button
          >{year} · {[...historyMoods.keys()].filter((d) =>
            d.startsWith(year + "-"),
          ).length} days checked in<Button
            aria-label="next year"
            onclick={() => year++}>→</Button
          >
        </div>
        <div class="months">
          {#each Array(12) as _, m}
            <Panel
              title={new Date(year, m, 1)
                .toLocaleDateString("en", { month: "long" })
                .toLowerCase()}
            >
              <div class="month">
                {#each "mtwtfss" as letter}<small>{letter}</small>{/each}
                {#each monthDays(m) as { d, level }, i}
                  <button
                    style:grid-column={i === 0
                      ? parse(d).getDay() || 7
                      : undefined}
                    style:background={colors[level]}
                    class={{ filled: level > 0, current: d === today }}
                    title={d + " " + moods[level]}
                    onclick={() => go("today", d)}
                    >{i + 1}{recorded.has(d) && !level ? "·" : ""}</button
                  >
                {/each}
              </div></Panel
            >
          {/each}
        </div>
      {:else if page === "ideas"}
        <Ideas items={entries} bind:thread {add} />
      {:else if page === "web"}
        <Panel title="all time"
          >{#if entries.length}<Graph
              items={entries}
              motion={prefs.values.motion}
              {play}
              visit={browse}
            />{:else}<p>
              check in, write a thought or start an idea to see your first
              connections.
            </p>
            <Button onclick={() => go("today")}>check in</Button>{/if}</Panel
        >
      {:else}
        <div class="vt-grid">
          <Panel title="personal">
            <label
              >your name<input
                class="vt-input"
                bind:value={name}
                placeholder="what should i call you?"
              /></label
            >
            <label><input type="checkbox" bind:checked={sounds} /> sounds</label
            >
            <label
              ><input type="checkbox" bind:checked={haptics} /> haptics</label
            >
            <div class="row spread">
              background<Dropdown
                label="background"
                options={["cloud", "tissue"]}
                bind:value={artMode}
              />
            </div>
            <Settings store={prefs} />
            <details class="effects">
              <summary>sound effects</summary>
              {#each Object.keys(pitches) as effect}
                <div class="row spread">
                  <Button
                    variant="quiet"
                    disabled={deleted.includes(effect)}
                    onclick={() => sound(effect)}>{effect}</Button
                  >
                  {#if deleted.includes(effect)}<Button
                      variant="quiet"
                      onclick={() =>
                        (deleted = deleted.filter((k) => k !== effect))}
                      >restore</Button
                    >
                  {:else}<Button
                      variant="quiet"
                      aria-label={"delete " + effect + " sound"}
                      onclick={() => deleted.push(effect)}>delete</Button
                    >{/if}
                </div>
              {/each}
            </details>
          </Panel>
          <Panel title="home sync">
            {#if native}
              <p>
                {desktop
                  ? "enable sync and enter these details on your phone. keep your key private."
                  : "enter the address and key shown on your computer."}
              </p>
              <label
                >computer address<input
                  class="vt-input"
                  bind:value={host}
                  readonly={desktop || enabled}
                /></label
              >
              <label
                >pairing key<input
                  class="vt-input"
                  bind:value={key}
                  readonly={desktop || enabled}
                  onfocus={(e) => e.currentTarget.select()}
                /></label
              >
              <Button onclick={() => configure(true)}
                >{enabled ? "disable" : "enable"} sync</Button
              >
              {#if enabled && !desktop}<Button onclick={sync}>sync now</Button
                >{/if}
              <p>{syncStatus}</p>
            {:else}<p>
                open the native app to connect your devices. this preview saves
                in this browser.
              </p>{/if}
          </Panel>
        </div>
      {/if}
    {/if}
  </div>
  <output aria-live="polite">{status}</output>
</AppShell>
