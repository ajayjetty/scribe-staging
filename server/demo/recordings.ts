/**
 * MADE-UP DEMO RECORDINGS. Each is one second of a plain tone, a different pitch per demo visit.
 * They are NOT speech: nobody's voice is in this repository. They exist so the audio path can be
 * shown and tested with no key: the stand-in transcriber knows each tone and hands back that
 * demo visit's made-up transcript.
 */
import { DEMO_VISITS } from "./visits";

const RATE = 8000;
const PITCH: Record<string, number> = { soreThroat: 330, kneePain: 440, chronicFollowUp: 550, asthmaCheck: 660 };

/** A small mono 16-bit WAV file holding one second of a tone. The same bytes every time. */
export function demoRecording(key: string): Buffer {
  const hz = PITCH[key];
  if (!hz || !DEMO_VISITS[key]) throw new Error(`No demo recording called ${key}`);
  const data = Buffer.alloc(RATE * 2);
  for (let i = 0; i < RATE; i++) data.writeInt16LE(Math.round(Math.sin((2 * Math.PI * hz * i) / RATE) * 8000), i * 2);
  const head = Buffer.alloc(44);
  head.write("RIFF", 0);
  head.writeUInt32LE(36 + data.length, 4);
  head.write("WAVEfmt ", 8);
  head.writeUInt32LE(16, 16);
  head.writeUInt16LE(1, 20);
  head.writeUInt16LE(1, 22);
  head.writeUInt32LE(RATE, 24);
  head.writeUInt32LE(RATE * 2, 28);
  head.writeUInt16LE(2, 32);
  head.writeUInt16LE(16, 34);
  head.write("data", 36);
  head.writeUInt32LE(data.length, 40);
  return Buffer.concat([head, data]);
}

export const DEMO_RECORDING_KEYS = Object.keys(PITCH);
