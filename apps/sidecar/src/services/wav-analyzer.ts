export interface WavAnalysisResult {
  sampleRate: number;
  channels: number;
  bitsPerSample: number;
  durationSec: number;
  waveform: number[];
  /** Енергетична RMS-обвідна з кроком 20 мс для вирівнювання слів та візем */
  rms20ms: Float32Array;
}

function round3(val: number): number {
  return Math.round(val * 1000) / 1000;
}

/**
 * Читає реальний RIFF WAVE PCM 16-bit файл, обчислює точну тривалість у секундах,
 * масив піків для WaveformPreview та 20мс RMS-обвідну гучності.
 */
export async function analyzePcmWavFile(
  wavPath: string,
  barCount = 24
): Promise<WavAnalysisResult> {
  const buf = await Bun.file(wavPath).arrayBuffer();
  const view = new DataView(buf);

  if (buf.byteLength < 44) {
    throw new Error(`Пошкоджений WAV-файл (${buf.byteLength} байт): ${wavPath}`);
  }

  let sampleRate = 16000;
  let channels = 1;
  let bitsPerSample = 16;
  let dataOffset = 44;
  let dataByteLength = buf.byteLength - 44;

  // Скануємо RIFF chunks (коректно обробляє додаткові LIST/INFO чанки від FFmpeg)
  let offset = 12;
  while (offset + 8 <= buf.byteLength) {
    const id = String.fromCharCode(
      view.getUint8(offset),
      view.getUint8(offset + 1),
      view.getUint8(offset + 2),
      view.getUint8(offset + 3)
    );
    const chunkSize = view.getUint32(offset + 4, true);

    if (id === "fmt " && offset + 24 <= buf.byteLength) {
      channels = Math.max(1, view.getUint16(offset + 10, true));
      sampleRate = Math.max(8000, view.getUint32(offset + 12, true));
      bitsPerSample = Math.max(8, view.getUint16(offset + 22, true));
    } else if (id === "data") {
      dataOffset = offset + 8;
      dataByteLength = Math.min(chunkSize, buf.byteLength - dataOffset);
      break;
    }

    offset += 8 + chunkSize + (chunkSize % 2);
  }

  const bytesPerSample = Math.max(1, Math.floor(bitsPerSample / 8));
  const frameStride = bytesPerSample * channels;
  const totalFrames = Math.max(1, Math.floor(dataByteLength / frameStride));
  const durationSec = Math.max(0.15, round3(totalFrames / sampleRate));

  const readMonoSample = (frameIdx: number): number => {
    const bytePos = dataOffset + frameIdx * frameStride;
    if (bytePos + 1 >= buf.byteLength) return 0;
    if (bitsPerSample === 16) {
      return view.getInt16(bytePos, true) / 32768;
    }
    return (view.getUint8(bytePos) - 128) / 128;
  };

  // 1. Піки для UI WaveformPreview
  const framesPerBar = Math.max(1, Math.floor(totalFrames / barCount));
  const rawBars: number[] = [];
  let maxBar = 0.001;

  for (let b = 0; b < barCount; b++) {
    const start = b * framesPerBar;
    const end = b === barCount - 1 ? totalFrames : Math.min(totalFrames, start + framesPerBar);
    const step = Math.max(1, Math.floor((end - start) / 256));
    let sumSq = 0;
    let peak = 0;
    let count = 0;

    for (let f = start; f < end; f += step) {
      const abs = Math.abs(readMonoSample(f));
      if (abs > peak) peak = abs;
      sumSq += abs * abs;
      count++;
    }
    const rms = count > 0 ? Math.sqrt(sumSq / count) : 0;
    const combined = rms * 0.65 + peak * 0.35;
    if (combined > maxBar) maxBar = combined;
    rawBars.push(combined);
  }

  const waveform = rawBars.map((v) =>
    Math.round(Math.min(1, Math.max(0.08, v / maxBar)) * 100) / 100
  );

  // 2. Енергетична обвідна по вікнах 20 мс
  const windowFrames = Math.max(1, Math.floor(sampleRate * 0.02));
  const windowCount = Math.max(1, Math.ceil(totalFrames / windowFrames));
  const rms20ms = new Float32Array(windowCount);

  for (let w = 0; w < windowCount; w++) {
    const start = w * windowFrames;
    const end = Math.min(totalFrames, start + windowFrames);
    const step = Math.max(1, Math.floor((end - start) / 64));
    let sumSq = 0;
    let n = 0;
    for (let f = start; f < end; f += step) {
      const s = readMonoSample(f);
      sumSq += s * s;
      n++;
    }
    rms20ms[w] = n > 0 ? Math.sqrt(sumSq / n) : 0;
  }

  return {
    sampleRate,
    channels,
    bitsPerSample,
    durationSec,
    waveform,
    rms20ms,
  };
}

/**
 * Резервний генератор чистого 16kHz 16-bit PCM WAV із формантними складами,
 * якщо на машині відсутні всі зовнішні TTS CLI-утиліти.
 */
export async function writeSyntheticSpeechWav(
  wavPath: string,
  text: string,
  baseFreqHz = 165
): Promise<void> {
  const sampleRate = 16000;
  const words = text.trim().split(/\s+/).filter(Boolean);
  const durationSec = Math.max(1.1, Math.min(12, words.length * 0.34 + 0.25));
  const totalSamples = Math.floor(sampleRate * durationSec);
  const pcm = new Int16Array(totalSamples);

  let cursor = Math.floor(sampleRate * 0.06);
  const usable = totalSamples - Math.floor(sampleRate * 0.12);
  const perWord = Math.max(1, Math.floor(usable / Math.max(1, words.length)));

  words.forEach((word, wi) => {
    const activeLen = Math.floor(perWord * 0.82);
    const f0 = baseFreqHz * (1 + ((wi % 3) - 1) * 0.06);
    for (let i = 0; i < activeLen && cursor + i < totalSamples; i++) {
      const t = i / sampleRate;
      const env = Math.sin((i / activeLen) * Math.PI);
      const syll = 0.65 + 0.35 * Math.sin(2 * Math.PI * Math.max(1, word.length * 0.9) * t);
      const sig =
        (0.6 * Math.sin(2 * Math.PI * f0 * t) +
          0.25 * Math.sin(2 * Math.PI * f0 * 2.02 * t) +
          0.15 * Math.sin(2 * Math.PI * f0 * 3.1 * t)) *
        env *
        syll;
      pcm[cursor + i] = Math.max(-32000, Math.min(32000, Math.round(sig * 22000)));
    }
    cursor += perWord;
  });

  const header = new ArrayBuffer(44);
  const hv = new DataView(header);
  const writeStr = (off: number, s: string) => {
    for (let i = 0; i < s.length; i++) hv.setUint8(off + i, s.charCodeAt(i));
  };
  const dataSize = pcm.byteLength;
  writeStr(0, "RIFF");
  hv.setUint32(4, 36 + dataSize, true);
  writeStr(8, "WAVE");
  writeStr(12, "fmt ");
  hv.setUint32(16, 16, true);
  hv.setUint16(20, 1, true);
  hv.setUint16(22, 1, true);
  hv.setUint32(24, sampleRate, true);
  hv.setUint32(28, sampleRate * 2, true);
  hv.setUint16(32, 2, true);
  hv.setUint16(34, 16, true);
  writeStr(36, "data");
  hv.setUint32(40, dataSize, true);

  const out = new Uint8Array(44 + dataSize);
  out.set(new Uint8Array(header), 0);
  out.set(new Uint8Array(pcm.buffer), 44);
  await Bun.write(wavPath, out);
}
