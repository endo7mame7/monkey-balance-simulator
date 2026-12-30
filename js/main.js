import { PLAYERS, SIZE_NAMES, balance, canPlace, createGame, isValidState, nextPlayer, place } from './rules.js';
import { setSound, sfx, unlock } from './sound.js';

const $ = (id) => document.getElementById(id);
const SAVE = 'monkey-balance:game';
const SOUND = 'monkey-balance:sound';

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

function monkeySvg(player, size) {
  const px = { 1: 26, 2: 36, 3: 46 }[size];
  const c = PLAYERS[player].color;
  return `<svg width="${px}" height="${px}" viewBox="0 0 48 48" aria-hidden="true">
    <circle cx="6" cy="25" r="6" fill="${c}"/><circle cx="42" cy="25" r="6" fill="${c}"/>
    <circle cx="6" cy="25" r="3" fill="#ffe3bd"/><circle cx="42" cy="25" r="3" fill="#ffe3bd"/>
    <circle cx="24" cy="24" r="19" fill="${c}"/>
    <ellipse cx="24" cy="29" rx="14" ry="11.5" fill="#ffe3bd"/>
    <circle cx="18.5" cy="25.5" r="2.3" fill="#33211a"/><circle cx="29.5" cy="25.5" r="2.3" fill="#33211a"/>
    <path d="M19 33q5 4 10 0" fill="none" stroke="#33211a" stroke-width="2" stroke-linecap="round"/></svg>`;
}

let scene;
let state = null;
let phase = 'title'; // title | handoff | aim | busy | result
let selected = null;

function setPhase(next) {
  phase = next;
  document.body.dataset.phase = next;
}

function setPlayer(el, p) {
  el.style.setProperty('--player', PLAYERS[p].color);
}

function renderHud() {
  const { turn, current, next, placed, status } = state;
  const upcoming = nextPlayer(state);
  setPlayer($('turn'), turn);
  $('turn').innerHTML = `${markSvg(turn)}<span>${PLAYERS[turn].name}の番</span>`;
  $('now').innerHTML = `${monkeySvg(turn, current)}<b>${SIZE_NAMES[current]}</b>`;
  // 満席まで残り1匹なら、次の猿は来ない。
  const hasNext = status === 'playing' && placed.length < 18;
  $('next').innerHTML = hasNext ? `${monkeySvg(upcoming, next)}<b>${SIZE_NAMES[next]}</b>` : '<b>なし</b>';
  $('next-label').textContent = hasNext ? `次（${PLAYERS[upcoming].name}）` : '次';
}

function select(slot) {
  selected = slot;
  $('place').disabled = slot === null;
  $('hint').textContent = slot === null ? '置く場所をタップ' : '別の場所をタップで選び直し';
  if (slot === null) scene.clearGhost();
  else scene.showGhost(slot, state.turn, state.current);
}

function handoff() {
  renderHud();
  select(null);
  setPlayer($('handoff'), state.turn);
  $('handoff-name').innerHTML = `${markSvg(state.turn)}${PLAYERS[state.turn].name}の番です`;
  setPhase('handoff');
}

function start(players, first) {
  state = createGame(players, first);
  store.set(SAVE, JSON.stringify(state));
  scene.reset();
  handoff();
}

function toTitle() {
  state = null;
  store.remove(SAVE);
  scene.reset();
  setPhase('title');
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
    if (balance(state.placed).ratio >= 0.8) sfx.creak();
  });
  if (state.status === 'playing') handoff();
  else finish();
}

async function finish() {
  setPhase('busy');
  const { status, loser, players, placed } = state;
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
    $('result-text').textContent = '19匹すべて乗りました。';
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
  for (const b of document.querySelectorAll('.sound')) {
    b.addEventListener('click', () => {
      store.set(SOUND, store.get(SOUND) === 'off' ? 'on' : 'off');
      renderSound();
    });
  }
  $('handoff').addEventListener('click', () => {
    if (phase !== 'handoff') return;
    sfx.select();
    setPhase('aim');
  });
  $('stage').addEventListener('pointerup', (e) => {
    if (phase !== 'aim') return;
    const box = e.currentTarget.getBoundingClientRect();
    const slot = scene.pick(e.clientX - box.left, e.clientY - box.top, (i) => canPlace(state, i));
    if (slot === null) return;
    sfx.select();
    select(slot);
  });
  $('place').addEventListener('click', confirmPlace);
  $('again').addEventListener('click', () => phase === 'result' && start(state.players, state.loser ?? undefined));
  $('change').addEventListener('click', () => phase === 'result' && toTitle());

  $('help-open').addEventListener('click', () => $('help').showModal());
  $('quit-open').addEventListener('click', () => $('quit').showModal());
  $('quit').addEventListener('close', () => {
    if ($('quit').returnValue === 'yes' && (phase === 'aim' || phase === 'handoff')) toTitle();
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
  state = load();
  if (!state) return toTitle();
  scene.reset(state.placed);
  if (state.status === 'playing') return handoff();
  renderHud();
  finish();
}

init();
