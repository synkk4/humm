import { invoke, isTauri } from "@tauri-apps/api/core";
export const native = isTauri();
export const moods = ["", "rough", "low", "okay", "good", "great"];
export const colors = [
  "var(--vt-line)",
  "#ff909e",
  "#9bbcff",
  "#dbc1ff",
  "#87e5c7",
  "#ffcf80",
];
export type Entry = {
  day: string;
  kind: string;
  text: string;
  mood: number;
  parent: string;
  clock: number;
  home: boolean;
  id: string;
};
export function date(offset = 0, base = new Date()) {
  const d = new Date(base);
  d.setDate(d.getDate() + offset);
  return [
    d.getFullYear(),
    String(d.getMonth() + 1).padStart(2, "0"),
    String(d.getDate()).padStart(2, "0"),
  ].join("-");
}
export function parse(day: string) {
  return new Date(day + "T12:00");
}
export async function journal(entry?: Partial<Entry>) {
  let data: Record<string, Entry>;
  if (native) data = await invoke("journal", { entry: entry ?? null });
  else {
    data = JSON.parse(localStorage.getItem("humm.preview") || "{}");
    if (entry) {
      const id = crypto.randomUUID();
      data[id] = {
        ...entry,
        id,
        clock: Object.keys(data).length + 1,
        home: true,
      } as Entry;
      localStorage.setItem("humm.preview", JSON.stringify(data));
    }
  }
  return Object.entries(data)
    .map(([id, value]) => ({ ...value, id }))
    .sort(
      (a, b) =>
        b.clock - a.clock ||
        Number(b.home) - Number(a.home) ||
        a.id.localeCompare(b.id),
    );
}
let audio: AudioContext;
export function sound(kind: string) {
  try {
    audio ??= new AudioContext();
    void audio.resume();
    const pitches: Record<string, number[]> = {
      done: [520, 780, 1040],
      task: [420, 630],
      idea: [370, 554, 740],
      note: [660, 880],
      mood: [440, 660],
      more: [554, 740],
      open: [350],
    };
    for (const [i, hz] of (pitches[kind] || [570]).entries()) {
      const oscillator = audio.createOscillator(),
        gain = audio.createGain(),
        t = audio.currentTime + i * 0.078;
      oscillator.frequency.value = hz;
      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.exponentialRampToValueAtTime(0.045, t + 0.012);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.32);
      oscillator.connect(gain).connect(audio.destination);
      oscillator.start(t);
      oscillator.stop(t + 0.33);
    }
  } catch {}
}
