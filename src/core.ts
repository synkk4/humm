import binary from "./humm.wasm?inline&url";
import type { Entry } from "./data";

interface Blood {
  memory: WebAssembly.Memory;
  __wasm_call_ctors(): void;
  blood_alloc(length: number, alignment: number): number;
  blood_free(pointer: number, length: number): void;
  run(input: number, length: number, output: number, capacity: number): number;
}
let wasm: Blood;
const encoder = new TextEncoder();
const decoder = new TextDecoder("utf-8", { fatal: true });
export async function initialize() {
  const bytes = Uint8Array.from(atob(binary.split(",")[1]), (c) =>
    c.charCodeAt(0),
  );
  const { instance } = await WebAssembly.instantiate(bytes);
  wasm = instance.exports as unknown as Blood;
  wasm.__wasm_call_ctors();
}

function request<T>(action: number, payload: unknown): T {
  const bytes = encoder.encode(JSON.stringify(payload));
  const size = bytes.length + 1;
  const input = wasm.blood_alloc(size, 16) >>> 0;
  if (!input) throw Error("journal memory unavailable");
  try {
    const buffer = new Uint8Array(wasm.memory.buffer, input, size);
    buffer[0] = action;
    buffer.set(bytes, 1);
    let capacity = Math.max(512, size);
    for (;;) {
      const output = wasm.blood_alloc(capacity, 16) >>> 0;
      if (!output) throw Error("journal memory unavailable");
      let written = 0;
      try {
        written = wasm.run(input, size, output, capacity) >>> 0;
        if (written <= capacity) {
          // Allocation and execution may grow memory, invalidating earlier views.
          const result = JSON.parse(
            decoder.decode(new Uint8Array(wasm.memory.buffer, output, written)),
          );
          if (!result) throw Error("invalid journal entry");
          return result;
        }
      } finally {
        wasm.blood_free(output, capacity);
      }
      capacity = written;
    }
  } finally {
    wasm.blood_free(input, size);
  }
}

type Projection = {
  visible: number[];
  erased: number[];
  notes: number[];
  tasks: number[];
  checkins: number[];
  ideas: number[];
  parts: number[];
  previous: number[];
  completed: string[];
  carried: string[];
  recorded: string[];
  history: number[];
  complete: number;
  progress: string;
  quote: string;
};
function metadata({ id, kind, parent, day, clock, mood, home }: Entry) {
  return { id, kind, parent, day, clock, mood, home };
}
export function project(events: Entry[], day: string, today: string) {
  const view = request<Projection>(0, {
    events: events.map(metadata),
    day,
    today,
  });
  const rows = (indices: number[]) => indices.map((i) => events[i]);
  const parts = new Map<string, Entry[]>();
  for (const e of rows(view.parts)) {
    if (!parts.has(e.parent)) parts.set(e.parent, []);
    parts.get(e.parent)!.push(e);
  }
  return {
    entries: rows(view.visible),
    erased: rows(view.erased),
    notes: rows(view.notes),
    tasks: rows(view.tasks),
    checkins: rows(view.checkins),
    ideas: rows(view.ideas),
    parts,
    previous: rows(view.previous),
    completed: new Set(view.completed),
    carried: new Set(view.carried),
    recorded: new Set(view.recorded),
    history: new Map(rows(view.history).map((e) => [e.day, e.mood])),
    complete: view.complete,
    progress: view.progress,
    quote: view.quote,
  };
}
export function layout(items: Entry[]) {
  return request<{
    points: { x: number; y: number; z: number; palette: number }[];
    edges: number[];
    extent: number;
  }>(1, { events: items.map(metadata), day: "", today: "" });
}
type Input = Pick<Entry, "kind" | "text" | "parent" | "mood" | "day">;
export function prepare(
  change: Input,
  name: string,
  current: number,
  done: boolean,
) {
  return request<Input & { message: string }>(2, {
    ...change,
    name,
    current,
    done,
  });
}
