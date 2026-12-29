<script lang="ts">
  import { Button } from "@violet/desktop";
  let { text }: { text: string } = $props();
  let expanded = $state(false);
  let content = $state<HTMLDivElement>();
  let long = $state(false);
  $effect(() => {
    const node = content;
    if (!node) return;
    const observer = new ResizeObserver(() => {
      const line = parseFloat(getComputedStyle(node).lineHeight);
      long = node.scrollHeight > line * 5 + 1;
    });
    observer.observe(node);
    return () => observer.disconnect();
  });
</script>

<div bind:this={content} class={["prose", { short: !expanded }]}>{text}</div>
{#if long}<Button
    variant="quiet"
    aria-expanded={expanded}
    onclick={() => (expanded = !expanded)}
    >{expanded ? "show less" : "expand"}</Button
  >{/if}

<style>
  .short {
    max-height: 7.5em;
    overflow: hidden;
  }
  .prose {
    line-height: 1.5;
    overflow-wrap: anywhere;
  }
</style>
