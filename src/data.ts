import { project } from "./core";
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
  const rows = Object.entries(data).map(([id, value]) => ({ ...value, id }));
  if (!native && entry?.kind === "remove") {
    for (const item of project(rows, entry.day!, entry.day!).erased)
      Object.assign(item, { text: "", mood: 0, kind: "deleted" });
    localStorage.setItem(
      "humm.preview",
      JSON.stringify(Object.fromEntries(rows.map((e) => [e.id, e]))),
    );
  }
  return rows;
}
export const pitches: Record<string, number[]> = {
  done: [520, 780, 1040],
  task: [420, 630],
  idea: [370, 554, 740],
  note: [660, 880],
  mood: [440, 660],
  more: [554, 740],
  open: [350],
  face: [720],
  nav: [400, 600],
  point: [810, 1200],
  tap: [630],
  remove: [480, 320],
  why: [392, 587, 784],
};

type AndroidBridge = {
  postMessage(data: string): void;
  onmessage?: (event: MessageEvent<string>) => void;
};
function bridge() {
  return (window as Window & { hummNative?: AndroidBridge }).hummNative;
}
const android = /android/i.test(navigator.userAgent);
const ios = native && /iPhone|iPad|iPod|Macintosh/i.test(navigator.userAgent);
export type Device = [string, string];
export async function nearby(): Promise<Device[]> {
  const device = bridge();
  if (!device) return invoke<Device[]>("discover");
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(Error("discovery timed out")), 5500);
    device.onmessage = (e) => {
      clearTimeout(timer);
      try {
        resolve(JSON.parse(e.data));
      } catch {
        reject(Error("invalid device list"));
      }
    };
    device.postMessage(JSON.stringify({ type: "find" }));
  });
}

// Mono PCM, shared by the native players. Generate each short effect once.
const sounds = new Map<string, string>();
function wave(kind: string) {
  const prior = sounds.get(kind);
  if (prior) return prior;
  const notes = pitches[kind] || [570],
    rate = 22050;
  const count = Math.ceil((0.28 + 0.078 * (notes.length - 1)) * rate);
  const bytes = new Uint8Array(44 + 2 * count),
    view = new DataView(bytes.buffer);
  const label = (at: number, s: string) =>
    bytes.set(new TextEncoder().encode(s), at);
  const word = (at: number, n: number) => view.setUint32(at, n, true);
  label(0, "RIFF");
  word(4, 36 + count * 2);
  label(8, "WAVEfmt ");
  word(16, 16);
  word(20, 65537);
  word(24, rate);
  word(28, 2 * rate);
  word(32, 1048578);
  label(36, "data");
  word(40, 2 * count);
  const gain = ["tap", "face", "nav", "point"].includes(kind) ? 3600 : 7700;
  for (let i = 0; i < count; i++) {
    let sample = 0;
    for (const [index, hz] of notes.entries()) {
      const t = i / rate - index * 0.078;
      if (t > 0 && t < 0.28)
        sample +=
          Math.sin(2 * Math.PI * hz * t) *
          Math.min(1, t / 0.009) *
          Math.exp(-20 * t) *
          (1 - t / 0.28);
    }
    view.setInt16(44 + i * 2, sample * gain, true);
  }
  const data = btoa(String.fromCharCode(...bytes));
  sounds.set(kind, data);
  return data;
}
let audio: AudioContext;
export function sound(kind: string, volume: number, strength = 0) {
  if (!volume && !strength) return;
  const device = bridge();
  const payload = {
    wave: volume ? wave(kind) : "",
    volume: volume / 100,
    strength: strength / 100,
  };
  if (device) {
    device.postMessage(JSON.stringify({ type: "effect", ...payload }));
    return;
  }
  if (ios) {
    void invoke("effect", payload).catch(() => webSound(payload));
    return;
  }
  if (android && strength) navigator.vibrate?.(8 + Math.round(strength / 5));
  if (volume) void webSound(payload);
}
async function webSound({ wave, volume }: { wave: string; volume: number }) {
  if (!volume) return;
  try {
    audio ??= new AudioContext();
    if (audio.state !== "running") await audio.resume();
    const source = audio.createBufferSource(),
      gain = audio.createGain();
    source.buffer = await audio.decodeAudioData(
      Uint8Array.from(atob(wave), (c) => c.charCodeAt(0)).buffer,
    );
    gain.gain.value = volume;
    source.connect(gain).connect(audio.destination);
    source.onended = () => {
      source.disconnect();
      gain.disconnect();
    };
    source.start();
  } catch (e) {
    console.warn("audio unavailable", e);
  }
}
