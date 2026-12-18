import * as THREE from 'three';
import { V, addFaceUV, clamp, damp, lerp, makeGeometry, makeInk, makeRamp, removeSkinTint, smoothstep, solveArm } from './model-kit.js';
import { createStack } from './money.js';

// 魔王真 3D 模型：讀取 boss_model.json（由 tools/build_boss.py 產生），組成骨架並播放動作。
// 模型單位：1 約等於原圖 100px，腳底 y=0、+Z 為正面、+X 為持三叉戟的左手側。

const SKIN = '#f9c193';             // 與 tools 裡的膚色一致
const FACE_HALF = 0.9, FACE_BOTTOM = 4.45;   // 五官貼圖涵蓋範圍
const SCALE = 0.5;                  // 模型單位 → 遊戲單位（含角約 3.6）
const BRIGHT = 0.95;                // 顏色增益，配合辦公室燈光讓亮度貼近原圖
const HIP_Y = 2.6, WAIST_Y = 2.95, NECK_Y = 4.6;
const ANKLE = -1.12, SOLE = 0.48;
const UPPER = 0.86, FORE = 1.0;

/** 五官貼圖（照原圖描繪）：mood 為 laugh 大笑 / grin 邪笑 / shout 怒吼 / rage 暴怒 */
function makeFaceTexture(mood) {
  const N = 1024, c = document.createElement('canvas');
  c.width = c.height = N;
  const g = c.getContext('2d');
  g.fillStyle = SKIN; g.fillRect(0, 0, N, N);
  const k = N / (FACE_HALF * 2), rage = mood === 'rage', E = 5.6;
  g.setTransform(k, 0, 0, -k, N / 2, N + FACE_BOTTOM * k);
  g.lineCap = g.lineJoin = 'round';
  const line = (color, width, ...p) => {
    g.strokeStyle = color; g.lineWidth = width;
    g.beginPath(); g.moveTo(p[0], p[1]);
    for (let i = 2; i < p.length; i += 4) g.quadraticCurveTo(p[i], p[i + 1], p[i + 2], p[i + 3]);
    g.stroke();
  };
  const glow = (x, y, r, rgb, a, sy = 1) => {
    g.save(); g.translate(x, y); g.scale(1, sy);
    const f = g.createRadialGradient(0, 0, 0, 0, 0, r);
    f.addColorStop(0, `rgba(${rgb},${a})`); f.addColorStop(1, `rgba(${rgb},0)`);
    g.fillStyle = f; g.fillRect(-r, -r, r * 2, r * 2); g.restore();
  };
  // 臉部手繪明暗：兩頰與下顎偏橘、額頭與鼻樑打亮
  for (const s of [-1, 1]) { glow(s * 0.78, 5.1, 0.42, '214,120,72', 0.5, 1.5); glow(s * 0.42, 5.28, 0.22, '240,130,90', 0.35, 0.8); }
  glow(0, 4.5, 0.5, '214,120,72', 0.45, 0.5);
  glow(0, 5.98, 0.4, '255,232,200', 0.6, 0.6);
  glow(0, 5.32, 0.2, '214,105,70', 0.5, 0.5);
  glow(0, 5.43, 0.07, '255,236,212', 0.8);
  if (rage) for (const s of [-1, 1]) { glow(s * 0.31, E, 0.5, '255,40,20', 0.95, 0.8); }

  for (const s of [-1, 1]) {
    g.save();
    g.translate(s * 0.3, E); g.scale(s, 1);
    g.save(); g.scale(0.88, 0.88);
    // 細長眼，外眼角上揚
    const eye = () => {
      g.beginPath(); g.moveTo(-0.16, -0.045);
      g.quadraticCurveTo(-0.07, 0.075, 0.05, 0.075); g.quadraticCurveTo(0.13, 0.07, 0.185, 0.035);
      g.quadraticCurveTo(0.12, -0.065, 0.0, -0.07); g.quadraticCurveTo(-0.09, -0.07, -0.16, -0.045);
    };
    eye(); g.fillStyle = rage ? '#fff3cf' : '#fffaf5'; g.fill();
    if (rage) {
      g.strokeStyle = '#ff6a35'; g.lineWidth = 0.035; g.stroke();
      line('rgba(255,120,70,.95)', 0.035, 0.17, 0.03, 0.28, 0, 0.36, 0.08);
    } else {
      g.save(); eye(); g.clip();
      g.fillStyle = '#4a2c20'; g.beginPath(); g.arc(-0.005, 0.012, 0.083, 0, 7); g.fill();
      g.fillStyle = '#150c0a'; g.beginPath(); g.arc(-0.005, 0.02, 0.058, 0, 7); g.fill();
      g.fillStyle = 'rgba(60,25,15,.35)'; g.fillRect(-0.2, 0.045, 0.4, 0.06);
      g.restore();
      g.fillStyle = '#fff'; g.beginPath(); g.arc(-0.03, 0.035, 0.017, 0, 7); g.fill();
      line('#2a1512', 0.034, -0.165, -0.04, -0.07, 0.08, 0.05, 0.08, 0.14, 0.075, 0.205, 0.04);
      line('rgba(120,55,38,.8)', 0.014, -0.13, -0.06, -0.02, -0.095, 0.15, 0.005);
      line('rgba(190,110,75,.35)', 0.016, -0.1, -0.125, 0.02, -0.15, 0.14, -0.085);
    }
    g.restore();
    // 倒八字粗眉：內側壓低、眉峰有稜角
    g.fillStyle = '#231815';
    g.beginPath(); g.moveTo(-0.255, 0.075);
    g.quadraticCurveTo(-0.08, 0.1, 0.06, 0.195); g.lineTo(0.235, 0.2);
    g.lineTo(0.13, 0.325); g.quadraticCurveTo(-0.02, 0.3, -0.21, 0.165); g.closePath(); g.fill();
    g.restore();
    // 眉心與鼻翼
    line('rgba(176,92,58,.8)', 0.018, s * 0.03, 5.73, s * 0.015, 5.78, s * 0.04, 5.84);
    line('rgba(158,72,46,.95)', 0.02, s * 0.13, 5.43, s * 0.2, 5.37, s * 0.135, 5.315);
    g.fillStyle = '#7a3020'; g.beginPath(); g.ellipse(s * 0.07, 5.315, 0.034, 0.015, s * 0.3, 0, 7); g.fill();
    // 法令紋：從鼻翼繞到嘴角外側
    line('rgba(190,100,64,.42)', 0.02, s * 0.22, 5.31, s * 0.36, 5.28, s * 0.42, 5.16);
  }
  line('rgba(158,72,46,.8)', 0.016, -0.05, 5.3, 0, 5.28, 0.05, 5.3);

  // 嘴：右嘴角略高，帶點得意
  const open = { laugh: 4.74, grin: 4.88, shout: 4.68, rage: 4.64 }[mood];
  const happy = mood === 'laugh' || mood === 'grin';
  const upper = happy ? [-0.34, 5.13, 0, 5.07, 0.35, 5.18] : [-0.25, 5.13, 0, 5.24, 0.26, 5.14];
  const mouth = () => {
    g.beginPath(); g.moveTo(upper[0], upper[1]); g.quadraticCurveTo(upper[2], upper[3], upper[4], upper[5]);
    if (happy) {
      g.bezierCurveTo(0.33, open + 0.1, 0.2, open, 0.02, open); g.bezierCurveTo(-0.17, open, -0.3, open + 0.12, -0.34, 5.13);
    } else {
      g.bezierCurveTo(0.35, 4.95, 0.32, open, 0.2, open); g.quadraticCurveTo(0, open - 0.04, -0.2, open); g.bezierCurveTo(-0.32, open, -0.35, 4.95, -0.25, 5.13);
    }
    g.closePath();
  };
  mouth(); g.fillStyle = '#571511'; g.fill();
  g.save(); mouth(); g.clip();
  const teeth = (depth) => {
    g.fillStyle = '#fffdf9'; g.beginPath(); g.moveTo(upper[0], upper[1] + 0.02); g.quadraticCurveTo(upper[2], upper[3] + 0.02, upper[4], upper[5] + 0.02);
    g.lineTo(upper[4] - 0.05, upper[5] - depth * 0.75); g.quadraticCurveTo(0, upper[3] - depth * 1.25, upper[0] + 0.05, upper[1] - depth * 0.75); g.closePath(); g.fill();
  };
  if (mood === 'grin') {
    g.fillStyle = '#fffdf9'; g.fillRect(-0.4, 4.8, 0.8, 0.5);
    line('rgba(170,130,118,.55)', 0.01, -0.32, 5.0, 0, 4.94, 0.33, 5.05);
  } else {
    g.fillStyle = '#c8564a'; g.beginPath(); g.ellipse(0.02, open + 0.06, 0.2, happy ? 0.13 : 0.16, 0, 0, 7); g.fill();
    g.fillStyle = '#e07a68'; g.beginPath(); g.ellipse(0, open + 0.11, 0.11, 0.05, 0, 0, 7); g.fill();
    line('#fffdf9', happy ? 0.09 : 0.075, -0.2, open + (happy ? 0.05 : 0.01), 0.02, open - 0.045, 0.22, open + (happy ? 0.05 : 0.01));
    teeth(0.085);
    if (!happy) for (const s of [-1, 1]) { g.beginPath(); g.moveTo(s * 0.13, 5.1); g.lineTo(s * 0.18, 4.97); g.lineTo(s * 0.23, 5.1); g.fill(); }
  }
  g.restore();
  mouth(); g.strokeStyle = '#6e2519'; g.lineWidth = 0.022; g.stroke();
  if (happy) for (const s of [-1, 1]) line('#6e2519', 0.02, s * 0.345, s > 0 ? 5.17 : 5.12, s * 0.4, s > 0 ? 5.2 : 5.14, s * 0.395, s > 0 ? 5.22 : 5.16);
  line('rgba(190,100,64,.6)', 0.018, -0.12, open - 0.07, 0, open - 0.1, 0.12, open - 0.07);

  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

export async function createBoss(scene) {
  const res = await fetch('boss_model.json');
  if (!res.ok) throw new Error('boss_model.json ' + res.status);
  const data = await res.json();

  const ramp = makeRamp(), ink = makeInk(0.026);
  const faces = { laugh: makeFaceTexture('laugh'), grin: makeFaceTexture('grin'), shout: makeFaceTexture('shout'), rage: makeFaceTexture('rage') };
  const mats = {
    body: new THREE.MeshToonMaterial({ vertexColors: true, gradientMap: ramp }),
    face: new THREE.MeshToonMaterial({ vertexColors: true, gradientMap: ramp, map: faces.grin }),
    fire: new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.92 }),
    aura: new THREE.MeshBasicMaterial({ vertexColors: true, color: 0xff5a78, transparent: true, opacity: 0.42, depthWrite: false, blending: THREE.AdditiveBlending }),
  };

  const root = new THREE.Group(), model = new THREE.Group();
  model.scale.setScalar(SCALE);
  root.add(model);
  scene.add(root);

  const geos = {};
  function part(name, parent, pivot = V(), mat = mats.body, outline = true) {
    if (!geos[name]) {
      geos[name] = makeGeometry(data.joints[name], data.scale, pivot);
      if (mat === mats.face) {
        addFaceUV(geos[name], pivot, FACE_HALF, FACE_BOTTOM, 0.15);
        removeSkinTint(geos[name], SKIN);
      }
    }
    const mesh = new THREE.Mesh(geos[name], mat);
    mesh.castShadow = outline;
    parent.add(mesh);
    if (outline) parent.add(new THREE.Mesh(geos[name], ink));
    return mesh;
  }
  function joint(parent, x = 0, y = 0, z = 0) {
    const g = new THREE.Group();
    g.position.set(x, y, z);
    parent.add(g);
    return g;
  }

  const hips = joint(model, 0, HIP_Y, 0);
  part('pelvis', hips, V(0, HIP_Y, 0));
  const legs = [1, -1].map((s) => {
    const thigh = joint(hips, s * 0.36, 0, 0);
    part('thigh', thigh);
    const shin = joint(thigh, 0, -0.95, 0);
    part('shin', shin);
    const foot = joint(shin, 0, ANKLE, 0);
    part('foot', foot, V(0, ANKLE, 0));
    return { s, thigh, shin, foot };
  });
  const torso = joint(model, 0, HIP_Y, 0);
  part('torso', torso, V(0, HIP_Y, 0));
  const skirt = joint(torso, 0, WAIST_Y - HIP_Y, 0);
  part('skirt', skirt, V(0, WAIST_Y, 0));
  const head = joint(torso, 0, NECK_Y - HIP_Y, 0);
  const np = V(0, NECK_Y, 0);
  part('face', head, np, mats.face);
  part('hair', head, np);
  part('horns', head, np);

  const arms = [1, -1].map((s) => {
    const upper = joint(model), fore = joint(model);
    part('arm', upper);
    part('fore', fore);
    fore.scale.x = -s;                       // 拇指朝內
    return { s, upper, fore, shoulder: V(s * 0.86, 4.12 - HIP_Y, -0.04) };
  });
  const trident = joint(model);
  part('trident', trident);

  const papers = joint(model);
  // 手上的一疊鈔票：正面朝前、直拿
  const cash = createStack(new THREE.BoxGeometry(1.5, 0.36, 0.8));
  cash.rotation.set(Math.PI / 2, 0, 0);
  cash.castShadow = true;
  papers.add(cash);
  const cashInk = new THREE.Mesh(new THREE.BoxGeometry(1.56, 0.42, 0.86), new THREE.MeshBasicMaterial({ color: 0x1a1211, side: THREE.BackSide }));
  cashInk.rotation.copy(cash.rotation);
  papers.add(cashInk);
  const flames = [[-0.25, 0.42, 0.95], [0.06, 0.5, 1.2], [0.32, 0.4, 0.85]].map(([x, y, s]) => {
    const f = joint(papers, x, y, -0.06);
    part('flame', f, V(), mats.fire, false);
    f.userData.size = s;
    return f;
  });
  // 暴怒火焰：環繞身後與兩側
  const aura = Array.from({ length: 12 }, (_, i) => {
    const a = Math.PI * (0.46 + 1.08 * i / 11);      // 留出正面
    const f = joint(model, Math.sin(a) * 1.75, 0.1 + (i % 3) * 0.3, Math.cos(a) * 1.35);
    part('flame', f, V(), mats.aura, false);
    f.userData = { size: 2.3 + (i % 4) * 0.55, phase: i * 1.7 };
    return f;
  });

  const ring = new THREE.Mesh(new THREE.RingGeometry(0.95, 1.12, 40),
    new THREE.MeshBasicMaterial({ color: 0xc04028, transparent: true, opacity: 0.35, side: THREE.DoubleSide, depthWrite: false }));
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = 0.03;
  root.add(ring);

  const S = V(), pole = V(), front = V(), handL = V(), handR = V();
  function reach(arm, hand, f) {
    S.copy(arm.shoulder).applyQuaternion(torso.quaternion).add(torso.position);
    return solveArm(arm, S, hand, pole, f, UPPER, FORE);
  }

  let yaw = null, stride = 0, run = 0, hipYaw = 0, wind = 0, roar = 0, fury = 0, sway = 0;

  return function pose(actor, target, time, dt) {
    root.visible = actor.hp > 0;
    if (!root.visible) return;
    root.position.set(actor.x, 0, actor.z);
    const want = Math.atan2(target.x - actor.x, target.z - actor.z);
    if (yaw === null || dt === 0) yaw = want;
    yaw += Math.atan2(Math.sin(want - yaw), Math.cos(want - yaw)) * (1 - Math.exp(-10 * dt));
    root.rotation.y = yaw;

    // ---- 狀態權重 ----
    const speed = Math.hypot(actor.vx || 0, actor.vz || 0), moving = actor.active && speed > 0.2;
    run = damp(run, moving ? 1 : 0, 8, dt);
    let back = 1;
    if (moving) {
      let a = Math.atan2(actor.vx, actor.vz) - yaw;
      a = Math.atan2(Math.sin(a), Math.cos(a));
      if (Math.abs(a) > 1.8) { back = -1; a -= Math.sign(a) * Math.PI; }
      hipYaw = damp(hipYaw, clamp(a, -0.75, 0.75), 6, dt);
      stride += dt * speed * 1.9 * back;
    } else hipYaw = damp(hipYaw, 0, 6, dt);
    const swingT = actor.throwAnim > 0 ? 1 - actor.throwAnim / 0.34 : -1;       // 0→1 丟出去
    const ready = actor.active && swingT < 0 ? 1 - smoothstep(actor.fireCd, 0.08, 0.5) : 0;
    wind = damp(wind, ready, 16, dt);
    roar = damp(roar, actor.roarAnim > 0 ? 1 : 0, 12, dt);
    fury = damp(fury, actor.rage ? 1 : 0, 4, dt);
    const cast = swingT >= 0 ? Math.sin(Math.min(1, swingT * 1.25) * Math.PI * 0.75) : 0;
    const face = actor.rage || roar > 0.4 ? faces.rage : swingT >= 0 ? faces.shout : !actor.active || wind > 0.4 ? faces.laugh : faces.grin;
    mats.face.map = face;

    // ---- 下半身 ----
    const crouch = 0.1 + roar * 0.16 + cast * 0.12, still = 1 - run;
    hips.rotation.y = hipYaw;
    let ground = 0;
    const stance = Math.acos(clamp(1 - crouch / 2.1, -1, 1));
    for (const { s, thigh, shin, foot } of legs) {
      const ph = stride + (s > 0 ? 0 : Math.PI);
      const swing = Math.sin(ph) * 0.55 * run, bend = (0.12 + 0.6 * Math.max(0, Math.cos(ph))) * run;
      thigh.rotation.set(-swing - stance, 0, s * (0.06 + still * (0.12 + roar * 0.12)), 'ZXY');
      shin.rotation.set(bend + stance * 2, 0, 0);
      const pitch = thigh.rotation.x + shin.rotation.x;
      foot.rotation.set(-pitch * (1 - run * 0.45), s * 0.18, -thigh.rotation.z);
      ground = Math.max(ground, (0.95 * Math.cos(thigh.rotation.x) - ANKLE * Math.cos(pitch)) * Math.cos(thigh.rotation.z) + SOLE);
    }
    hips.position.y = ground + Math.abs(Math.sin(stride)) * 0.05 * run;

    // ---- 上半身 ----
    const breathe = Math.sin(time * 2.1) * 0.02;
    torso.position.y = hips.position.y + breathe;
    const twist = -0.45 * wind + 0.6 * cast + hipYaw * 0.3 + Math.sin(stride) * 0.06 * run;
    torso.rotation.set(-0.1 * wind + 0.16 * cast - 0.14 * roar, twist, Math.sin(stride) * 0.03 * run, 'YXZ');
    head.rotation.set(0.05 - cast * 0.06 - roar * 0.12 + Math.sin(time * 1.5) * 0.02, -twist * 0.85, Math.sin(time * 1.1) * 0.03 * still, 'YXZ');
    if (roar > 0.1) head.rotation.z += Math.sin(time * 55) * 0.025 * roar;
    // 大衣下襬：跟著步伐與轉身慢半拍擺動
    sway = damp(sway, -twist * 0.35 - hipYaw * 0.25, 5, dt);
    skirt.rotation.set(0.07 * run * back + 0.03 * Math.sin(time * 1.9) + torso.rotation.x * -0.8, sway, Math.sin(stride) * 0.07 * run);
    const flare = 1 + roar * 0.16 + fury * 0.05 + Math.abs(Math.sin(stride)) * 0.04 * run + cast * 0.06;
    skirt.scale.set(flare, 1, flare);

    // ---- 左手與三叉戟：平時拄地，咆哮時高舉 ----
    const base = torso.position.y - HIP_Y, step = Math.sin(stride) * run;
    handL.set(1.98 - roar * 0.3, lerp(3.55 + base * 0.5, 4.75 + base, roar), lerp(0.5 + step * 0.12, 0.35, roar));
    front.set(-0.5, 0.1, 1).normalize();
    pole.set(0.7, -0.8, -0.3);
    handL.copy(reach(arms[0], handL, front));
    trident.position.copy(handL);
    trident.rotation.set(lerp(step * 0.05, -0.1, roar), 0.12, lerp(-0.13, -0.36, roar) - run * 0.03);

    // ---- 右手：垂放 → 舉起預算 → 往前甩出 ----
    const idleX = -1.3, idleY = 2.5 + base, idleZ = 0.25 - step * 0.35;
    handR.set(idleX, idleY, idleZ);
    handR.lerp(S.set(-1.5, 5.35 + base, 0.1), wind);
    if (cast > 0) handR.lerp(S.set(-0.25, 4.1 + base, 1.75), clamp(cast * 1.15, 0, 1));
    handR.lerp(S.set(-1.6, 4.75 + base, 0.45), roar * (1 - cast));
    front.set(0.5, 0.2 + wind * 0.4, 1).normalize();
    pole.set(-0.8, lerp(-0.6, -0.3, wind), -0.45);
    handR.copy(reach(arms[1], handR, front));
    const hold = Math.max(wind, swingT >= 0 && swingT < 0.25 ? 1 : 0) * (1 - roar);
    papers.visible = hold > 0.08;
    if (papers.visible) {
      papers.position.copy(handR).add(S.set(0.05, 0.42, 0.12));
      papers.rotation.set(-0.15 + cast * 0.9, 0.2, 0.24 - wind * 0.1);
      papers.scale.setScalar(0.4 + 0.75 * hold);
      flames.forEach((f, i) => {
        const w = 1 + Math.sin(time * 17 + i * 2.1) * 0.16;
        f.scale.set(f.userData.size * 0.85, f.userData.size * 0.75 * w, f.userData.size * 0.85);
        f.rotation.set(0, time * 3 + i * 2, Math.sin(time * 9 + i) * 0.14);
      });
    }

    // ---- 暴怒火焰與光圈 ----
    const heat = clamp(fury * 0.8 + roar * 0.5, 0, 1.25);
    for (const f of aura) {
      f.visible = heat > 0.03;
      const t = time * 5 + f.userData.phase, z = f.userData.size * heat;
      f.scale.set(z * 0.8, z * (0.85 + 0.25 * Math.sin(t) + 0.1 * Math.sin(t * 2.7)), z * 0.8);
      f.rotation.set(0, f.userData.phase, Math.sin(t * 0.8) * 0.12);
    }
    ring.material.opacity = 0.3 + fury * 0.25 + roar * 0.25;
    ring.scale.setScalar(1 + roar * 0.25 + Math.sin(time * 6) * 0.03);
    mats.body.color.setHex(actor.flash > 0 ? 0xffa8a0 : actor.rage ? 0xffd9d2 : 0xffffff).multiplyScalar(actor.flash > 0 ? BRIGHT * 1.5 : BRIGHT);
    mats.face.color.setHex(actor.flash > 0 ? 0xffa8a0 : 0xffffff).multiplyScalar(0.95);
  };
}
