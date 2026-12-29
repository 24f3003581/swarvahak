/**
 * Pure TypeScript G.711 mu-law <-> Linear PCM16 transcoding and resampling
 * for bridging Twilio Media Streams (8kHz mu-law) with Gemini Live API
 * (16kHz PCM16 input, 24kHz PCM16 output).
 */

const MULAW_BIAS = 0x84;
const MULAW_CLIP = 32635;

export function muLawToLinearSample(muLawByte: number): number {
  const mu = ~muLawByte & 0xff;
  const sign = mu & 0x80;
  const exponent = (mu >> 4) & 0x07;
  const mantissa = mu & 0x0f;
  let sample = ((mantissa << 3) + MULAW_BIAS) << exponent;
  sample -= MULAW_BIAS;
  return sign !== 0 ? -sample : sample;
}

export function linearToMuLawSample(sample: number): number {
  const sign = sample < 0 ? 0x80 : 0x00;
  let mag = Math.abs(sample);
  if (mag > MULAW_CLIP) mag = MULAW_CLIP;
  mag += MULAW_BIAS;

  let exponent = 7;
  for (let expMask = 0x4000; (mag & expMask) === 0 && exponent > 0; exponent--, expMask >>= 1) {
    // find highest set bit
  }
  const mantissa = (mag >> (exponent + 3)) & 0x0f;
  return ~(sign | (exponent << 4) | mantissa) & 0xff;
}

export function muLawToPcm16(muLaw: Buffer): Int16Array {
  const out = new Int16Array(muLaw.length);
  for (let i = 0; i < muLaw.length; i++) {
    out[i] = muLawToLinearSample(muLaw[i]);
  }
  return out;
}

export function pcm16ToMuLaw(samples: Int16Array): Buffer {
  const out = Buffer.allocUnsafe(samples.length);
  for (let i = 0; i < samples.length; i++) {
    out[i] = linearToMuLawSample(samples[i]);
  }
  return out;
}

export function resamplePcm16(input: Int16Array, fromRate: number, toRate: number): Int16Array {
  if (fromRate === toRate || input.length === 0) return input;
  const ratio = fromRate / toRate;
  const outLength = Math.max(1, Math.floor(input.length / ratio));
  const out = new Int16Array(outLength);

  for (let i = 0; i < outLength; i++) {
    const srcPos = i * ratio;
    const idx = Math.floor(srcPos);
    const frac = srcPos - idx;
    const s0 = input[Math.min(idx, input.length - 1)];
    const s1 = input[Math.min(idx + 1, input.length - 1)];
    out[i] = Math.max(-32768, Math.min(32767, Math.round(s0 + (s1 - s0) * frac)));
  }
  return out;
}

/** Twilio 8kHz mu-law base64 -> Gemini Live 16kHz PCM16 base64 */
export function twilioMuLawB64ToGeminiPcm16B64(muLawB64: string): string {
  const raw = Buffer.from(muLawB64, "base64");
  const pcm8k = muLawToPcm16(raw);
  const pcm16k = resamplePcm16(pcm8k, 8000, 16000);
  return Buffer.from(pcm16k.buffer, pcm16k.byteOffset, pcm16k.byteLength).toString("base64");
}

/** Gemini Live 24kHz PCM16 base64 -> Twilio 8kHz mu-law base64 */
export function geminiPcm24kB64ToTwilioMuLawB64(pcm24kB64: string): string {
  const raw = Buffer.from(pcm24kB64, "base64");
  const sampleCount = Math.floor(raw.length / 2);
  const pcm24k = new Int16Array(raw.buffer, raw.byteOffset, sampleCount);
  const pcm8k = resamplePcm16(pcm24k, 24000, 8000);
  const muLaw = pcm16ToMuLaw(pcm8k);
  return muLaw.toString("base64");
}
