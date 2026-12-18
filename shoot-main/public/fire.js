import * as THREE from 'three';

// 火焰特效：會往上竄的火舌粒子，以及燒一陣子的地板火堆。

function canvasMap(w, h, paint) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  paint(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

const MAX_FLAMES = 700, MAX_PATCHES = 90;
export const PATCH_LIFE = 1.0, PATCH_R = 0.55;

export function buildFire(scene) {
  // 水滴形火舌：下圓上尖
  const flameMap = canvasMap(64, 96, (g, w, h) => {
    g.save(); g.translate(w / 2, h * 0.68); g.scale(1, 1.9);
    const gr = g.createRadialGradient(0, 0, 0, 0, 0, w * 0.46);
    gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.35, 'rgba(255,255,255,0.75)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr; g.beginPath(); g.arc(0, 0, w * 0.46, 0, 7); g.fill(); g.restore();
  });
  const glowMap = canvasMap(64, 64, (g, w) => {
    const gr = g.createRadialGradient(w / 2, w / 2, 0, w / 2, w / 2, w / 2);
    gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.5, 'rgba(255,255,255,0.45)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr; g.fillRect(0, 0, w, w);
  });
  const additive = (map) => new THREE.MeshBasicMaterial({ map, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });

  const flames = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1.5).translate(0, 0.5, 0), additive(flameMap), MAX_FLAMES);
  const glows = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), additive(glowMap), MAX_PATCHES);
  for (const m of [flames, glows]) {
    m.frustumCulled = false;
    m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    m.setColorAt(0, new THREE.Color());
    m.count = 0;
    scene.add(m);
  }
  const parts = [], patches = [];
  const _m = new THREE.Matrix4(), _p = new THREE.Vector3(), _s = new THREE.Vector3(), _c = new THREE.Color(), _q = new THREE.Quaternion();

  /** 在某點附近冒出一團火舌 */
  function emit(x, y, z, spread, size) {
    if (parts.length >= MAX_FLAMES) return;
    parts.push({
      x: x + (Math.random() - 0.5) * spread, y: y + Math.random() * spread * 0.4, z: z + (Math.random() - 0.5) * spread,
      vy: 1.4 + Math.random() * 1.4, life: 0, max: 0.3 + Math.random() * 0.2, size: size * (0.7 + Math.random() * 0.5),
    });
  }
  /** 地板留下一團燒 PATCH_LIFE 秒的火 */
  function patch(x, z) {
    if (patches.length >= MAX_PATCHES) patches.shift();
    patches.push({ x, z, life: PATCH_LIFE, acc: 0 });
  }
  /** 某圓是否碰到還在燒的火堆 */
  function touching(x, z, r) {
    return patches.some((p) => p.life > 0.08 && Math.hypot(p.x - x, p.z - z) < PATCH_R + r);
  }
  function update(dt, camera) {
    for (let i = patches.length - 1; i >= 0; i--) {
      const p = patches[i];
      p.life -= dt;
      if (p.life <= 0) { patches.splice(i, 1); continue; }
      p.acc += dt * 26;
      for (; p.acc >= 1; p.acc--) emit(p.x, 0.02, p.z, PATCH_R * 1.6, 0.55 * Math.min(1, p.life / 0.3 + 0.3));
    }
    _q.copy(camera.quaternion);
    let n = 0;
    for (let i = parts.length - 1; i >= 0; i--) {
      const f = parts[i];
      f.life += dt;
      if (f.life >= f.max) { parts[i] = parts[parts.length - 1]; parts.pop(); continue; }
      f.y += f.vy * dt;
      const k = 1 - f.life / f.max, grow = Math.min(1, f.life / 0.06);
      const flick = 0.85 + Math.random() * 0.3;
      _p.set(f.x, f.y, f.z);
      _s.set(f.size * (0.6 + 0.4 * k) * grow * flick, f.size * (0.7 + 0.6 * k) * grow, 1);
      flames.setMatrixAt(n, _m.compose(_p, _q, _s));
      // 由黃白漸漸轉紅
      flames.setColorAt(n, _c.setRGB(0.95 * k, (0.2 + 0.42 * k) * k, 0.05 * k * k));
      n++;
    }
    flames.count = n;
    flames.instanceMatrix.needsUpdate = true;
    if (flames.instanceColor) flames.instanceColor.needsUpdate = true;
    patches.forEach((p, i) => {
      const k = Math.min(1, p.life / 0.35);
      _p.set(p.x, 0.07, p.z);
      _s.setScalar(PATCH_R * 2.6 * (0.9 + Math.random() * 0.1));
      glows.setMatrixAt(i, _m.compose(_p, _q.identity(), _s));
      glows.setColorAt(i, _c.setRGB(0.75 * k, 0.18 * k, 0.03 * k));
    });
    glows.count = patches.length;
    glows.instanceMatrix.needsUpdate = true;
    if (glows.instanceColor) glows.instanceColor.needsUpdate = true;
  }
  function reset() { parts.length = 0; patches.length = 0; flames.count = glows.count = 0; }
  return { emit, patch, touching, update, reset };
}
