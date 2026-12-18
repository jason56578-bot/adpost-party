import * as THREE from 'three';

// 3D 角色共用工具：網格還原、卡通材質、描邊、手臂 IK。

export const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
export const DOWN = V(0, -1, 0);
export const { lerp, clamp, smoothstep } = THREE.MathUtils;
/** 與更新頻率無關的平滑趨近 */
export const damp = (a, b, k, dt) => a + (b - a) * (1 - Math.exp(-k * dt));

function decode(b64, Type) {
  const bin = atob(b64), bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new Type(bytes.buffer);
}

/** 還原壓縮過的網格，pivot 為關節樞紐 */
export function makeGeometry(d, scale, pivot) {
  const raw = decode(d.p, Int16Array), pos = new Float32Array(raw.length);
  for (let i = 0; i < raw.length; i += 3) {
    pos[i] = raw[i] / scale - pivot.x;
    pos[i + 1] = raw[i + 1] / scale - pivot.y;
    pos[i + 2] = raw[i + 2] / scale - pivot.z;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(decode(d.n, Int8Array), 3, true));
  // 頂點色以 sRGB 儲存，轉成線性色給渲染器
  const c8 = decode(d.c, Uint8Array), col = new Float32Array(c8.length), tmp = new THREE.Color();
  for (let i = 0; i < c8.length; i += 3) {
    tmp.setRGB(c8[i] / 255, c8[i + 1] / 255, c8[i + 2] / 255, THREE.SRGBColorSpace);
    col[i] = tmp.r; col[i + 1] = tmp.g; col[i + 2] = tmp.b;
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.setIndex(new THREE.BufferAttribute(decode(d.i, Uint16Array), 1));
  return g;
}

/** 臉部正面投影 UV：x ±half、y 從 bottom 起算同寬的正方形範圍 */
export function addFaceUV(geo, pivot, half, bottom, minZ) {
  const p = geo.attributes.position, n = geo.attributes.normal, uv = new Float32Array(p.count * 2);
  for (let i = 0; i < p.count; i++) {
    const front = n.getZ(i) > 0.02 && p.getZ(i) > minZ;
    uv[i * 2] = front ? (p.getX(i) + pivot.x + half) / (half * 2) : 0.5;
    uv[i * 2 + 1] = front ? (p.getY(i) + pivot.y - bottom) / (half * 2) : 0.95;
  }
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
}

/** 膚色改由貼圖提供、頂點色只留明暗，讓眼白與牙齒不被膚色染黃 */
export function removeSkinTint(geo, hex) {
  const skin = new THREE.Color(hex), c = geo.attributes.color.array;
  for (let i = 0; i < c.length; i += 3) { c[i] /= skin.r; c[i + 1] /= skin.g; c[i + 2] /= skin.b; }
}

/** 多段式明暗，接近原圖的手繪上色 */
export function makeRamp() {
  const ramp = new THREE.DataTexture(new Uint8Array([165, 212, 242, 255]), 4, 1, THREE.RedFormat);
  ramp.minFilter = ramp.magFilter = THREE.LinearFilter;
  ramp.needsUpdate = true;
  return ramp;
}

/** 描邊材質：把背面沿法線外推 width */
export function makeInk(width) {
  const ink = new THREE.MeshBasicMaterial({ color: 0x1a1211, side: THREE.BackSide });
  ink.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader.replace('#include <begin_vertex>',
      `vec3 transformed = position + normal * ${width.toFixed(4)};`);
  };
  ink.customProgramCacheKey = () => 'ink' + width;
  return ink;
}

/** 讓 -Y 朝向 dir 的旋轉，front 決定肢體正面（+Z）大致朝哪 */
const _x = V(), _y = V(), _z = V(), _m = new THREE.Matrix4();
function limbQuat(q, dir, front) {
  _y.copy(dir).normalize().negate();
  _x.crossVectors(_y, front);
  if (_x.lengthSq() < 1e-4) _x.set(1, 0, 0);
  _x.normalize();
  _z.crossVectors(_x, _y);
  return q.setFromRotationMatrix(_m.makeBasis(_x, _y, _z));
}

const D = V(), P = V(), E = V(), T = V(), L = V();
/** 兩段手臂 IK：shoulder 與 hand 為同一座標系，pole 為手肘朝向；回傳實際手的位置 */
export function solveArm(arm, shoulder, hand, pole, front, upper, fore) {
  D.subVectors(hand, shoulder);
  const d = clamp(D.length(), 0.3, upper + fore - 0.01);
  D.normalize();
  const a = (upper * upper - fore * fore + d * d) / (2 * d);
  const h = Math.sqrt(Math.max(0, upper * upper - a * a));
  P.copy(pole).addScaledVector(D, -pole.dot(D)).normalize();
  E.copy(shoulder).addScaledVector(D, a).addScaledVector(P, h);
  T.copy(shoulder).addScaledVector(D, d);
  arm.upper.position.copy(shoulder);
  limbQuat(arm.upper.quaternion, L.subVectors(E, shoulder), front);
  arm.fore.position.copy(E);
  limbQuat(arm.fore.quaternion, L.subVectors(T, E), front);
  return T;
}
