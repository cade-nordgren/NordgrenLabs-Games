// Lowdown screens. The Worker holds the game (server/lowdown.js); this page draws the view it sends for this seat
// (face-down values are null) and sends actions through Bomb's net.js, the only code that talks to the server.
import { createNet, browserAuth, reasonText } from '../../bomb/ui/net.js';
import { winners, SIZE, COLS, MIN } from '../engine/rules.js';

const $ = id => document.getElementById(id);
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const num = v => Number.isFinite(+v) ? +v : 0;
const tone = v => v < 0 ? 'neg' : v === 0 ? 'zero' : v <= 4 ? 'low' : v <= 8 ? 'mid' : 'high';
const an = v => num(v) === 8 || num(v) === 11 ? 'an' : 'a'; // an 8, an 11
const face = (v, cls = '') => `<span class="card ${tone(num(v))} ${cls}" data-v="${num(v)}"><b>${num(v)}</b></span>`;
const store = { get: k => { try { return localStorage.getItem(k); } catch { return null; } }, set: (k, v) => { try { v == null ? localStorage.removeItem(k) : localStorage.setItem(k, v); } catch {} } };
const NAME = 'nl-lowdown-name', ROOM = 'nl-lowdown-room', IN_ROOM = 'nl-lowdown-in-room';
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const REASONS = {
  not_found: 'No table with that code. Check the letters and try again.',
  full: 'That table is full: eight players is the most.',
  too_few_players: 'Two players are needed to deal.',
  illegal: 'That move is not allowed now.',
  stale: 'The table changed. Here it is now.',
};
const why = r => REASONS[r] || reasonText(r);

// Signed out on a development Worker, ?as=alice keeps one person per name (Salad's way), so several tabs can play.
const as = new URLSearchParams(location.search).get('as');
async function auth(fresh) {
  if (window.NL_CONFIG !== null || !as || !/^[a-z0-9]{1,20}$/i.test(as)) return browserAuth(fresh);
  let id = store.get(`nl-lowdown-dev-${as}`);
  if (!UUID.test(id ?? '')) { id = crypto.randomUUID(); store.set(`nl-lowdown-dev-${as}`, id); }
  return { 'X-NL-Dev-Person': id };
}

let V = null, game = null, code = null, busy = false, shownKey = '', openedFor = '';
const net = createNet({
  base: '/api/lowdown/rooms', fetch: (...a) => fetch(...a), auth, doc: document, win: window,
  onView: view => { if (view) { V = view; game = view.game; code = view.room.code; remember(); render(); } },
  onState: s => { $('netNote').textContent = s === 'offline' ? 'Reconnecting…' : ''; },
  // Signed out or no server: the seat is still there, so keep the table to rejoin. 404: it is gone for good.
  onGone: w => home(w ? why(w) : 'That table is gone: everyone left, or it sat idle for a day.', !!w),
});
const memory = () => { try { const r = JSON.parse(store.get(ROOM)); return r && UUID.test(r.id) && /^[A-Z]{6}$/.test(r.code) ? r : null; } catch { return null; } };
function remember() { if (net.room) { store.set(ROOM, JSON.stringify({ id: net.room, code })); try { sessionStorage.setItem(IN_ROOM, net.room); } catch {} } }
function forget() { store.set(ROOM, null); try { sessionStorage.removeItem(IN_ROOM); } catch {} }

const myIdx = () => V?.you ?? -1;
const pname = i => i === myIdx() ? 'You' : (game?.players[i] ?? V?.room.seats[i]?.name ?? `Player ${i + 1}`);

// ---- Home art
$('fan').innerHTML = [[-2, -24], [0, -12], [7, 0], [12, 12], [-1, 24]].map(([v, a]) => face(v).replace('class="card', `style="transform:rotate(${a}deg) translateX(${a * 3}%)" class="card`)).join('');

// ---- Screens
function show(name) {
  for (const s of ['home', 'lobby', 'table']) $(s).hidden = s !== name;
  $('mScores').hidden = name !== 'table';
  $('mHome').hidden = name === 'home';
}
function home(note = '', keep = false) {
  net.close();
  if (!keep) forget();
  V = game = code = null; busy = false;
  if ($('scores').open) $('scores').close();
  keepAwake(false);
  show('home');
  $('homeNote').textContent = note;
  const mem = memory();
  $('rejoinBtn').hidden = !mem;
  if (mem) $('rejoinBtn').textContent = `Back to table ${mem.code}`;
}
function flash(t) { const el = $('table').hidden ? $('lobbySay') : $('say'); el.textContent = t; }

// One action at a time; the server's answer redraws the table (onView).
async function send(action, quiet = false) {
  if (busy || !net.room) return;
  busy = true; render();
  const r = await net.send(action);
  busy = false;
  if (r.left) return home();
  render();
  if (!r.ok && !quiet) flash(why(r.reason));
}

// ---- Home actions
const myName = () => $('myName').value.trim();
$('myName').value = store.get(NAME) || NL.identity()?.displayName?.slice(0, 20) || '';
NL.ready.then(i => { if (!$('myName').value && i?.displayName) $('myName').value = i.displayName.slice(0, 20); });
async function enter(how, body) {
  const name = myName();
  if (!name) { $('homeNote').textContent = 'Enter your name first.'; $('myName').focus(); return; }
  store.set(NAME, name);
  $('newBtn').disabled = true;
  $('homeNote').textContent = '';
  const r = await net[how]({ ...body, name });
  $('newBtn').disabled = false;
  if (!r.ok) $('homeNote').textContent = why(r.reason);
}
$('newBtn').onclick = () => enter('create', {});
$('joinForm').onsubmit = e => {
  e.preventDefault();
  const c = $('joinCode').value.trim().toUpperCase();
  if (!/^[A-Z]{6}$/.test(c)) { $('homeNote').textContent = 'A table code is six letters.'; return; }
  enter('join', { code: c });
};
$('rejoinBtn').onclick = () => { const m = memory(); if (m) net.open(m.id); };

// ---- Lobby
$('startBtn').onclick = () => send({ type: 'START' });
$('lobbyLeave').onclick = () => send({ type: 'LEAVE' });
$('overLeave').onclick = () => { $('scores').close(); send({ type: 'LEAVE' }); };
// Mid-game the seat stays (the others can't play on without it), so this only goes back to the start screen.
$('mHome').onclick = () => { const mid = V?.room.phase === 'game'; home(mid ? 'Your seat is kept. Go back to the table when you are ready.' : '', mid); };

// ---- Table actions
const move = a => send({ type: 'move', ...a });
$('deck').onclick = () => move({ t: 'deck' });
$('discardWrap').onclick = e => { if (e.target.closest('button')) move({ t: 'discard' }); };
$('heldWrap').onclick = e => { if (e.target.closest('#tossBtn')) move({ t: 'toss' }); else if (e.target.closest('#backBtn')) move({ t: 'back' }); else if (e.target.closest('#untossBtn')) move({ t: 'untoss' }); };
$('mine').onclick = e => {
  const b = e.target.closest('button[data-i]'); if (!b || b.disabled) return;
  const i = +b.dataset.i;
  if (game.phase === 'flip') send({ type: 'up', i });
  else if (game.hold) move({ t: 'place', i });
  else if (game.needFlip) move({ t: 'flip', i });
};
$('mScores').onclick = () => openScores(true);
$('nextBtn').onclick = () => { $('scores').close(); send({ type: 'next' }, true); }; // someone else may have dealt it first
$('againBtn').onclick = () => send({ type: 'REMATCH' });
$('mHow').onclick = () => $('rules').showModal();
const showTheme = NL.segmented($('themeSeg'), v => { NL.theme.set(v); showTheme(v); });
$('mSettings').onclick = () => { showTheme(NL.theme.get()); $('settings').showModal(); };
NL.account($('account'));
NL.menu($('menu'));
for (const d of document.querySelectorAll('dialog')) d.addEventListener('click', e => { if (e.target.closest('[data-close]') || e.target === d) d.close(); });

// Keep the screen on while a game is in play: a sleeping phone stops polling (as in Crossix).
let wake = null;
function keepAwake(on) {
  if (!on) { const w = wake; wake = null; w?.then(s => s?.release()).catch(() => {}); return; }
  if (wake || document.hidden || !navigator.wakeLock) return;
  const p = wake = navigator.wakeLock.request('screen').then(
    s => { s.addEventListener('release', () => { if (wake === p) wake = null; }); return s; },
    () => { if (wake === p) wake = null; return null; });
}
document.addEventListener('visibilitychange', () => { if (!document.hidden) keepAwake(V?.room.phase === 'game'); });

// ---- Words
function lastLine(g) {
  const l = g.last; if (!l || (l.t === 'deck' && g.hold && l.p === myIdx())) return ''; // the prompt already says what you drew
  const n = pname(l.p), you = l.p === myIdx();
  let t = {
    deck: `${n} drew from the deck.`,
    discard: `${n} took the ${num(l.c)} from the discard pile.`,
    place: `${n} put ${l.from === 'deck' ? 'a drawn' : 'the'} ${num(l.c)} in place of ${l.was ? an(l.out) : 'a face-down'} ${num(l.out)}.`,
    toss: `${n} discarded ${an(l.c)} ${num(l.c)}.`,
    flip: `${n} discarded ${an(l.c)} ${num(l.c)} and turned over ${an(l.shown)} ${num(l.shown)}.`,
  }[l.t] || '';
  if (l.cleared?.length) t += ` ${l.cleared.length > 1 ? 'Two columns' : 'A column'} cleared!`;
  if (l.ended) t += ` ${you ? "That's all your cards" : 'That was their last card'}: everyone else gets one more turn.`;
  return t;
}
function firstLine(g) {
  const f = g.first; if (!f) return '';
  const n = pname(f.p);
  if (f.why === 'ender') return /* tables saved before every round used the highest pair */ `${n} ended the last round, so ${f.p === myIdx() ? 'you go' : 'they go'} first.`;
  let t = `${n} ${f.p === myIdx() ? 'go' : 'goes'} first with the highest two cards (${num(f.sums?.[f.p])}).`;
  if (f.cuts?.length) t += ' It was a tie, so the tied players cut cards: ' + f.cuts.map(r => r.map(([q, v]) => `${pname(q)} ${num(v)}`).join(', ')).join('; then ') + '.';
  return t;
}

// ---- Render
function render() {
  if (!V) return;
  keepAwake(V.room.phase === 'game');
  if (!game) return renderLobby();
  show('table');
  renderTable();
  const k = `${code}:${game.round}:${game.phase}`;
  if ($('scores').open) { if (openedFor !== k) $('scores').close(); else openScores(true); } // moved on, or new rematch votes
  if ((game.phase === 'scored' || game.phase === 'over') && shownKey !== k) {
    shownKey = k; // let the staggered reveal play before the sheet covers the table
    const wait = matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 1300;
    setTimeout(() => { if (game && `${code}:${game.round}:${game.phase}` === k) openScores(false); }, wait);
  }
}

function renderLobby() {
  show('lobby');
  const seats = V.room.seats, host = V.you === 0;
  $('lobbyCode').textContent = code;
  $('seatList').replaceChildren(...seats.map((s, k) => {
    const li = document.createElement('li'), sp = document.createElement('span');
    sp.textContent = `${k === V.you ? 'You' : s.name}${k === 0 ? ' · host' : ''}`; // names go in as text, never markup
    li.append(sp); return li;
  }));
  $('startBtn').hidden = !host;
  $('startBtn').disabled = seats.length < MIN || busy;
  $('lobbySay').textContent = host ? (seats.length < MIN ? 'Waiting for at least one more player.' : `Ready when you are: ${seats.length} players.`)
    : `Waiting for ${seats[0]?.name || 'the host'} to deal.`;
}

// Motion: a card whose look changed since the last draw gets a one-shot animation (data-m).
// A redraw during it keeps it going with a negative delay, so snapshots arriving mid-animation don't cut it off.
let seen = {}, nextSeen = {}, seenKey = '';
const anims = new Map();
function motion(k, now, pick, delay = 0) {
  const was = seen[k], t = performance.now();
  nextSeen[k] = now;
  const a = was !== undefined && was !== now && pick(was, now);
  if (a) anims.set(k, { a, t: t + delay });
  const m = anims.get(k);
  if (!m || t - m.t > 1500) { anims.delete(k); return ''; } // long enough for the small-board glow
  return ` data-m="${m.a}" style="animation-delay:${Math.round(m.t - t)}ms"`;
}
// Face-down cards carry no value here, so a face-down card turning up is a flip unless the last move swapped a card in there.
const cellPick = (was, now, swapped) => now === 'x' ? 'clr' : was === 'd' && now[0] === 'u' && !swapped ? 'flipin' : now[0] === 'u' ? 'swapin' : '';

function cellHTML(c, i, { mine, can, pi, stagger = 0 }) {
  const up = c.u;
  const l = game.last, swapped = l?.t === 'place' && l.p === pi && l.i === i;
  const m = motion(`g${pi}:${i}`, c.x ? 'x' : up ? 'u' + num(c.c) : 'd', (was, now) => cellPick(was, now, swapped), i * stagger);
  const label = c.x ? 'cleared' : up ? `${num(c.c)}` : 'face down';
  const inner = c.x ? (m ? `<span class="card ${tone(num(c.c))} vanish" data-v="${num(c.c)}"><b>${num(c.c)}</b></span>` : '') : up ? `<b>${num(c.c)}</b>` : '';
  const cls = c.x ? 'gone' : up ? tone(num(c.c)) : 'back';
  const dv = !c.x && up ? ` data-v="${num(c.c)}"` : ''; // corner indices
  return mine
    ? `<button type="button" class="card ${cls}${can ? ' can' : ''}"${dv}${m} data-i="${i}" ${can ? '' : 'disabled'} aria-label="Card ${i + 1}: ${label}">${inner}</button>`
    : `<span class="card ${cls}"${dv}${m} title="${label}">${inner}</span>`;
}

// One redraw at a set time (the turn hand-off, a cleared column closing up); asking again for a later time is a no-op.
let redrawAt = 0;
function redrawIn(ms) {
  const at = performance.now() + ms;
  if (redrawAt > performance.now() && redrawAt <= at) return;
  redrawAt = at; setTimeout(() => { redrawAt = 0; render(); }, ms);
}

// A board without its cleared columns: 4 columns, then 3, and so on. A column stays only while its cards lift away.
function gridHTML(gr, pi, opts) {
  const cells = gr.map((c, i) => cellHTML(c, i, opts(c, i)));
  const t = performance.now(), rows = SIZE / COLS;
  let wait = 0;
  const cols = [...Array(COLS).keys()].filter(j => [...Array(rows).keys()].some(r => {
    const i = r * COLS + j; if (!gr[i].x) return true;
    const m = anims.get(`g${pi}:${i}`), left = m && m.a === 'clr' ? 650 - (t - m.t) : 0;
    if (left > 0) wait = Math.max(wait, left);
    return left > 0;
  }));
  if (wait) redrawIn(wait + 20);
  return { html: [...Array(rows).keys()].flatMap(r => cols.map(j => cells[r * COLS + j])).join(''), n: cols.length };
}

// The move lands first, then the turn passes: for a moment after a move the mover stays highlighted and nobody can act.
const HANDOFF = 450;
let turnWas = null, turnFrom = null, turnAt = -1e9, turnKey = '';

// My cards are as big as the room under the piles allows: three rows of 5:7 cards, 8px apart, as wide as four columns fit.
// iOS home-screen apps open one status bar short (platform.js keeps --short), so the screen height counts it back.
function fitBoard(again) {
  const t = $('table'); if (t.hidden) return;
  const o = $('opps'), os = getComputedStyle(o), oc = Math.min(o.children.length, 4) || 1;
  const ow = o.clientWidth - parseFloat(os.paddingLeft) - parseFloat(os.paddingRight); // 24: a board's padding, border and card gaps
  o.style.setProperty('--oc', oc); o.style.setProperty('--mc', Math.max(10, Math.min(21, Math.floor(((ow - (oc - 1) * 6) / oc - 24) / 4))) + 'px');
  const cs = getComputedStyle(t), who = $('meWho').parentNode;
  const h = innerHeight + (parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--short')) || 0);
  const room = h - ($('mine').getBoundingClientRect().top + scrollY) - who.offsetHeight - 8 - parseFloat(cs.paddingBottom);
  const w = t.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
  const cw = Math.max(40, Math.floor(Math.min((room - 16) / 4.2, (w - 24) / 4, 110))) + 'px';
  if (t.style.getPropertyValue('--cw') !== cw) { t.style.setProperty('--cw', cw); if (!again) fitBoard(true); } // a big change can move what's above, so measure once more
}
addEventListener('resize', () => fitBoard());

function renderTable() {
  const g = game, p = myIdx(), playing = g.phase === 'play', now = performance.now();
  if (turnKey !== code + ':' + g.round || !playing) { turnKey = code + ':' + g.round; turnWas = null; }
  if (playing && turnWas !== null && g.turn !== turnWas) { turnFrom = turnWas; turnAt = now; redrawIn(HANDOFF + 20); }
  if (playing) turnWas = g.turn;
  const handoff = playing && now - turnAt < HANDOFF;
  const turn = handoff ? turnFrom : g.turn, myTurn = playing && !handoff && g.turn === p && !busy;
  const upCount = i => g.grids[i].filter(c => c.u).length; // opening flips are face up in the view
  const lastTurns = g.phase === 'play' && g.ender !== null;
  $('roundInfo').textContent = lastTurns ? `Round ${num(g.round)}` : `Table ${code} · Round ${num(g.round)}`;
  $('lastPill').hidden = !lastTurns; // in the line under my board, so the table doesn't move when last turns start
  if (lastTurns) {
    $('lastPill').textContent = `Last turns · ${num(g.left)} left`;
    $('lastPill').title = `${g.ender === p ? 'You have' : pname(g.ender) + ' has'} turned every card. ${num(g.left)} turn${g.left === 1 ? '' : 's'} left.`;
  }
  if (seenKey !== code + ':' + g.round) { // a new deal: cards come off the deck one at a time, round the table
    seen = {}; seenKey = code + ':' + g.round; anims.clear();
    if (g.phase === 'flip') {
      const n = g.players.length, step = Math.min(25, 900 / (12 * n)), t = performance.now();
      g.grids.forEach((gr, pi) => gr.forEach((_, i) => anims.set(`g${pi}:${i}`, { a: 'deal', t: t + (i * n + pi) * step })));
    }
  }
  const stagger = g.phase === 'scored' || g.phase === 'over' ? 70 : 0; // round-end reveal turns cards one after another
  nextSeen = {};

  // Every board, yours included, in turn order; yours is outlined, the one to move is highlighted.
  // Top right of each: what its face-up cards add up to.
  $('opps').innerHTML = g.players.map((id, i) => {
    const gr = g.grids[i];
    const shown = gr.reduce((s, c) => s + (!c.x && c.u ? num(c.c) : 0), 0);
    const cls = (i === p ? ' self' : '') + (playing && turn === i ? ' on' : '');
    const b = gridHTML(gr, i, () => ({ pi: i, stagger }));
    return `<div class="opp${cls}"><div class="who"><span>${i === p ? 'You' : esc(pname(i))}</span><b title="Face-up cards add up to ${shown}">${shown}</b></div>
      <div class="mini" style="--cols:${b.n}">${b.html}</div></div>`;
  }).join('');

  // Piles
  const top = g.discard.at(-1);
  const canDraw = myTurn && !g.hold && !g.needFlip;
  const canToss = myTurn && g.hold?.from === 'deck' && g.grids[p].some(c => !c.x && !c.u);
  $('deck').disabled = !canDraw; $('deck').classList.toggle('can', canDraw);
  $('deckN').textContent = `Deck · ${num(g.deck)}`;
  const dCan = canDraw && top !== undefined; // tossing a drawn card is only the Discard button, so the pile is never the target
  const pm = motion('pile', g.discard.length, (was, now) => now > was && 'land');
  $('discardWrap').innerHTML = (top === undefined ? '<div class="empty-pile"></div>'
    : `<button type="button" class="card ${tone(num(top))}${dCan ? ' can' : ''}" data-v="${num(top)}"${pm} ${dCan ? '' : 'disabled'} aria-label="Take the ${num(top)} from the discard pile"><b>${num(top)}</b></button>`) + '<span>Discard</span>';
  const hm = motion('hold', g.hold ? g.hold.from : '', (was, now) => !was && (now === 'deck' ? 'flipin' : 'swapin'));
  const canBack = myTurn && g.hold?.from === 'discard';
  const canUntoss = myTurn && g.needFlip && g.last?.t === 'toss' && g.last.p === p; // the drawn card's spot offers it back
  $('heldWrap').innerHTML = canUntoss ? '<div class="empty-pile"></div><button class="btn" id="untossBtn" type="button">Take back</button>'
    : !g.hold ? '' : face(g.hold.c).replace(' data-v=', `${hm} data-v=`)
    + (canToss ? '<button class="btn dark" id="tossBtn" type="button">Discard</button>'
      : canBack ? '<button class="btn" id="backBtn" type="button">Put back</button>'
      : `<span class="lbl">${turn === p ? 'You' : esc(pname(turn))} ${g.hold.from === 'deck' ? 'drew' : 'took'}</span>`);
  $('heldWrap').hidden = $('heldLine').hidden = !g.hold && !canUntoss;

  // My grid
  const mineEl = $('mine'), f = p >= 0 ? upCount(p) : 2;
  if (p >= 0) {
    const gr = g.grids[p];
    const can = c => g.phase === 'flip' ? !c.x && !c.u && f < 2 && !busy
      : myTurn && (g.hold ? !c.x : g.needFlip ? !c.x && !c.u : false);
    const b = gridHTML(gr, p, c => ({ mine: true, can: can(c), pi: p, stagger }));
    mineEl.innerHTML = b.html; mineEl.style.setProperty('--cols', b.n);
    const mine = myTurn || (g.phase === 'flip' && f < 2);
    mineEl.classList.toggle('on', mine);
    if (mine && !$('table').classList.contains('myturn') && navigator.userActivation?.hasBeenActive) navigator.vibrate?.(25); // Android; iOS allows a tick only inside a tap
    $('table').classList.toggle('myturn', mine);
    $('table').classList.toggle('wait', playing && !mine);
    const pts = g.phase === 'scored' || g.phase === 'over' ? g.rounds.at(-1).pts[p] : gr.reduce((s, c) => s + (!c.x && c.u ? num(c.c) : 0), 0);
    $('meWho').textContent = `${g.phase === 'play' || g.phase === 'flip' ? 'Your' : `You ${pts} this round ·`} total ${num(g.totals[p])}`;
  } else { mineEl.innerHTML = ''; $('meWho').textContent = 'You are watching'; }
  seen = nextSeen;

  // Words
  let say = '', small = '';
  if (g.phase === 'flip') {
    const waiting = g.players.map((_, i) => upCount(i) < 2 ? i : -1).filter(i => i >= 0 && i !== p);
    say = p >= 0 && f < 2 ? `Turn over ${f ? 'one more card' : 'two of your cards'}.` : waiting.length ? `Waiting for ${waiting.map(pname).join(', ')} to turn two cards.` : 'Dealing…';
    small = 'Highest two cards goes first.';
  } else if (playing) {
    if (g.turn === p) {
      const t = num(top);
      say = g.needFlip ? 'Turn over a face-down card, or take the card back.'
        : g.hold?.from === 'deck' ? `You drew ${an(g.hold.c)} ${num(g.hold.c)}. Tap a card to swap it in, or discard it.`
        : g.hold ? `Tap one of your cards to swap the ${num(g.hold.c)} in.`
        : `${g.ender !== null ? 'Your last turn' : 'Your turn'}: draw from the deck${top === undefined ? '' : ` or take the ${t}`}.`;
    } else {
      say = `${pname(g.turn)}'s turn.`;
    }
    small = g.n === 0 || (g.n === 1 && g.hold) ? firstLine(g) : lastLine(g);
  } else {
    say = g.phase === 'over' ? `Game over. ${winners(g).map(pname).join(' and ')} ${winners(g).length > 1 || winners(g)[0] === p ? 'win' : 'wins'}!` : 'Round over.';
    small = lastLine(g);
  }
  if (!handoff) $('say').innerHTML = `${esc(say)}<small>${esc(small)}</small>`; // during the hand-off the last prompt stays
  fitBoard();
}

function openScores(manual) {
  const g = game; if (!g) return;
  const p = myIdx(), over = g.phase === 'over', scored = g.phase === 'scored';
  const last = g.rounds.at(-1);
  $('scoresTitle').textContent = over ? 'Game over' : scored ? `Round ${num(g.round)} done` : 'Scores';
  const w = winners(g);
  $('scoresNote').textContent = over ? `${w.map(pname).join(' and ')} ${w.length > 1 || w[0] === p ? 'win' : 'wins'} with ${num(g.totals[w[0]])}.`
    : scored && last ? `${pname(last.ender)} ended the round${last.doubled ? ' but not with the lowest score, so it counts double' : ''}.` : 'First to 100 ends the game. Lowest total wins.';
  const head = `<thead><tr><th>Round</th>${g.players.map((_, i) => `<th>${esc(pname(i))}</th>`).join('')}</tr></thead>`;
  const body = g.rounds.map((r, k) => `<tr><td>${k + 1}</td>${r.pts.map((s, i) => `<td>${num(s)}${r.ender === i && r.doubled ? ' ×2' : ''}</td>`).join('')}</tr>`).join('');
  const foot = `<tfoot><tr><td>Total</td>${g.totals.map((t, i) => `<td class="${over && w.includes(i) ? 'win' : ''}">${num(t)}</td>`).join('')}</tr></tfoot>`;
  $('scoresTable').innerHTML = head + `<tbody>${body || `<tr><td colspan="${g.players.length + 1}" class="note">No rounds yet.</td></tr>`}</tbody>` + foot;
  const voted = V.room.rematch || [];
  $('nextBtn').hidden = !(scored && p >= 0);
  $('againBtn').hidden = !(over && p >= 0);
  $('againBtn').disabled = voted.includes(p) || busy;
  $('againBtn').textContent = voted.includes(p) ? `Waiting for ${g.players.length - voted.length} more` : voted.length ? `Play again (${voted.length} of ${g.players.length})` : 'Play again';
  $('overLeave').hidden = !over;
  openedFor = `${code}:${g.round}:${g.phase}`;
  if (!$('scores').open) $('scores').showModal();
}

// ---- Boot
const link = new URLSearchParams(location.search).get('room');
let again = null;
try { again = sessionStorage.getItem(IN_ROOM); } catch {}
const mem = memory();
home('', true);
if (link && /^[A-Za-z]{6}$/.test(link)) {
  $('joinCode').value = link.toUpperCase();
  if (myName()) enter('join', { code: link.toUpperCase() }); else { $('homeNote').textContent = 'Enter your name, then tap Join.'; $('myName').focus(); }
} else if (mem && again === mem.id) net.open(mem.id); // a reload in the same tab goes straight back

if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js', { scope: '/lowdown/' }).catch(() => {});
