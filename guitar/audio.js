// ============================================================================
// FretVision XR — Sintetizzatore Chitarra, Metronomo & Rilevamento Pitch (YIN)
// ============================================================================

import { midiToNoteName } from "./songs.js?v=1";

export class GuitarAudioEngine {
  constructor() {
    this.ctx = null;
    this.masterGain = null;
    this.synthEnabled = true;
    this.metronomeEnabled = true;

    // Microfono / Ingresso Jack-USB-C
    this.micActive = false;
    this.micStream = null;
    this.analyser = null;
    this.timeBuf = null;
    this.detected = {
      active: false,
      freq: 0,
      midi: -1,
      noteName: "--",
      cents: 0,
      rms: 0,
    };
    this._smoothMidi = -1;
    this._holdFrames = 0;
  }

  ensureContext() {
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      this.ctx = new AC();
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = 0.5;
      this.masterGain.connect(this.ctx.destination);
    }
    if (this.ctx.state === "suspended") {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  // Suono pulito stile Gretsch Filter'Tron (brillante ma caldo)
  playNote(midi, durationSec = 0.6, gainLevel = 0.24) {
    if (!this.synthEnabled) return;
    const ctx = this.ensureContext();
    const now = ctx.currentTime;
    const freq = 440 * Math.pow(2, (midi - 69) / 12);

    const osc1 = ctx.createOscillator();
    const osc2 = ctx.createOscillator();
    osc1.type = "triangle";
    osc2.type = "sawtooth";
    osc1.frequency.setValueAtTime(freq, now);
    osc2.frequency.setValueAtTime(freq * 1.0015, now);

    const filter = ctx.createBiquadFilter();
    filter.type = "lowpass";
    filter.frequency.setValueAtTime(Math.min(5200, freq * 8.5), now);
    filter.frequency.exponentialRampToValueAtTime(Math.max(420, freq * 2.1), now + Math.min(0.45, durationSec));
    filter.Q.value = 1.6;

    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, now);
    env.gain.linearRampToValueAtTime(gainLevel, now + 0.008);
    env.gain.exponentialRampToValueAtTime(gainLevel * 0.45, now + 0.14);
    env.gain.exponentialRampToValueAtTime(0.0001, now + Math.max(0.22, durationSec + 0.2));

    const mix2 = ctx.createGain();
    mix2.gain.value = 0.28;

    osc1.connect(filter);
    osc2.connect(mix2);
    mix2.connect(filter);
    filter.connect(env);
    env.connect(this.masterGain);

    const stopTime = now + Math.max(0.25, durationSec + 0.25);
    osc1.start(now);
    osc2.start(now);
    osc1.stop(stopTime);
    osc2.stop(stopTime);
  }

  playClick(accent = false) {
    if (!this.metronomeEnabled) return;
    const ctx = this.ensureContext();
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const env = ctx.createGain();
    osc.type = "sine";
    osc.frequency.setValueAtTime(accent ? 1320 : 880, now);
    osc.frequency.exponentialRampToValueAtTime(accent ? 660 : 440, now + 0.035);
    env.gain.setValueAtTime(accent ? 0.26 : 0.14, now);
    env.gain.exponentialRampToValueAtTime(0.0001, now + 0.045);
    osc.connect(env);
    env.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.05);
  }

  playSuccessChime() {
    const ctx = this.ensureContext();
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const env = ctx.createGain();
    osc.type = "sine";
    osc.frequency.setValueAtTime(880, now);
    osc.frequency.setValueAtTime(1174.66, now + 0.04);
    env.gain.setValueAtTime(0.12, now);
    env.gain.exponentialRampToValueAtTime(0.0001, now + 0.16);
    osc.connect(env);
    env.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.17);
  }

  async toggleMic() {
    if (this.micActive) {
      this.stopMic();
      return false;
    }
    try {
      const ctx = this.ensureContext();
      // Disabilita i filtri voce del Quest/browser per non tagliare il suono della chitarra!
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: false,
          noiseSuppression: false,
          autoGainControl: false,
          channelCount: 1,
        },
        video: false,
      });
      this.micStream = stream;
      const src = ctx.createMediaStreamSource(stream);
      this.analyser = ctx.createAnalyser();
      this.analyser.fftSize = 2048;
      this.analyser.smoothingTimeConstant = 0;
      src.connect(this.analyser);
      this.timeBuf = new Float32Array(this.analyser.fftSize);
      this.micActive = true;
      return true;
    } catch (err) {
      console.warn("Errore microfono:", err);
      this.micActive = false;
      return false;
    }
  }

  stopMic() {
    if (this.micStream) {
      this.micStream.getTracks().forEach((t) => t.stop());
      this.micStream = null;
    }
    this.analyser = null;
    this.micActive = false;
    this.detected.active = false;
    this.detected.noteName = "--";
    this.detected.midi = -1;
  }

  // Algoritmo YIN leggero ottimizzato per range chitarra (72 Hz .. 1350 Hz = D2 .. E6)
  updatePitch() {
    if (!this.micActive || !this.analyser || !this.timeBuf || !this.ctx) {
      this.detected.active = false;
      return this.detected;
    }
    this.analyser.getFloatTimeDomainData(this.timeBuf);
    const buf = this.timeBuf;
    const N = buf.length;
    const sampleRate = this.ctx.sampleRate;

    // Calcolo RMS (soglia antirumore)
    let sumSq = 0;
    for (let i = 0; i < N; i++) sumSq += buf[i] * buf[i];
    const rms = Math.sqrt(sumSq / N);
    this.detected.rms = rms;

    if (rms < 0.012) {
      if (++this._holdFrames > 10) {
        this.detected.active = false;
        this.detected.midi = -1;
        this.detected.noteName = "--";
      }
      return this.detected;
    }

    const half = N >> 1;
    const minLag = Math.max(16, Math.floor(sampleRate / 1350));
    const maxLag = Math.min(half - 2, Math.floor(sampleRate / 72));

    // Funzione differenza cumulativa normalizzata YIN
    const yin = new Float32Array(maxLag + 1);
    yin[0] = 1;
    let runningSum = 0;
    let bestTau = -1;
    const threshold = 0.16;

    for (let tau = 1; tau <= maxLag; tau++) {
      let diff = 0;
      for (let i = 0; i < half; i++) {
        const d = buf[i] - buf[i + tau];
        diff += d * d;
      }
      runningSum += diff;
      yin[tau] = runningSum > 0 ? (diff * tau) / runningSum : 1;

      if (tau >= minLag && yin[tau] < threshold) {
        // Trova minimo locale
        while (tau + 1 <= maxLag && yin[tau + 1] < yin[tau]) {
          tau++;
          let diff2 = 0;
          for (let i = 0; i < half; i++) {
            const d = buf[i] - buf[i + tau];
            diff2 += d * d;
          }
          runningSum += diff2;
          yin[tau] = runningSum > 0 ? (diff2 * tau) / runningSum : 1;
        }
        bestTau = tau;
        break;
      }
    }

    // Fallback: minimo assoluto sotto 0.25
    if (bestTau === -1) {
      let minVal = 0.25;
      for (let tau = minLag; tau <= maxLag; tau++) {
        if (yin[tau] < minVal) {
          minVal = yin[tau];
          bestTau = tau;
        }
      }
    }

    if (bestTau > minLag && bestTau < maxLag) {
      // Interpolazione parabolica per precisione ai centesimi di semitono
      const y0 = yin[bestTau - 1];
      const y1 = yin[bestTau];
      const y2 = yin[bestTau + 1];
      const denom = 2 * (2 * y1 - y2 - y0);
      const shift = Math.abs(denom) > 1e-6 ? (y2 - y0) / denom : 0;
      const betterTau = bestTau + Math.max(-0.5, Math.min(0.5, shift));
      const freq = sampleRate / betterTau;

      const midiFloat = 69 + 12 * Math.log2(freq / 440);
      const midiRound = Math.round(midiFloat);
      const cents = Math.round((midiFloat - midiRound) * 100);

      this._holdFrames = 0;
      this._smoothMidi = midiRound;
      this.detected.active = true;
      this.detected.freq = freq;
      this.detected.midi = midiRound;
      this.detected.noteName = midiToNoteName(midiRound);
      this.detected.cents = cents;
    } else if (++this._holdFrames > 10) {
      this.detected.active = false;
      this.detected.midi = -1;
      this.detected.noteName = "--";
    }

    return this.detected;
  }
}
