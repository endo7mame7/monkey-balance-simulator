// Three.js による描画と演出。勝敗の判定はしない。
import * as THREE from '../vendor/three.module.min.js';
import { PLAYERS, SLOTS, balance } from './rules.js';

const TRUNK_H = 5.5;
const PAD_Y = 0.17;
const MAX_TILT = THREE.MathUtils.degToRad(20);
const SCALE = { 1: 0.7, 2: 0.87, 3: 1.05 };
const PITCH = THREE.MathUtils.degToRad(58);
const UP = new THREE.Vector3(0, 1, 0);

/* ---------- 形状の部品 ---------- */

// 色つきの部品を1つのジオメトリにまとめ、描画回数を減らす。
function merge(parts) {
  const pos = [];
  const nor = [];
  const col = [];
  for (const { geo, color, at = [0, 0, 0], rot = [0, 0, 0], scale = [1, 1, 1] } of parts) {
    const g = geo.index ? geo.toNonIndexed() : geo.clone();
    g.applyMatrix4(new THREE.Matrix4().compose(
      new THREE.Vector3(...at),
      new THREE.Quaternion().setFromEuler(new THREE.Euler(...rot)),
      new THREE.Vector3(...scale),
    ));
    const c = new THREE.Color(color);
    const { position, normal } = g.attributes;
    for (let i = 0; i < position.count; i++) {
      pos.push(position.getX(i), position.getY(i), position.getZ(i));
      nor.push(normal.getX(i), normal.getY(i), normal.getZ(i));
      col.push(c.r, c.g, c.b);
    }
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  out.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  return out;
}

function join(a, b) {
  const out = new THREE.BufferGeometry();
  for (const name of ['position', 'normal', 'color']) {
    out.setAttribute(name, new THREE.Float32BufferAttribute([...a.attributes[name].array, ...b.attributes[name].array], 3));
  }
  return out;
}

const HEAD_Y = 0.8;
const HEAD_TILT = 0.5;
const ball = new THREE.SphereGeometry(1, 16, 12);
const limb = new THREE.CapsuleGeometry(0.075, 0.3, 4, 8);
const tail = new THREE.TorusGeometry(0.2, 0.045, 6, 14, Math.PI * 1.4);

const monkeyCache = {};
function monkeyGeometry(player, panic) {
  const key = `${player}${panic}`;
  if (monkeyCache[key]) return monkeyCache[key];
  const fur = PLAYERS[player].color;
  const skin = '#ffe3bd';
  const ink = '#33211a';
  const s = (r, at, color, k = [1, 1, 1]) => ({ geo: ball, color, at, scale: k.map((v) => v * r) });
  const parts = [
    s(0.31, [0, 0.31, 0], fur, [1, 1.05, 0.9]),
    s(0.22, [0, 0.31, 0.13], skin, [1, 1.05, 0.8]),
    s(0.36, [0, 0.8, 0.02], fur, [1.05, 0.95, 0.95]),
    s(0.25, [0, 0.74, 0.18], skin, [1.15, 0.85, 0.75]),
    s(0.13, [0, 0.68, 0.34], skin, [1.2, 0.8, 0.8]),
    { geo: tail, color: fur, at: [0.2, 0.3, -0.32], rot: [0, 0.5, -1.2] },
  ];
  const head = parts.splice(2, 3);
  for (const d of [-1, 1]) {
    head.push(
      s(0.13, [d * 0.38, 0.82, 0], fur, [1, 1, 0.6]),
      s(0.085, [d * 0.39, 0.82, 0.05], skin, [1, 1, 0.6]),
    );
    parts.push(
      s(0.13, [d * 0.21, 0.09, 0.2], fur, [0.95, 0.7, 1.3]),
      s(0.075, [d * 0.21, 0.09, 0.36], skin, [1, 0.9, 0.6]),
      { geo: limb, color: fur, at: panic ? [d * 0.38, 0.68, 0.1] : [d * 0.32, 0.34, 0.1], rot: [panic ? 0 : -0.5, 0, panic ? -d * 0.45 : d * 0.35] },
      s(0.085, panic ? [d * 0.48, 0.92, 0.1] : [d * 0.36, 0.17, 0.22], skin),
    );
    if (panic) {
      head.push(s(0.09, [d * 0.12, 0.81, 0.33], '#ffffff', [1, 1.15, 0.7]), s(0.035, [d * 0.12, 0.81, 0.395], ink));
    } else {
      head.push(s(0.05, [d * 0.12, 0.8, 0.345], ink, [0.9, 1.15, 0.7]));
    }
  }
  head.push(panic
    ? s(0.075, [0, 0.655, 0.41], '#8c2a2a', [0.9, 1.1, 0.6])
    : s(0.06, [0, 0.65, 0.435], ink, [1.2, 0.3, 0.4]));
  // 斜め上のカメラから顔が見えるように、頭を上に向ける。
  const face = merge(head).translate(0, -HEAD_Y, 0).rotateX(-HEAD_TILT).translate(0, HEAD_Y, 0);
  return (monkeyCache[key] = join(merge(parts), face));
}

function drawMark(ctx, mark, cx, cy, r) {
  ctx.beginPath();
  if (mark === 'circle') ctx.arc(cx, cy, r * 0.8, 0, Math.PI * 2);
  else if (mark === 'square') ctx.rect(cx - r * 0.72, cy - r * 0.72, r * 1.44, r * 1.44);
  else {
    const n = mark === 'star' ? 10 : 3;
    for (let i = 0; i < n; i++) {
      const a = -Math.PI / 2 + (i * 2 * Math.PI) / n;
      const q = mark === 'star' && i % 2 ? r * 0.45 : r;
      ctx.lineTo(cx + q * Math.cos(a), cy + q * Math.sin(a) + (n === 3 ? r * 0.18 : 0));
    }
    ctx.closePath();
  }
  ctx.stroke();
  ctx.fill();
}

const badgeGeo = new THREE.PlaneGeometry(0.4, 0.4);
const badgeTextures = PLAYERS.map((p) => {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const ctx = c.getContext('2d');
  ctx.strokeStyle = '#33211a';
  ctx.lineWidth = 20;
  ctx.lineJoin = 'round';
  ctx.fillStyle = '#fff';
  drawMark(ctx, p.mark, 64, 64, 46);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
});

const furMat = new THREE.MeshLambertMaterial({ vertexColors: true });
const ghostMat = new THREE.MeshLambertMaterial({ vertexColors: true, transparent: true, opacity: 0.6 });
const badgeMats = badgeTextures.map((map) => new THREE.MeshBasicMaterial({ map, transparent: true, polygonOffset: true, polygonOffsetFactor: -4 }));

function makeMonkey(player, size, ghost = false) {
  const g = new THREE.Group();
  const body = new THREE.Mesh(monkeyGeometry(player, false), ghost ? ghostMat : furMat);
  body.castShadow = !ghost;
  body.receiveShadow = !ghost;
  // 頭の上のマーク。
  const badge = new THREE.Mesh(badgeGeo, badgeMats[player]);
  badge.position.set(0, 1.185, 0.045);
  badge.rotation.x = -1.3;
  g.add(body, badge);
  g.scale.setScalar(SCALE[size]);
  g.userData = { player, body, scale: SCALE[size], phase: Math.random() * 6 };
  return g;
}

/* ---------- 木と地面 ---------- */

function makeLeafRing(count, radius, y, droop, size, offset) {
  const shape = new THREE.Shape();
  shape.moveTo(0, 0);
  shape.quadraticCurveTo(0.42, 0.45, 0, 1.1);
  shape.quadraticCurveTo(-0.42, 0.45, 0, 0);
  const geo = new THREE.ShapeGeometry(shape, 6);
  geo.rotateX(Math.PI / 2); // +z 向きに寝かせる
  const mesh = new THREE.InstancedMesh(geo, new THREE.MeshLambertMaterial({ side: THREE.DoubleSide }), count);
  const greens = ['#4f9e3a', '#3f8a35', '#66b244'].map((c) => new THREE.Color(c));
  const o = new THREE.Object3D();
  o.rotation.order = 'YXZ';
  for (let i = 0; i < count; i++) {
    const a = ((i + offset) / count) * Math.PI * 2;
    o.position.set(Math.sin(a) * radius, y, Math.cos(a) * radius);
    o.rotation.set(droop + (i % 3) * 0.08, a, 0);
    o.scale.setScalar(size * (1 + ((i * 7) % 5) * 0.05));
    o.updateMatrix();
    mesh.setMatrixAt(i, o.matrix);
    mesh.setColorAt(i, greens[i % 3]);
  }
  mesh.castShadow = true;
  return mesh;
}

function makePlatform() {
  const g = new THREE.Group();
  const disc = new THREE.Mesh(
    new THREE.CylinderGeometry(2.52, 2.35, 0.26, 48),
    new THREE.MeshLambertMaterial({ color: '#5aa83e' }),
  );
  disc.receiveShadow = disc.castShadow = true;
  g.add(disc, makeLeafRing(26, 2.2, 0.08, 0.12, 0.62, 0), makeLeafRing(22, 2.05, -0.1, 0.5, 0.85, 0.5));
  const puff = new THREE.IcosahedronGeometry(1, 1);
  const parts = [];
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * Math.PI * 2;
    parts.push({ geo: puff, color: i % 2 ? '#3d8433' : '#347a30', at: [Math.sin(a) * 1.35, -0.38, Math.cos(a) * 1.35], scale: [0.72, 0.4, 0.72] });
  }
  const puffs = new THREE.Mesh(merge(parts), new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true }));
  puffs.castShadow = true;
  g.add(puffs);
  return g;
}

function makeTrunk() {
  const parts = [{ geo: new THREE.CylinderGeometry(0.3, 0.46, TRUNK_H, 12), color: '#9a6236', at: [0, TRUNK_H / 2, 0] }];
  for (const [y, r] of [[1.1, 0.44], [2.2, 0.41], [3.3, 0.38], [4.3, 0.35]]) {
    parts.push({ geo: new THREE.TorusGeometry(r, 0.045, 6, 18), color: '#7d4c28', at: [0, y, 0], rot: [Math.PI / 2, 0, 0] });
  }
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 + 0.3;
    parts.push({ geo: ball, color: '#8a5530', at: [Math.sin(a) * 0.5, 0.05, Math.cos(a) * 0.5], rot: [0, a, 0], scale: [0.17, 0.2, 0.45] });
  }
  const m = new THREE.Mesh(merge(parts), new THREE.MeshLambertMaterial({ vertexColors: true }));
  m.castShadow = m.receiveShadow = true;
  return m;
}

function makeGround() {
  const g = new THREE.Group();
  const land = new THREE.Mesh(new THREE.CircleGeometry(60, 48), new THREE.MeshLambertMaterial({ color: '#a9cf6c' }));
  land.rotation.x = -Math.PI / 2;
  land.receiveShadow = true;
  const parts = [];
  const tuft = new THREE.ConeGeometry(0.07, 0.4, 5);
  for (let i = 0; i < 46; i++) {
    const a = i * 2.4;
    const r = 1.3 + i * 0.17;
    for (const d of [-0.1, 0, 0.1]) {
      parts.push({ geo: tuft, color: '#7fb04a', at: [Math.sin(a) * r + d, 0.15, Math.cos(a) * r], rot: [0, 0, -d * 4] });
    }
  }
  g.add(land, new THREE.Mesh(merge(parts), new THREE.MeshLambertMaterial({ vertexColors: true })));
  return g;
}

/* ---------- 本体 ---------- */

export function createScene(canvas) {
  const calm = matchMedia('(prefers-reduced-motion: reduce)');
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
  renderer.shadowMap.enabled = true;

  const scene = new THREE.Scene();
  scene.fog = new THREE.Fog('#d9ecc0', 34, 62);
  const camera = new THREE.PerspectiveCamera(30, 1, 1, 120);
  scene.add(new THREE.HemisphereLight('#fffbe8', '#7d9a5a', 1.75));
  const sun = new THREE.DirectionalLight('#fff0cf', 2.2);
  sun.position.set(-5, 15, 6);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024);
  Object.assign(sun.shadow.camera, { left: -8, right: 8, top: 9, bottom: -9, near: 1, far: 34 });
  sun.shadow.normalBias = 0.04;
  scene.add(sun, makeGround());

  const tree = new THREE.Group(); // 根元を軸に倒れる
  const crown = new THREE.Group(); // 柱の上端を軸に傾く
  crown.position.y = TRUNK_H;
  crown.add(makePlatform());
  tree.add(makeTrunk(), crown);
  scene.add(tree);

  const padFree = new THREE.MeshLambertMaterial({ color: '#d8ec9a' });
  const padUsed = new THREE.MeshLambertMaterial({ color: '#4a9335' });
  const padGeo = new THREE.CylinderGeometry(0.37, 0.4, 0.08, 24);
  const slotPos = SLOTS.map((s) => new THREE.Vector3(s.x, PAD_Y, -s.y));
  const pads = slotPos.map((p) => {
    const m = new THREE.Mesh(padGeo, padFree);
    m.position.copy(p).y -= 0.04;
    m.receiveShadow = true;
    crown.add(m);
    return m;
  });

  let monkeys = [];
  let ghost = null;
  let danger = 0;
  let zoom = 1;
  let zoomTarget = 1;
  let falling = null;
  let clock = 0;
  let size = { w: 1, h: 1 };
  const tilt = { x: 0, z: 0, vx: 0, vz: 0, tx: 0, tz: 0 };
  const jobs = new Set(); // 時間つきの処理

  function run(duration, step) {
    return new Promise((resolve) => jobs.add({ t: 0, duration, step, resolve }));
  }
  const wait = (seconds) => run(seconds, () => {});

  function leanQuaternion(q, x, z) {
    const angle = Math.hypot(x, z);
    return angle < 1e-6 ? q.identity() : q.setFromAxisAngle(new THREE.Vector3(z / angle, 0, -x / angle), angle);
  }

  function setTiltTarget(placed, over = false) {
    const b = balance(placed);
    const angle = over ? MAX_TILT * 1.12 : MAX_TILT * Math.min(1, b.ratio);
    const k = b.moment > 1e-6 ? angle / b.moment : 0;
    tilt.tx = b.x * k;
    tilt.tz = -b.y * k;
    danger = b.ratio;
    const panic = b.ratio >= 0.8;
    for (const m of monkeys) m.userData.body.geometry = monkeyGeometry(m.userData.player, panic);
  }

  function addMonkey({ slot, player, size: s }) {
    const m = makeMonkey(player, s);
    m.position.copy(slotPos[slot]);
    m.userData.home = slotPos[slot];
    crown.add(m);
    monkeys.push(m);
    pads[slot].material = padUsed;
    return m;
  }

  function clearGhost() {
    if (ghost) crown.remove(ghost);
    ghost = null;
  }

  function fit() {
    const tan = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
    const dist = Math.max(6.4 / (2 * tan * camera.aspect), 10.8 / (2 * tan)) * zoom;
    const target = new THREE.Vector3(0, 4.3 - (zoom - 1) * 5, 0);
    camera.position.set(0, target.y + Math.sin(PITCH) * dist, Math.cos(PITCH) * dist);
    camera.lookAt(target);
    scene.fog.near = dist + 12;
    scene.fog.far = dist + 42;
  }

  function resize() {
    const w = canvas.clientWidth || 1;
    const h = canvas.clientHeight || 1;
    size = { w, h };
    renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    fit();
  }
  new ResizeObserver(resize).observe(canvas);
  resize();

  function stepTilt(dt) {
    const k = 42;
    const c = calm.matches ? 13 : 4.6;
    for (const [p, v, t] of [['x', 'vx', 'tx'], ['z', 'vz', 'tz']]) {
      tilt[v] += ((tilt[t] - tilt[p]) * k - tilt[v] * c) * dt;
      tilt[p] += tilt[v] * dt;
    }
  }

  function stepFalling(dt) {
    falling.t += dt;
    const p = Math.min(1, falling.t / 1.15);
    const angle = p * p * p * 1.5;
    leanQuaternion(tree.quaternion, falling.dx * (falling.lean + angle), falling.dz * (falling.lean + angle));
    if (!falling.loose && angle > 0.18) {
      falling.loose = true;
      for (const m of monkeys) {
        scene.attach(m);
        const out = 0.8 + Math.random() * 1.6;
        const a = Math.random() * Math.PI * 2;
        m.userData.v = new THREE.Vector3(
          falling.dx * 1.6 + Math.sin(a) * out,
          3 + Math.random() * 3,
          falling.dz * 1.6 + Math.cos(a) * out,
        );
        m.userData.spin = new THREE.Vector3(Math.random() * 8 - 4, Math.random() * 6 - 3, Math.random() * 8 - 4);
      }
    }
    if (!falling.loose) return;
    for (const m of monkeys) {
      const { v, spin } = m.userData;
      if (!v) continue;
      v.y -= 13 * dt;
      m.position.addScaledVector(v, dt);
      m.rotation.x += spin.x * dt;
      m.rotation.y += spin.y * dt;
      m.rotation.z += spin.z * dt;
      // 縦長の画面から飛び出さないように左右を止める。
      if (Math.abs(m.position.x) > 3.6) {
        m.position.x = Math.sign(m.position.x) * 3.6;
        v.x *= -0.4;
      }
      if (m.position.y < 0.02 && v.y < 0) {
        m.position.y = 0.02;
        if (v.y < -2) {
          v.set(v.x * 0.6, -v.y * 0.4, v.z * 0.6);
          spin.multiplyScalar(0.5);
        } else {
          // 着地したら起き上がって座る。
          m.userData.v = null;
          const from = m.quaternion.clone();
          const to = new THREE.Quaternion().setFromAxisAngle(UP, Math.random() - 0.5);
          run(0.35, (q) => m.quaternion.slerpQuaternions(from, to, q));
        }
      }
    }
  }

  function frame(dt) {
    clock += dt;
    for (let left = dt; left > 0; left -= 1 / 120) {
      const h = Math.min(left, 1 / 120);
      if (falling) stepFalling(h);
      else stepTilt(h);
    }
    for (const j of [...jobs]) {
      j.t += dt;
      const p = Math.min(1, j.t / j.duration);
      j.step(p);
      if (p === 1) {
        jobs.delete(j);
        j.resolve();
      }
    }
    if (!falling) {
      let { x, z } = tilt;
      if (danger >= 0.8 && !calm.matches) {
        x += Math.sin(clock * 13) * 0.006;
        z += Math.cos(clock * 11) * 0.006;
      }
      // 柱も少しだけしなり、台と合わせて表示角度になる。
      leanQuaternion(tree.quaternion, x * 0.18, z * 0.18);
      leanQuaternion(crown.quaternion, x * 0.82, z * 0.82);
      for (const m of monkeys) {
        const u = m.userData;
        if (u.busy) continue;
        const bob = calm.matches ? 0 : danger >= 0.8 ? Math.abs(Math.sin(clock * 9 + u.phase)) * 0.06 : 0;
        const breathe = calm.matches ? 0 : Math.sin(clock * 2.2 + u.phase) * 0.018;
        m.position.y = PAD_Y + bob;
        m.scale.set(u.scale * (1 - breathe / 2), u.scale * (1 + breathe), u.scale * (1 - breathe / 2));
      }
    }
    if (ghost) ghost.position.y = PAD_Y + 0.08 + (calm.matches ? 0 : Math.sin(clock * 5) * 0.05);
    if (Math.abs(zoom - zoomTarget) > 1e-3) {
      zoom += (zoomTarget - zoom) * Math.min(1, dt * 3.5);
      fit();
    }
    renderer.render(scene, camera);
  }

  let last = performance.now();
  renderer.setAnimationLoop((now) => {
    frame(Math.min(0.1, Math.max(0, (now - last) / 1000)));
    last = now;
  });

  const v = new THREE.Vector3();
  function slotScreen(i) {
    crown.updateWorldMatrix(true, false);
    v.copy(slotPos[i]).applyMatrix4(crown.matrixWorld).project(camera);
    return { x: ((v.x + 1) / 2) * size.w, y: ((1 - v.y) / 2) * size.h };
  }

  return {
    wait,
    slotScreen,

    // 盤面を作り直す。続きからの再開にも使う。
    reset(placed = []) {
      for (const j of jobs) j.resolve();
      jobs.clear();
      falling = null;
      for (const m of monkeys) m.removeFromParent();
      monkeys = [];
      clearGhost();
      for (const p of pads) p.material = padFree;
      placed.forEach(addMonkey);
      zoomTarget = 1;
      setTiltTarget(placed);
      Object.assign(tilt, { x: tilt.tx, z: tilt.tz, vx: 0, vz: 0 });
    },

    // タップ位置に最も近い空き場所。遠ければ null。
    pick(x, y, isFree) {
      let best = null;
      let bestD = Math.max(30, size.w / 11);
      SLOTS.forEach((_, i) => {
        if (!isFree(i)) return;
        const p = slotScreen(i);
        const d = Math.hypot(p.x - x, p.y - y);
        if (d < bestD) [best, bestD] = [i, d];
      });
      return best;
    },

    showGhost(slot, player, s) {
      clearGhost();
      ghost = makeMonkey(player, s, true);
      ghost.position.copy(slotPos[slot]);
      crown.add(ghost);
    },
    clearGhost,

    // 最後の1匹を落とし、傾きが落ち着くまで待つ。
    async drop(placed, over, onLand) {
      clearGhost();
      const m = addMonkey(placed.at(-1));
      const u = m.userData;
      u.busy = true;
      await run(0.32, (p) => { m.position.y = PAD_Y + 2.6 * (1 - p * p); });
      onLand();
      setTiltTarget(placed, over);
      run(0.28, (p) => {
        const q = Math.sin(p * Math.PI) * 0.3;
        m.scale.set(u.scale * (1 + q / 2), u.scale * (1 - q), u.scale * (1 + q / 2));
      }).then(() => { u.busy = false; });
      await wait(over ? 1.3 : 1.2);
    },

    async fall(onCrash) {
      const lean = Math.hypot(tilt.tx, tilt.tz) || 1;
      falling = { t: 0, dx: tilt.tx / lean, dz: tilt.tz / lean, lean: lean * 0.18, loose: false };
      zoomTarget = 1.35;
      await wait(1.1);
      onCrash();
      await wait(1.5);
    },
  };
}
