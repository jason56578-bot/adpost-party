import * as THREE from 'three';

// 四面牆均以當地座標搭建：+Z 朝室內，中央地毯保留給戰鬥。
export function buildOffice(scene, radius) {
  const half = radius * 1.47;
  const width = half * 2;
  const height = 10; // 高於直式手機拉遠後的鏡頭，避免戰鬥中看穿屋頂
  const ink = 0x203043, steel = 0x506479, ivory = 0xe8e4dc;
  const oak = 0xcf9363, teal = 0x16798a, amber = 0xffbb67;
  const sides = [];
  const cube = new THREE.BoxGeometry();
  const cylinder = new THREE.CylinderGeometry(0.5, 0.44, 1, 12);
  const leaf = new THREE.SphereGeometry(0.5, 8, 5);
  const solid = new THREE.MeshStandardMaterial({ roughness: 0.76 });
  const lit = new THREE.MeshBasicMaterial();
  const trim = new THREE.MeshBasicMaterial();
  const glass = new THREE.MeshBasicMaterial({
    color: 0x87d8ff, transparent: true, opacity: 0.13, depthWrite: false
  });

  function texture(w, h, paint) {
    const c = document.createElement('canvas');
    c.width = w; c.height = h;
    paint(c.getContext('2d'), w, h);
    const map = new THREE.CanvasTexture(c);
    map.colorSpace = THREE.SRGBColorSpace;
    map.anisotropy = 4;
    return map;
  }

  // 地板烘入窗光、木紋與周邊暗角，不需要為每一盞燈做動態照明。
  const floorMap = texture(1024, 1024, (g, w, h) => {
    const r = radius * w / width;
    g.fillStyle = '#694333';
    g.fillRect(0, 0, w, h);
    for (let row = 0; row < 64; row++) {
      for (let x = -(row % 3) * 64; x < w; x += 192) {
        g.fillStyle = `hsl(27 40% ${48 + Math.random() * 9}%)`;
        g.fillRect(x, row * 16, 191.5, 15.5);
        for (let i = 0; i < 12; i++) {
          g.fillStyle = 'rgba(84,38,19,.1)';
          g.fillRect(x + Math.random() * 80, row * 16 + Math.random() * 16, 100, 0.8);
        }
      }
    }
    g.translate(w / 2, h / 2);
    g.save();
    g.beginPath(); g.arc(0, 0, r, 0, Math.PI * 2); g.clip();
    for (let x = -384; x < 384; x += 48) {
      for (let y = -384; y < 384; y += 48) {
        g.fillStyle = (x + y) % 96 ? '#354859' : '#394e60';
        g.fillRect(x, y, 48, 48);
        g.fillStyle = '#0a1a301a';
        for (let i = 0; i < 48; i += 3) {
          if ((x + y) % 96) g.fillRect(x + i, y, 1, 48);
          else g.fillRect(x, y + i, 48, 1);
        }
      }
    }
    g.strokeStyle = '#94b8be';
    g.lineWidth = 1.5;
    g.beginPath(); g.arc(0, 0, r - 8, 0, 2 * Math.PI); g.stroke();
    g.restore();
    for (let side = 0; side < 4; side++) {
      const shade = g.createLinearGradient(0, -512, 0, -275);
      shade.addColorStop(0, '#081025cc');
      shade.addColorStop(0.47, '#10132255');
      shade.addColorStop(1, '#10132200');
      g.fillStyle = shade; g.fillRect(-512, -512, 1024, 237);
      g.rotate(Math.PI / 2);
    }
  });
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(width, width),
    new THREE.MeshStandardMaterial({ map: floorMap, roughness: 0.82 }));
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  scene.add(floor);
  const edge = new THREE.Mesh(new THREE.RingGeometry(radius - 0.035, radius, 128), trim);
  edge.rotation.x = -Math.PI / 2;
  edge.position.y = 0.012;
  scene.add(edge);

  // 只從室內看見天花板；高角度鏡頭從背面穿過時不遮住玩家。
  const ceilingMap = texture(512, 512, (g) => {
    g.fillStyle = '#62717c'; g.fillRect(0, 0, 512, 512);
    for (let x = 0; x < 512; x += 128) for (let y = 0; y < 512; y += 128) {
      g.fillStyle = '#aeb9bf'; g.fillRect(x, y, 126, 126);
    }
    g.fillStyle = '#fff6df'; g.fillRect(12, 40, 230, 42);
    g.fillStyle = '#425365';
    for (let i = 0; i < 9; i++) g.fillRect(273, 280 + i * 8, 90, 4);
  });
  ceilingMap.wrapS = ceilingMap.wrapT = THREE.RepeatWrapping;
  ceilingMap.repeat.set(6, 6);
  const ceiling = new THREE.Mesh(new THREE.PlaneGeometry(width, width),
    new THREE.MeshBasicMaterial({ map: ceilingMap }));
  ceiling.rotation.x = Math.PI / 2;
  ceiling.position.y = height;
  scene.add(ceiling);

  const screen = new THREE.MeshBasicMaterial({ map: texture(256, 144, (g) => {
    g.fillStyle = '#122742'; g.fillRect(0, 0, 256, 144);
    g.fillStyle = '#426887'; g.fillRect(0, 0, 256, 12); g.fillRect(9, 22, 35, 112);
    for (let i = 0; i < 10; i++) {
      g.fillStyle = ['#63dcd4', '#ffba70', '#b2cee2'][i % 3];
      g.fillRect(55 + (i % 3) * 10, 24 + i * 11, 30 + i * 37 % 65, 5);
      g.fillRect(172 + i * 8, 128 - i * 8, 5, i * 8);
    }
  }) });

  // 以牆面為單位合併相同幾何與材質，桌椅數量不直接增加 draw calls。
  for (let side = 0; side < 4; side++) {
    const group = new THREE.Group();
    const angle = side * Math.PI / 2;
    const normal = new THREE.Vector3(Math.sin(angle), 0, Math.cos(angle));
    group.rotation.y = angle;
    group.position.copy(normal).multiplyScalar(-half);
    scene.add(group);
    sides.push({ group, normal });
    const batches = new Map();
    function part(x, y, z, w, h, d, color, geo = cube, mat = solid, tilt = 0, yaw = 0) {
      const id = `${geo.id}:${mat.id}`;
      if (!batches.has(id)) batches.set(id, { geo, mat, items: [] });
      const obj = new THREE.Object3D();
      obj.position.set(x, y, z);
      obj.scale.set(w, h, d);
      obj.rotation.set(0, yaw, tilt, 'YXZ');
      obj.updateMatrix();
      batches.get(id).items.push({ matrix: obj.matrix, color: new THREE.Color(color) });
    }
    function label(text, x, y, z, w, h, color = '#efffff') {
      const map = texture(768, 128, (g) => {
        g.fillStyle = color;
        g.textAlign = 'center'; g.textBaseline = 'middle';
        g.font = '900 116px sans-serif';
        g.fillText(text, 384, 68, 752);
      });
      const sign = new THREE.Mesh(new THREE.PlaneGeometry(w, h),
        new THREE.MeshBasicMaterial({ map, transparent: true, depthWrite: false }));
      sign.position.set(x, y, z);
      group.add(sign);
    }
    function plant(x, z) {
      part(x, 0.43, z, 0.86, 0.86, 0.86, ivory, cylinder);
      part(x, 0.86, z, 0.79, 0.04, 0.79, ink, cylinder);
      for (let i = 0; i < 11; i++) {
        const a = i * 2.4, reach = i * 0.052;
        part(x + Math.cos(a) * reach, 1.68 - reach, z - Math.sin(a) * reach,
          0.38, 1.85 - reach, 0.15, [0x248769, 0x60b374, 0x195f54][i % 3],
          leaf, solid, -reach * 2, a);
      }
    }
    function chair(x, z, facing = 1) {
      part(x, 0.37, z, 0.14, 0.65, 0.14, steel, cylinder);
      for (let i = 0; i < 3; i++) part(x, 0.12, z, 1, 0.1, 0.1, ink, cube, solid, 0, i * Math.PI / 3);
      part(x, 0.7, z, 1, 0.2, 0.92, ink);
      part(x, 1.25, z + facing * 0.42, 0.96, 1.1, 0.16, teal);
      for (const s of [-1, 1]) part(x + s * 0.5, 0.97, z, 0.08, 0.12, 0.62, ink);
    }
    function desk(x) {
      part(x, 1.12, 1.85, 3.9, 0.13, 1.56, oak);
      for (const s of [-1, 1]) part(x + s * 1.77, 0.55, 1.85, 0.12, 1.1, 1.34, steel);
      part(x, 1.55, 1.54, 0.12, 0.72, 0.14, ink);
      part(x, 1.22, 1.54, 0.76, 0.07, 0.45, ink);
      part(x, 2.02, 1.6, 1.82, 1.08, 0.12, ink);
      part(x, 2.02, 1.67, 1.7, 0.96, 0.02, 0xffffff, cube, screen);
      part(x, 1.22, 2.24, 1.12, 0.07, 0.36, ink);
      for (let i = 0; i < 4; i++) part(x, 1.26, 2.12 + i * 0.08, 1, 0.01, 0.04, steel);
      part(x + 0.87, 1.25, 2.25, 0.2, 0.14, 0.32, ivory, leaf);
      part(x - 1.36, 1.37, 2, 0.29, 0.38, 0.29, amber, cylinder);
      chair(x + 0.24, 3.12);
    }
    function cabinet(x, w) {
      part(x, 0.76, 0.82, w, 1.5, 1.2, ink);
      part(x, 1.55, 0.82, w + 0.1, 0.11, 1.28, oak);
      for (let i = 0; i < 4; i++) {
        const cx = x + (i - 1.5) * w / 4;
        part(cx, 0.8, 1.44, w / 4 - 0.04, 1.34, 0.05, ivory);
        part(cx, 1.24, 1.49, 0.34, 0.06, 0.06, steel);
      }
    }

    // 落地窗與樑柱。窗外沿用環景，轉動時能從不同角度看見台北夜景。
    part(0, 0.26, 0, width, 0.52, 0.32, steel);
    part(0, 5.6, 0, width, 0.8, 0.5, ink);
    // 挑高氣窗與上方燈槽，接回天花板。
    for (let i = -5; i <= 5; i++) part(i * width / 10, 7.65, 0, 0.14, 3.3, 0.22, ink);
    part(0, 7.65, -0.13, width, 3.3, 0.02, 0xffffff, cube, glass);
    part(0, 9.65, 0, width, 0.7, 0.6, steel);
    part(0, 9.4, 0.32, width, 0.06, 0.04, 0xffe1aa, cube, lit);
    part(0, 4.65, 0, width, 0.1, 0.16, ink);
    for (let i = -5; i <= 5; i++) part(i * width / 10, 2.75, 0, 0.14, 5.5, 0.22, ink);
    part(0, 2.8, -0.13, width, 5, 0.02, 0xffffff, cube, glass);
    for (const x of [-12, -8, -4, 0, 4, 8, 12]) {
      part(x, 5.78, 1.8, 3.4, 0.22, 0.56, ink);
      part(x, 5.65, 1.8, 3.28, 0.06, 0.48, 0xffedc8, cube, lit);
    }
    if (side === 0) {
      // 木格柵接待區
      part(0, 2.9, 0.32, 9.6, 5.8, 0.48, 0x70432f);
      for (let i = -23; i <= 23; i++) part(i * 0.2, 2.9, 0.6, 0.125, 5.8, 0.12, oak);
      part(0, 3.66, 0.77, 7.5, 1.72, 0.24, ink);
      label('ADPOST', 0, 3.68, 0.91, 7.3, 1.36);
      part(0, 0.86, 2.42, 6.6, 1.72, 1.2, teal);
      part(0, 1.77, 2.42, 6.8, 0.15, 1.36, ivory);
      part(0, 0.25, 3.03, 6.5, 0.07, 0.05, 0xffffff, cube, trim);
      for (const s of [-1, 1]) { plant(s * 5.4, 2.75); desk(s * 8.4); desk(s * 12.8); plant(s * 16, 1.6); }
    } else if (side === 1) {
      // 玻璃會議室與排程白板
      part(0, 2.7, 0.34, 10, 5.4, 0.36, 0x426174);
      part(0, 3.3, 0.6, 6.4, 2.7, 0.12, ivory);
      for (let i = 0; i < 7; i++) {
        part(i * 0.8 - 2.4, 3.3, 0.68, 0.018, 2.3, 0.02, steel);
        part(i * 0.8 - 2.8, 3.9 - i % 3 * 0.45, 0.7, 0.52, 0.34, 0.03, [amber, teal, 0xe27365][i % 3]);
      }
      part(0, 1.05, 2.1, 6.2, 0.15, 1.32, oak);
      for (const x of [-2, 0, 2]) {
        part(x, 0.5, 2.1, 0.22, 1, 0.8, ink);
        chair(x, 1, -1); chair(x, 3.1);
      }
      for (const x of [-5, -2.5, 2.5, 5]) part(x, 2.65, 3.76, 0.09, 5.3, 0.1, ink);
      part(0, 2.65, 3.76, 10, 5.3, 0.025, 0xffffff, cube, glass);
      part(0, 1.9, 3.8, 10, 0.08, 0.03, ivory);
      part(0, 5.32, 3.76, 10.1, 0.4, 0.22, ink);
      label('MEETING  /  01', 0, 5.32, 3.9, 3, 0.34);
      plant(-6, 3.1); cabinet(8, 4); desk(-9.2); desk(-13.4); desk(13.2); plant(16.2, 1.6);
    } else if (side === 2) {
      // 茶水間：咖啡機、杯架、飲水機
      part(0, 2.7, 0.4, 11, 5.4, 0.5, 0x245364);
      cabinet(0, 9);
      part(0, 4, 0.86, 9.2, 1.65, 0.65, oak);
      label('COFFEE  BREAK', 0, 4, 1.21, 5, 0.86);
      part(0, 3.14, 0.95, 9, 0.08, 0.54, 0xffde96, cube, lit);
      part(-2, 2.27, 1, 1.56, 1.36, 0.94, ink);
      part(-2, 2.68, 1.5, 1.24, 0.24, 0.1, 0x6adddc, cube, lit);
      for (let i = 0; i < 6; i++) part(i * 0.46, 1.82, 1.16, 0.32, 0.43, 0.32, i % 2 ? amber : ivory, cylinder);
      part(5.98, 1.1, 1.44, 1.1, 2.2, 1, ivory);
      part(5.98, 1.5, 1.96, 0.8, 0.7, 0.05, ink);
      part(5.98, 2.8, 1.44, 0.88, 1.2, 0.88, 0x5bacde, cylinder);
      plant(-6.2, 1.6); plant(8.2, 2.2); desk(-9.4); desk(-13.6); desk(11.4); plant(15, 1.8);
    } else {
      for (const x of [-12, -8, -4, 0, 4, 8, 12]) desk(x);
      plant(-15, 1.6); plant(15, 1.6);
    }
    for (const { geo, mat, items } of batches.values()) {
      const mesh = new THREE.InstancedMesh(geo, mat, items.length);
      items.forEach(({ matrix, color }, i) => {
        mesh.setMatrixAt(i, matrix);
        mesh.setColorAt(i, color);
      });
      mesh.castShadow = mesh.receiveShadow = mat === solid;
      group.add(mesh);
    }
  }
  return {
    setRimColor(hex) { trim.color.setHex(hex); },
    updateOffice(position) {
      // 鏡頭在牆外時切掉近側牆面及家具，保留對面與兩側的景深。
      for (const { group, normal } of sides) group.visible = position.dot(normal) > -radius;
    }
  };
}
