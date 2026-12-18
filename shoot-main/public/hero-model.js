import * as THREE from 'three';
import { DOWN, V, addFaceUV, clamp, damp, lerp, makeGeometry, makeInk, makeRamp, removeSkinTint, smoothstep, solveArm } from './model-kit.js';
import { createClaim } from './claims.js';

// 英雄真 3D 模型：讀取 hero_model.json（由 tools/build_hero.py 產生），組成骨架並播放動作。
// 模型單位：1 約等於原圖 100px，腳底 y=0、+Z 為正面、+X 為持弓的左手側。

const SKIN = '#ffcba6';             // 與 tools 裡的膚色一致
const SCALE = 0.37;                 // 模型單位 → 遊戲單位（身高約 2.7）
const BRIGHT = 0.78;                // 顏色增益，配合辦公室燈光讓亮度貼近原圖
const OUTLINE = 0.032;              // 描邊粗細（模型單位）
const ANKLE = -1.08, SOLE = 0.52;   // 腳踝在小腿下方的位置、腳踝到地面高度
const HIP_Y = 2.55, NECK_Y = 4.75;
const UPPER = 0.86, FORE = 1.0;     // 上臂、前臂長度
/** 五官貼圖：對應臉部正面 x ±1.3、y 4.7~7.3 的投影範圍 */
function makeFaceTexture() {
  const N = 1024, c = document.createElement('canvas');
  c.width = c.height = N;
  const g = c.getContext('2d');
  g.fillStyle = SKIN; g.fillRect(0, 0, N, N);
  const k = N / 2.6;
  g.setTransform(k, 0, 0, -k, N / 2, N / 2 + 6 * k);
  g.lineCap = g.lineJoin = 'round';
  for (const s of [-1, 1]) {
    g.save();
    g.translate(s * 0.45, 5.78);
    // 眼白與眼珠（視線略往持弓側，跟原圖一致）
    g.beginPath(); g.ellipse(0, 0, 0.2, 0.135, 0, 0, Math.PI * 2);
    g.fillStyle = '#fffaf4'; g.fill();
    g.save(); g.clip();
    g.fillStyle = '#4a2a1c'; g.beginPath(); g.arc(0.02, 0.005, 0.122, 0, 7); g.fill();
    g.fillStyle = '#170d0a'; g.beginPath(); g.arc(0.02, 0.01, 0.066, 0, 7); g.fill();
    g.fillStyle = 'rgba(60,30,20,.28)'; g.fillRect(-0.3, 0.055, 0.6, 0.1);
    g.restore();
    g.fillStyle = '#fff'; g.beginPath(); g.arc(-0.02, 0.048, 0.03, 0, 7); g.fill();
    g.strokeStyle = '#2a1814'; g.lineWidth = 0.044;
    g.beginPath(); g.moveTo(-0.2, 0.015); g.quadraticCurveTo(0, 0.215, 0.21, 0.02); g.stroke();
    g.strokeStyle = 'rgba(150,80,60,.6)'; g.lineWidth = 0.018;
    g.beginPath(); g.moveTo(-0.16, -0.07); g.quadraticCurveTo(0, -0.15, 0.17, -0.06); g.stroke();
    // 眉毛：內側低、外側高，微微自信
    g.fillStyle = '#2b1f1e';
    g.beginPath();
    g.moveTo(-s * 0.25, 0.255); g.quadraticCurveTo(s * 0.02, 0.4, s * 0.27, 0.315);
    g.quadraticCurveTo(s * 0.04, 0.475, -s * 0.24, 0.345); g.closePath(); g.fill();
    g.restore();
  }
  // 鼻孔陰影與微笑
  g.strokeStyle = 'rgba(176,92,66,.75)'; g.lineWidth = 0.026;
  g.beginPath(); g.moveTo(-0.11, 5.41); g.quadraticCurveTo(0, 5.35, 0.11, 5.41); g.stroke();
  g.strokeStyle = '#8a3f2f'; g.lineWidth = 0.034;
  g.beginPath(); g.moveTo(-0.26, 5.2); g.quadraticCurveTo(0.02, 5.1, 0.29, 5.235); g.stroke();
  g.lineWidth = 0.028;
  g.beginPath(); g.moveTo(0.265, 5.19); g.quadraticCurveTo(0.31, 5.22, 0.31, 5.27); g.stroke();
  g.strokeStyle = 'rgba(190,105,80,.5)'; g.lineWidth = 0.03;
  g.beginPath(); g.moveTo(-0.1, 5.035); g.quadraticCurveTo(0, 5.01, 0.1, 5.04); g.stroke();
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

/** 鍵帽與上蓋亮面 */
function makeKeys(list, upperCount, tilt, mats) {
  const geo = new THREE.BoxGeometry(1, 1, 1);
  const mesh = new THREE.InstancedMesh(geo, mats.keys, list.length);
  const o = new THREE.Object3D(), c = new THREE.Color();
  list.forEach(([x, y, z, hy, hz, led], i) => {
    o.position.set(x, y, z);
    o.rotation.set(i < upperCount ? tilt[0] : tilt[1], 0, 0);
    o.scale.set(0.09, hy * 2, hz * 2);
    o.updateMatrix();
    mesh.setMatrixAt(i, o.matrix);
    mesh.setColorAt(i, c.set(led ? 0x4fe3ff : 0x5b5f6a));
  });
  return mesh;
}

export async function createHero(scene) {
  const res = await fetch('hero_model.json');
  if (!res.ok) throw new Error('hero_model.json ' + res.status);
  const data = await res.json();

  const ramp = makeRamp(), ink = makeInk(OUTLINE);
  const mats = {
    body: new THREE.MeshToonMaterial({ vertexColors: true, gradientMap: ramp }),
    face: new THREE.MeshToonMaterial({ vertexColors: true, gradientMap: ramp, map: makeFaceTexture() }),
    keys: new THREE.MeshToonMaterial({ gradientMap: ramp }),
    glow: new THREE.MeshBasicMaterial({ vertexColors: true }),
    string: new THREE.MeshBasicMaterial({ color: 0x7fe4ff }),
  };
  const root = new THREE.Group();          // 世界位置與面向
  const model = new THREE.Group();         // 縮放
  model.scale.setScalar(SCALE);
  root.add(model);
  scene.add(root);

  const geos = {};
  /** 建立一個關節（部件＋描邊） */
  function part(name, parent, pivot = V(), mat = mats.body, outline = true) {
    const key = name + pivot.toArray();
    if (!geos[key]) {
      geos[key] = makeGeometry(data.joints[name], data.scale, pivot);
      if (mat === mats.face) {
        addFaceUV(geos[key], pivot, 1.3, 4.7, 0.2);
        removeSkinTint(geos[key], SKIN);
      }
    }
    const mesh = new THREE.Mesh(geos[key], mat);
    mesh.castShadow = true;
    parent.add(mesh);
    if (outline) parent.add(new THREE.Mesh(geos[key], ink));
    return mesh;
  }
  function joint(parent, x, y, z) {
    const g = new THREE.Group();
    g.position.set(x, y, z);
    parent.add(g);
    return g;
  }

  const hips = joint(model, 0, HIP_Y, 0);
  part('pelvis', hips, V(0, HIP_Y, 0));
  const legs = [1, -1].map((s) => {
    const thigh = joint(hips, s * 0.47, 0, 0);
    part('thigh', thigh);
    const shin = joint(thigh, 0, -0.95, 0);
    part('shin', shin);
    const foot = joint(shin, 0, ANKLE, 0);
    part('foot', foot, V(0, ANKLE, 0));
    return { s, thigh, shin, foot };
  });
  const torso = joint(model, 0, HIP_Y, 0);
  part('torso', torso, V(0, HIP_Y, 0));
  const head = joint(torso, 0, NECK_Y - HIP_Y, 0);
  const hp = V(0, NECK_Y, 0);
  part('face', head, hp, mats.face);
  part('hair', head, hp);
  part('glasses', head, hp, mats.body, false);

  // 手臂直接掛在 model 底下，用 IK 追手的目標點
  const arms = [1, -1].map((s) => {
    const upper = joint(model, 0, 0, 0), fore = joint(model, 0, 0, 0);
    part('arm', upper);
    part(s > 0 ? 'foreL' : 'foreR', fore);
    return { s, upper, fore, shoulder: V(s * 0.98, 4.38 - HIP_Y, -0.02) };
  });

  const bow = joint(model, 0, 0, 0);
  bow.scale.setScalar(0.86);
  part('bow', bow);
  bow.add(makeKeys(data.keys, data.keysUpper, data.keyTilt, mats));
  const arrow = joint(model, 0, 0, 0);
  const claim = createClaim(false, false);
  claim.scale.setScalar(2.1);
  claim.position.z = 1;                    // 紙筒尾端扣在弦上
  arrow.add(claim);
  const stringGeo = new THREE.CylinderGeometry(0.028, 0.028, 1, 5);
  const strings = [0, 1].map(() => {
    const m = new THREE.Mesh(stringGeo, mats.string);
    model.add(m);
    return m;
  });
  const tips = data.tips.map((t) => V(...t));

  // 腳底光圈
  const ring = new THREE.Mesh(new THREE.RingGeometry(0.62, 0.74, 40),
    new THREE.MeshBasicMaterial({ color: 0x3ad4ef, transparent: true, opacity: 0.35, side: THREE.DoubleSide, depthWrite: false }));
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = 0.035;
  root.add(ring);

  const S = V(), D = V(), P = V(), A = V(), B = V();
  function reach(arm, hand, pole, front) {
    S.copy(arm.shoulder).applyQuaternion(torso.quaternion).add(torso.position);
    return solveArm(arm, S, hand, pole, front, UPPER, FORE);
  }
  function stretch(mesh, a, b) {
    A.subVectors(b, a);
    mesh.position.copy(a).addScaledVector(A, 0.5);
    mesh.scale.set(1, A.length(), 1);
    mesh.quaternion.setFromUnitVectors(DOWN, A.normalize());
  }

  let side = 1, aim = 0, run = 0, stride = 0, hipYaw = 0, lastX = null, lastZ = null, yaw = null;
  const handL = V(), handR = V(), nock = V(), pole = V(), front = V(), euler = new THREE.Euler(), q = new THREE.Quaternion();

  return function pose(actor, target, time, dt) {
    root.visible = actor.hp > 0;
    if (!root.visible) return;
    root.position.set(actor.x, 0, actor.z);

    const want = Math.atan2(target.x - actor.x, target.z - actor.z);
    if (yaw === null || dt === 0) yaw = want;
    yaw += Math.atan2(Math.sin(want - yaw), Math.cos(want - yaw)) * (1 - Math.exp(-14 * dt));
    root.rotation.y = yaw;

    // 由位移推算跑步方向：下半身朝移動方向，上半身持續瞄準
    let vx = 0, vz = 0;
    if (lastX !== null && dt > 0) { vx = (actor.x - lastX) / dt; vz = (actor.z - lastZ) / dt; }
    lastX = actor.x; lastZ = actor.z;
    const speed = Math.hypot(vx, vz), moving = actor.moving && speed > 0.4 && speed < 30;
    run = damp(run, moving ? 1 : 0, 12, dt);
    let back = 1;
    if (moving) {
      let a = Math.atan2(vx, vz) - yaw;
      a = Math.atan2(Math.sin(a), Math.cos(a));
      if (Math.abs(a) > 1.9) { back = -1; a -= Math.sign(a) * Math.PI; }
      hipYaw = damp(hipYaw, clamp(a, -1.35, 1.35), 10, dt);
      stride += dt * Math.min(speed, 9) * 1.75 * back;
    } else hipYaw = damp(hipYaw, 0, 8, dt);

    aim = damp(aim, actor.aiming ? 1 : 0, 9, dt);
    // 持弓換邊：弓先收到身前，過中線時左右鏡射，再往另一側展開
    const wantSide = actor.bowSide || 1;
    side = dt === 0 ? side : side + clamp(wantSide - side, -dt * 9, dt * 9);
    const mirror = side < 0 ? -1 : 1, open = smoothstep(Math.abs(side), 0, 1);
    model.scale.x = SCALE * mirror;
    const draw = actor.aiming ? smoothstep(actor.draw || 0, 0.12, 0.85) : 0;
    const recoil = Math.max(0, actor.shootAnim / 0.16) * aim;
    const power = clamp(actor.ultAnim / 0.55, 0, 1);
    const still = 1 - run;
    const breathe = Math.sin(time * 2.4) * 0.025 * still;
    const bounce = Math.abs(Math.sin(stride)) * 0.2 * run;

    // ---- 下半身 ----
    const crouch = aim * still * 0.2 + power * 0.18;
    hips.rotation.y = hipYaw * mirror - aim * still * 0.65 * open;
    let ground = 0;
    for (const { s, thigh, shin, foot } of legs) {
      const ph = stride + (s > 0 ? 0 : Math.PI);
      const swing = Math.sin(ph) * 0.8 * run;
      const bend = (0.25 + 0.95 * Math.max(0, Math.cos(ph))) * run;
      // 站姿：瞄準時兩腳前後張開、膝蓋微彎
      const stance = Math.acos(clamp(1 - crouch / 2.2, -1, 1));
      thigh.rotation.set(-swing - stance, 0, s * (0.05 + aim * still * 0.24), 'ZXY');
      shin.rotation.set(bend + stance * 2, 0, -s * aim * still * 0.12);
      // 腳掌：站立時貼平地面，跑步時只補償一部分
      const pitch = thigh.rotation.x + shin.rotation.x;
      foot.rotation.set(-pitch * (1 - run * 0.55), 0, -(thigh.rotation.z + shin.rotation.z));
      ground = Math.max(ground, (0.95 * Math.cos(thigh.rotation.x) - ANKLE * Math.cos(pitch)) * Math.cos(thigh.rotation.z) + SOLE);
    }

    // 以最低的那隻腳決定骨盆高度，避免腳懸空
    hips.position.y = ground + bounce * 0.5;

    // ---- 上半身 ----
    torso.position.y = hips.position.y + breathe * 0.4;
    const twist = -0.7 * aim * open + hipYaw * mirror * 0.35 * (1 - aim) + Math.sin(stride) * 0.14 * run * (1 - aim);
    torso.rotation.set(run * 0.1 * back + aim * 0.03 - power * 0.12, twist, Math.sin(stride) * 0.035 * run, 'YXZ');
    head.rotation.set(Math.sin(time * 1.7) * 0.02 * still - run * 0.06 * back, -twist * 0.92, aim * 0.04, 'YXZ');
    head.position.y = NECK_Y - HIP_Y + breathe;

    // ---- 手與弓 ----
    const base = torso.position.y - HIP_Y, sw = Math.sin(stride) * run;
    const aimY = 4.3 + base;
    handL.set(lerp(1.62, lerp(0.1, 1.5, open), aim), lerp(2.75 + base, aimY, aim), lerp(0.42 + sw * 0.6, 2.05 + recoil * 0.12, aim));
    const pull = lerp(1.55, 0.5, draw);
    handR.set(lerp(-1.42, lerp(-0.2, -0.66, draw), aim), lerp(2.6 + base + Math.abs(sw) * 0.4, aimY + 0.02, aim), lerp(0.12 - sw * 0.75, pull, aim));

    front.set(lerp(0.2, -1, aim), 0.25, lerp(1, 0.2, aim)).normalize();
    pole.set(0.45, -0.75, -0.5);
    const l = reach(arms[0], handL, pole, front);
    handL.copy(l);
    front.set(lerp(-0.2, 0.8, aim), 0.5, lerp(1, 0.5, aim)).normalize();
    pole.set(-1, lerp(-0.2, 0.15, aim), -0.6);
    const r = reach(arms[1], handR, pole, front);
    handR.copy(r);
    // 拳心在前臂末端再往外一點
    bow.position.copy(handL);
    // 放鬆時斜持露出鍵面；瞄準時朝前並傾斜弓身
    euler.set(lerp(0.15, 0, aim), lerp(1.25, -0.85 * open, aim), lerp(-0.45, -0.7 * open, aim), 'YXZ');
    bow.quaternion.setFromEuler(euler);

    // ---- 弓弦與請假單 ----
    const t0 = A.copy(tips[0]).applyQuaternion(bow.quaternion).multiplyScalar(bow.scale.x).add(bow.position).clone();
    const t1 = B.copy(tips[1]).applyQuaternion(bow.quaternion).multiplyScalar(bow.scale.x).add(bow.position).clone();
    nock.copy(t0).add(t1).multiplyScalar(0.5);
    const hold = aim * smoothstep(draw, 0, 0.12);
    nock.lerp(handR, hold);
    stretch(strings[0], t0, nock);
    stretch(strings[1], t1, nock);
    arrow.visible = aim > 0.6 && draw > 0.04;
    if (arrow.visible) {
      arrow.position.copy(nock);
      D.subVectors(handL, nock).normalize();
      arrow.quaternion.setFromUnitVectors(P.set(0, 0, 1), D);
      arrow.scale.set(1, 1, 1.15);
    }

    ring.material.opacity = 0.35 + power * 0.4;
    ring.scale.setScalar(1 + power * 0.3 + Math.sin(time * 6) * 0.03);
    const hurt = actor.invuln > 0 && Math.floor(time * 15) % 2;
    mats.body.color.setHex(hurt ? 0xff8f8f : 0xffffff).multiplyScalar(BRIGHT);
    mats.keys.color.setScalar(BRIGHT);
    mats.face.color.copy(mats.body.color);
  };
}
