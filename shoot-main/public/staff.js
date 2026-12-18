import * as THREE from 'three';
import { V, addFaceUV, clamp, damp, lerp, makeGeometry, makeInk, makeRamp, smoothstep, solveArm } from './model-kit.js';

// 辦公室同事：圍觀加油、打電腦、開會、喝咖啡、走動。
// 共用部件來自 staff_model.json（tools/build_staff.py 產生），用 InstancedMesh 一次畫完所有人。

const SCALE = 0.35, BRIGHT = 0.8;
const HIP = 2.4, NECK = 4.75, TORSO = 2.45;      // 模型座標的關節高度
const UPPER = 0.95, FORE = 0.9;
const SEAT = 0.98 / SCALE;                        // 坐著時的髖部高度
const SIDES = [0, 1, 2, 3].map((i) => i * Math.PI / 2);

const SKINS = ['#ffd0ab', '#fcc79e', '#f2b98c', '#ffd9ba'];
const HAIRS = ['#33282a', '#221d24', '#5a3a2a', '#403034', '#744a30'];
const SHIRTS = ['#f3efe6', '#3f8fa3', '#e8955a', '#7a8fc4', '#d9707a', '#f0c05a', '#5aa585', '#a583bd', '#55657c', '#b7cfe0'];
const PANTS = ['#33405a', '#3a3a44', '#6b5a4a', '#4a5d7a', '#8a8174'];

/** 表情貼圖：calm / happy / shock / sleep */
function makeFace(mood) {
  const N = 256, c = document.createElement('canvas');
  c.width = c.height = N;
  const g = c.getContext('2d'), k = N / 2.2;
  g.fillStyle = '#fff'; g.fillRect(0, 0, N, N);
  g.setTransform(k, 0, 0, -k, N / 2, N + 4.6 * k);
  g.lineCap = g.lineJoin = 'round';
  const curve = (w, x0, y0, cx, cy, x1, y1) => { g.lineWidth = w; g.beginPath(); g.moveTo(x0, y0); g.quadraticCurveTo(cx, cy, x1, y1); g.stroke(); };
  for (const s of [-1, 1]) {
    g.fillStyle = 'rgba(255,120,100,.28)'; g.beginPath(); g.ellipse(s * 0.6, 5.28, 0.17, 0.1, 0, 0, 7); g.fill();
    g.strokeStyle = '#3a2522';
    if (mood === 'sleep') curve(0.05, s * 0.2, 5.55, s * 0.38, 5.43, s * 0.56, 5.55);
    else if (mood === 'happy') curve(0.065, s * 0.2, 5.53, s * 0.38, 5.74, s * 0.56, 5.53);
    else {
      const r = mood === 'shock' ? 1.2 : 1;
      g.fillStyle = '#2b1c1c'; g.beginPath(); g.ellipse(s * 0.38, 5.56, 0.115 * r, 0.16 * r, 0, 0, 7); g.fill();
      g.fillStyle = '#fff'; g.beginPath(); g.arc(s * 0.38 - 0.035, 5.63, 0.045, 0, 7); g.fill();
    }
    const up = mood === 'shock' ? 0.12 : 0;
    curve(0.055, s * 0.22, 5.86 + up, s * 0.4, 5.95 + up, s * 0.58, 5.85 + up);
  }
  g.strokeStyle = '#8a3a32'; g.fillStyle = '#8a2f2c';
  if (mood === 'happy') {
    g.beginPath(); g.moveTo(-0.24, 5.16); g.quadraticCurveTo(0, 5.1, 0.24, 5.16); g.quadraticCurveTo(0.16, 4.88, 0, 4.88); g.quadraticCurveTo(-0.16, 4.88, -0.24, 5.16); g.fill();
    g.fillStyle = '#f08a80'; g.beginPath(); g.ellipse(0, 4.95, 0.1, 0.05, 0, 0, 7); g.fill();
  } else if (mood === 'shock') { g.beginPath(); g.ellipse(0, 5.03, 0.12, 0.16, 0, 0, 7); g.fill(); }
  else curve(0.05, -0.13, 5.1, 0, mood === 'sleep' ? 5.1 : 5.02, 0.13, 5.1);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** 加油板貼圖 */
function makeSign(text) {
  const c = document.createElement('canvas');
  c.width = 512; c.height = 275;
  const g = c.getContext('2d');
  g.fillStyle = '#ffd25e'; g.fillRect(0, 0, 512, 275);
  g.fillStyle = '#c9252b'; g.fillRect(12, 12, 488, 251);
  g.fillStyle = '#fff3c4'; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.font = '900 228px "PingFang TC", "Noto Sans TC", "Microsoft JhengHei", sans-serif';
  g.fillText(text, 256, 146, 476);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** 名單：at 為 [牆面, 沿牆位置, 離牆距離]，face 為相對牆面的朝向 */
function makeRoster(half) {
  const list = [];
  // 四個角落的觀戰人群
  const acts = ['sticks', 'clap', 'fist', 'film', 'fist', 'clap', 'cross', 'clap', 'sticks', 'film', 'fist', 'clap', 'cross', 'sticks'];
  [[0.58, 14.6], [0.74, 14.2], [0.9, 14.3], [1.04, 14.7], [0.715, 16.3], [0.855, 16.3]].forEach(([a, r], j) => {
    for (let i = 0; i < 4; i++) {
      const b = a + i * Math.PI / 2;
      list.push({ act: j > 3 ? 'sign' : acts[(i * 5 + j) % acts.length], x: Math.sin(b) * r, z: Math.cos(b) * r, sign: 5 - j });   // 後排兩人並排舉「年終」「加碼」
    }
  });
  const add = (act, side, x, z, face, extra) => {
    const a = SIDES[side], d = z - half;
    list.push({ act, side, x: Math.sin(a) * d + Math.cos(a) * x, z: Math.cos(a) * d - Math.sin(a) * x, yaw: a + face, ...extra });
  };
  const IN = Math.PI, OUT = 0;
  // 打電腦的、伸懶腰的、趴著睡的
  for (const [side, x] of [[0, -8.4], [0, 12.8], [1, -9.2], [1, 13.2], [2, -9.4], [2, 11.4], [3, -12], [3, -4], [3, 8]]) add('type', side, x + 0.24, 2.88, IN);
  add('sleep', 3, 4.24, 2.92, IN);
  // 會議室：一人報告、三人聽
  add('present', 1, 3.9, 1.35, -0.75);
  add('listen', 1, -2, 3.05, IN); add('listen', 1, 0, 3.05, IN); add('listen', 1, -2, 1.05, OUT);
  // 茶水間聊天、喝咖啡
  add('chat', 2, 1.2, 2.6, Math.PI / 2, { lead: 0 }); add('chat', 2, 2.9, 2.6, -Math.PI / 2, { lead: 1 });
  add('sip', 2, -3.6, 2.5, 0.3);
  // 櫃台、講電話、走動送文件
  add('desk', 0, 1.2, 1.25, OUT, { lift: 0.32 });
  add('call', 0, -6.7, 3.6, 0.7);
  add('walk', 3, 0, 4.5, 0, { span: 10, speed: 1.25, carry: 'paper' });
  add('walk', 0, 0, 4.5, 0, { span: 7.5, speed: 1.05, carry: 'mug' });
  return list.map((n, i) => ({
    ...n, i, seed: i * 2.399, yaw: n.yaw ?? 0, show: 1, joy: 0, fear: 0, sit: ['type', 'sleep', 'listen'].includes(n.act),
    hair: (i * 5 + (i >> 2)) % 6, glasses: i % 4 === 1, lead: n.lead ?? 0,
    colors: {
      skin: SKINS[i % 4], hair: HAIRS[(i * 3 + 1) % 5], shirt: SHIRTS[(i * 7 + 2) % 10], pants: PANTS[(i * 2 + 1) % 5],
      shoe: i % 3 ? '#2c2a30' : '#e9e6df',
    },
  }));
}

export async function createStaff(scene, radius) {
  const res = await fetch('staff_model.json');
  if (!res.ok) throw new Error('staff_model.json ' + res.status);
  const data = await res.json();
  const people = makeRoster(radius * 1.47), N = people.length;

  const ramp = makeRamp(), ink = makeInk(0.035), zero = new THREE.Matrix4().makeScale(0, 0, 0), tint = new THREE.Color();
  const toon = new THREE.MeshToonMaterial({ vertexColors: true, gradientMap: ramp });
  toon.color.setScalar(BRIGHT);
  const all = [];
  /** 建立一種部件的 InstancedMesh；color 為每個實例的顏色 */
  function batch(geo, mat, count, color, outline = true) {
    const mesh = new THREE.InstancedMesh(geo, mat, count);
    mesh.frustumCulled = false;
    for (let i = 0; i < count; i++) { mesh.setMatrixAt(i, zero); if (color) mesh.setColorAt(i, tint.set(color(i))); }
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    scene.add(mesh); all.push(mesh);
    if (outline) {
      const line = new THREE.InstancedMesh(geo, ink, count);
      line.instanceMatrix = mesh.instanceMatrix;
      line.frustumCulled = false;
      scene.add(line);
    }
    return mesh;
  }
  const geo = (name, y = 0) => makeGeometry(data.joints[name], data.scale, V(0, y, 0));
  const by = (key) => (i) => people[i].colors[key], pair = (key) => (i) => people[i >> 1].colors[key];

  const faceGeo = geo('face', NECK);
  addFaceUV(faceGeo, V(0, NECK, 0), 1.1, 4.6, 0.1);
  const faces = {};
  for (const mood of ['calm', 'happy', 'shock', 'sleep']) {
    const m = new THREE.MeshToonMaterial({ vertexColors: true, gradientMap: ramp, map: makeFace(mood) });
    m.color.setScalar(BRIGHT + 0.06);
    faces[mood] = batch(faceGeo, m, N, by('skin'));
  }
  const hairs = [0, 1, 2, 3, 4, 5].map((h) => {
    const own = people.filter((p) => p.hair === h);
    own.forEach((p, i) => { p.hairSlot = i; });
    return batch(geo('hair' + h, NECK), toon, own.length, (i) => own[i].colors.hair);
  });
  const torso = batch(geo('torso'), toon, N, by('shirt')), pelvis = batch(geo('pelvis'), toon, N, by('pants'));
  const badge = batch(geo('badge'), toon, N, () => '#2fa7b5', false);
  const arm = batch(geo('arm'), toon, N * 2, pair('shirt')), fore = batch(geo('fore'), toon, N * 2, pair('shirt')), hand = batch(geo('hand'), toon, N * 2, pair('skin'));
  const thigh = batch(geo('thigh'), toon, N * 2, pair('pants')), shin = batch(geo('shin'), toon, N * 2, pair('pants')), shoe = batch(geo('shoe'), toon, N * 2, pair('shoe'));

  // 眼鏡與手上的小道具
  const flat = (color) => new THREE.MeshBasicMaterial({ color });
  const ringGeo = new THREE.TorusGeometry(0.25, 0.032, 5, 14);
  const glasses = batch(ringGeo, flat(0x2b2b33), N * 2, null, false);
  const solid = new THREE.MeshToonMaterial({ gradientMap: ramp });
  const props = {
    phone: batch(new THREE.BoxGeometry(0.42, 0.78, 0.07), solid, N, () => '#20242e', false),
    mug: batch(new THREE.CylinderGeometry(0.19, 0.16, 0.42, 10), solid, N, (i) => ['#f2ece0', '#e8955a', '#3f8fa3'][i % 3], false),
    paper: batch(new THREE.BoxGeometry(0.95, 0.12, 1.2), solid, N, () => '#f6f1e4', false),
    stick: batch(new THREE.CylinderGeometry(0.07, 0.07, 1.25, 7), flat(0xffffff), N * 2, (i) => ['#58e6ff', '#ffc04d'][(i >> 1) % 2], false),
    pole: batch(new THREE.CylinderGeometry(0.06, 0.06, 3.4, 6), solid, N * 2, () => '#b98a5a', false),
  };
  // 聖誕帽：帽身往側後方垂下，大多紅色、少數綠色
  const tilt = new THREE.Matrix4().makeRotationX(-0.22), HAT_Y = 1.68;
  const coneGeo = new THREE.ConeGeometry(0.9, 1.9, 14, 6);
  const cp = coneGeo.attributes.position;
  for (let k = 0; k < cp.count; k++) {
    const y = cp.getY(k) + 0.95, t = y / 1.9;
    cp.setXYZ(k, cp.getX(k) + t * t * 0.85, y - t * t * 0.45 + HAT_Y, cp.getZ(k) - t * t * 0.25);
  }
  coneGeo.applyMatrix4(tilt).computeVertexNormals();
  const brimGeo = new THREE.TorusGeometry(0.88, 0.2, 8, 22).rotateX(Math.PI / 2).translate(0, HAT_Y, 0).applyMatrix4(tilt);
  const pomGeo = new THREE.SphereGeometry(0.25, 12, 8).translate(0.85, HAT_Y + 1.45, -0.25).applyMatrix4(tilt);
  const hatted = people.filter((p) => p.i % 7 !== 3);
  hatted.forEach((p, k) => { p.hatSlot = k; });
  const hats = [
    batch(coneGeo, solid, hatted.length, (k) => hatted[k].i % 5 === 2 ? '#2f9a5c' : '#d42a36'),
    batch(brimGeo, solid, hatted.length, () => '#f6f3ee'),
    batch(pomGeo, solid, hatted.length, () => '#f6f3ee'),
  ];
  const signs = ['年終', '加碼'].map((t) => batch(new THREE.BoxGeometry(5.4, 2.9, 0.08), new THREE.MeshBasicMaterial({ map: makeSign(t), color: 0xd0d0d0 }), N, null, false));
  const shadow = batch(new THREE.CircleGeometry(0.62, 18).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0x0a1020, transparent: true, opacity: 0.32, depthWrite: false }), N, null, false);

  // 一副共用骨架，逐人擺好姿勢後把矩陣抄進各部件
  const joint = (parent, x = 0, y = 0, z = 0) => { const o = new THREE.Object3D(); o.position.set(x, y, z); parent?.add(o); return o; };
  const root = joint(null), hips = joint(root), trunk = joint(hips), head = joint(trunk, 0, NECK - TORSO, 0);
  const limbs = [1, -1].map((s) => {
    const th = joint(hips, s * 0.34, -0.1, 0), sh = joint(th, 0, -1.05, 0);
    return { s, thigh: th, shin: sh, upper: joint(trunk), fore: joint(trunk), shoulder: V(s * 0.8, 1.74, 0) };
  });
  const lens = [1, -1].map((s) => joint(head, s * 0.38, 5.55 - NECK, 0.93));
  const item = joint(trunk), item2 = joint(trunk);
  const hL = V(), hR = V(), tmp = V(), pole = V(), front = V(0, 0, 1), up = V();

  /** 把骨架擺成某人這一刻的姿勢，回傳 { mood, held } */
  function pose(p, time, f) {
    const t = time + p.seed, joy = p.joy, fear = p.fear, held = [];
    let mood = 'calm', y = HIP, lean = 0, twist = 0, hy = Math.sin(t * 0.7) * 0.15, hp = 0, hr = Math.sin(t * 0.9) * 0.04, stride = 0;
    hL.set(1.0, 0.25, 0.25); hR.set(-1.0, 0.25, 0.25);
    const beat = Math.sin(t * 7), slow = Math.sin(t * 1.6);
    if (p.sit) { y = SEAT; hL.set(0.5, 0.75, 1.35); hR.set(-0.5, 0.75, 1.35); }

    switch (p.act) {
      case 'type': {
        const cyc = (t * 0.11) % 1;                       // 多半打字，偶爾轉頭看戲或伸懶腰
        const peek = smoothstep(cyc, 0.62, 0.66) * (1 - smoothstep(cyc, 0.8, 0.84));
        const stretch = p.i % 3 ? 0 : smoothstep(cyc, 0.88, 0.91) * (1 - smoothstep(cyc, 0.96, 0.99));
        lean = 0.1 - stretch * 0.25;
        hL.y += Math.max(0, Math.sin(t * 15)) * 0.12; hR.y += Math.max(0, Math.sin(t * 13 + 2)) * 0.12;
        hL.lerp(tmp.set(0.6, 3.3, -0.1), stretch); hR.lerp(tmp.set(-0.6, 3.3, -0.1), stretch);
        const turn = p.i % 2 ? 1 : -1;
        twist = peek * 0.55 * turn; hy = hy * (1 - peek) + peek * 0.95 * turn; hp = 0.06 * (1 - peek);
        break;
      }
      case 'sleep':
        lean = 0.72 + Math.sin(t * 1.5) * 0.02; hp = 0.5; hy = 0.5; hr = 0.25; mood = 'sleep';
        hL.set(0.55, 0.95, 1.5); hR.set(-0.45, 0.95, 1.5);
        break;
      case 'listen':
        hL.set(0.35, 0.85, 1.1); hR.set(-0.35, 0.85, 1.1); hp = 0.06 * Math.max(0, Math.sin(t * 2.2));
        hy += Math.abs(p.yaw % Math.PI) < 9 ? 0.45 * (p.yaw > 4 ? -1 : 1) : 0;
        break;
      case 'present':
        hL.set(0.75, 2.35 + slow * 0.25, 1.1); hL.x += Math.sin(t * 0.8) * 0.3; hR.set(-0.55, 1.1, 0.9); mood = 'happy'; hy = slow * 0.4;
        break;
      case 'chat': {
        const talk = Math.sin(time * 0.7) > 0 === !!p.lead;
        hR.set(-0.35, 1.25, 0.95); held.push('mug');
        if (talk) { hL.set(0.75, 1.5 + beat * 0.12, 1.0 + slow * 0.15); mood = 'happy'; hp = Math.sin(t * 5) * 0.06; } else hp = 0.08 * Math.max(0, Math.sin(t * 3));
        break;
      }
      case 'sip': {
        const drink = smoothstep(Math.sin(t * 0.8), 0.45, 0.75);
        hR.set(lerp(-0.45, -0.2, drink), lerp(1.2, 2.4, drink), lerp(0.95, 1.05, drink)); held.push('mug'); hp = -drink * 0.15; hL.set(0.85, 0.35, 0.1);
        break;
      }
      case 'call':
        hR.set(-0.85, 2.75, 0.3); held.push('ear'); hr = -0.12; hL.set(0.8, 1.3 + slow * 0.25, 0.8); twist = Math.sin(t * 0.5) * 0.25;
        break;
      case 'desk': hL.set(0.5, 1.5, 1.05); hR.set(-0.5, 1.5, 1.05); mood = 'happy'; break;
      case 'walk':
        stride = 1;
        if (p.carry === 'paper') { hL.set(0.45, 1.15, 1.05); hR.set(-0.45, 1.15, 1.05); held.push('paper'); } else { hR.set(-0.4, 1.3, 0.95); held.push('mug'); hL.z += Math.sin(p.phase) * 0.6; }
        break;
      case 'clap': { const g = 0.16 + Math.max(0, Math.sin(t * 9)) * 0.4; hL.set(g, 1.6, 1.15); hR.set(-g, 1.6, 1.15); mood = 'happy'; break; }
      case 'fist': hR.set(-1.3, 2.75 + beat * 0.35, 0.5); hL.set(0.85, 1.0, 0.7); mood = 'happy'; y += Math.abs(Math.sin(t * 3.5)) * 0.12; break;
      case 'sticks': hL.set(1.4 + Math.sin(t * 4) * 0.25, 2.85, 0.5); hR.set(-1.4 + Math.sin(t * 4) * 0.25, 2.85, 0.5); held.push('sticks'); mood = 'happy'; lean = 0; hr = Math.sin(t * 4) * 0.1; break;
      case 'film': hL.set(0.22, 2.15, 1.25); hR.set(-0.22, 2.15, 1.25); held.push('phone'); break;
      case 'sign': hL.set(1.0, 2.75 + slow * 0.15, 0.75); hR.set(-1.0, 2.75 + slow * 0.15, 0.75); held.push('sign'); mood = 'happy'; hr = slow * 0.06; break;
      case 'cross': hL.set(-0.3, 1.25, 0.72); hR.set(0.3, 1.42, 0.8); hp = 0.04 + 0.05 * slow; break;
    }

    // 全場氣氛：歡呼跳起來、暴怒時嚇到
    if (p.act !== 'sleep') {
      const free = !held.length || held[0] === 'sticks';
      if (free && joy > 0.02) { hL.lerp(tmp.set(1.35, 3.0 + beat * 0.2, 0.3), joy); hR.lerp(tmp.set(-1.35, 3.0 - beat * 0.2, 0.3), joy); }
      if (free && fear > 0.02) { hL.lerp(tmp.set(0.72, 2.45, 0.85), fear); hR.lerp(tmp.set(-0.72, 2.45, 0.85), fear); }
      if (!p.sit) y += Math.abs(Math.sin(t * 6.5)) * 0.55 * joy;
      lean -= fear * 0.12;
      if (joy > 0.4) mood = 'happy'; else if (fear > 0.4) mood = 'shock';
    }

    root.position.set(p.x, p.lift ?? 0, p.z);
    root.rotation.set(0, p.yaw, 0);
    root.scale.setScalar(SCALE * p.show);
    const bounce = stride * Math.abs(Math.cos(p.phase ?? 0)) * 0.1;
    hips.position.y = y + bounce;
    trunk.rotation.set(lean, twist, 0, 'YXZ');
    trunk.scale.set(1, 1 + Math.sin(t * 1.9) * 0.008, 1);
    head.rotation.set(hp - lean * 0.6, hy, hr, 'YXZ');
    for (const l of limbs) {
      const swing = stride * Math.sin((p.phase ?? 0) + (l.s > 0 ? 0 : Math.PI)), crouch = p.sit ? 0 : clamp((HIP - y) * 0.5, 0, 1);
      l.thigh.rotation.set(p.sit ? -1.45 : -swing * 0.6 - crouch, 0, l.s * (p.sit ? 0.12 : 0.06));
      l.shin.rotation.x = p.sit ? 1.4 : Math.max(0, -swing) * 0.9 + crouch;
      const target = l.s > 0 ? hL : hR;
      pole.set(l.s * 0.8, -0.7, -0.35);
      target.copy(solveArm(l, l.shoulder, target, pole, front, UPPER, FORE));
    }
    return { mood, held };
  }

  function place(mesh, i, obj) { mesh.setMatrixAt(i, obj.matrixWorld); }
  function hold(obj, x, y, z, rx = 0, ry = 0, rz = 0) { obj.position.set(x, y, z); obj.rotation.set(rx, ry, rz); obj.updateWorldMatrix(false, false); }

  let win = 0, scare = 0, wasRage = false;
  /** view：{ hero, boss, state, focus(鏡頭注視點), camera } */
  return function update(time, dt, { hero, boss, state, focus, camera }) {
    const won = boss.hp <= 0, lost = hero.hp <= 0;
    if (boss.rage && !wasRage) scare = 2.6;
    wasRage = boss.rage;
    scare = Math.max(0, scare - dt);
    win = won ? 1 : hero.ultAnim > 0 ? 0.9 : Math.max(0, win - dt * 0.7);
    const cx = camera.position.x, cz = camera.position.z;
    let fx = focus.x - cx, fz = focus.z - cz;
    const reach = Math.hypot(fx, fz) || 1;
    fx /= reach; fz /= reach;
    const mx = lerp(hero.x, boss.x, 0.6), mz = lerp(hero.z, boss.z, 0.6);

    for (const mesh of [...Object.values(faces), glasses, shadow, ...Object.values(props), ...signs]) mesh.count && resetBatch(mesh);
    for (const p of people) {
      const watcher = p.side === undefined, i = p.i;
      const late = (p.seed % 1) * 0.5;                    // 每個人反應快慢不同
      p.joy = damp(p.joy, win > late * 0.5 && (watcher || won) ? win : 0, 7 - late * 6, dt);
      p.fear = damp(p.fear, (scare > late && !won) || (lost && watcher) ? 1 : 0, 8 - late * 6, dt);
      if (p.act === 'walk') {
        // 沿牆邊走道來回
        const a = SIDES[p.side], dist = time * p.speed + p.seed * 5, u = dist % (p.span * 4), s = u < p.span * 2 ? u - p.span : p.span * 3 - u, dir = u < p.span * 2 ? 1 : -1;
        p.x0 ??= p.x; p.z0 ??= p.z;
        p.x = p.x0 + Math.cos(a) * s; p.z = p.z0 - Math.sin(a) * s;
        const want = a + dir * Math.PI / 2;
        p.yaw += Math.atan2(Math.sin(want - p.yaw), Math.cos(want - p.yaw)) * (1 - Math.exp(-6 * dt));
        p.phase = dist * 4.2;
      } else if (watcher) {
        const want = Math.atan2(mx - p.x, mz - p.z);
        p.yaw += Math.atan2(Math.sin(want - p.yaw), Math.cos(want - p.yaw)) * (1 - Math.exp(-4 * dt));
      }
      // 擋在鏡頭與英雄之間、或所在牆面被切掉時淡出
      const dx = p.x - cx, dz = p.z - cz, ahead = dx * fx + dz * fz, off = Math.abs(dx * fz - dz * fx);
      const cut = !watcher && cx * Math.sin(SIDES[p.side]) + cz * Math.cos(SIDES[p.side]) <= -radius;
      p.show = damp(p.show, cut || (ahead < reach + 1.2 && off < 5) ? 0 : 1, 14, dt);
      const hidden = p.show < 0.03;
      if (hidden) p.show = 0.0001;

      const { mood, held } = pose(p, time, focus);
      root.updateMatrixWorld(true);
      place(torso, i, trunk); place(badge, i, trunk); place(pelvis, i, hips);
      place(hairs[p.hair], p.hairSlot, head);
      place(faces[mood], i, head);
      if (p.hatSlot !== undefined) for (const h of hats) place(h, p.hatSlot, head);
      limbs.forEach((l, k) => {
        const n = i * 2 + k;
        place(thigh, n, l.thigh); place(shin, n, l.shin); place(shoe, n, l.shin);
        place(arm, n, l.upper); place(fore, n, l.fore); place(hand, n, l.fore);
        if (p.glasses) place(glasses, n, lens[k]);
      });
      up.set(p.x, 0.022, p.z);
      shadow.setMatrixAt(i, _m.compose(up, _q, _s.setScalar(p.lift ? 0 : p.show)));
      for (const kind of held) {
        if (kind === 'mug') { hold(item, hR.x + 0.02, hR.y + 0.1, hR.z + 0.2); place(props.mug, i, item); }
        else if (kind === 'ear') { hold(item, hR.x - 0.08, hR.y + 0.15, hR.z + 0.05, 0.25, Math.PI / 2, 0); place(props.phone, i, item); }
        else if (kind === 'phone') { hold(item, 0, hL.y + 0.2, hL.z + 0.14, 0.05, 0, Math.PI / 2); place(props.phone, i, item); }
        else if (kind === 'paper') { hold(item, 0, hL.y + 0.1, hL.z + 0.15); place(props.paper, i, item); }
        else if (kind === 'sticks') {
          const r = Math.sin((time + p.seed) * 4) * 0.35;
          hold(item, hL.x, hL.y + 0.6, hL.z, 0.1, 0, -r - 0.12); hold(item2, hR.x, hR.y + 0.6, hR.z, 0.1, 0, -r + 0.12);
          place(props.stick, i * 2, item); place(props.stick, i * 2 + 1, item2);
        } else if (kind === 'sign') {
          hold(item, 0, hL.y + 3.6, hL.z + 0.1); place(signs[p.sign], i, item);
          hold(item, hL.x, hL.y + 1.4, hL.z + 0.02); hold(item2, hR.x, hR.y + 1.4, hR.z + 0.02);
          place(props.pole, i * 2, item); place(props.pole, i * 2 + 1, item2);
        }
      }
    }
    for (const mesh of all) mesh.instanceMatrix.needsUpdate = true;
  };
}

const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _s = new THREE.Vector3();
/** 清空一種部件的所有實例，這一幀沒用到的就不會顯示 */
function resetBatch(mesh) { mesh.instanceMatrix.array.fill(0); }
