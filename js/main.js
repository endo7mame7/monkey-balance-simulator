import { PLAYERS, SIZE_NAMES, STAGES, balance, canPlace, createGame, isValidState, nextPlayer, place } from './rules.js';
import { setMusic, setSound, sfx, unlock } from './sound.js';

const $ = (id) => document.getElementById(id);
// 台の形を変えたら番号を上げ、古い配置の試合を読み込まないようにする。
const SAVE = 'monkey-balance:game:4';
const SOUND = 'monkey-balance:sound';
const STAGE = 'monkey-balance:stage';

// プライベートブラウズなどで保存できなくても遊べるようにする。
const store = {
  get(k) { try { return localStorage.getItem(k); } catch { return null; } },
  set(k, v) { try { localStorage.setItem(k, v); } catch { /* 保存なしで続ける */ } },
  remove(k) { try { localStorage.removeItem(k); } catch { /* 同上 */ } },
};

const MARKS = {
  circle: '<circle cx="12" cy="12" r="8"/>',
  triangle: '<path d="M12 3 21.5 20h-19z"/>',
  square: '<path d="M4.5 4.5h15v15h-15z"/>',
  star: '<path d="m12 2 2.9 6.6 7.1.7-5.4 4.7 1.6 7L12 17.3l-6.2 3.7 1.6-7L2 9.3l7.1-.7z"/>',
};
const markSvg = (p) => `<svg class="mark" viewBox="0 0 24 24" aria-hidden="true">${MARKS[PLAYERS[p].mark]}</svg>`;

// 大きさごとに別の猿。scene.js の BREEDS と見た目をそろえる。
const FACES = {
  1: (c) => `<g fill="#fffaf0" stroke="${c}" stroke-width="1.5"><path d="M9 14 0 8l4 9-4 5 5 3-3 7 10-4z"/><path d="m39 14 9-6-4 9 4 5-5 3 3 7-10-4z"/></g>
    <circle cx="24" cy="24" r="18" fill="${c}"/><ellipse cx="24" cy="29" rx="14" ry="10.5" fill="#ffe3bd"/>
    <circle cx="17" cy="25" r="5.5" fill="#33211a"/><circle cx="31" cy="25" r="5.5" fill="#33211a"/>
    <circle cx="19" cy="23" r="1.8" fill="#fff"/><circle cx="33" cy="23" r="1.8" fill="#fff"/>
    <path d="M21 34q3 3 6 0" fill="none" stroke="#33211a" stroke-width="2" stroke-linecap="round"/>`,
  2: (c) => `<circle cx="6" cy="25" r="6" fill="${c}"/><circle cx="42" cy="25" r="6" fill="${c}"/>
    <circle cx="6" cy="25" r="3" fill="#ffe3bd"/><circle cx="42" cy="25" r="3" fill="#ffe3bd"/>
    <circle cx="24" cy="24" r="19" fill="${c}"/><ellipse cx="24" cy="29" rx="14" ry="11.5" fill="#ffe3bd"/>
    <circle cx="18.5" cy="25.5" r="2.3" fill="#33211a"/><circle cx="29.5" cy="25.5" r="2.3" fill="#33211a"/>
    <path d="M19 33q5 4 10 0" fill="none" stroke="#33211a" stroke-width="2" stroke-linecap="round"/>`,
  3: (c) => `<path d="M0 48V41q3-11 14-11h20q11 0 14 11v7z" fill="${c}"/>
    <path d="M24 1q8 0 10 9 6 5 5 15-1 16-15 16T9 25Q8 15 14 10q2-9 10-9z" fill="${c}"/>
    <ellipse cx="24" cy="25" rx="12" ry="8" fill="#6b5148"/><ellipse cx="24" cy="33" rx="12" ry="7.5" fill="#ffe3bd"/>
    <circle cx="19" cy="24" r="2.8" fill="#fff"/><circle cx="29" cy="24" r="2.8" fill="#fff"/>
    <circle cx="19" cy="24" r="1.7" fill="#33211a"/><circle cx="29" cy="24" r="1.7" fill="#33211a"/>
    <path d="M12 21q6-5 12-1 6-4 12 1l-1-5q-11-5-22 0z" fill="${c}"/>
    <circle cx="21.5" cy="30.5" r="1.5" fill="#33211a"/><circle cx="26.5" cy="30.5" r="1.5" fill="#33211a"/>
    <path d="M18 36h12" stroke="#33211a" stroke-width="2" stroke-linecap="round"/>`,
};

function monkeySvg(player, size, zoom = 1) {
  const px = { 1: 30, 2: 36, 3: 46 }[size] * zoom;
  return `<svg width="${px}" height="${px}" viewBox="0 0 48 48" aria-hidden="true">${FACES[size](PLAYERS[player].color)}</svg>`;
}

// 中身の大きさが分からない、バナナの葉の包み。リボンの色で誰の猿かだけを示す。
const wrapSvg = (player) => `<svg class="wrap" viewBox="0 0 48 48" aria-hidden="true">
    <path d="M24 13Q15 8 14 1q8 0 10 8Q26 1 34 1q-1 7-10 12z" fill="#3f8a35"/>
    <path d="M24 11Q42 13 43 30q0 16-19 16T5 30Q6 13 24 11z" fill="#5aa83e"/>
    <path d="M24 11Q13 24 15 45M24 11q11 13 9 34" fill="none" stroke="#3f8a35" stroke-width="2"/>
    <path d="M9 18q15 6 30 0l1.5 4q-16.5 7-33 0z" fill="${PLAYERS[player].color}"/>
    <text x="24" y="40" text-anchor="middle" font-size="19" font-weight="900" fill="#fffaf0">？</text></svg>`;

const wait = (ms) => new Promise((resolve) => { setTimeout(resolve, ms); });

let scene;
let state = null;
let stage = 0;
let phase = 'title'; // title | handoff | reveal | aim | busy | result
let selected = null;

function setPhase(next) {
  phase = next;
  document.body.dataset.phase = next;
}

function setPlayer(el, p) {
  el.style.setProperty('--player', PLAYERS[p].color);
}

// 今の猿は、手番の人が包みを開けるまで隠す。
function renderHud(opened) {
  const { turn, current, placed, status } = state;
  const upcoming = nextPlayer(state);
  setPlayer($('turn'), turn);
  $('turn').innerHTML = `${markSvg(turn)}<span>${PLAYERS[turn].name}の番</span>`;
  $('now').innerHTML = opened ? `${monkeySvg(turn, current)}<b>${SIZE_NAMES[current]}</b>` : wrapSvg(turn);
  // 満席まで残り1匹なら、次の猿は来ない。
  const hasNext = status === 'playing' && placed.length < STAGES[state.stage].slots.length - 1;
  $('next').innerHTML = hasNext ? wrapSvg(upcoming) : '<b>なし</b>';
  $('next-label').textContent = hasNext ? `次（${PLAYERS[upcoming].name}）` : '次';
}

function select(slot) {
  selected = slot;
  $('place').disabled = slot === null;
  // 仮置き中は、ボタンにも大きさを出す。
  $('place').textContent = slot === null ? 'ここに置く' : `${SIZE_NAMES[state.current]}ザルをここに置く`;
  $('hint').textContent = slot === null ? '置く場所をタップ' : '別の場所をタップで選び直し';
  if (slot === null) scene.clearGhost();
  else scene.showGhost(slot, state.turn, state.current);
}

// 5匹目以降に大きく傾いたら緊迫した曲へ、十分に立て直したら元の曲へ戻す。
let tense = false;
function updateBgm() {
  const { ratio } = balance(state.placed, state.stage);
  tense = state.placed.length >= 5 && ratio >= (tense ? 0.5 : 0.7);
  setMusic(tense ? 'tense' : 'calm');
}

function handoff() {
  renderHud(false);
  select(null);
  setPlayer($('handoff'), state.turn);
  $('handoff-name').innerHTML = `${markSvg(state.turn)}${PLAYERS[state.turn].name}の番です`;
  setPhase('handoff');
  updateBgm();
}

// 包みを開けて、猿の大きさを見せる。
async function reveal() {
  const { turn, current } = state;
  sfx.select();
  setPlayer($('reveal'), turn);
  $('reveal').dataset.size = current;
  $('reveal').innerHTML = `${wrapSvg(turn)}<div class="pop">${monkeySvg(turn, current, 3.6)}<strong>${SIZE_NAMES[current]}ザル</strong></div>`;
  setPhase('reveal');
  await wait(450);
  if (phase !== 'reveal') return; // 途中でやめた
  sfx.reveal(current);
  renderHud(true);
  await wait(950);
  if (phase !== 'reveal') return;
  setPhase('aim');
}

function start(players, first) {
  state = createGame(players, stage, first);
  store.set(SAVE, JSON.stringify(state));
  tense = false;
  setMusic('calm', true);
  scene.reset(stage);
  handoff();
}

function toTitle() {
  state = null;
  store.remove(SAVE);
  setMusic(null);
  setPhase('title');
  chooseStage(stage);
}

function chooseStage(i) {
  stage = i;
  store.set(STAGE, i);
  document.querySelectorAll('[data-stage]').forEach((b) => b.setAttribute('aria-pressed', Number(b.dataset.stage) === i));
  $('stage-text').textContent = STAGES[i].text;
  scene.reset(i, [], true);
}

async function confirmPlace() {
  if (phase !== 'aim' || selected === null) return;
  const result = place(state, selected);
  if (!result) return;
  setPhase('busy');
  const { size } = result.placed.at(-1);
  state = result;
  // 演出の前に保存し、再読み込みで置き直せないようにする。
  store.set(SAVE, JSON.stringify(state));
  await scene.drop(state.placed, state.status === 'fallen', () => {
    sfx.land(size);
    if (balance(state.placed, state.stage).ratio >= 0.8) sfx.creak();
    if (state.status === 'playing') updateBgm();
  });
  if (state.status === 'playing') handoff();
  else finish();
}

async function finish() {
  setPhase('busy');
  const { status, loser, players, placed } = state;
  setMusic(null); // 倒れる音と結果の音を聞かせる
  if (status === 'fallen') {
    await scene.fall(() => {
      sfx.crash();
      navigator.vibrate?.([120, 60, 200]);
    });
    const winners = Array.from({ length: players }, (_, i) => i).filter((i) => i !== loser);
    setPlayer($('result'), loser);
    $('result-title').innerHTML = `${markSvg(loser)}${PLAYERS[loser].name}の負け`;
    $('result-text').textContent = `${placed.length}匹目で木が倒れました。${winners.map((i) => PLAYERS[i].name).join('・')}の勝ち！`;
  } else {
    $('result').style.setProperty('--player', '#3d8433');
    $('result-title').textContent = '全員の勝ち！';
    $('result-text').textContent = `${placed.length}匹すべて乗りました。`;
  }
  sfx.result();
  setPhase('result');
}

function renderSound() {
  const on = store.get(SOUND) !== 'off';
  setSound(on);
  for (const b of document.querySelectorAll('.sound')) {
    b.textContent = on ? '音 ON' : '音 OFF';
    b.setAttribute('aria-pressed', on);
  }
}

function bind() {
  addEventListener('pointerup', unlock, true);
  addEventListener('click', unlock, true);

  for (const b of document.querySelectorAll('[data-players]')) {
    b.addEventListener('click', () => phase === 'title' && start(Number(b.dataset.players)));
  }
  $('stages').innerHTML = STAGES.map((s, i) => `<button type="button" data-stage="${i}">${s.name}</button>`).join('');
  for (const b of document.querySelectorAll('[data-stage]')) {
    b.addEventListener('click', () => {
      if (phase !== 'title') return;
      sfx.select();
      chooseStage(Number(b.dataset.stage));
    });
  }
  for (const b of document.querySelectorAll('.sound')) {
    b.addEventListener('click', () => {
      store.set(SOUND, store.get(SOUND) === 'off' ? 'on' : 'off');
      renderSound();
      // ON にしたら、その場で鳴らして確かめられるようにする。
      unlock();
      sfx.land(2);
    });
  }
  $('handoff').addEventListener('click', () => {
    if (phase !== 'handoff') return;
    reveal();
  });
  $('stage').addEventListener('pointerup', (e) => {
    if (phase !== 'aim') return;
    const box = e.currentTarget.getBoundingClientRect();
    const slot = scene.pick(e.clientX - box.left, e.clientY - box.top, (i) => canPlace(state, i));
    if (slot === null) return;
    sfx.preview(state.current);
    select(slot);
  });
  $('place').addEventListener('click', confirmPlace);
  $('again').addEventListener('click', () => phase === 'result' && start(state.players, state.loser ?? undefined));
  $('change').addEventListener('click', () => phase === 'result' && toTitle());

  $('help-open').addEventListener('click', () => $('help').showModal());
  $('quit-open').addEventListener('click', () => $('quit').showModal());
  $('quit').addEventListener('close', () => {
    if ($('quit').returnValue === 'yes' && ['handoff', 'reveal', 'aim'].includes(phase)) toTitle();
    $('quit').returnValue = '';
  });
}

function load() {
  try {
    const s = JSON.parse(store.get(SAVE));
    return isValidState(s) ? s : null;
  } catch {
    return null;
  }
}

async function init() {
  try {
    const { createScene } = await import('./scene.js');
    scene = createScene($('stage'));
  } catch (e) {
    console.error(e);
    setPhase('error');
    return;
  }
  bind();
  renderSound();
  const saved = Number(store.get(STAGE));
  stage = saved in STAGES ? saved : 0;
  state = load();
  if (!state) return toTitle();
  stage = state.stage;
  scene.reset(stage, state.placed);
  if (state.status === 'playing') return handoff();
  renderHud(true);
  finish();
}

init();
