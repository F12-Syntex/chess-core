/**
 * Short, soft, wooden sounds, made on the spot. No files.
 * Each knock is a little filtered noise for the contact and one or two low sine partials for the body.
 */
import { peekSettings } from "./db";

export type SoundName = "move" | "capture" | "check" | "right" | "wrong" | "reveal";

let ctx: AudioContext | null = null;
let out: GainNode | null = null;
let noise: AudioBuffer | null = null;

function setup(): { ctx: AudioContext; out: GainNode; noise: AudioBuffer } | null {
  if (typeof AudioContext === "undefined") return null;
  if (!ctx || !out || !noise) {
    ctx = new AudioContext({ latencyHint: "interactive" });
    out = ctx.createGain();
    out.gain.value = 0.32;
    out.connect(ctx.destination);
    noise = ctx.createBuffer(1, Math.round(ctx.sampleRate * 0.08), ctx.sampleRate);
    const data = noise.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
  }
  if (ctx.state === "suspended") void ctx.resume();
  return { ctx, out, noise };
}

interface Partial_ {
  hz: number;
  gain: number;
  /** Seconds to fade out. */
  decay: number;
  attack?: number;
  delay?: number;
}

export function playSound(name: SoundName): void {
  if (!peekSettings().sound) return;
  const audio = setup();
  if (!audio) return;
  const { ctx, out, noise } = audio;
  const start = ctx.currentTime + 0.004;

  const envelope = (at: number, gain: number, attack: number, decay: number) => {
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, at);
    g.gain.exponentialRampToValueAtTime(gain, at + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, at + attack + decay);
    g.connect(out);
    return g;
  };
  const tone = ({ hz, gain, decay, attack = 0.002, delay = 0 }: Partial_) => {
    const at = start + delay;
    const osc = ctx.createOscillator();
    osc.frequency.setValueAtTime(hz, at);
    osc.connect(envelope(at, gain, attack, decay));
    osc.start(at);
    osc.stop(at + attack + decay + 0.02);
  };
  const tap = (hz: number, gain: number, decay: number, delay = 0) => {
    const at = start + delay;
    const source = ctx.createBufferSource();
    source.buffer = noise;
    const filter = ctx.createBiquadFilter();
    filter.type = "bandpass";
    filter.frequency.value = hz;
    filter.Q.value = 1.4;
    source.connect(filter).connect(envelope(at, gain, 0.001, decay));
    source.start(at);
  };
  // No two pieces land quite the same.
  const vary = 1 + (Math.random() - 0.5) * 0.08;
  const knock = (hz: number, gain: number, delay = 0) => {
    tap(hz * 6.5, gain * 0.9, 0.022, delay);
    tone({ hz: hz * vary, gain, decay: 0.07, delay });
    tone({ hz: hz * 2.7 * vary, gain: gain * 0.3, decay: 0.03, delay });
  };

  switch (name) {
    case "move":
      knock(210, 0.5);
      break;
    case "capture":
      knock(260, 0.45);
      knock(165, 0.6, 0.045);
      break;
    case "check":
      knock(230, 0.5);
      tone({ hz: 494, gain: 0.12, decay: 0.22, attack: 0.008, delay: 0.05 });
      break;
    case "right":
      tone({ hz: 523, gain: 0.16, decay: 0.2, attack: 0.008 });
      tone({ hz: 784, gain: 0.14, decay: 0.32, attack: 0.008, delay: 0.085 });
      break;
    case "wrong":
      tone({ hz: 196, gain: 0.26, decay: 0.2, attack: 0.01 });
      tone({ hz: 175, gain: 0.2, decay: 0.26, attack: 0.01, delay: 0.09 });
      break;
    case "reveal":
      tone({ hz: 392, gain: 0.07, decay: 0.4, attack: 0.09 });
      tone({ hz: 588, gain: 0.04, decay: 0.45, attack: 0.12 });
      break;
  }
}
