import * as THREE from 'three';

// 英雄的請假單：捲成紙筒當箭射，命中後攤開並蓋上「核准」章；大絕為金色的加薪單。

const FONT = '"PingFang TC", "Noto Sans TC", "Microsoft JhengHei", sans-serif';
const THEME = {
  claim: { title: '請假', paper: '#fffdf4', ink: '#1f6f9c', band: '#2bb3ea', trail: 0x7dd3fc },
  raise: { title: '加薪', paper: '#fff0b8', ink: '#a8690c', band: '#ffb52e', trail: 0xffe87c },
};

function canvasMap(w, h, paint) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  paint(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

/** 攤開的表單 */
function paintForm(g, w, h, { title, paper, ink }) {
  g.fillStyle = paper; g.fillRect(0, 0, w, h);
  g.strokeStyle = ink; g.lineWidth = 7; g.strokeRect(9, 9, w - 18, h - 18);
  g.fillStyle = ink; g.fillRect(9, 9, w - 18, 130);
  g.fillStyle = '#fff'; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.font = `900 108px ${FONT}`; g.fillText(title, w / 2, 78, w - 36);
  g.fillStyle = ink; g.globalAlpha = 0.45;
  for (let i = 0; i < 5; i++) { g.fillRect(28, 166 + i * 30, w - 56, 3); g.fillRect(34, 178 + i * 30, 60 + (i * 47) % 110, 8); }
  g.globalAlpha = 1;
}

/** 紅色核准章，底色透明 */
function paintStamp(g, w, h) {
  g.strokeStyle = g.fillStyle = '#e0202a'; g.lineWidth = 13;
  g.strokeRect(10, 10, w - 20, h - 20);
  g.font = `900 ${h * 0.64}px ${FONT}`; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText('核准', w / 2, h * 0.53, w - 44);
}

const rollGeo = new THREE.CylinderGeometry(0.13, 0.13, 0.95, 12).rotateX(Math.PI / 2);
const bandGeo = new THREE.CylinderGeometry(0.142, 0.142, 0.2, 12, 1, true).rotateX(Math.PI / 2);
const tipGeo = new THREE.ConeGeometry(0.13, 0.26, 12).rotateX(Math.PI / 2);
const trailGeo = new THREE.BoxGeometry(0.1, 0.1, 0.9);
const mats = {};
for (const [kind, t] of Object.entries(THEME)) {
  // 紙筒側邊有捲紙的邊線，兩端畫成螺旋
  const side = canvasMap(64, 64, (g) => { g.fillStyle = t.paper; g.fillRect(0, 0, 64, 64); g.fillStyle = t.ink; g.globalAlpha = 0.35; g.fillRect(30, 0, 3, 64); });
  const end = canvasMap(64, 64, (g) => {
    g.fillStyle = t.paper; g.fillRect(0, 0, 64, 64);
    g.strokeStyle = t.ink; g.lineWidth = 3; g.beginPath();
    for (let a = 0; a < 20; a += 0.3) g.lineTo(32 + Math.cos(a) * a * 1.4, 32 + Math.sin(a) * a * 1.4);
    g.stroke();
  });
  const paper = (map) => new THREE.MeshBasicMaterial({ map, color: 0xdedede });
  mats[kind] = {
    roll: [paper(side), paper(end), paper(end)],
    band: new THREE.MeshBasicMaterial({ color: t.band }),
    trail: new THREE.MeshBasicMaterial({ color: t.trail, transparent: true, opacity: 0.6, depthWrite: false, blending: THREE.AdditiveBlending }),
  };
}

/** 捲起來的請假單，朝 +Z 飛；trail 為是否帶光尾 */
export function createClaim(isRaise = false, trail = true) {
  const m = mats[isRaise ? 'raise' : 'claim'], grp = new THREE.Group();
  const roll = new THREE.Mesh(rollGeo, m.roll), band = new THREE.Mesh(bandGeo, m.band), tip = new THREE.Mesh(tipGeo, m.band);
  tip.position.z = 0.6;
  grp.add(roll, band, tip);
  if (trail) {
    const t = new THREE.Mesh(trailGeo, m.trail);
    t.position.z = -0.9;
    grp.add(t);
  }
  return grp;
}

/** 命中後攤開的表單，固定數量輪流使用 */
export function buildApprovals(scene) {
  const formGeo = new THREE.PlaneGeometry(0.95, 1.2), stampGeo = new THREE.PlaneGeometry(0.82, 0.44);
  const formMat = {};
  for (const [kind, t] of Object.entries(THEME)) formMat[kind] = new THREE.MeshBasicMaterial({ map: canvasMap(256, 323, (g, w, h) => paintForm(g, w, h, t)), color: 0xd6d6d6, side: THREE.DoubleSide });
  const stampMat = new THREE.MeshBasicMaterial({ map: canvasMap(256, 138, paintStamp), transparent: true, depthWrite: false });
  const LIFE = 1.15;
  const pool = Array.from({ length: 10 }, () => {
    const mesh = new THREE.Mesh(formGeo, formMat.claim), stamp = new THREE.Mesh(stampGeo, stampMat);
    stamp.position.set(0.04, -0.2, 0.02);
    stamp.rotation.z = 0.22;
    mesh.add(stamp);
    mesh.visible = false;
    scene.add(mesh);
    return { mesh, stamp, life: 0, x: 0, y: 0, z: 0, side: 1, roll: 0 };
  });
  let next = 0, wait = 0, side = 1, raises = 0;
  function open(isRaise) {
    const p = pool[next];
    next = (next + 1) % pool.length;
    side = -side;
    Object.assign(p, { life: LIFE, y: (isRaise ? 1.7 : 2.1) + Math.random() * (isRaise ? 2 : 1.1), side: side * (1.6 + Math.random() * (isRaise ? 1.5 : 0.4)), roll: (Math.random() - 0.5) * 0.5 });
    p.mesh.material = isRaise ? formMat.raise : formMat.claim;
    p.mesh.visible = true;
  }
  return {
    /** 命中魔王時攤開一張；請假單太密集時略過，加薪申請則排隊接連跳出 */
    show(isRaise) {
      if (isRaise) { raises = Math.min(8, raises + 1); return; }
      if (wait > 0 || raises > 0) return;
      wait = 0.34;
      open(false);
    },
    /** 表單跟著魔王左右兩側，並面向鏡頭 */
    update(dt, camera, boss) {
      wait = Math.max(0, wait - dt);
      if (raises > 0 && wait <= 0) { raises--; wait = raises ? 0.07 : 0.5; open(true); }
      const e = camera.matrixWorld.elements;
      for (const p of pool) {
        if (p.life <= 0) continue;
        p.life -= dt;
        p.mesh.visible = p.life > 0;
        p.x = boss.x; p.z = boss.z;
        const t = LIFE - p.life, spread = Math.min(1, t / 0.14), fall = Math.max(0, t - 0.65), fade = Math.min(1, p.life / 0.18);
        const off = p.side * (0.5 + 0.5 * spread);
        p.mesh.position.set(p.x + e[0] * off, p.y + spread * 0.15 - fall * fall * 5, p.z + e[2] * off);
        p.mesh.quaternion.copy(camera.quaternion);
        p.mesh.rotateZ(p.roll + Math.sin(t * 9) * 0.12 * fall * 2);
        p.mesh.scale.set(Math.max(0.05, spread) * fade, fade, 1);
        // 攤開後「啪」一聲蓋章
        const s = Math.min(1, Math.max(0, (t - 0.16) / 0.1));
        p.stamp.visible = s > 0;
        p.stamp.scale.setScalar(2.4 - 1.4 * s);
      }
    },
    reset() { for (const p of pool) { p.life = 0; p.mesh.visible = false; } wait = raises = 0; },
  };
}
