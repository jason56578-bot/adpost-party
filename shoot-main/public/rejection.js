import * as THREE from 'three';
import { noteGeo, noteMaterial } from './money.js';

// 魔王的「駁回」紅光柱與鈔票雨、地板碎裂痕跡，以及暴怒時往四周飛的「加班」單。

const FONT = '"PingFang TC", "Noto Sans TC", "Microsoft JhengHei", sans-serif';

function canvasMap(w, h, paint) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  paint(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

// 光柱：半徑 1、高 1，底面在 y=0
const beamGeo = new THREE.CylinderGeometry(1, 1, 1, 28, 1, true).translate(0, 0.5, 0);
let beamMap;
/** 由下往上變淡的光柱貼圖 */
function beamFade() {
  if (!beamMap) beamMap = canvasMap(4, 128, (g, w, h) => {
    const gr = g.createLinearGradient(0, 0, 0, h);
    gr.addColorStop(0, 'rgba(255,255,255,0)');
    gr.addColorStop(0.55, 'rgba(255,255,255,0.35)');
    gr.addColorStop(1, '#fff');
    g.fillStyle = gr; g.fillRect(0, 0, w, h);
  });
  return beamMap;
}
// 光柱材質用完放回來重複使用：每次都丟掉重建的話，著色器會跟著被釋放再重新編譯，畫面會卡一下
const glowPool = [];
function glowMat() {
  return glowPool.pop() || new THREE.MeshBasicMaterial({ map: beamFade(), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
}

const NOTE_H = 11, NOTE_FALL = 0.5;
/** 光柱與鈔票雨收掉的時間（落地後秒數） */
export const RAIN_AFTER = 1.5;

/** 建立紅色光柱與從天而降的鈔票，update(t) 的 t 為距離落地的秒數 */
export function createBeam(radius, count) {
  const group = new THREE.Group();
  const outer = new THREE.Mesh(beamGeo, glowMat());
  const core = new THREE.Mesh(beamGeo, glowMat());
  group.add(outer, core);
  const notes = Array.from({ length: count }, (_, i) => {
    const mesh = new THREE.Mesh(noteGeo, noteMaterial());
    const a = Math.random() * Math.PI * 2, d = Math.sqrt(Math.random()) * radius * 0.85;
    mesh.visible = false;
    group.add(mesh);
    return {
      mesh, x: Math.cos(a) * d, z: Math.sin(a) * d,
      start: -NOTE_FALL + (i / count) * 0.75 + Math.random() * 0.08,   // 第一張剛好在落地時著地
      ph: Math.random() * 6, rz: Math.random() * Math.PI, lay: 0.07 + i * 0.002,
    };
  });
  function update(t) {
    // 光柱：落地瞬間閃亮 → 維持 → 淡出
    const k = t < 0 ? 0 : t < 0.08 ? t / 0.08 : t < 0.4 ? 1 : Math.max(0, 1 - (t - 0.4) / 0.5);
    outer.visible = core.visible = k > 0;
    if (k > 0) {
      const flash = t < 0.2 ? 1 - t / 0.2 : 0;
      outer.scale.set(radius * (0.92 + 0.2 * flash), 16, radius * (0.92 + 0.2 * flash));
      core.scale.set(radius * 0.42, 16, radius * 0.42);
      outer.material.color.setRGB(0.48 * k, 0.025 * k, 0.08 * k);
      core.material.color.setRGB(0.6 * k, (0.08 + 0.45 * flash) * k, (0.12 + 0.45 * flash) * k);
    }
    // 鈔票：飄落、落地平躺、最後縮小消失
    const shrink = Math.max(0, Math.min(1, (RAIN_AFTER - t) / 0.35));
    for (const n of notes) {
      const m = n.mesh, u = (t - n.start) / NOTE_FALL;
      m.visible = u > 0 && shrink > 0;
      if (!m.visible) continue;
      if (u < 1) {
        const drift = (1 - u) * 0.35;
        m.position.set(n.x + Math.sin(n.ph + u * 9) * drift, n.lay + NOTE_H * (1 - u * u), n.z + Math.cos(n.ph + u * 7) * drift);
        m.rotation.set(-Math.PI / 2 + Math.sin(n.ph + u * 14) * 0.9, u * 6 + n.ph, n.rz);
      } else {
        m.position.set(n.x, n.lay, n.z);
        m.rotation.set(-Math.PI / 2, 0, n.rz);
      }
      m.scale.setScalar(1.5 * shrink);
    }
  }
  function dispose() { glowPool.push(outer.material, core.material); }
  return { group, update, dispose };
}

/** 隨機產生從中心放射的裂痕路徑 */
function crackPaths(w) {
  const c = w / 2, paths = [], mains = [];
  const n = 9 + Math.floor(Math.random() * 4);
  function walk(x, y, a, len, steps, w0, isMain) {
    const pts = [[x, y]];
    for (let s = 0; s < steps; s++) {
      a += (Math.random() - 0.5) * 0.7;
      x += Math.cos(a) * len / steps; y += Math.sin(a) * len / steps;
      pts.push([x, y]);
      if (isMain && s > 1 && s < steps - 1 && Math.random() < 0.4)
        walk(x, y, a + (Math.random() < 0.5 ? -1 : 1) * (0.5 + Math.random() * 0.4), len * 0.35, 4, w0 * 0.55, false);
    }
    const p = { pts, w0 };
    paths.push(p);
    if (isMain) mains.push(p);
  }
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2 + (Math.random() - 0.5) * 0.4;
    walk(c + Math.cos(a) * w * 0.05, c + Math.sin(a) * w * 0.05, a, w * (0.3 + Math.random() * 0.16), 8, w * 0.017, true);
  }
  // 相鄰裂痕之間的環狀碎紋
  for (let i = 0; i < mains.length; i++) {
    if (Math.random() < 0.35) continue;
    const j = 2 + Math.floor(Math.random() * 3);
    const [x1, y1] = mains[i].pts[j], [x2, y2] = mains[(i + 1) % mains.length].pts[j];
    const mx = (x1 + x2) / 2 + (Math.random() - 0.5) * w * 0.04, my = (y1 + y2) / 2 + (Math.random() - 0.5) * w * 0.04;
    paths.push({ pts: [[x1, y1], [mx, my], [x2, y2]], w0: w * 0.006 });
  }
  return paths;
}
function strokePaths(g, paths, scale) {
  g.lineCap = g.lineJoin = 'round';
  for (const { pts, w0 } of paths) {
    for (let k = 1; k < pts.length; k++) {
      g.lineWidth = Math.max(1, w0 * scale * (1 - (k - 1) / pts.length));
      g.beginPath(); g.moveTo(...pts[k - 1]); g.lineTo(...pts[k]); g.stroke();
    }
  }
}
/** 一組裂痕貼圖：深色裂縫＋發紅光的縫心 */
function crackTextures() {
  const S = 512, paths = crackPaths(S);
  const crack = canvasMap(S, S, (g, w) => {
    const gr = g.createRadialGradient(w / 2, w / 2, 0, w / 2, w / 2, w * 0.16);
    gr.addColorStop(0, 'rgba(18,10,8,0.85)'); gr.addColorStop(1, 'rgba(18,10,8,0)');
    g.fillStyle = gr; g.fillRect(0, 0, w, w);
    g.strokeStyle = 'rgba(70,56,50,0.55)'; strokePaths(g, paths, 1.9);   // 裂縫邊緣的破損
    g.strokeStyle = 'rgba(16,10,8,0.95)'; strokePaths(g, paths, 1);
  });
  const glow = canvasMap(S, S, (g, w) => {
    const gr = g.createRadialGradient(w / 2, w / 2, 0, w / 2, w / 2, w * 0.2);
    gr.addColorStop(0, 'rgba(255,90,50,0.9)'); gr.addColorStop(1, 'rgba(255,40,40,0)');
    g.fillStyle = gr; g.fillRect(0, 0, w, w);
    g.shadowColor = '#ff2a20'; g.shadowBlur = 10;
    g.strokeStyle = '#ffb27a'; strokePaths(g, paths, 0.5);
  });
  return { crack, glow };
}

/** 地板碎裂痕跡，固定數量輪流使用 */
export function buildCracks(scene) {
  const geo = new THREE.PlaneGeometry(2, 2), LIFE = 2.6, GLOW = 0.9;
  const variants = Array.from({ length: 4 }, crackTextures);
  // 一開始就掛上貼圖：之後換貼圖不必重新編譯著色器，戰鬥中才不會卡一下
  const pool = Array.from({ length: 8 }, (_, i) => {
    const crack = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ map: variants[0].crack, transparent: true, depthWrite: false }));
    const glow = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ map: variants[0].glow, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
    crack.rotation.x = glow.rotation.x = -Math.PI / 2;
    crack.position.y = 0.06 + i * 0.002;
    glow.position.y = crack.position.y + 0.001;
    crack.visible = glow.visible = false;
    scene.add(crack, glow);
    return { crack, glow, life: 0 };
  });
  let next = 0;
  return {
    /** 在地板留下碎裂痕跡 */
    add(x, z, size) {
      const p = pool[next], v = variants[Math.floor(Math.random() * variants.length)];
      next = (next + 1) % pool.length;
      p.life = LIFE;
      p.crack.material.map = v.crack; p.glow.material.map = v.glow;
      const rz = Math.random() * Math.PI * 2;
      for (const m of [p.crack, p.glow]) {
        m.position.x = x; m.position.z = z;
        m.rotation.z = rz;
        m.scale.setScalar(size);
        m.visible = true;
      }
    },
    update(dt) {
      for (const p of pool) {
        if (p.life <= 0) continue;
        p.life -= dt;
        const age = LIFE - p.life;
        p.crack.visible = p.life > 0;
        p.crack.material.opacity = Math.min(1, p.life / 1);
        p.glow.visible = age < GLOW;
        p.glow.material.color.setScalar(1.8 * Math.max(0, 1 - age / GLOW));
      }
    },
    reset() { for (const p of pool) { p.life = 0; p.crack.visible = p.glow.visible = false; } },
  };
}

let overtime;
/** 紅色「加班」單 */
export function createOvertime() {
  if (!overtime) {
    const face = new THREE.MeshBasicMaterial({
      color: 0xe6e6e6,
      map: canvasMap(256, 300, (g, w, h) => {
        g.fillStyle = '#ffd9a8'; g.fillRect(0, 0, w, h);
        g.fillStyle = '#e3203c'; g.fillRect(12, 12, w - 24, h - 24);
        g.fillStyle = '#fff6dc'; g.textAlign = 'center'; g.textBaseline = 'middle';
        g.font = `900 134px ${FONT}`; g.fillText('加', w / 2, h * 0.29); g.fillText('班', w / 2, h * 0.73);
      }),
    });
    const edge = new THREE.MeshBasicMaterial({ color: 0x7a0f20 });
    overtime = { geo: new THREE.BoxGeometry(0.72, 0.84, 0.07), mats: [edge, edge, edge, edge, face, face] };
  }
  return new THREE.Mesh(overtime.geo, overtime.mats);
}
