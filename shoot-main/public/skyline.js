import * as THREE from 'three';

// 窗外夜景：信義區高樓視角的城市全景。
// 方位（正北 0、順時針）、距離與高度（公尺）取自 OpenStreetMap（© OpenStreetMap contributors, ODbL）。

const EYE = 45;              // 視點高度（公尺）
const FRONT_AZ = 45;         // 遊戲開場正前方（-Z）對應的真實方位
const RADIUS = 35;           // 全景圓柱半徑
const BOTTOM = -5, TOP = 23; // 全景圓柱的上下緣

// 獨立繪製的地標：[名稱, 方位, 距離, 高度, 寬度, 樣式]
const LANDMARKS = [
  ['台北101', 82, 522, 508, 62, 'taipei101'],
  ['南山廣場', 77, 822, 273, 70, 'nanshan'],
  ['國貿大樓', 54, 222, 142, 40, 'grid'],
  ['遠雄金融中心', 34, 854, 208, 55, 'round'],
  ['富邦信義A25', 60, 1328, 266, 60, 'diamond'],
  ['國泰置地廣場', 45, 1096, 212, 52, 'crown'],
  ['統一國際大樓', 39, 934, 153, 60, 'crown'],
  ['華銀總行大樓', 89, 984, 154, 60, 'void'],
  ['世紀金融大廈', 242, 131, 107, 30, 'grid'],
  ['信基大樓', 224, 88, 100, 22, 'grid'],
  ['敦南摩天大廈', 245, 1107, 144, 60, 'crown'],
  ['國泰人壽大樓', 308, 729, 111, 60, 'round']
];
// 畫進全景貼圖的其他高樓：[方位, 距離, 高度]
const TOWERS = [
  [274, 590, 131], [56, 395, 85], [49, 902, 134], [30, 989, 145], [94, 1001, 127], [303, 914, 113], [26, 877, 105],
  [295, 1068, 124], [100, 859, 97], [14, 995, 105], [64, 1052, 99], [9, 1068, 100], [68, 1125, 105], [22, 833, 77],
  [97, 1178, 107], [119, 1270, 109], [92, 1270, 109], [116, 1298, 109], [72, 1120, 93], [238, 1153, 93], [18, 995, 72],
  [250, 1821, 128], [290, 1912, 134], [112, 1302, 90], [299, 1174, 79], [220, 1684, 111], [284, 1981, 130], [256, 1162, 72],
  [232, 1841, 109], [214, 1605, 92], [133, 1445, 82], [278, 1560, 82], [262, 1450, 80], [350, 1300, 75], [338, 1500, 80], [324, 1250, 78]
];
// 四獸山與南側丘陵：[方位, 距離, 高度]
const PEAKS = [
  [84, 4200, 150], [90, 2700, 160], [95, 2449, 142], [101, 2383, 150], [106, 2835, 371], [110, 2267, 210], [115, 1788, 200],
  [119, 2883, 320], [126, 3200, 250], [131, 2759, 277], [139, 2850, 252], [149, 2538, 186], [159, 1675, 159], [172, 2840, 110],
  [188, 2400, 139], [195, 1851, 105], [204, 3500, 80]
];

/** 仰角換成畫面高度：壓縮比例，讓 101 尖塔仍在窗框內 */
function topY(height, dist) {
  const slope = Math.max(0.015, (height - EYE) / Math.max(dist, 75));
  return 3 + 8 * Math.pow(slope / 0.887, 0.72);
}
const angleOf = az => THREE.MathUtils.degToRad(az - FRONT_AZ);

function canvasTexture(w, h, paint) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  paint(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}
const WARM = ['#ffdf9e', '#f6c877', '#fff0cc'], COOL = ['#a8dcef', '#cfeaf2'];
const pick = list => list[Math.floor(Math.random() * list.length)];

/** 在矩形範圍內隨機點亮窗戶 */
function lights(g, x, y, w, h, dx, dy, ratio, cool = 0.25) {
  for (let cy = y + dy * 0.4; cy < y + h - dy * 0.5; cy += dy) {
    const rowLit = Math.random() < 0.12 ? 0.95 : ratio;
    for (let cx = x + dx * 0.3; cx < x + w - dx * 0.5; cx += dx) {
      if (Math.random() > rowLit) continue;
      g.globalAlpha = 0.5 + Math.random() * 0.5;
      g.fillStyle = pick(Math.random() < cool ? COOL : WARM);
      g.fillRect(cx, cy, dx * 0.58, dy * 0.48);
    }
  }
  g.globalAlpha = 1;
}

/** 全景底圖：天空、丘陵、低矮街廓與一般高樓 */
function paintPanorama(g, W, H) {
  const px = az => ((angleOf(az) / (Math.PI * 2)) % 1 + 1) % 1 * W;
  const py = y => (TOP - y) / (TOP - BOTTOM) * H;
  const unit = W / (Math.PI * 2 * RADIUS);       // 每單位寬度的像素
  const sky = g.createLinearGradient(0, 0, 0, py(3));
  sky.addColorStop(0, '#0d1633'); sky.addColorStop(0.55, '#24386a'); sky.addColorStop(0.85, '#56598c'); sky.addColorStop(1, '#a37a86');
  g.fillStyle = sky; g.fillRect(0, 0, W, H);
  g.fillStyle = 'rgba(255,255,255,.75)';
  for (let i = 0; i < 260; i++) g.fillRect(Math.random() * W, Math.random() * py(9), 2, 2);
  // 月亮掛在象山上方
  const mx = px(112), my = py(9.6), halo = g.createRadialGradient(mx, my, 8, mx, my, 90);
  halo.addColorStop(0, 'rgba(255,243,207,.5)'); halo.addColorStop(1, 'rgba(255,243,207,0)');
  g.fillStyle = halo; g.fillRect(mx - 90, my - 90, 180, 180);
  g.fillStyle = '#fff3cf'; g.beginPath(); g.arc(mx, my, 19, 0, 7); g.fill();

  // 丘陵：後排淡、前排深
  for (const [near, color] of [[false, '#33416a'], [true, '#1d2b45']]) {
    g.fillStyle = color;
    for (const [az, d, h] of PEAKS) {
      if ((d < 2600) !== near) continue;
      const x = px(az), y = py(topY(h, d) + 0.35), w = (near ? 7.5 : 10) * unit;
      g.beginPath(); g.moveTo(x - w, H);
      g.lineTo(x - w, py(2.6));
      g.bezierCurveTo(x - w * 0.5, py(2.9), x - w * 0.3, y, x, y);
      g.bezierCurveTo(x + w * 0.35, y, x + w * 0.5, py(2.9), x + w, py(2.6));
      g.lineTo(x + w, H); g.fill();
    }
  }
  // 一般高樓，由遠到近
  for (const [az, d, h] of [...TOWERS].sort((a, b) => b[1] - a[1])) {
    const w = Math.min(3.4, Math.max(1, 48 / d * RADIUS * 1.25)) * unit, x = px(az) - w / 2, y = py(topY(h, d));
    const shade = g.createLinearGradient(x, 0, x + w, 0);
    const base = d > 1100 ? ['#33466c', '#26365a'] : ['#2c4162', '#1a2843'];
    shade.addColorStop(0, base[0]); shade.addColorStop(1, base[1]);
    g.fillStyle = shade; g.fillRect(x, y, w, H);
    g.fillStyle = base[1]; g.fillRect(x + w * 0.25, y - 7, w * 0.4, 8);
    lights(g, x, y + 5, w, py(1) - y, 7, 9, 0.42);
    g.fillStyle = '#ff5a50'; g.fillRect(x + w / 2 - 2, y - 11, 4, 4);
  }
  // 近處四、五樓老公寓與頂樓加蓋
  for (let layer = 0; layer < 3; layer++) {
    for (let x = -20; x < W;) {
      const w = 30 + Math.random() * 60, y = py(3.1 - layer * 1.1 + Math.random() * 0.7);
      g.fillStyle = [['#33405c', '#2b3853'], ['#263148', '#2e3a52'], ['#1a2335', '#212b40']][layer][Math.random() < 0.5 ? 0 : 1];
      g.fillRect(x, y, w, H - y);
      g.fillStyle = Math.random() < 0.3 ? '#5c4148' : '#3c4a64';
      g.fillRect(x + w * 0.15, y - 6, w * 0.45, 7);
      lights(g, x, y + 4, w, 60, 11, 14, 0.3, 0.15);
      x += w;
    }
  }
  // 街道車流與街燈
  for (const az of [91, 271]) {
    const x = px(az), glow = g.createLinearGradient(0, py(3), 0, H);
    glow.addColorStop(0, 'rgba(255,190,110,.9)'); glow.addColorStop(1, 'rgba(255,140,60,.75)');
    g.fillStyle = glow;
    g.beginPath(); g.moveTo(x - 3, py(2.9)); g.lineTo(x + 3, py(2.9)); g.lineTo(x + 46, H); g.lineTo(x - 46, H); g.fill();
    for (let i = 0; i < 70; i++) {
      const t = Math.random(), side = Math.random() < 0.5 ? -1 : 1;
      g.fillStyle = side < 0 ? '#fff6dc' : '#ff4a3d';
      g.fillRect(x + side * (2 + t * 34 * Math.random()), py(2.8) + t * (H - py(2.8)), 2 + t * 3, 2 + t * 3);
    }
  }
}

/** 台北 101 */
function paint101(g, W, H) {
  const mid = W / 2, body = g.createLinearGradient(90, 0, 420, 0);
  body.addColorStop(0, '#2f6f78'); body.addColorStop(0.45, '#4fa3a4'); body.addColorStop(1, '#1d4a5a');
  function section(top, bottom, wTop, wBottom, rows) {
    g.fillStyle = body;
    g.beginPath();
    g.moveTo(mid - wTop, top); g.lineTo(mid + wTop, top); g.lineTo(mid + wBottom, bottom); g.lineTo(mid - wBottom, bottom);
    g.fill();
    const step = (bottom - top) / rows;
    for (let r = 0; r < rows; r++) {
      const hw = wTop + (wBottom - wTop) * ((r + 0.5) / rows) - 9, n = Math.floor(hw * 2 / 13);
      for (let i = 0; i < n; i++) {
        g.fillStyle = Math.random() < 0.6 ? '#ffe2a0' : '#2a6670';
        g.fillRect(mid - hw + (i + 0.2) * (hw * 2 / n), top + step * (r + 0.3), 7, step * 0.46);
      }
    }
  }
  const ledge = (y, hw, h = 9) => { g.fillStyle = '#d8fff0'; g.fillRect(mid - hw, y, hw * 2, h); };
  // 裙樓與向上收窄的下段塔身
  section(1380, H, 225, 225, 8); ledge(1374, 230);
  section(1010, 1380, 112, 158, 22); ledge(1004, 120, 11);
  // 八節外傾的斗狀塔身與正面如意
  for (let i = 0; i < 8; i++) {
    const bottom = 1004 - i * 78, top = bottom - 78;
    section(top + 8, bottom, 136, 102, 5);
    ledge(top + 2, 143);
    g.fillStyle = '#ffd97a';
    g.beginPath(); g.arc(mid, bottom - 10, 10, 0, 7); g.fill();
  }
  // 塔冠與尖塔
  section(318, 382, 70, 88, 4); ledge(312, 78);
  section(262, 312, 46, 56, 3); ledge(256, 54);
  section(214, 256, 26, 34, 2); ledge(209, 32, 7);
  g.fillStyle = '#9fe8d8';
  g.beginPath(); g.moveTo(mid - 11, 210); g.lineTo(mid - 4, 14); g.lineTo(mid + 4, 14); g.lineTo(mid + 11, 210); g.fill();
  g.fillStyle = '#ff6b5e'; g.beginPath(); g.arc(mid, 14, 9, 0, 7); g.fill();
}

/** 其他地標，依樣式畫出可辨識的輪廓 */
function paintTower(style) {
  return (g, W, H) => {
    const body = g.createLinearGradient(0, 0, W, 0);
    const tone = { grid: ['#6d6470', '#4a4658'], nanshan: ['#4b7d9c', '#22415f'], round: ['#3d6a94', '#1f3a5c'], diamond: ['#58718f', '#2c405f'], crown: ['#44597c', '#26365a'], void: ['#4f6a86', '#283d5c'] }[style];
    body.addColorStop(0, tone[0]); body.addColorStop(1, tone[1]);
    const m = 12, top = 26;
    g.save();
    g.beginPath();
    if (style === 'nanshan') {
      // 雙手合十：兩片斜切玻璃在頂端交錯
      g.moveTo(m, H); g.lineTo(W * 0.2, top + 60); g.lineTo(W * 0.5, top); g.lineTo(W * 0.53, top + 34); g.lineTo(W * 0.8, top + 16); g.lineTo(W - m, H);
    } else if (style === 'round') g.roundRect(m, top, W - m * 2, H + 60, 54);
    else if (style === 'diamond') g.roundRect(m, top, W - m * 2, H + 60, [70, 30, 0, 0]);
    else g.rect(m, top, W - m * 2, H);
    g.closePath(); g.fillStyle = body; g.fill(); g.clip();
    const [dx, dy] = style === 'grid' ? [19, 23] : [14, 16];
    lights(g, m, top + 12, W - m * 2, H, dx, dy, style === 'grid' ? 0.5 : 0.46, style === 'grid' ? 0.1 : 0.4);
    g.lineWidth = 3;
    if (style === 'nanshan') {
      g.strokeStyle = '#d5f2ff'; g.lineWidth = 5;
      g.beginPath(); g.moveTo(W * 0.5, top); g.lineTo(W * 0.56, H); g.stroke();
    } else if (style === 'diamond') {
      g.strokeStyle = 'rgba(190,235,255,.75)';
      for (let y = -W; y < H + W; y += 92) {
        g.beginPath(); g.moveTo(0, y); g.lineTo(W, y + W * 0.8); g.moveTo(W, y); g.lineTo(0, y + W * 0.8); g.stroke();
      }
    } else if (style === 'round') {
      g.strokeStyle = 'rgba(160,215,245,.55)';
      for (let x = m; x < W; x += 34) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x, H); g.stroke(); }
    } else if (style === 'grid') {
      g.strokeStyle = 'rgba(214,196,190,.35)';
      for (let x = m; x < W; x += 38) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x, H); g.stroke(); }
    } else if (style === 'void') {
      g.fillStyle = '#17233c'; g.fillRect(W * 0.28, top + 70, W * 0.44, 190);
      g.strokeStyle = '#bfe6f2'; g.strokeRect(W * 0.28, top + 70, W * 0.44, 190);
    }
    if (style === 'crown') { g.fillStyle = '#ffe9b8'; g.fillRect(m, top, W - m * 2, 16); g.fillStyle = '#9fd8ea'; g.fillRect(m, top + 26, W - m * 2, 7); }
    g.restore();
    g.fillStyle = '#ff5a50'; g.beginPath(); g.arc(W / 2, 16, 6, 0, 7); g.fill();
  };
}

export function buildSkyline(scene) {
  const pano = new THREE.Mesh(
    new THREE.CylinderGeometry(RADIUS, RADIUS, TOP - BOTTOM, 96, 1, true),
    new THREE.MeshBasicMaterial({ map: canvasTexture(4096, 1024, paintPanorama), side: THREE.BackSide, fog: false })
  );
  // 圓柱內側看到的貼圖是左右相反的，翻面後 u=0 對準 -Z
  pano.scale.x = -1;
  pano.rotation.y = Math.PI;
  pano.position.y = (TOP + BOTTOM) / 2;
  scene.add(pano);

  for (const [, az, dist, height, width, style] of LANDMARKS) {
    const top = topY(height, dist), is101 = style === 'taipei101';
    const r = RADIUS - 3 + Math.min(2.4, dist / 600), a = angleOf(az);
    const h = top - BOTTOM, w = is101 ? h / 3 * 1.12 : Math.min(6, Math.max(1.9, width / dist * RADIUS * 1.35));
    const map = is101 ? canvasTexture(512, 1536, paint101) : canvasTexture(256, Math.min(1024, Math.round(256 * h / w)), paintTower(style));
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map, transparent: true, fog: false }));
    mesh.position.set(Math.sin(a) * r, BOTTOM + h / 2, -Math.cos(a) * r);
    mesh.lookAt(0, mesh.position.y, 0);
    scene.add(mesh);
  }
}
