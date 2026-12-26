type SoundName = 'card' | 'deal' | 'trick' | 'win' | 'lose' | 'click' | 'chime' | 'shuffle';

let ctx: AudioContext | null = null;
let muted = false;

function context(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  if (!ctx) {
    const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) return null;
    ctx = new Ctor();
  }
  if (ctx.state === 'suspended') void ctx.resume();
  return ctx;
}

export function setMuted(value: boolean): void {
  muted = value;
}

function noiseBurst(duration: number, volume: number, centre: number, q = 1): void {
  const audio = context();
  if (!audio) return;
  const frames = Math.floor(audio.sampleRate * duration);
  const buffer = audio.createBuffer(1, frames, audio.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < frames; i++) {
    data[i] = (Math.random() * 2 - 1) * (1 - i / frames) ** 2;
  }
  const source = audio.createBufferSource();
  source.buffer = buffer;
  const filter = audio.createBiquadFilter();
  filter.type = 'bandpass';
  filter.frequency.value = centre;
  filter.Q.value = q;
  const gain = audio.createGain();
  gain.gain.value = volume;
  source.connect(filter).connect(gain).connect(audio.destination);
  source.start();
}

function tone(frequency: number, duration: number, volume: number, type: OscillatorType = 'sine', when = 0): void {
  const audio = context();
  if (!audio) return;
  const osc = audio.createOscillator();
  const gain = audio.createGain();
  osc.type = type;
  osc.frequency.value = frequency;
  const start = audio.currentTime + when;
  gain.gain.setValueAtTime(0, start);
  gain.gain.linearRampToValueAtTime(volume, start + 0.01);
  gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);
  osc.connect(gain).connect(audio.destination);
  osc.start(start);
  osc.stop(start + duration + 0.02);
}

export function play(name: SoundName): void {
  if (muted) return;
  const audio = context();
  if (!audio) return;
  switch (name) {
    case 'card':
      noiseBurst(0.09, 0.25, 2400, 1.4);
      tone(180, 0.06, 0.03, 'triangle');
      break;
    case 'deal':
      noiseBurst(0.07, 0.16, 3200, 1.2);
      break;
    case 'shuffle':
      noiseBurst(0.25, 0.12, 1800, 0.8);
      break;
    case 'trick':
      noiseBurst(0.08, 0.2, 1600, 1);
      tone(420, 0.18, 0.06, 'sine', 0.02);
      tone(630, 0.22, 0.04, 'sine', 0.06);
      break;
    case 'win':
      tone(523.25, 0.22, 0.09, 'sine');
      tone(659.25, 0.26, 0.08, 'sine', 0.09);
      tone(783.99, 0.4, 0.08, 'sine', 0.18);
      break;
    case 'lose':
      tone(311.13, 0.28, 0.08, 'sine');
      tone(261.63, 0.4, 0.07, 'sine', 0.12);
      break;
    case 'click':
      noiseBurst(0.05, 0.12, 3000, 2);
      break;
    case 'chime':
      tone(880, 0.3, 0.05, 'sine');
      tone(1318.5, 0.4, 0.035, 'sine', 0.08);
      break;
  }
}
