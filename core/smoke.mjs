// Exercise the shipped module through the actual TypeScript ABI on CI hosts
// that do not have the Blood compiler.
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
import { transformWithEsbuild } from "vite";

const wasm = readFileSync(
  new URL("../src/humm.wasm", import.meta.url),
).toString("base64");
const source = readFileSync(
  new URL("../src/core.ts", import.meta.url),
  "utf8",
).replace(
  'import binary from "./humm.wasm?inline&url";',
  'const binary = "data:application/wasm;base64,' + wasm + '";',
);
const { code } = await transformWithEsbuild(source, "core.ts");
const core = await import(
  "data:text/javascript;base64," + Buffer.from(code).toString("base64")
);
await core.initialize();
const day = "2026-12-30";
const task = {
  day,
  kind: "task",
  parent: "",
  mood: 0,
  id: "t",
  clock: 1,
  home: true,
  text: "one",
};
const events = [
  task,
  { ...task, id: "d", parent: "t", kind: "done", clock: 2 },
];
const view = core.project(events, day, day);
assert.equal(view.progress, "1 of 1 done");
assert.equal(view.entries[0].id, "d");
const text = "☁️\nmañana".repeat(2000);
assert.equal(core.prepare({ ...task, text }, "", 0, false).text, text);
const graph = core.layout(view.entries);
assert.deepEqual(graph.edges, [0, 1]);
const large = Array.from({ length: 3000 }, (_, i) => ({
  ...task,
  id: String(i),
  clock: i,
}));
for (let n = 0; n < 5; n++) {
  const { points, edges } = core.layout(large);
  assert.equal(points.length, large.length);
  assert.equal(edges.length, (large.length - 1) * 2);
  assert(points.every((p) => Number.isFinite(p.x + p.y + p.z)));
  assert(Math.abs(points.reduce((s, p) => s + p.x, 0)) < 0.0001);
}
console.log("Blood WebAssembly bridge passed");
