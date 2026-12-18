import * as THREE from 'three';
import { makeInk, makeRamp } from './model-kit.js';

// 聖誕佈置：四個角落的聖誕樹與禮物、落地窗上方的燈串、窗外飄雪。

const BULB_COLORS = [[1.6, 0.25, 0.2], [0.3, 1.5, 0.45], [1.7, 1.25, 0.35], [0.4, 0.7, 1.8]];

export function buildChristmas(scene, radius) {
  const half = radius * 1.47, width = half * 2;
  const ramp = makeRamp(), ink = makeInk(0.04);
  const toon = (color) => new THREE.MeshToonMaterial({ color, gradientMap: ramp });
  // 四色燈泡共用材質，每幀改亮度做閃爍
  const bulbMats = BULB_COLORS.map(() => new THREE.MeshBasicMaterial());
  const bulbGeo = new THREE.SphereGeometry(1, 8, 6);
  const _o = new THREE.Object3D();

  /** 把一組座標做成四色燈泡 */
  function bulbs(parent, points, size) {
    BULB_COLORS.forEach((_, c) => {
      const own = points.filter((_, i) => i % 4 === c);
      const mesh = new THREE.InstancedMesh(bulbGeo, bulbMats[c], own.length);
      own.forEach((p, i) => { _o.position.copy(p); _o.scale.setScalar(size); _o.updateMatrix(); mesh.setMatrixAt(i, _o.matrix); });
      parent.add(mesh);
    });
  }
  function outlined(geo, mat) {
    const g = new THREE.Group(), m = new THREE.Mesh(geo, mat);
    m.castShadow = true;
    g.add(m, new THREE.Mesh(geo, ink));
    return g;
  }

  // ---- 聖誕樹 ----
  const green = toon(0x1f8a4c), trunkMat = toon(0x6b4128), skirt = toon(0xc8283a);
  const tiers = [[1.55, 2.0, 0.55], [1.25, 1.75, 1.6], [0.95, 1.45, 2.55], [0.62, 1.15, 3.4]];
  const tierGeos = tiers.map(([r, h, y]) => new THREE.ConeGeometry(r, h, 16).translate(0, y + h / 2, 0));
  const starShape = new THREE.Shape();
  for (let i = 0; i < 10; i++) {
    const a = i / 10 * Math.PI * 2, r = i % 2 ? 0.17 : 0.42;
    starShape[i ? 'lineTo' : 'moveTo'](Math.sin(a) * r, Math.cos(a) * r);
  }
  const starGeo = new THREE.ExtrudeGeometry(starShape, { depth: 0.12, bevelEnabled: false }).translate(0, 0, -0.06);
  const starMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(2.2, 1.7, 0.5) });
  const ballGeo = new THREE.SphereGeometry(0.15, 12, 8);
  const ballMats = [toon(0xe23a3a), toon(0xf2c14e), toon(0x3a7bd5), toon(0xf4f4f4)];
  const giftMats = [toon(0xd93848), toon(0x2f9a5c), toon(0x3d6fc4), toon(0xf0c04a)];
  const ribbonMats = [toon(0xffe08a), toon(0xf6f1e4)];
  const boxGeo = new THREE.BoxGeometry(1, 1, 1);

  function tree() {
    const g = new THREE.Group();
    g.add(outlined(new THREE.CylinderGeometry(0.24, 0.3, 0.7, 10).translate(0, 0.35, 0), trunkMat));
    const s = new THREE.Mesh(new THREE.CylinderGeometry(1.25, 1.35, 0.1, 20).translate(0, 0.05, 0), skirt);
    g.add(s);
    for (const geo of tierGeos) g.add(outlined(geo, green));
    const star = new THREE.Mesh(starGeo, starMat);
    star.position.y = 4.85;
    g.add(star);
    // 沿樹身盤旋的燈泡與吊飾
    const lights = [];
    for (let i = 0; i < 46; i++) {
      const t = i / 46, y = 0.75 + t * 3.75, a = t * Math.PI * 9;
      const r = 1.5 * (1 - (y - 0.55) / 4.2) + 0.06;
      lights.push(new THREE.Vector3(Math.sin(a) * r, y, Math.cos(a) * r));
    }
    bulbs(g, lights, 0.075);
    for (let i = 0; i < 16; i++) {
      const y = 0.9 + (i * 0.618 % 1) * 3.2, a = i * 2.4, r = 1.45 * (1 - (y - 0.55) / 4.2);
      const b = new THREE.Mesh(ballGeo, ballMats[i % 4]);
      b.position.set(Math.sin(a) * r, y - 0.15, Math.cos(a) * r);
      g.add(b);
    }
    // 樹下的禮物
    [[0.95, 0.85, 0.55, 0.5], [-0.9, 0.95, 0.7, 0.45], [0.25, 1.35, 0.45, 0.6], [-0.4, -1.2, 0.6, 0.4], [1.15, -0.6, 0.5, 0.55]].forEach(([x, z, s, h], i) => {
      const gift = new THREE.Group();
      gift.add(outlined(boxGeo, giftMats[i % 4]));
      const rib = ribbonMats[i % 2];
      for (const [w, d] of [[1.02, 0.2], [0.2, 1.02]]) {
        const r = new THREE.Mesh(boxGeo, rib);
        r.scale.set(w, 1.02, d);
        gift.add(r);
      }
      gift.scale.set(s, h, s);
      gift.position.set(x, h / 2, z);
      gift.rotation.y = i * 0.7;
      g.add(gift);
    });
    return { g, star };
  }
  const trees = [];
  for (let k = 0; k < 4; k++) {
    const a = Math.PI / 4 + k * Math.PI / 2, d = half * 1.25;
    const { g, star } = tree();
    g.position.set(Math.sin(a) * d, 0, Math.cos(a) * d);
    g.scale.setScalar(1.15);
    scene.add(g);
    trees.push({ g, star, dir: new THREE.Vector3(Math.sin(a), 0, Math.cos(a)), d });
  }

  // ---- 落地窗上方的燈串（每面牆一組，跟著牆面一起隱藏）----
  const wireMat = new THREE.LineBasicMaterial({ color: 0x1d4a2c });
  const walls = [];
  for (let side = 0; side < 4; side++) {
    const angle = side * Math.PI / 2, group = new THREE.Group();
    group.rotation.y = angle;
    group.position.set(-Math.sin(angle) * half, 0, -Math.cos(angle) * half);
    const pts = [], wire = [];
    const span = width / 10;
    for (let s = 0; s < 10; s++) {
      const x0 = -width / 2 + s * span;
      if (side === 0 && x0 + span > -5 && x0 < 5) continue;   // 接待區木牆前不掛
      for (let j = 0; j <= 16; j++) {
        const t = j / 16, p = new THREE.Vector3(x0 + t * span, 5.12 - Math.sin(Math.PI * t) * 0.42, 0.42);
        wire.push(p);
        if (j % 2 && j < 16) pts.push(p.clone().add(new THREE.Vector3(0, -0.1, 0)));
      }
      wire.push(null);
    }
    // 分段畫電線
    let seg = [];
    for (const p of wire) {
      if (p) { seg.push(p); continue; }
      group.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(seg), wireMat));
      seg = [];
    }
    bulbs(group, pts, 0.09);
    scene.add(group);
    walls.push({ group, normal: new THREE.Vector3(Math.sin(angle), 0, Math.cos(angle)) });
  }

  // ---- 窗外飄雪 ----
  const FLAKES = 900, flakes = new Float32Array(FLAKES * 3), seeds = new Float32Array(FLAKES);
  for (let i = 0; i < FLAKES; i++) {
    const a = Math.random() * Math.PI * 2, r = 27.5 + Math.random() * 6;
    flakes.set([Math.sin(a) * r, -6 + Math.random() * 20, Math.cos(a) * r], i * 3);
    seeds[i] = Math.random() * 10;
  }
  const snowGeo = new THREE.BufferGeometry();
  snowGeo.setAttribute('position', new THREE.BufferAttribute(flakes, 3));
  const dot = document.createElement('canvas');
  dot.width = dot.height = 32;
  const dg = dot.getContext('2d'), grad = dg.createRadialGradient(16, 16, 0, 16, 16, 16);
  grad.addColorStop(0, 'rgba(255,255,255,1)'); grad.addColorStop(0.5, 'rgba(255,255,255,0.6)'); grad.addColorStop(1, 'rgba(255,255,255,0)');
  dg.fillStyle = grad; dg.fillRect(0, 0, 32, 32);
  const snow = new THREE.Points(snowGeo, new THREE.PointsMaterial({
    size: 0.32, map: new THREE.CanvasTexture(dot), transparent: true, depthWrite: false, color: 0xe8f0ff,
  }));
  snow.frustumCulled = false;
  scene.add(snow);

  const flat = new THREE.Vector3();
  return function update(time, dt, camera) {
    // 燈泡輪流明暗
    bulbMats.forEach((m, c) => {
      const k = 0.45 + 0.55 * Math.max(0, Math.sin(time * 2.2 + c * 1.6));
      const [r, g, b] = BULB_COLORS[c];
      m.color.setRGB(r * k, g * k, b * k);
    });
    starMat.color.setRGB(2 + Math.sin(time * 3) * 0.4, 1.55 + Math.sin(time * 3) * 0.3, 0.45);
    // 擋到鏡頭的樹與鏡頭外側的燈串隱藏
    flat.set(camera.position.x, 0, camera.position.z);
    for (const t of trees) {
      t.g.visible = flat.dot(t.dir) < t.d * 0.72;
      t.star.rotation.y = time * 0.8;
    }
    for (const w of walls) w.group.visible = camera.position.dot(w.normal) > -radius;
    // 雪花緩緩飄落並左右搖擺
    for (let i = 0; i < FLAKES; i++) {
      const s = seeds[i];
      flakes[i * 3 + 1] -= dt * (0.9 + (s % 1) * 0.8);
      if (flakes[i * 3 + 1] < -6) flakes[i * 3 + 1] += 20;
      flakes[i * 3] += Math.sin(time * 0.8 + s) * dt * 0.3;
      flakes[i * 3 + 2] += Math.cos(time * 0.7 + s * 1.3) * dt * 0.3;
    }
    snowGeo.attributes.position.needsUpdate = true;
  };
}
