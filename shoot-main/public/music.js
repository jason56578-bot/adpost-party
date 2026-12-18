// 戰鬥背景音樂：用 Web Audio 即時合成的原創電玩風配樂，會隨戰況切換。
// 模式：off 停止 / intro 倒數緊張感 / battle 戰鬥 / rage 暴怒（更快、更高、鼓更密）；duck 為選技能時壓低。

const TEMPO = { intro: 152, battle: 152, rage: 176 };
const LOOKAHEAD = 0.22;
const VOLUME = 0.22;         // 音樂總音量
const hz = (midi) => 440 * 2 ** ((midi - 69) / 12);

// 8 小節和弦：Am Am F G / Am C F E（根音與三和音，MIDI 音高）
const CHORDS = [[45, 60, 64, 69], [45, 60, 64, 69], [41, 60, 65, 69], [43, 59, 62, 67], [45, 60, 64, 69], [48, 60, 64, 67], [41, 60, 65, 69], [40, 59, 64, 68]];
// 主旋律：每小節 [第幾格, 音高, 長度]，一小節 16 格
const LEAD = [
  [[0, 69, 3], [3, 72, 3], [6, 76, 2], [8, 74, 3], [11, 72, 3], [14, 71, 2]],
  [[0, 69, 5], [6, 64, 2], [8, 69, 2], [10, 71, 2], [12, 72, 4]],
  [[0, 77, 3], [3, 76, 3], [6, 74, 2], [8, 72, 3], [11, 74, 3], [14, 76, 2]],
  [[0, 74, 6], [8, 71, 3], [11, 74, 3], [14, 79, 2]],
  [[0, 81, 3], [3, 79, 3], [6, 76, 2], [8, 79, 3], [11, 76, 3], [14, 74, 2]],
  [[0, 76, 6], [8, 72, 2], [10, 74, 2], [12, 76, 2], [14, 79, 2]],
  [[0, 77, 3], [3, 76, 3], [6, 72, 2], [8, 69, 3], [11, 72, 3], [14, 77, 2]],
  [[0, 76, 6], [8, 80, 3], [11, 83, 3], [14, 80, 2]],
];
const BASS = [0, 3, 4, 6, 8, 11, 12, 14];          // 奔馳感的低音節奏
const ARP = [1, 2, 3, 2, 1, 3, 2, 3];

/** ctx 為 AudioContext；回傳 { set(mode, duck), tick() } */
export function createMusic(ctx, out = ctx.destination) {
  const filter = ctx.createBiquadFilter(), master = ctx.createGain(), comp = ctx.createDynamicsCompressor();
  filter.type = 'lowpass'; filter.frequency.value = 16000;
  master.gain.value = 0;
  comp.threshold.value = -16; comp.ratio.value = 5;
  filter.connect(master).connect(comp).connect(out);

  const noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate), data = noise.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;

  let mode = 'off', duck = false, step = 0, next = 0;

  /** 一個合成音 */
  function note(t, midi, dur, type, vol, { cut = 6000, detune = 0, slide = 0 } = {}) {
    const o = ctx.createOscillator(), g = ctx.createGain(), f = ctx.createBiquadFilter();
    o.type = type; o.detune.value = detune;
    o.frequency.setValueAtTime(hz(midi), t);
    if (slide) o.frequency.exponentialRampToValueAtTime(hz(midi + slide), t + dur);
    f.type = 'lowpass'; f.Q.value = 2;
    f.frequency.setValueAtTime(cut, t); f.frequency.exponentialRampToValueAtTime(Math.max(200, cut * 0.35), t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(vol, t + 0.006);
    g.gain.setValueAtTime(vol, t + dur * 0.55);
    g.gain.exponentialRampToValueAtTime(0.0008, t + dur);
    o.connect(f).connect(g).connect(filter);
    o.start(t); o.stop(t + dur + 0.02);
  }
  /** 雜訊類打擊：小鼓、腳踏鈸、碎音鈸 */
  function hiss(t, dur, vol, type, freq) {
    const s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
    s.buffer = noise; s.loop = true;
    f.type = type; f.frequency.value = freq;
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0008, t + dur);
    s.connect(f).connect(g).connect(filter);
    s.start(t, Math.random() * 0.5); s.stop(t + dur + 0.02);
  }
  function drum(t, from, to, dur, vol) {
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.frequency.setValueAtTime(from, t); o.frequency.exponentialRampToValueAtTime(to, t + dur * 0.6);
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0008, t + dur);
    o.connect(g).connect(filter);
    o.start(t); o.stop(t + dur + 0.02);
  }
  const kick = (t, v = 0.5) => drum(t, 170, 46, 0.2, v);
  const snare = (t, v = 0.2) => { hiss(t, 0.14, v, 'highpass', 1500); drum(t, 240, 150, 0.1, v * 0.8); };

  /** 排定第 n 格（十六分音符）的所有聲部 */
  function play(n, t, len) {
    const s = n % 16, bar = Math.floor(n / 16), b8 = bar % 8, chord = CHORDS[b8];
    if (mode === 'intro') {
      // 倒數：心跳般的低音與越來越密的鼓
      if (s % 4 === 0) { kick(t, 0.34); note(t, 33, len * 3, 'sawtooth', 0.16, { cut: 500 + n * 16 }); }
      if (s % 2 === 0) hiss(t, 0.04, 0.035 + n * 0.0006, 'highpass', 7000);
      if (n >= 32 && s % 2 === 0) drum(t, 200 + (n % 8) * 10, 110, 0.14, 0.16);
      if (n % 8 === 0) note(t, 57 + [0, 1, 3, 4][(n >> 3) % 4], len * 7, 'square', 0.03, { cut: 1600 });
      return;
    }
    const rage = mode === 'rage', up = rage ? 2 : 0, solo = Math.floor(bar / 8) % 2 === 1, fill = b8 === 7 && s >= 12;
    // 鼓
    if (n === 0 || (s === 0 && b8 % 4 === 0)) hiss(t, 1.1, 0.13, 'highpass', 4500);
    if (s % 4 === 0 || (rage ? s % 4 === 2 || s === 15 : s === 10)) kick(t, s % 4 === 0 ? 0.5 : 0.34);
    if (s === 4 || s === 12 || fill) snare(t, fill ? 0.13 + (s - 12) * 0.03 : 0.22);
    if (rage || s % 2 === 0) hiss(t, s % 4 === 2 ? 0.09 : 0.03, s % 4 === 2 ? 0.075 : 0.045, 'highpass', 7500);
    // 低音
    if (rage ? s % 2 === 0 || s % 4 === 3 : BASS.includes(s)) {
      const root = chord[0] - 12 + up + (s === 6 || s === 14 ? 12 : 0);
      note(t, root, len * 1.7, 'sawtooth', 0.2, { cut: rage ? 1900 : 1300 });
      note(t, root + 12, len * 1.3, 'square', 0.05, { cut: 1500 });
    }
    // 和弦重音
    if (s === 0 || s === 6 || (rage && s === 11)) for (const p of chord.slice(1)) note(t, p + up, len * (s ? 2 : 3.4), 'sawtooth', 0.034, { cut: 2600, detune: s ? 6 : -6 });
    // 琶音：沒有主旋律的段落當主角，其餘墊在後面
    if (s % 2 === 0) note(t, chord[ARP[s / 2]] + 12 + up, len * 1.5, 'square', solo ? 0.06 : 0.02, { cut: 3800 });
    // 主旋律
    if (!solo || rage) for (const [at, p, l] of LEAD[b8]) if (at === s) {
      note(t, p + up, len * l * 0.95, 'square', 0.085, { cut: 4600 });
      note(t, p + up, len * l * 0.95, 'sawtooth', 0.045, { cut: 5200, detune: 9 });
      if (rage) note(t, p + up + 12, len * l * 0.8, 'square', 0.03, { cut: 6000 });
    }
  }

  return {
    /** 切換模式；同一模式重複呼叫不會重來 */
    set(m, ducked = false) {
      const t = ctx.currentTime;
      if (m !== mode) {
        if (m !== 'off') { step = 0; next = t + 0.04; }
        mode = m;
        master.gain.cancelScheduledValues(t);
        master.gain.setTargetAtTime(m === 'off' ? 0 : duck ? VOLUME * 0.6 : VOLUME, t, m === 'off' ? 0.12 : 0.02);
      }
      if (ducked !== duck) {
        duck = ducked;
        filter.frequency.setTargetAtTime(duck ? 480 : 16000, t, 0.08);
        if (mode !== 'off') master.gain.setTargetAtTime(duck ? VOLUME * 0.6 : VOLUME, t, 0.08);
      }
    },
    /** 每幀呼叫，提前排好接下來一小段的音符 */
    tick() {
      if (mode === 'off') return;
      const t = ctx.currentTime, len = 60 / TEMPO[mode] / 4;
      if (next < t - 0.1) next = t + 0.04;          // 切到背景再回來時直接接續，不補播
      while (next < t + LOOKAHEAD) { play(step++, Math.max(next, t), len); next += len; }
    },
  };
}
