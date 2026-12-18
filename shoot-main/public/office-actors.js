import * as THREE from 'three';

// 直接使用 2D 立繪 sprite sheet，放進 3D 場景。
// 這樣外觀會完全對齊 hero_sheet / boss_sheet 的帥氣樣式，而不是程序化 Q 版。

const FRAME_COUNT = 4;

function loadSheet(url) {
  const map = new THREE.TextureLoader().load(url);
  map.colorSpace = THREE.SRGBColorSpace;
  map.magFilter = THREE.LinearFilter;
  map.minFilter = THREE.LinearMipmapLinearFilter;
  map.repeat.set(1 / FRAME_COUNT, 1);
  map.offset.set(0, 0);
  return map;
}

function setFrame(map, frame) {
  map.offset.x = (frame % FRAME_COUNT) / FRAME_COUNT;
}

export function createActor(scene, isBoss) {
  const root = new THREE.Group();
  const map = loadSheet(isBoss ? 'boss_sheet.png' : 'hero_sheet.png');
  const mat = new THREE.MeshBasicMaterial({
    map,
    transparent: true,
    alphaTest: 0.15,
    side: THREE.DoubleSide,
    depthWrite: true,
  });

  // 立繪比例：sheet 單格約 256²，角色偏直立。
  const height = isBoss ? 3.55 : 2.85;
  const width = height * 0.92;
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(width, height), mat);
  mesh.position.y = height * 0.5;
  mesh.frustumCulled = false;
  root.add(mesh);

  // 輕微「紙片厚度」側影，避免完全平面穿幫。
  const edge = new THREE.Mesh(
    new THREE.PlaneGeometry(width * 0.04, height * 0.92),
    new THREE.MeshBasicMaterial({
      color: isBoss ? 0x1a1018 : 0x2a2220,
      transparent: true,
      opacity: 0.55,
      side: THREE.DoubleSide,
    })
  );
  edge.position.set(0, height * 0.48, -0.02);
  edge.rotation.y = Math.PI / 2;
  root.add(edge);

  const shadow = new THREE.Mesh(
    new THREE.CircleGeometry(isBoss ? 0.85 : 0.55, 24),
    new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.34 })
  );
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = 0.025;
  root.add(shadow);

  // 腳底淡色光圈，對齊立繪戰鬥感。
  const ring = new THREE.Mesh(
    new THREE.RingGeometry(isBoss ? 0.55 : 0.35, isBoss ? 0.72 : 0.48, 32),
    new THREE.MeshBasicMaterial({
      color: isBoss ? 0xc04028 : 0x3ad4ef,
      transparent: true,
      opacity: 0.35,
      side: THREE.DoubleSide,
    })
  );
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = 0.03;
  root.add(ring);

  scene.add(root);

  let frame = 0;
  let animT = 0;
  let bob = 0;

  return function pose(actor, target, time, dt, camera) {
    root.visible = actor.hp > 0;
    if (!root.visible) return;

    root.position.set(actor.x, 0, actor.z);

    // 永遠把帥氣立繪正面對準鏡頭（行動 RPG 常見作法）。
    if (camera) {
      const cx = camera.position.x - actor.x;
      const cz = camera.position.z - actor.z;
      root.rotation.y = Math.atan2(cx, cz);
    } else {
      root.rotation.y = Math.atan2(target.x - actor.x, target.z - actor.z);
    }

    const moving = isBoss ? Math.hypot(actor.vx || 0, actor.vz || 0) > 0.1 : !!actor.moving;
    const attack = Math.max(0, isBoss ? actor.throwAnim / 0.34 : actor.shootAnim / 0.16);
    const power = Math.max(0, isBoss ? actor.roarAnim / 0.7 : actor.ultAnim / 0.55);
    const rage = !!(isBoss && actor.rage);

    // frame: 0 idle / 1-2 run / 3 attack 或狂暴
    if (power > 0.15 || (rage && isBoss && attack < 0.1 && !moving)) {
      frame = 3;
    } else if (attack > 0.05) {
      frame = isBoss ? (attack > 0.55 ? 2 : 1) : 3;
    } else if (moving) {
      animT += dt * (isBoss ? 7 : 10);
      frame = 1 + (Math.floor(animT) % 2);
    } else {
      animT = 0;
      frame = 0;
    }
    setFrame(map, frame);

    bob = moving ? Math.sin(time * (isBoss ? 9 : 12)) * 0.04 : Math.sin(time * 2.2) * 0.015;
    mesh.position.y = height * 0.5 + bob + power * 0.12;
    mesh.rotation.z = (moving ? Math.sin(time * 10) * 0.03 : 0) + (attack * 0.04 * (isBoss ? 1 : -1));
    ring.material.opacity = 0.22 + power * 0.35 + (rage ? 0.2 : 0);
    ring.scale.setScalar(1 + power * 0.25 + Math.sin(time * 6) * 0.03);

    const flash = isBoss ? actor.flash > 0 : actor.invuln > 0 && Math.floor(time * 15) % 2;
    mat.color.setHex(flash ? 0xffaaaa : 0xffffff);
    mat.opacity = flash && !isBoss ? 0.7 : 1;
  };
}
