import * as THREE from 'three';

// 魔王的鈔票：一疊鈔票（丟出去、拿在手上共用）與散落的單張鈔票。

function canvasMap(w, h, paint) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  paint(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

/** 畫一張橫式鈔票（遊戲用假鈔） */
function paintBill(g, w, h) {
  g.fillStyle = '#e4f6d4'; g.fillRect(0, 0, w, h);
  g.strokeStyle = '#2f9a5c'; g.lineWidth = h * 0.07; g.strokeRect(h * 0.07, h * 0.07, w - h * 0.14, h - h * 0.14);
  g.fillStyle = '#8fd79b'; g.fillRect(h * 0.16, h * 0.16, w - h * 0.32, h * 0.68);
  g.fillStyle = '#e4f6d4'; g.beginPath(); g.ellipse(w / 2, h / 2, h * 0.36, h * 0.3, 0, 0, 7); g.fill();
  g.fillStyle = '#1f7a47'; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.font = `900 ${h * 0.5}px sans-serif`; g.fillText('$', w / 2, h * 0.53);
  g.font = `900 ${h * 0.2}px sans-serif`;
  for (const x of [0.14, 0.86]) for (const y of [0.3, 0.74]) g.fillText('1000', w * x, h * y);
}

let shared;
function assets() {
  if (shared) return shared;
  const bill = canvasMap(256, 128, paintBill);
  // 整疊的正面：鈔票加紅色封條
  const face = canvasMap(512, 256, (g, w, h) => {
    paintBill(g, w, h);
    g.fillStyle = '#ffd25e'; g.fillRect(w * 0.34, 0, w * 0.32, h);
    g.fillStyle = '#d02a30'; g.fillRect(w * 0.36, 0, w * 0.28, h);
    g.fillStyle = '#fff3c4'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.font = `900 ${h * 0.42}px "PingFang TC", "Noto Sans TC", "Microsoft JhengHei", sans-serif`;
    g.fillText('年', w / 2, h * 0.28); g.fillText('終', w / 2, h * 0.75);
  });
  // 側面：一張張疊起來的紙邊
  const edge = canvasMap(128, 64, (g, w, h) => {
    g.fillStyle = '#eaf7dc'; g.fillRect(0, 0, w, h);
    g.fillStyle = '#6fb37f'; for (let y = 3; y < h; y += 8) g.fillRect(0, y, w, 3);
    g.fillStyle = '#d02a30'; g.fillRect(w * 0.36, 0, w * 0.28, h);
  });
  const mat = (map) => new THREE.MeshStandardMaterial({ map, emissive: 0xffffff, emissiveMap: map, emissiveIntensity: 0.32, roughness: 0.8 });
  const f = mat(face), e = mat(edge);
  shared = { stack: [e, e, f, f, e, e], note: new THREE.MeshBasicMaterial({ map: bill, color: 0xd8d8d8, side: THREE.DoubleSide }) };
  return shared;
}

/** 平放的一疊鈔票，長邊沿 X */
export function createStack(geo) { return new THREE.Mesh(geo, assets().stack); }
export const stackGeo = new THREE.BoxGeometry(1.05, 0.24, 0.54);

/** 單張鈔票 */
export const noteGeo = new THREE.PlaneGeometry(0.6, 0.3);
export function noteMaterial() { return assets().note; }
