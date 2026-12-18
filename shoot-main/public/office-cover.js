import * as THREE from 'three';
import { noteGeo, noteMaterial } from './money.js';

// 桌面與碰撞共用半寬、半深。中間留一條直通魔王的走道。
const desks = [-1, 1].flatMap(side => [
  { x: side * 5.7, z: side * 2, hx: 1.2, hz: 0.65 },
  { x: side * -4.6, z: side * 6.6, hx: 1.2, hz: 0.65 }
]);

function offset(v, half) {
  return v - Math.max(-half, Math.min(half, v));
}

export function deskAt(x, z, radius) {
  return desks.find(d => {
    const dx = offset(x - d.x, d.hx), dz = offset(z - d.z, d.hz);
    return dx * dx + dz * dz < radius * radius;
  });
}

// 只消除指向桌內的位移，保留沿桌邊滑動的分量。
export function resolveDesk(p, radius) {
  const d = deskAt(p.x, p.z, radius);
  if (!d) return false;
  const x = p.x - d.x, z = p.z - d.z;
  const dx = offset(x, d.hx), dz = offset(z, d.hz);
  const dist = Math.hypot(dx, dz);
  if (dist > 0) {
    p.x += dx * (radius / dist - 1);
    p.z += dz * (radius / dist - 1);
  } else if (d.hx - Math.abs(x) < d.hz - Math.abs(z)) {
    p.x = d.x + Math.sign(x || 1) * (d.hx + radius);
  } else {
    p.z = d.z + Math.sign(z || 1) * (d.hz + radius);
  }
  return true;
}

// 只在魔王選新目的地時測試路徑，不必每幀搜尋路線。
export function clearPath(from, to, radius) {
  const dx = to.x - from.x, dz = to.z - from.z;
  const steps = Math.ceil(Math.hypot(dx, dz) / 0.25);
  for (let i = 1; i <= steps; i++) {
    if (deskAt(from.x + dx * i / steps, from.z + dz * i / steps, radius)) return false;
  }
  return true;
}

export function buildCover(scene) {
  const cube = new THREE.BoxGeometry();
  const models = desks.map(d => {
    const root = new THREE.Group();
    root.position.set(d.x, 0, d.z);
    scene.add(root);
    const surface = new THREE.MeshStandardMaterial();
    const parts = [];
    function box(x, y, z, w, h, depth, color, angle = 0) {
      const obj = new THREE.Object3D();
      obj.position.set(x, y, z);
      obj.rotation.y = angle;
      obj.scale.set(w, h, depth);
      obj.updateMatrix();
      parts.push({ matrix: obj.matrix, color: new THREE.Color(color) });
    }
    box(0, 1.13, 0, d.hx * 2, 0.16, d.hz * 2, 0xd69a61);
    for (const s of [-1, 1]) {
      box(s * 1.03, 0.53, 0, 0.14, 1.06, 1.1, 0x223647);
      box(0, 0.65, s * 0.48, 2, 0.72, 0.06, 0x12647b);
      box(0, 0.92, s * 0.52, 1.95, 0.045, 0.02, 0x74f4f1);
    }
    for (let i = 0; i < 3; i++) {
      const x = (i - 1) * 0.68;
      box(x, 1.26, 0, 0.55, 0.09, 0.75, [0xe25c43, 0x2699bf, 0xffbc44][i], 0.08);
      box(x, 1.32, 0, 0.49, 0.04, 0.68, 0xfff7df, -0.12);
    }
    const mesh = new THREE.InstancedMesh(cube, surface, parts.length);
    parts.forEach(({ matrix, color }, i) => {
      mesh.setMatrixAt(i, matrix);
      mesh.setColorAt(i, color);
    });
    mesh.castShadow = mesh.receiveShadow = true;
    root.add(mesh);
    return { root, surface, d, wobble: 0 };
  });

  // 固定大小的鈔票池，暴怒連發時也不額外建立材質或幾何。
  const pages = Array.from({ length: 48 }, () => {
    const mesh = new THREE.Mesh(noteGeo, noteMaterial());
    mesh.visible = false;
    scene.add(mesh);
    return { mesh, velocity: new THREE.Vector3(), life: 0 };
  });
  let next = 0;
  function impact(d, vx, vz, notes = 6) {
    const model = models.find(m => m.d === d);
    model.wobble = 0.22;
    scatter(d.x, 1.36, d.z, vx, vz, notes);
  }
  /** 從某點噴出散落的鈔票 */
  function scatter(x, y, z, vx, vz, count) {
    for (let i = 0; i < count; i++) {
      const p = pages[next];
      next = (next + 1) % pages.length;
      p.life = 1 + Math.random() * 0.25;
      p.mesh.visible = true;
      p.mesh.position.set(x + Math.random() - 0.5, y, z);
      p.mesh.rotation.set(-Math.PI / 2, 0, Math.random() * Math.PI);
      p.velocity.set(vx * 0.18 + Math.random() * 4 - 2, 2.2 + Math.random() * 2,
        vz * 0.18 + Math.random() * 4 - 2);
    }
  }
  function update(dt) {
    for (const m of models) {
      if (m.wobble <= 0) continue;
      m.wobble = Math.max(0, m.wobble - dt);
      m.root.rotation.z = 0.17 * m.wobble * Math.sin(m.wobble * 60);
      m.surface.emissive.setRGB(m.wobble * 2, m.wobble, 0);
    }
    for (const p of pages) {
      if (p.life <= 0) continue;
      p.life -= dt;
      const mesh = p.mesh;
      mesh.visible = p.life > 0;
      p.velocity.y -= dt * 9;
      mesh.position.addScaledVector(p.velocity, dt);
      mesh.position.y = Math.max(0.08, mesh.position.y);
      mesh.rotation.x += dt * 5;
      mesh.rotation.z += dt * 3;
      mesh.scale.setScalar(Math.max(0, Math.min(1, p.life * 4)));
    }
  }
  function reset() {
    for (const p of pages) { p.life = 0; p.mesh.visible = false; }
    for (const m of models) {
      m.wobble = m.root.rotation.z = 0;
      m.surface.emissive.setHex(0);
    }
  }
  return { impact, scatter, update, reset };
}
