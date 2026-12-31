// Three.js による描画と演出。勝敗の判定はしない。
import * as THREE from '../vendor/three.module.min.js';
import { FRONDS, PLAYERS, STAGES, balance } from './rules.js';

const TRUNK_H = 5.5;
const TOP_Y = 0.13; // 高さ0の地面
const PAD_Y = TOP_Y + 0.04;
const SCALE = { 1: 0.76, 2: 0.87, 3: 1.02 };
// ステージごとの見え方。level: 高さ1段ぶん、
// tilt: 限界での表示角度（背の高い木は、奥の場所が隠れないように小さくする）、pitch: 見下ろす角度、
// width: 画面の横幅に収める長さ、
// y: 視線の高さ（奥の猿が上の表示に重ならないように上げる）、title: タイトルでの視線の高さ。
const VIEWS = [
  { level: 0.4, tilt: 20, pitch: 58, width: 6.4, y: 4.8, title: 1.95 },
  { level: 1, tilt: 9, pitch: 58, width: 7, y: 5.6, title: 2.3 },
  { level: 0.4, tilt: 17, pitch: 58, width: 7.3, y: 5.5, title: 1.9 },
  { level: 0.45, tilt: 14, pitch: 56, width: 7.5, y: 5.2, title: 2.1 },
];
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

const HEAD_TILT = 0.5;
const ball = new THREE.SphereGeometry(1, 16, 12);
const limb = new THREE.CapsuleGeometry(1, 3.4, 4, 8);
const tuft = new THREE.ConeGeometry(0.05, 0.24, 5);
const tail = new THREE.TorusGeometry(0.2, 0.045, 6, 14, Math.PI * 1.4);
const curl = new THREE.TorusGeometry(0.24, 0.04, 6, 18, Math.PI * 1.75);

const SKIN = '#ffe3bd';
const INK = '#33211a';
const WHITE = '#fffaf0';
const s = (r, at, color, k = [1, 1, 1]) => ({ geo: ball, color, at, scale: k.map((v) => v * r) });
const arm = (r, at, color, rot) => ({ geo: limb, color, at, rot, scale: [r, r, r] });

// 大きさごとに別の種類の猿にする。headY は頭の中心、top は頭の上のマークの高さ。
const BREEDS = {
  // 小: 大きな目と耳の白い房、くるんと巻いた長いしっぽの子ザル
  1: {
    headY: 0.68,
    top: 1.09,
    build(fur, panic) {
      const body = [
        s(0.23, [0, 0.24, 0], fur, [1, 1.05, 0.9]),
        s(0.16, [0, 0.24, 0.1], WHITE, [1, 1.05, 0.8]),
        { geo: curl, color: fur, at: [0.34, 0.42, -0.24], rot: [0, 0.3, -1.9] },
        { geo: curl, color: WHITE, at: [0.34, 0.42, -0.24], rot: [0, 0.3, -1.9], scale: [0.55, 0.55, 0.8] },
      ];
      const head = [
        s(0.39, [0, 0.68, 0], fur, [1.08, 0.94, 0.95]),
        s(0.27, [0, 0.6, 0.17], SKIN, [1.2, 0.82, 0.78]),
        s(0.045, [0, 0.58, 0.385], INK, [1.1, 0.7, 0.6]),
        panic ? s(0.06, [0, 0.49, 0.36], '#8c2a2a', [0.9, 1.1, 0.6]) : s(0.045, [0, 0.505, 0.365], INK, [1.1, 0.35, 0.5]),
      ];
      for (const d of [-1, 1]) {
        body.push(
          s(0.1, [d * 0.15, 0.07, 0.17], fur, [0.95, 0.7, 1.3]),
          arm(0.05, panic ? [d * 0.3, 0.5, 0.08] : [d * 0.22, 0.27, 0.1], fur, [panic ? 0 : -0.5, 0, panic ? -d * 0.6 : d * 0.35]),
          s(0.065, panic ? [d * 0.42, 0.66, 0.08] : [d * 0.25, 0.14, 0.18], SKIN),
        );
        head.push(
          s(0.1, [d * 0.13, 0.67, 0.31], WHITE, [1, 1.15, 0.7]),
          s(panic ? 0.04 : 0.068, [d * 0.13, 0.67, 0.365], INK, [1, 1.15, 0.7]),
          s(0.022, [d * 0.13 + 0.025, 0.7, 0.41], WHITE),
          s(0.1, [d * 0.41, 0.7, 0], SKIN, [0.8, 1, 0.6]),
        );
        for (const [a, y] of [[0.75, 0.83], [1.2, 0.74], [1.65, 0.64]]) {
          head.push({ geo: tuft, color: WHITE, at: [d * 0.5, y, 0], rot: [0, 0, -d * a], scale: [1.3, 1, 1] });
        }
      }
      return { body, head };
    },
  },
  // 中: 丸い耳の標準的な猿
  2: {
    headY: 0.8,
    top: 1.185,
    build(fur, panic) {
      const body = [
        s(0.31, [0, 0.31, 0], fur, [1, 1.05, 0.9]),
        s(0.22, [0, 0.31, 0.13], SKIN, [1, 1.05, 0.8]),
        { geo: tail, color: fur, at: [0.2, 0.3, -0.32], rot: [0, 0.5, -1.2] },
      ];
      const head = [
        s(0.36, [0, 0.8, 0.02], fur, [1.05, 0.95, 0.95]),
        s(0.25, [0, 0.74, 0.18], SKIN, [1.15, 0.85, 0.75]),
        s(0.13, [0, 0.68, 0.34], SKIN, [1.2, 0.8, 0.8]),
        panic ? s(0.075, [0, 0.655, 0.41], '#8c2a2a', [0.9, 1.1, 0.6]) : s(0.06, [0, 0.65, 0.435], INK, [1.2, 0.3, 0.4]),
      ];
      for (const d of [-1, 1]) {
        body.push(
          s(0.13, [d * 0.21, 0.09, 0.2], fur, [0.95, 0.7, 1.3]),
          s(0.075, [d * 0.21, 0.09, 0.36], SKIN, [1, 0.9, 0.6]),
          arm(0.075, panic ? [d * 0.38, 0.68, 0.1] : [d * 0.32, 0.34, 0.1], fur, [panic ? 0 : -0.5, 0, panic ? -d * 0.45 : d * 0.35]),
          s(0.085, panic ? [d * 0.48, 0.92, 0.1] : [d * 0.36, 0.17, 0.22], SKIN),
        );
        head.push(
          s(0.13, [d * 0.38, 0.82, 0], fur, [1, 1, 0.6]),
          s(0.085, [d * 0.39, 0.82, 0.05], SKIN, [1, 1, 0.6]),
          ...(panic
            ? [s(0.09, [d * 0.12, 0.81, 0.33], WHITE, [1, 1.15, 0.7]), s(0.035, [d * 0.12, 0.81, 0.395], INK)]
            : [s(0.05, [d * 0.12, 0.8, 0.345], INK, [0.9, 1.15, 0.7])]),
        );
      }
      return { body, head };
    },
  },
  // 大: 広い肩と太い腕、とがった頭のゴリラ。しっぽはない
  3: {
    headY: 0.88,
    top: 1.29,
    build(fur, panic) {
      const chest = '#6b5148';
      const body = [
        s(0.38, [0, 0.38, -0.04], fur, [1.08, 1.05, 0.85]),
        s(0.3, [0, 0.62, -0.02], fur, [1.45, 0.75, 0.9]),
        s(0.2, [0, 0.3, 0.17], SKIN, [1.15, 0.95, 0.75]),
      ];
      const head = [
        s(0.29, [0, 0.88, 0.05], fur, [1.02, 1, 0.98]),
        s(0.2, [0, 1.1, 0], fur, [0.85, 0.8, 1]),
        s(0.21, [0, 0.85, 0.2], chest, [1.12, 0.9, 0.7]),
        s(0.17, [0, 0.76, 0.29], SKIN, [1.25, 0.75, 0.75]),
        s(0.19, [0, 0.955, 0.24], fur, [1.25, 0.3, 0.62]),
        panic ? s(0.085, [0, 0.72, 0.38], '#8c2a2a', [1, 1, 0.6]) : s(0.1, [0, 0.715, 0.4], INK, [1.1, 0.16, 0.3]),
      ];
      for (const d of [-1, 1]) {
        body.push(
          s(0.17, [d * 0.15, 0.5, 0.2], chest, [1, 0.75, 0.6]),
          s(0.16, [d * 0.22, 0.1, 0.18], fur, [1, 0.7, 1.25]),
          s(0.19, [d * 0.4, 0.62, 0], fur),
          arm(0.125, panic ? [d * 0.46, 0.88, 0.05] : [d * 0.45, 0.4, 0.12], fur, [panic ? 0 : -0.35, 0, panic ? -d * 0.1 : d * 0.08]),
          s(0.14, panic ? [d * 0.48, 1.2, 0.05] : [d * 0.45, 0.13, 0.24], chest, [1, 0.85, 1.1]),
        );
        head.push(
          s(0.07, [d * 0.29, 0.88, 0.03], chest, [0.7, 1, 0.6]),
          s(0.03, [d * 0.055, 0.8, 0.41], INK),
          ...(panic
            ? [s(0.07, [d * 0.1, 0.9, 0.33], WHITE, [1, 1.1, 0.6]), s(0.03, [d * 0.1, 0.9, 0.38], INK)]
            : [s(0.048, [d * 0.1, 0.885, 0.335], WHITE, [1, 0.8, 0.6]), s(0.032, [d * 0.1, 0.885, 0.36], INK)]),
        );
      }
      return { body, head };
    },
  },
};

const monkeyCache = {};
function monkeyGeometry(player, size, panic) {
  const key = `${player}${size}${panic}`;
  if (monkeyCache[key]) return monkeyCache[key];
  const { headY, build } = BREEDS[size];
  const { body, head } = build(PLAYERS[player].color, panic);
  // 斜め上のカメラから顔が見えるように、頭を上に向ける。
  const face = merge(head).translate(0, -headY, 0).rotateX(-HEAD_TILT).translate(0, headY, 0);
  return (monkeyCache[key] = join(merge(body), face));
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

// 重いほど太い輪
const ringGeos = Object.fromEntries([[1, 0.05], [2, 0.12], [3, 0.22]].map(([size, w]) =>
  [size, new THREE.RingGeometry(0.42, 0.42 + w, 40).rotateX(-Math.PI / 2)]));
const ringMat = new THREE.MeshBasicMaterial({ color: '#33211a', transparent: true, opacity: 0.6, depthWrite: false });

function makeMonkey(player, size, ghost = false) {
  const g = new THREE.Group();
  const body = new THREE.Mesh(monkeyGeometry(player, size, false), ghost ? ghostMat : furMat);
  body.castShadow = !ghost;
  body.receiveShadow = !ghost;
  // 頭の上のマーク。
  const badge = new THREE.Mesh(badgeGeo, badgeMats[player]);
  badge.position.set(0, BREEDS[size].top, size === 3 ? -0.03 : 0.045);
  badge.rotation.x = -1.3;
  g.add(body, badge);
  g.scale.setScalar(SCALE[size]);
  g.userData = { player, size, body, scale: SCALE[size], phase: Math.random() * 6 };
  return g;
}

/* ---------- 木と地面 ---------- */

const LOOKS = [
  { leaf: ['#4f9e3a', '#3f8a35', '#66b244'], top: ['#5aa83e'], bark: ['#9a6236', '#7d4c28'], land: '#a9cf6c', grass: '#7fb04a' },
  { leaf: ['#1f6b4a', '#195a40', '#2a7d56'], top: ['#2c7f57', '#359061', '#43a06d'], bark: ['#7b4a30', '#5e3622'], land: '#dbe8ee', grass: '#a9c3cf' },
  { leaf: ['#2f8a5a', '#25774e', '#45a06a'], top: ['#3f9a62', '#5aac6c', '#79bd78', '#97cc86'], bark: ['#7a6a5c', '#5b4c42'], land: '#b5cdb9', grass: '#83a78c' },
  { leaf: ['#3f9b3c', '#2f8436', '#5db648'], top: ['#6cbf4c'], bark: ['#b98a58', '#94683c'], land: '#f3dfae', grass: '#b9b25a', sea: '#6fcbd6', palm: true },
];

// 葉を並べる。a は外向きの角度。
function makeLeaves(list, colors) {
  const shape = new THREE.Shape();
  shape.moveTo(0, 0);
  shape.quadraticCurveTo(0.42, 0.45, 0, 1.1);
  shape.quadraticCurveTo(-0.42, 0.45, 0, 0);
  const geo = new THREE.ShapeGeometry(shape, 6);
  geo.rotateX(Math.PI / 2); // +z 向きに寝かせる
  const mesh = new THREE.InstancedMesh(geo, new THREE.MeshLambertMaterial({ side: THREE.DoubleSide }), list.length);
  const greens = colors.map((c) => new THREE.Color(c));
  const o = new THREE.Object3D();
  o.rotation.order = 'YXZ';
  list.forEach(({ x, y, z, a, droop, size }, i) => {
    o.position.set(x, y, z);
    o.rotation.set(droop + (i % 3) * 0.08, a, 0);
    o.scale.setScalar(size * (1 + ((i * 7) % 5) * 0.05));
    o.updateMatrix();
    mesh.setMatrixAt(i, o.matrix);
    mesh.setColorAt(i, greens[i % 3]);
  });
  mesh.castShadow = true;
  return mesh;
}

const leafRing = (count, radius, y, droop, size, offset) =>
  Array.from({ length: count }, (_, i) => {
    const a = ((i + offset) / count) * Math.PI * 2;
    return { x: Math.sin(a) * radius, z: Math.cos(a) * radius, y, a, droop, size };
  });

function solid(parts, flatShading = false) {
  const m = new THREE.Mesh(merge(parts), new THREE.MeshLambertMaterial({ vertexColors: true, flatShading }));
  m.castShadow = m.receiveShadow = true;
  return m;
}

// 台の縁から垂れる、先のとがった枝の輪。from〜to は枝の根元(0)から先(1)までの範囲。
function skirt(radius, y, reach, drop, count, turn, from, to) {
  const pos = [];
  const point = (i, side, t) => {
    // 根元では隣とつながり、先へ行くほど細くなる。
    const a = ((i + turn + side * 0.5 * (1 - t)) / count) * Math.PI * 2;
    const r = radius - 0.08 + (reach + 0.08) * t;
    return [Math.sin(a) * r, y - drop * t * t, Math.cos(a) * r];
  };
  for (let i = 0; i < count; i++) {
    const [a, b, c, d] = [point(i, -1, from), point(i, 1, from), point(i, 1, to), point(i, -1, to)];
    pos.push(...a, ...d, ...c, ...a, ...c, ...b);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.computeVertexNormals();
  return g;
}

function makePuffs(y, color) {
  const puff = new THREE.IcosahedronGeometry(1, 1);
  return solid(Array.from({ length: 9 }, (_, i) => {
    const a = (i / 9) * Math.PI * 2;
    return { geo: puff, color, at: [Math.sin(a) * 1.35, y, Math.cos(a) * 1.35], scale: [0.72, 0.4, 0.72] };
  }), true);
}

const RIM = [...leafRing(26, 2.2, 0.08, 0.12, 0.62, 0), ...leafRing(22, 2.05, -0.1, 0.5, 0.85, 0.5)];
const baseDisc = (color) => ({ geo: new THREE.CylinderGeometry(2.52, 2.35, 0.26, 48), color });

const TERRAIN = [
  ({ leaf, top }) => [solid([baseDisc(top[0])]), makeLeaves(RIM, leaf), makePuffs(-0.38, leaf[1])],

  // 雪をかぶったモミの木。3段の棚のまわりに、ぎざぎざの枝を垂らす
  ({ leaf, top }) => {
    const { level } = VIEWS[1];
    const parts = [];
    const fringe = (y, r, reach, drop, n, turn, color) => parts.push(
      { geo: skirt(r, y, reach, drop, n, turn, 0, 0.72), color },
      { geo: skirt(r, y, reach, drop, n, turn, 0.72, 1), color: '#f4fafc' },
    );
    fringe(TOP_Y - 0.6, 2.55, 0.95, 1.1, 20, 0.5, leaf[1]);
    // 3段の棚。下の段に置いた猿の頭が入るよう、棚の下は芯を細くする
    [3.06, 1.86, 0.55].forEach((r, h) => {
      const y = TOP_Y + h * level;
      parts.push({ geo: new THREE.CylinderGeometry(r, r, 0.12, 40), color: top[h % 3], at: [0, y - 0.06, 0] });
      parts.push({ geo: new THREE.CylinderGeometry(r * 0.78, r * 0.86, level - 0.12, 20), color: leaf[1], at: [0, y - 0.12 - (level - 0.12) / 2, 0] });
      const n = Math.max(8, Math.round(r * 7));
      fringe(y - 0.03, r, h ? 0.1 : 0.4, h ? 0.62 : 0.8, n, 0, leaf[h % 2 ? 2 : 0]);
      // 金色の飾り玉
      const balls = Math.round(r * 4.5);
      for (let i = 0; i < balls; i++) {
        const a = ((i + 0.5) / balls) * Math.PI * 2;
        parts.push({ geo: ball, color: i % 2 ? '#ffd34d' : '#fff3c4', at: [Math.sin(a) * (r + 0.05), y - 0.16, Math.cos(a) * (r + 0.05)], scale: [0.08, 0.08, 0.08] });
      }
    });
    const tree3 = solid(parts, true);
    tree3.material.side = THREE.DoubleSide;

    // てっぺんの星。中央の置き場所を囲む
    const shape = new THREE.Shape();
    for (let i = 0; i < 10; i++) {
      const a = Math.PI / 2 + (i * Math.PI) / 5;
      const q = i % 2 ? 0.42 : 0.72;
      shape.lineTo(q * Math.cos(a), q * Math.sin(a));
    }
    const star = new THREE.Mesh(
      new THREE.ExtrudeGeometry(shape, { depth: 0.07, bevelEnabled: false }),
      new THREE.MeshLambertMaterial({ color: '#ffc928', emissive: '#6b4a00' }),
    );
    star.rotation.x = -Math.PI / 2;
    star.position.y = TOP_Y + 2 * level - 0.045;
    star.castShadow = star.receiveShadow = true;
    return [tree3, star];
  },

  // 岩山・くぼ地・離れ島。置き場所ごとの円柱をつなげて地形を作る
  ({ leaf, top, bark }) => {
    const { slots } = STAGES[2];
    const { level } = VIEWS[2];
    const R = 0.64;
    const FLOOR = -1;
    const parts = [];
    const rocks = [];
    const leaves = [];
    slots.forEach(({ x, y, h, island }, i) => {
      const z = -y;
      const ground = TOP_Y + (island ? h : Math.min(h, 0)) * level;
      const bottom = island ? ground - 0.3 : FLOOR;
      const color = island ? top[Math.max(1, h)] : ['#1c5f45', '#2c7a50', top[0]][Math.min(h, 0) + 2];
      parts.push({ geo: new THREE.CylinderGeometry(R, 0.52, ground - bottom, 28), color, at: [x, (ground + bottom) / 2, z] });
      if (!island) {
        for (let k = 1; k <= h; k++) {
          rocks.push({ geo: new THREE.CylinderGeometry(0.53, 0.57, level, 9), color: ['#a89880', '#b8a98f', '#cfc3ae'][k - 1], at: [x, TOP_Y + (k - 0.5) * level, z], rot: [0, i + k, 0] });
        }
        if (h > 0) parts.push({ geo: new THREE.CylinderGeometry(0.49, 0.51, 0.03, 20), color: top[h], at: [x, TOP_Y + h * level + 0.01, z] });
      } else {
        // 幹から離れ島へ伸びる枝
        const from = new THREE.Vector3(0, FLOOR - 0.5, 0);
        const to = new THREE.Vector3(x, bottom + 0.05, z);
        const dir = to.clone().sub(from);
        const e = new THREE.Euler().setFromQuaternion(new THREE.Quaternion().setFromUnitVectors(UP, dir.clone().normalize()));
        const mid = from.add(to).multiplyScalar(0.5);
        parts.push({ geo: new THREE.CylinderGeometry(0.09, 0.18, dir.length(), 8), color: bark[0], at: mid.toArray(), rot: [e.x, e.y, e.z] });
      }
      // 外周に面した所だけに葉をつける
      for (let k = 0; k < 14; k++) {
        const a = (k / 14) * Math.PI * 2;
        const px = x + Math.sin(a) * 0.8;
        const pz = z + Math.cos(a) * 0.8;
        if (slots.some((t, j) => j !== i && Math.hypot(t.x - px, -t.y - pz) < R)) continue;
        leaves.push({ x: x + Math.sin(a) * 0.5, z: z + Math.cos(a) * 0.5, y: ground - 0.07, a, droop: 0.35, size: 0.5 });
      }
    });
    return [solid(parts), solid(rocks, true), makeLeaves(leaves, leaf), makePuffs(FLOOR - 0.35, leaf[1])];
  },

  // ヤシの木。中央から長い葉を放射状に垂らす
  ({ leaf, top }) => {
    const { level } = VIEWS[3];
    // 葉の軸の高さ。置き場所の高さ（1.15 で1段、3.12 で −1段）を通る曲線
    const spine = (d) => TOP_Y - 0.27 + level * (d < 1.15 ? 1 : 1 - (d - 1.15) / 0.985 - Math.max(0, d - 3.12) * 0.6);
    const parts = [{ geo: new THREE.CylinderGeometry(0.62, 0.4, 0.5, 20), color: leaf[1], at: [0, TOP_Y + level - 0.27, 0] }];
    FRONDS.forEach(({ angle, slots }, i) => {
      const end = slots === 3 ? 3.85 : 2.9;
      const turn = angle + Math.PI / 2; // 手前（+z）を0とする向き
      const place = (d, side, y) => [Math.sin(turn) * d + Math.cos(turn) * side, y, Math.cos(turn) * d - Math.sin(turn) * side];
      const blade = [];
      const fingers = [];
      const width = (d) => 0.47 * Math.min(1, (end - d) / 0.75, 0.55 + d / 2);
      const steps = Math.round((end - 0.3) / 0.13);
      for (let k = 0; k < steps; k++) {
        const [a, b] = [0.3 + (k / steps) * (end - 0.3), 0.3 + ((k + 1) / steps) * (end - 0.3)];
        for (const side of [-1, 1]) {
          const [wa, wb] = [width(a) * side, width(b) * side];
          const mid = [place(a, 0, spine(a) + 0.05), place(b, 0, spine(b) + 0.05)];
          const edge = [place(a, wa, spine(a)), place(b, wb, spine(b))];
          blade.push(...mid[0], ...edge[0], ...edge[1], ...mid[0], ...edge[1], ...mid[1]);
          // 縁から先へ向かって垂れる細い葉
          const reach = 0.3 * Math.min(1, 0.4 + (end - a) / 1.5);
          const tip = place(b + 0.24, wb + reach * side, spine(b) - 0.24);
          fingers.push(...edge[0], ...tip, ...edge[1]);
        }
      }
      const mesh = (pos) => {
        // どの三角形も表が上を向くよう、下向きのものは頂点の順を入れ替える。
        for (let k = 0; k < pos.length; k += 9) {
          const up = (pos[k + 5] - pos[k + 2]) * (pos[k + 6] - pos[k]) - (pos[k + 3] - pos[k]) * (pos[k + 8] - pos[k + 2]);
          if (up < 0) pos.splice(k + 3, 6, ...pos.slice(k + 6, k + 9), ...pos.slice(k + 3, k + 6));
        }
        const g = new THREE.BufferGeometry();
        g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
        g.computeVertexNormals();
        return g;
      };
      parts.push({ geo: mesh(blade), color: i % 2 ? leaf[0] : leaf[2] }, { geo: mesh(fingers), color: i % 2 ? leaf[1] : leaf[0] });
    });
    // 置き場所を支える葉の束
    for (const { x, y, h } of STAGES[3].slots) {
      parts.push({ geo: new THREE.CylinderGeometry(0.46, 0.3, 0.3, 20), color: top[0], at: [x, TOP_Y + h * level - 0.15, -y] });
    }
    // 葉の付け根のあいだにヤシの実
    FRONDS.forEach(({ angle }, i) => {
      const a = angle + Math.PI / 2 + Math.PI / 7;
      const d = i % 2 ? 1.5 : 1.62;
      parts.push({ geo: ball, color: i % 3 ? '#8a5a33' : '#6f4526', at: [Math.sin(a) * d, TOP_Y + level - 0.62, Math.cos(a) * d], scale: [0.25, 0.27, 0.25] });
    });
    const crown = solid(parts);
    crown.material.side = THREE.DoubleSide;
    return [crown];
  },
];

function makeTrunk([bark, ringColor]) {
  const parts = [{ geo: new THREE.CylinderGeometry(0.3, 0.46, TRUNK_H, 12), color: bark, at: [0, TRUNK_H / 2, 0] }];
  for (const [y, r] of [[1.1, 0.44], [2.2, 0.41], [3.3, 0.38], [4.3, 0.35]]) {
    parts.push({ geo: new THREE.TorusGeometry(r, 0.045, 6, 18), color: ringColor, at: [0, y, 0], rot: [Math.PI / 2, 0, 0] });
  }
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 + 0.3;
    parts.push({ geo: ball, color: bark, at: [Math.sin(a) * 0.5, 0.05, Math.cos(a) * 0.5], rot: [0, a, 0], scale: [0.17, 0.2, 0.45] });
  }
  const m = new THREE.Mesh(merge(parts), new THREE.MeshLambertMaterial({ vertexColors: true }));
  m.castShadow = m.receiveShadow = true;
  return m;
}

// ゆるく曲がった、節のあるヤシの幹
function makePalmTrunk([bark, ringColor]) {
  const curve = new THREE.CatmullRomCurve3([[0.9, 0, 0.5], [0.75, 1.4, 0.42], [0.35, 3, 0.2], [0.05, 4.5, 0], [0, TRUNK_H + 0.3, 0]].map((p) => new THREE.Vector3(...p)));
  const parts = [];
  const N = 17;
  for (let i = 0; i < N; i++) {
    const a = curve.getPoint(i / N);
    const b = curve.getPoint((i + 1) / N);
    const e = new THREE.Euler().setFromQuaternion(new THREE.Quaternion().setFromUnitVectors(UP, b.clone().sub(a).normalize()));
    const w = 0.4 - 0.16 * (i / N);
    parts.push({ geo: new THREE.CylinderGeometry(w * 1.12, w * 0.9, a.distanceTo(b) * 1.08, 12), color: i % 2 ? bark : ringColor, at: a.lerp(b, 0.5).toArray(), rot: [e.x, e.y, e.z] });
  }
  return solid(parts);
}

function makeGround({ land: color, grass, sea }) {
  const g = new THREE.Group();
  const land = new THREE.Mesh(new THREE.CircleGeometry(sea ? 5.6 : 60, 48), new THREE.MeshLambertMaterial({ color }));
  land.rotation.x = -Math.PI / 2;
  land.receiveShadow = true;
  const tufts = sea ? 20 : 46;
  const parts = [];
  const blade = new THREE.ConeGeometry(0.07, 0.4, 5);
  for (let i = 0; i < tufts; i++) {
    const a = i * 2.4;
    const r = 1.3 + i * 0.17;
    for (const d of [-0.1, 0, 0.1]) {
      parts.push({ geo: blade, color: grass, at: [Math.sin(a) * r + d, 0.15, Math.cos(a) * r], rot: [0, 0, -d * 4] });
    }
  }
  if (sea) {
    // 砂浜のまわりに波打ち際と海
    for (const [radius, tone, y] of [[60, sea, -0.06], [6.3, '#d8f3f0', -0.03]]) {
      const m = new THREE.Mesh(new THREE.CircleGeometry(radius, 48), new THREE.MeshLambertMaterial({ color: tone }));
      m.rotation.x = -Math.PI / 2;
      m.position.y = y;
      m.receiveShadow = true;
      g.add(m);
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
  sun.position.set(-7, 21, 8.4);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024);
  Object.assign(sun.shadow.camera, { left: -9, right: 9, top: 11, bottom: -9, near: 1, far: 50 });
  sun.shadow.normalBias = 0.04;
  scene.add(sun);

  const tree = new THREE.Group(); // 根元を軸に倒れる
  const crown = new THREE.Group(); // 柱の上端を軸に傾く
  crown.position.y = TRUNK_H;
  tree.add(crown);
  scene.add(tree);

  const padFree = new THREE.MeshLambertMaterial({ color: '#d8ec9a' });
  const padUsed = new THREE.MeshLambertMaterial({ color: '#4a9335' });
  const padGeo = new THREE.CylinderGeometry(0.37, 0.4, 0.08, 24);

  // ステージの部品は最初に使うときに作り、以後は表示を切り替える。
  const built = [];
  function buildStage(i) {
    const look = LOOKS[i];
    const top = new THREE.Group();
    const trunk = (look.palm ? makePalmTrunk : makeTrunk)(look.bark);
    const ground = makeGround(look);
    const solids = TERRAIN[i](look);
    const spots = STAGES[i].slots.map((p) => new THREE.Vector3(p.x, PAD_Y + p.h * VIEWS[i].level, -p.y));
    const discs = spots.map((p) => {
      const m = new THREE.Mesh(padGeo, padFree);
      m.position.copy(p).y -= 0.04;
      m.receiveShadow = true;
      return m;
    });
    top.add(...solids, ...discs);
    crown.add(top);
    tree.add(trunk);
    scene.add(ground);
    return { parts: [top, trunk, ground], solids, spots, discs };
  }

  let stage = 0;
  let preview = false;
  let slotPos = [];
  let pads = [];
  function setStage(i) {
    stage = i;
    built[i] ??= buildStage(i);
    built.forEach((b, k) => b.parts.forEach((o) => { o.visible = k === i; }));
    slotPos = built[i].spots;
    pads = built[i].discs;
  }

  let monkeys = [];
  let ghost = null;
  let ring = null; // 仮置きの足元に出す、重さの輪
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
    const b = balance(placed, stage);
    const maxTilt = THREE.MathUtils.degToRad(VIEWS[stage].tilt);
    const angle = over ? maxTilt * 1.12 : maxTilt * Math.min(1, b.ratio);
    const k = b.moment > 1e-6 ? angle / b.moment : 0;
    tilt.tx = b.x * k;
    tilt.tz = -b.y * k;
    danger = b.ratio;
    const panic = b.ratio >= 0.8;
    for (const m of monkeys) m.userData.body.geometry = monkeyGeometry(m.userData.player, m.userData.size, panic);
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
    if (ghost) crown.remove(ghost, ring);
    ghost = ring = null;
  }

  function fit() {
    const view = VIEWS[stage];
    const tan = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
    const dist = Math.max(1 / camera.aspect, 1.7) * (view.width / (2 * tan)) * zoom;
    const target = new THREE.Vector3(0, preview ? view.title : view.y - (zoom - 1) * 5, 0);
    const pitch = THREE.MathUtils.degToRad(view.pitch);
    camera.position.set(0, target.y + Math.sin(pitch) * dist, Math.cos(pitch) * dist);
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
        const floor = u.home.y;
        const bob = calm.matches ? 0 : danger >= 0.8 ? Math.abs(Math.sin(clock * 9 + u.phase)) * 0.06 : 0;
        const breathe = calm.matches ? 0 : Math.sin(clock * 2.2 + u.phase) * 0.018;
        m.position.y = floor + bob;
        m.scale.set(u.scale * (1 - breathe / 2), u.scale * (1 + breathe), u.scale * (1 - breathe / 2));
      }
    }
    if (ghost) {
      // 小さい猿は軽く跳ね、大ザルはどっしり沈む。台の傾きは変えない。
      const u = ghost.userData;
      u.age += dt;
      const press = calm.matches ? 0 : Math.exp(-u.age * 6) * Math.cos(u.age * 16) * [0, 0.05, 0.12, 0.26][u.size];
      const hop = calm.matches ? 0 : Math.abs(Math.sin(u.age * 5)) * [0, 0.13, 0.06, 0][u.size];
      ghost.position.y = u.home.y + 0.02 + hop;
      ghost.scale.set(u.scale * (1 + press / 2), u.scale * (1 - press), u.scale * (1 + press / 2));
    }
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

    // 盤面を作り直す。続きからの再開にも使う。preview はタイトル用の引いた画角。
    reset(nextStage, placed = [], asPreview = false) {
      for (const j of jobs) j.resolve();
      jobs.clear();
      falling = null;
      tree.quaternion.identity();
      setStage(nextStage);
      for (const m of monkeys) m.removeFromParent();
      monkeys = [];
      clearGhost();
      for (const p of pads) p.material = padFree;
      placed.forEach(addMonkey);
      preview = asPreview;
      zoom = zoomTarget = preview ? 1.4 : 1;
      fit();
      setTiltTarget(placed);
      Object.assign(tilt, { x: tilt.tx, z: tilt.tz, vx: 0, vz: 0 });
    },

    // タップ位置に最も近い空き場所。遠ければ null。
    pick(x, y, isFree) {
      let best = null;
      let bestD = Math.max(30, size.w / 11);
      slotPos.forEach((_, i) => {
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
      ghost.userData.home = slotPos[slot];
      ghost.userData.age = 0;
      ring = new THREE.Mesh(ringGeos[s], ringMat);
      ring.position.copy(slotPos[slot]).y += 0.02;
      crown.add(ghost, ring);
    },
    clearGhost,

    // 最後の1匹を落とし、傾きが落ち着くまで待つ。
    async drop(placed, over, onLand) {
      clearGhost();
      const m = addMonkey(placed.at(-1));
      const u = m.userData;
      u.busy = true;
      await run(0.32, (p) => { m.position.y = u.home.y + 2.6 * (1 - p * p); });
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
