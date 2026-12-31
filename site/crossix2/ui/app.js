// Crossix II screens: Crossix's page on any board. All rules live in ../engine; this file dispatches actions and draws
// state. Nothing here knows a board by name: the board list, the sheet, the dice tray and the rules text all come from
// BOARDS (../engine/boards.js), so a board added there shows up with no change here.
import { BOARDS, boardOf, boardFor, readCode, POINTS, MAX_PLAYERS, MAX_ONLINE, score, standings } from '../engine/boards.js';
import { canMark, sheetView, setsView, canEnd, whiteSum, noPicks, bonusTargets } from '../engine/moves.js';
import { newGame, reduce, validState, rollers, rollWinner } from '../engine/reducer.js';
import { record, undo as undoHist, cleanHist, SAVE_CAP } from '../engine/history.js';
import { laneTag, sheetRules, boardRules, scoringRules, endLine, listOf, orList, cellText } from './text.js';
import { mountDie, showDie } from '../../crossix/ui/dice.js';
import { createNet, browserAuth, reasonText } from '../../bomb/ui/net.js'; // Bomb's long-poll client, pointed at our rooms

const $ = id => document.getElementById(id);
const el = (tag, cls, text) => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text != null) e.textContent = text; // textContent, never innerHTML: names are user input
  return e;
};
const tpl = id => $(id).content.firstElementChild.cloneNode(true);
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const ISO = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?Z$/;
const MODE_WORD = { physical: 'Physical dice', digital: 'Digital dice' };
const newSeed = () => crypto.getRandomValues(new Uint32Array(1))[0] | 0;
// A lane's colour: its id names a colour token (red, yellow, green, blue, purple, orange, teal); any other id still
// gets a colour by its place on the board.
const SPARE = ['#e2353b', '#f1b300', '#2c9d4b', '#1f73da', '#8a4fd0', '#e8711c'];
const laneColour = (ln, l) => `var(--${ln.id}, ${SPARE[l % SPARE.length]})`;
const B = () => boardFor(S.g);

// ---- Per-browser preferences (not game state).
const PREFS = 'nl-crossix2-prefs';
let prefs = { haptics: 'on', picker: 'off', scores: 'live' }; // scores: live (while playing) or end (hidden until the end)
try {
  const p = JSON.parse(localStorage.getItem(PREFS));
  if (p?.haptics === 'off') prefs.haptics = 'off';
  if (p?.picker === 'on') prefs.picker = 'on';
  if (p?.scores === 'end') prefs.scores = 'end';
} catch {}
const savePrefs = () => { try { localStorage.setItem(PREFS, JSON.stringify(prefs)); } catch {} };
// Only after a real tap: Chrome logs an error for vibrate() before any user activation.
// iPhone Safari has no vibrate(); since iOS 18 toggling a switch checkbox gives one system tick, so tap a hidden one.
// shortcut: iOS gets one tick for any pattern, and only inside a tap; revisit if Safari ships vibrate().
const tick = () => {
  const label = document.createElement('label'), input = document.createElement('input');
  input.type = 'checkbox'; input.setAttribute('switch', ''); label.ariaHidden = 'true'; label.style.display = 'none';
  label.append(input); document.head.append(label); label.click(); label.remove();
};
const buzz = p => {
  if (prefs.haptics !== 'on' || navigator.userActivation?.hasBeenActive === false) return;
  if (navigator.vibrate) navigator.vibrate(p); else tick();
};
const narrow = matchMedia('(max-width: 359px)');
// Digital only: with your own dice a tap always crosses off.
const pickerOn = () => S.g?.mode === 'digital' && (prefs.picker === 'on' || narrow.matches);

// ---- State, autosaved on every render. It belongs to whoever was signed in (owner), so a game in progress never
// shows to the next person on this browser. board: the board chosen at setup, remembered for next time.
const KEY = 'nl-crossix2-v1';
const fresh = () => ({ v: 1, owner: NL.person(), names: [], mode: 'physical', board: BOARDS[0].id, g: null, roll: null, hist: [], saveId: null, createdAt: null, sel: 0, compact: false, myName: '' });
let S = fresh();
const me = NL.identity();
try {
  const s = JSON.parse(localStorage.getItem(KEY));
  if (s && s.v === 1 && (!s.owner || s.owner === S.owner)) { // another person's autosave stays unread
    if (Array.isArray(s.names)) S.names = s.names.filter(n => typeof n === 'string').slice(0, MAX_PLAYERS).map(n => n.slice(0, 20));
    if (MODE_WORD[s.mode] || s.mode === 'online') S.mode = s.mode;
    if (typeof s.board === 'string' && boardOf(s.board)) S.board = s.board; // a board since taken off the list falls back
    if (typeof s.myName === 'string') S.myName = s.myName.slice(0, 20);
    S.compact = s.compact === true;
    if (s.g && validState(s.g)) { // stored data is a trust boundary
      S.g = s.g;
      S.hist = cleanHist(s.hist);
      if (UUID.test(s.saveId)) S.saveId = s.saveId;
      if (ISO.test(s.createdAt)) S.createdAt = s.createdAt;
      if (Number.isInteger(s.sel) && s.sel >= 0 && s.sel < s.g.players.length) S.sel = s.sel;
    }
  }
} catch {}
if (me?.displayName && !S.names.length && !S.g) S.names.push(me.displayName.slice(0, 20));
if (me?.displayName && !S.myName) S.myName = me.displayName.slice(0, 20);
// An online game lives on the server: it is never autosaved here, so a reload cannot turn it into a local game.
const save = () => { try { localStorage.setItem(KEY, JSON.stringify(inRoom() ? { ...S, g: null, hist: [] } : S)); } catch {} };
NL.ready.then(i => {
  if (!me && i?.displayName && !S.names.length && !S.g) S.names.push(i.displayName.slice(0, 20));
  if (!me && i?.displayName && !S.myName) S.myName = i.displayName.slice(0, 20);
  if (!S.g) render();
});
NL.account($('account'));

let rolling = false, popMarks = false; // popMarks: animate new crosses only right after a move
// The end-of-game count plays once, right after the move that ended the game; a reload shows the final state.
let revealPending = false, revealing = false, revealToken = 0;
const stopReveal = () => { revealToken++; revealing = revealPending = false; };
// Setting "At the end": no running score shows anywhere until the game is over.
const hideScores = () => prefs.scores === 'end' && S.g?.status === 'playing';

// Digital: the roller. Everyone chooses at once after a roll, so this only marks who rolled and who risks a penalty.
const mover = g => g.turn ? g.turn.active : null;
const fixSel = () => { if (S.g && !(S.sel >= 0 && S.sel < S.g.players.length)) S.sel = 0; };
// Seats in order from `from` (included), for "the next one who still has something to do".
const seatsFrom = (g, from) => [...Array(g.players.length).keys()].map(k => (from + k) % g.players.length);

// Which sheet to show after an action: the roller's after a roll or once the roll is over, the next player still
// choosing after someone taps Done, and in the bonus phase the next player with a free cross waiting (pass-and-play;
// any chip still switches sheets).
function follow(action) {
  const g = S.g, t = g?.turn;
  if (!t || g.status !== 'playing') return fixSel();
  if (t.phase === 'bonus') {
    const next = seatsFrom(g, action?.type === 'bonus' ? action.player : t.active).find(i => g.players[i].bonus.length);
    if (next != null) S.sel = next;
  } else if (action?.type === 'roll' || t.phase === 'roll') S.sel = t.active;
  else if (action?.type === 'done' && action.value !== false) {
    const next = seatsFrom(g, action.player + 1).find(i => !t.done[i]);
    if (next != null) S.sel = next;
  }
  fixSel();
}

// Every game action goes through here: snapshot for undo, reduce, render. Illegal actions change nothing.
// Online: only this seat's tentative picks come here; they stay on this phone, with no undo, until Done sends them.
function change(action) {
  const next = reduce(S.g, action);
  if (next === S.g) return false;
  if (S.g.status === 'playing' && next.status === 'over') revealPending = true;
  if (inRoom()) O.mine = next.turn.picks[O.view.you];
  else S.hist = record(S.hist, S.g);
  S.g = next;
  if (!inRoom()) follow(action);
  popMarks = true;
  render();
  popMarks = false;
  return true;
}
function undo() {
  const u = undoHist(S.hist);
  if (!u) return;
  stopReveal();
  // Show the sheet the undone change was on (a mark, a pick, a free cross or a Done).
  // Undoing a resolve changes every sheet: prefer the one that is choosing again (not done).
  const key = (g, i) => JSON.stringify([g.players[i], g.turn?.picks[i], g.turn?.done[i] ?? false]);
  const diff = u.g.players.map((_, i) => key(u.g, i) !== key(S.g, i));
  let p = diff.findIndex((d, i) => d && !u.g.turn?.done[i]);
  if (p < 0) p = diff.indexOf(true);
  if (p >= 0) S.sel = p;
  S.g = u.g;
  S.hist = u.hist;
  rolling = false;
  fixSel();
  buzz(6);
  render();
}

// A typed board code (Physical on a shuffled board) puts this sheet on the same lanes as another phone's.
const codeAsked = () => S.mode === 'physical' && !!boardOf(S.board)?.shuffle;
const CODE_NOTE = 'Playing on more than one phone? Type the board code from the first phone (it is in Rules) so every sheet matches. Leave it empty for a new board.';
$('boardCode').oninput = () => { $('codeNote').classList.remove('err'); $('codeNote').textContent = CODE_NOTE; };
function start() {
  const names = S.names.map(n => n.trim()).filter(Boolean).slice(0, MAX_PLAYERS);
  if (!names.length) return render();
  const typed = codeAsked() ? $('boardCode').value.trim() : '', code = typed ? readCode(typed) : undefined;
  if (code === null) { $('codeNote').textContent = 'A board code is five letters and numbers. Check it, or leave it empty for a new board.'; $('codeNote').classList.add('err'); return $('boardCode').focus(); }
  $('boardCode').value = '';
  toRoll(S.mode, names, S.board, code);
}
// Play again, Restart and New game roll for who goes first again, on the same board.
function restart() {
  stopReveal();
  toRoll(S.g.mode, S.g.players.map(p => p.name), S.g.board);
}
function begin(mode, names, board, first = 0, rolls = [], code) {
  Object.assign(S, { g: newGame({ board, mode, names, seed: newSeed(), first, rolls, code }), roll: null, hist: [], saveId: null, createdAt: null, sel: first });
  render();
}
// The roll for who goes first, unless there is only one player. Not autosaved: a reload goes back to setup.
function toRoll(mode, names, board, code) {
  if (names.length < 2) return begin(mode, names, board, 0, [], code);
  Object.assign(S, { g: null, names, mode, roll: { dice: mode, mode, names, board, code, rounds: [], cur: names.map(() => null) }, hist: [], saveId: null, createdAt: null, sel: 0 });
  render();
}
function toSetup() {
  stopReveal();
  Object.assign(S, { g: null, roll: null, hist: [], saveId: null, createdAt: null, sel: 0 });
  rolling = false;
  render();
  refreshSaves();
}

// ---- Saved games, through NL.saves. put() writes to this browser at once and uploads in the background.
async function saveGame() {
  const now = new Date().toISOString();
  if (!S.saveId) Object.assign(S, { saveId: crypto.randomUUID(), createdAt: now }); // before any await, so a double tap updates one record
  if (!S.createdAt) S.createdAt = (await NL.saves.get(S.saveId).catch(() => null))?.createdAt || now;
  return NL.saves.put({
    schemaVersion: 1, id: S.saveId, game: 'crossix2', personPublicId: NL.person(),
    title: listOf(S.g.players.map(p => p.name)), status: S.g.status === 'over' ? 'finished' : 'in_progress',
    createdAt: S.createdAt, updatedAt: now,
    state: { g: S.g, hist: S.hist.slice(-SAVE_CAP), sel: S.sel },
  });
}
// Saves the current game; on failure says so in the sheet's note and returns false.
async function saveNow(noteEl) {
  let saved;
  try { saved = await saveGame(); } catch { noteEl.textContent = 'Could not save on this device.'; return false; }
  shown = NL.saves.cached('crossix2') || [saved, ...(shown || []).filter(x => x.id !== saved.id)];
  loadingSaves = false;
  return true;
}
const okRecord = r => !!r && validState(r.state?.g);
async function resume(id) {
  const r = await NL.saves.get(id).catch(() => null); // a signed-in save can fail to load when the server is unreachable
  if (!okRecord(r)) { savesNote = 'Could not open that save. Check your connection and try again.'; return drawSaves(); }
  const g = r.state.g;
  Object.assign(S, { g, hist: cleanHist(r.state.hist), saveId: r.id, createdAt: r.createdAt, mode: g.mode, names: g.players.map(p => p.name),
    sel: Number.isInteger(r.state.sel) && r.state.sel >= 0 && r.state.sel < g.players.length ? r.state.sel : 0 });
  fixSel();
  render();
}
function saveStatus(g) {
  const b = boardFor(g), top = standings(b, g.players)[0];
  if (g.status === 'over') return `${b.name}, finished, ${g.players[top.i].name} ${top.total}`;
  return `${b.name}, ${MODE_WORD[g.mode].toLowerCase()}${g.turn ? `, turn ${g.turn.n}` : ''}`;
}

let shown = NL.saves.cached('crossix2'), loadingSaves = !shown, savesNote = '';
const newestFirst = (a, b) => b.updatedAt.localeCompare(a.updatedAt);
const NOT_SYNCED = { save_limit: 'Not synced: 200 saves is the limit, delete one', too_large: 'Not synced: too large to upload', refused: 'Not synced: the server refused it' };
async function refreshSaves() {
  try {
    shown = await NL.saves.list('crossix2');
    savesNote = '';
  } catch {
    savesNote = shown ? 'Could not reach the server. Showing the last known list.' : 'Could not load saved games.'; // never invent an empty list
  }
  loadingSaves = false;
  drawSaves();
}
addEventListener('nl-saves', () => { if (!S.g) refreshSaves(); });
const OPEN_KEY = 'nl-crossix2-saved-open';
try { $('savedGroup').open = sessionStorage.getItem(OPEN_KEY) === '1'; } catch {}
$('savedGroup').ontoggle = () => { try { sessionStorage.setItem(OPEN_KEY, $('savedGroup').open ? '1' : '0'); } catch {} };

function drawSaves() {
  const recs = (shown || []).filter(okRecord), group = $('savedGroup');
  group.hidden = !loadingSaves && !savesNote && !recs.length;
  group.setAttribute('aria-busy', loadingSaves);
  $('savedSummary').replaceChildren('Saved games', loadingSaves ? el('span', 'skeleton count') : recs.length ? ` (${recs.length})` : '');
  $('savedNote').textContent = savesNote;
  $('savedNote').hidden = !savesNote;
  if (savesNote && !shown) {
    const retry = el('button', 'btn', 'Try again');
    retry.onclick = () => { loadingSaves = true; savesNote = ''; drawSaves(); refreshSaves(); };
    $('saves').replaceChildren(retry);
    return;
  }
  const skeleton = () => { const li = el('li', 'loading'); li.append(el('span', 'skeleton line')); return li; };
  $('saves').replaceChildren(...(loadingSaves ? [skeleton(), skeleton()] : recs.map(saveRow)));
}

// Two taps in place: the first arms the button until the second tap, a tap anywhere else, or 4 seconds.
// Not focus and blur: Safari on iOS drops focus from a tapped button before the second tap's click arrives.
function twoTap(btn, label, armed, ready, run) {
  let disarm = null;
  const arm = on => {
    disarm?.();
    disarm = null;
    label(on);
    if (!on) return;
    const away = e => { if (!btn.contains(e.target)) arm(false); };
    const timer = setTimeout(() => arm(false), 4000);
    document.addEventListener('pointerdown', away, true);
    disarm = () => { clearTimeout(timer); document.removeEventListener('pointerdown', away, true); };
  };
  btn.onclick = () => {
    if (!disarm && armed()) return arm(true);
    arm(false);
    if (ready()) run();
  };
  arm(false);
  return arm;
}

function saveRow(r) {
  const li = el('li'), open = el('button', 'resume'), del = el('button');
  const when = new Date(r.updatedAt).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
  const sync = r.pending ? ` · ${NOT_SYNCED[r.pending] || 'Not synced yet'}` : '';
  open.append(el('strong', '', r.title), el('span', '', `${saveStatus(r.state.g)} · ${when}${sync}`));
  open.onclick = () => resume(r.id);
  twoTap(del, on => {
    del.className = on ? 'btn danger' : 'circle remove';
    del.replaceChildren(on ? 'Delete' : tpl('xIcon'));
    del.setAttribute('aria-label', on ? `Confirm delete ${r.title}` : `Delete ${r.title}`);
  }, () => true, () => true, () => removeSave(r));
  li.append(open, del);
  return li;
}
async function removeSave(r) {
  shown = (shown || []).filter(x => x.id !== r.id);
  savesNote = '';
  drawSaves();
  try {
    await NL.saves.remove(r.id);
    shown = (shown || []).filter(x => x.id !== r.id);
  } catch {
    shown = [...(shown || []).filter(x => x.id !== r.id), r].sort(newestFirst);
    savesNote = 'Could not delete that save. Check your connection and try again.';
  }
  drawSaves();
}

// ---- Board cards: one per board in BOARDS, with its name, one line and a small picture of its lanes (stars gold,
// a risky lane striped). onPick null: shown, not chosen (a guest in a room sees the host's pick).
function miniLanes(b) {
  const box = el('div', 'mini');
  box.setAttribute('aria-hidden', 'true');
  b.lanes.forEach((ln, l) => {
    const row = el('i', ln.risky ? 'risky' : '');
    row.style.setProperty('--lane', laneColour(ln, l));
    shortLane(row, b, ln);
    row.style.gridTemplateColumns = ln.lock ? `repeat(${ln.nums.length - 1}, minmax(0, 1fr)) minmax(0, 1.8fr)` : `repeat(${ln.nums.length}, minmax(0, 1fr))`;
    row.append(...ln.nums.map((_, i) => el('b', ln.stars.includes(i) ? 's' : ln.lock && i === ln.nums.length - 1 ? 'k' : '')));
    box.append(row);
  });
  if (b.sets) { // a sets board: a strip of gold dots, one per number
    const row = el('i', 'sets');
    row.style.gridTemplateColumns = `repeat(${b.lanes[0].nums.length}, minmax(0, 1fr))`;
    row.append(...b.lanes[0].nums.map(() => el('b', 's')));
    box.append(row);
  }
  return box;
}
function boardCard(b, chosen, onPick) {
  const card = el(onPick ? 'button' : 'div', 'bd'), words = el('div');
  words.append(el('strong', '', b.name), el('span', '', b.blurb));
  card.append(miniLanes(b), words);
  if (onPick) {
    card.setAttribute('aria-pressed', chosen);
    card.disabled = busy;
    card.onclick = () => { if (!chosen) { buzz(8); onPick(b.id); } };
  }
  return card;
}
function drawBoards(box, chosenId, onPick) {
  const list = onPick ? BOARDS : BOARDS.filter(b => b.id === chosenId);
  box.replaceChildren(...list.map(b => boardCard(b, b.id === chosenId, onPick)));
}

// ---- Online (docs/plans/crossix2-engine-contract.md). The server holds the game and rolls; this phone keeps the room
// it is in (to offer a rejoin), the server's view for its seat, and its own tentative picks (O.mine) until Done.
const ROOM = 'nl-crossix2-room', IN_ROOM = 'nl-crossix2-in-room';
const REASONS = {
  full: 'That room is full: eight players is the most.', not_your_turn: 'It is not your roll.',
  not_away: 'They are back, so they can play their own turn.', not_started: 'The game has not started.',
  stale: 'That roll is over. Here is the table now.', illegal: 'That is not allowed now.',
  not_host: 'Only the host can change the board.', started: 'The game has started, so the board is fixed.', board: 'That board is not on offer.',
};
const why = r => REASONS[r] || reasonText(r);
let O = { view: null, mine: null, error: '', notice: '', net: 'ok' }, busy = false;
const inRoom = () => !!O.view;
const net = createNet({
  base: '/api/crossix2/rooms', fetch: (...a) => fetch(...a), auth: browserAuth, doc: document, win: window,
  onView: adoptView,
  onState: s => { O.net = s; render(); },
  // Signed out or no server: the seat is still there, so keep the room to rejoin. 404: the room is gone for good.
  onGone: w => leaveRoom(w ? why(w) : 'That room is gone: everyone left, or it was idle for a day.', !!w),
});
const roomMemory = () => { try { const r = JSON.parse(localStorage.getItem(ROOM)); return r && UUID.test(r.id) && /^[A-Z]{6}$/.test(r.code) ? r : null; } catch { return null; } };
const remember = r => { try { localStorage.setItem(ROOM, JSON.stringify(r)); sessionStorage.setItem(IN_ROOM, r.id); } catch {} };
const forgetRoom = () => { try { localStorage.removeItem(ROOM); sessionStorage.removeItem(IN_ROOM); } catch {} };
function leaveRoom(message = '', keep = false) {
  net.close();
  if (!keep) forgetRoom();
  stopReveal();
  O = { view: null, mine: null, error: message, notice: '', net: 'ok' };
  Object.assign(S, { g: null, roll: null, sel: 0 });
  rolling = false;
  render();
}

// The phone's copy of the game: the view with this seat's tentative picks, and none for the others (hidden until the
// roll resolves; nothing here reads them). Seed and rng never come from the server and are never used here.
function gameOf(v) {
  const t = v.game.turn;
  const picks = t.phase === 'choose' ? t.picks.map((k, i) => i === v.you ? O.mine ?? k ?? noPicks() : noPicks()) : [];
  return { ...v.game, seed: 0, rng: 0, turn: { ...t, picks } };
}
function adoptView(view) {
  if (!view) return;
  const was = O.view?.game, g = view.game, t = g?.turn, sameRoll = was?.turn?.phase === 'choose' && was.turn.n === t?.n;
  // By seat id, not name: two players can share a name. The notice shows until the next view.
  const left = (O.view?.room.seats || []).filter(s => !view.room.seats.some(x => x.id === s.id)).map(s => s.name);
  O.notice = left.length ? `${listOf(left)} left.` : '';
  O.view = view;
  remember({ id: view.room.id, code: view.room.code });
  if (!g) { stopReveal(); Object.assign(S, { g: null, roll: null, sel: 0 }); return render(); }
  // Everyone taps Roll for who goes first (the roll page); once decided, it stays up here until Start game.
  if (g.rollOff) {
    stopReveal();
    const o = g.rollOff;
    Object.assign(S, { g: null, sel: view.you, roll: { online: true, dice: 'digital', mode: 'digital', names: o.names, board: view.room.board, rounds: o.rounds, cur: o.cur } });
    return render();
  }
  if (was?.rollOff) S.roll = { ...S.roll, names: g.players.map(p => p.name), rounds: g.rolls || [], cur: g.players.map(() => null) };
  // A new roll or a reopened Done: start from what the server holds (nothing, or the picks sent with Done).
  if (t.phase !== 'choose' || !sameRoll || t.done[view.you]) O.mine = t.phase === 'choose' ? t.picks[view.you] : null;
  if (!was || was.rollOff) { stopReveal(); S.sel = view.you; } // joined, or the roll for first just ended
  if (was?.status === 'playing' && g.status === 'over') revealPending = true;
  const spinNow = was && t.phase === 'choose' && !sameRoll;
  if (spinNow) Object.assign(S, { sel: view.you, roll: null }); // everyone starts on their own sheet
  // A free cross of your own to take: your sheet comes up (the bonus phase starts, or yours arrives).
  if (t.phase === 'bonus' && g.players[view.you]?.bonus.length && !(was?.turn?.phase === 'bonus' && was.players[view.you]?.bonus.length)) S.sel = view.you;
  S.g = gameOf(view);
  fixSel();
  if (spinNow) return spin();
  popMarks = !!was?.turn && (was.turn.n !== t.n || was.turn.phase !== t.phase);
  render();
  popMarks = false;
}

async function onlineSend(action) {
  if (busy) return false;
  busy = true;
  O.error = '';
  const r = await net.send(action);
  busy = false;
  if (!r.ok) O.error = why(r.reason);
  render();
  return r.ok;
}
async function enterRoom(kind) {
  const name = S.myName.trim();
  if (!name) { O.error = 'Enter your name first.'; render(); $('meName').focus(); return; }
  if (busy) return;
  busy = true; O.error = ''; render();
  const r = kind === 'create' ? await net.create({ name, board: S.board }) : await net.join({ code: $('joinCode').value.trim().toUpperCase(), name });
  busy = false;
  O.error = r.ok ? '' : r.reason === 'not_found' && kind === 'join' ? 'No room with that code. Check the letters and try again.' : why(r.reason);
  render();
}
// Leaving the lobby or a finished game frees the seat on the server, so nobody waits for this player.
async function leaveSeat() {
  if (busy) return;
  busy = true;
  const r = await net.send({ type: 'LEAVE' });
  busy = false;
  if (r.ok || r.reason === 'not_found') leaveRoom();
  else { O.error = why(r.reason); render(); }
}

function renderOnlineSetup() {
  const mem = roomMemory();
  $('onlineNote').textContent = O.error;
  $('onlineNote').hidden = !O.error;
  $('rejoinBox').hidden = !mem;
  if (mem) $('rejoinNote').textContent = `You were in room ${mem.code}. Your seat is kept while the game lasts.`;
  if (document.activeElement !== $('meName')) $('meName').value = S.myName;
  for (const id of ['create', 'join', 'rejoin']) $(id).disabled = busy;
}
$('meName').oninput = () => { S.myName = $('meName').value; save(); };
$('create').onclick = () => enterRoom('create');
// A Samsung keyboard adds a space after a word; codes are capitals only.
$('joinCode').oninput = () => { const i = $('joinCode'), v = i.value.replace(/\s/g, '').toUpperCase(); if (v !== i.value) i.value = v; };
$('joinRow').onsubmit = e => {
  e.preventDefault();
  if (!/^[A-Za-z]{6}$/.test($('joinCode').value.trim())) { O.error = 'A room code is six letters.'; render(); return; }
  enterRoom('join');
};
$('rejoin').onclick = () => { const m = roomMemory(); if (m) { O.error = ''; net.open(m.id); } };
$('forget').onclick = () => { forgetRoom(); render(); };

function renderLobby() {
  const v = O.view, r = v.room, host = v.you === r.host, n = r.seats.length;
  $('roomCode').textContent = r.code;
  $('roomCode').setAttribute('aria-label', `Room code ${[...r.code].join(' ')}`);
  $('seatCount').textContent = `${n} of ${MAX_ONLINE} seated`;
  // The host picks the board here; everyone else sees it, so nobody starts on a board they did not expect.
  $('lobbyBoardNote').textContent = host ? 'You choose' : `${r.seats[r.host]?.name || 'The host'} chooses`;
  drawBoards($('lobbyBoards'), r.board, host ? id => onlineSend({ type: 'setBoard', board: id }) : null);
  const rows = r.seats.map((s, i) => {
    const li = el('li'), name = el('strong', '', s.name);
    if (i === v.you) name.append(el('span', '', ' (you)'));
    else if (!s.connected) li.classList.add('off');
    li.append(el('span', 'seat', i + 1), name, el('span', 'pill', i === r.host ? 'Host' : s.connected ? 'Ready' : 'Away'));
    return li;
  });
  if (n < MAX_ONLINE) {
    const li = el('li');
    li.append(el('span', 'seat open'), el('span', 'note', `Waiting for a player${n < MAX_ONLINE - 1 ? `, ${MAX_ONLINE - n} seats open` : ''}`));
    li.lastChild.style.margin = '0';
    rows.push(li);
  }
  $('lobbySeats').replaceChildren(...rows);
  $('startRoom').hidden = !host;
  $('startRoom').disabled = busy || n < 2;
  $('startRoom').textContent = n < 2 ? 'Waiting for players' : `Start game with ${n}`;
  $('lobbyWait').hidden = host;
  $('lobbyWaitText').textContent = `Waiting for ${r.seats[r.host]?.name || 'the host'} to start`;
  $('lobbyErr').textContent = O.error || O.notice;
  $('lobbyErr').classList.toggle('err', !!O.error);
  $('lobbyErr').hidden = !$('lobbyErr').textContent;
}
$('startRoom').onclick = () => onlineSend({ type: 'START' });
$('leaveLobby').onclick = leaveSeat;
const roomLink = () => `${location.origin}${location.pathname.replace(/index\.html$/, '')}?room=${O.view.room.code}`;
const shareNote = text => { $('shareNote').textContent = text; $('shareNote').hidden = false; };
$('share').onclick = async () => {
  const url = roomLink();
  try {
    if (navigator.share) { await navigator.share({ title: 'Crossix II', text: `Join my Crossix II game: room ${O.view.room.code}`, url }); return; }
    await navigator.clipboard.writeText(url);
    shareNote('Link copied.');
  } catch (e) { if (e?.name !== 'AbortError') shareNote(`Copy this link: ${url}`); }
};
$('copy').onclick = async () => {
  try { await navigator.clipboard.writeText(O.view.room.code); shareNote('Code copied.'); } catch { shareNote(`The code is ${O.view.room.code}.`); }
};

// Anyone's way past a phone that has gone quiet (the server allows it after a minute unseen), so a dead host phone
// cannot stall the game: roll for that player, end their choice with nothing crossed, or put their free cross on its
// first target. No timers and no kicking.
function renderSkips() {
  const v = O.view, g = S.g, t = g.turn, box = $('skips');
  const waits = i => t.phase === 'roll' ? i === t.active : t.phase === 'bonus' ? g.players[i].bonus.length > 0 : !t.done[i];
  const who = inRoom() && g.status === 'playing' && !rolling
    ? v.room.seats.map((s, i) => i).filter(i => i !== v.you && !v.room.seats[i].connected && waits(i)) : [];
  box.replaceChildren(...who.map(i => {
    const b = el('button', 'btn', `Skip ${v.room.seats[i].name}`);
    b.disabled = busy;
    b.onclick = () => onlineSend({ type: 'skip', seat: i });
    return b;
  }));
  box.hidden = !who.length;
}

// ---- The sheet, built for the game's board when it first shows (and again only when the board changes); render()
// only updates it, so focus stays put. Every lane, cell, die slot and penalty box comes from the board's data.
let built = null, laneEls = [], cellEls = [], tagEls = [], penEls = [], eqEls = null, dieEls = [];
function buildSheet(b) {
  if (built === b.id) return;
  built = b.id;
  if ($('picker').open) $('picker').close();
  laneEls = []; cellEls = []; tagEls = [];
  $('lanes').replaceChildren();
  $('lanes').style.setProperty('--rows', b.lanes.length);
  b.lanes.forEach((ln, l) => {
    const row = el('div', ln.risky ? 'lane risky' : 'lane'), tag = el('span', 'tag');
    row.style.setProperty('--lane', laneColour(ln, l));
    // Plain cells share the width; the last number with its lock gets a wider cell (crossing it counts twice).
    const n = ln.nums.length;
    row.style.gridTemplateColumns = ln.lock ? `repeat(${n - 1}, minmax(0, 1fr)) minmax(0, 1.8fr)` : `repeat(${n}, minmax(0, 1fr))`;
    shortLane(row, b, ln);
    row.setAttribute('role', 'group');
    tag.hidden = true;
    tag.setAttribute('aria-hidden', 'true'); // its words are in the lane's label
    row.append(tag);
    cellEls[l] = ln.nums.map((_, i) => {
      const c = el('button', ln.lock && i === n - 1 ? 'cell lock' : 'cell');
      c.onclick = () => tapCell(l, i);
      row.append(c);
      return c;
    });
    row.onclick = () => { if (row.classList.contains('pickable')) openPicker(l); }; // cells ignore pointers in picker mode
    row.onkeydown = e => { if (row.classList.contains('pickable') && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); openPicker(l); } };
    $('lanes').append(row);
    laneEls.push(row);
    tagEls.push(tag);
  });
  // Points by crosses, up to the most a lane on this board can hold (its numbers, plus one for a lock).
  const most = Math.max(...b.lanes.map(ln => ln.nums.length + (ln.lock ? 1 : 0)));
  $('points').style.gridTemplateColumns = `repeat(${most}, minmax(0, 1fr))`;
  $('points').replaceChildren(...POINTS.slice(1, most + 1).map((_, k) => el('span', 'h', `${k + 1}x`)), ...POINTS.slice(1, most + 1).map(p => el('span', '', p)));
  $('penEach').textContent = `−${b.penalty} each`;
  penEls = Array.from({ length: b.maxPenalties }, (_, k) => {
    const btn = el('button', 'pbox');
    btn.onclick = () => {
      const g = S.g, p = g.players[S.sel];
      // Digital: the roller ticks or unticks this turn's penalty (applied when the roll resolves). Physical: add or remove one.
      const add = g.turn ? !g.turn.picks[S.sel]?.penalty : k >= p.penalties;
      if (change({ type: 'penalty', player: S.sel, add })) buzz(20);
    };
    return btn;
  });
  $('penBoxes').replaceChildren(...penEls);
  const box = (c, label) => { const s = el('span', 't'); if (c) s.style.setProperty('--c', c); s.setAttribute('aria-label', label); return s; };
  const parts = b.lanes.map((ln, l) => box(laneColour(ln, l), ln.name));
  const pen = box(null, 'Penalties'), total = el('span', 't total'), sets = b.sets ? box('var(--free)', 'Sets') : null;
  $('eq').replaceChildren(...parts.flatMap((p, l) => l ? ['+', p] : [p]), ...(sets ? ['+', sets] : []), '−', pen, '=', total);
  eqEls = { parts, pen, total, sets };
  buildSets(b);
  // Dice: two white, then one per lane with a die, in lane order.
  const slots = [['White', null], ['White', null], ...b.lanes.flatMap((ln, l) => ln.die ? [[ln.name, l]] : [])];
  dieEls = slots.map(([name, lane], k) => {
    const slot = el('div', k < 2 ? 'slot w' : 'slot c');
    if (k >= 2) slot.style.setProperty('--lane', laneColour(b.lanes[lane], lane));
    slot.setAttribute('role', 'img');
    const die = mountDie(slot);
    showDie(die, (k % 6) + 1);
    return { slot, die, name, lane };
  });
  $('dice').replaceChildren(...dieEls.map(d => d.slot));
  $('dice').style.setProperty('--n', dieEls.length);
}
const dieValue = (dice, d, k) => k < 2 ? dice.w[k] : dice.c[d.lane];
// A sets board's strip: one tile per number, a pip per colour lane, filled when crossed; a set glows, a dead number dims.
let setEls = [];
function buildSets(b) {
  const box = $('sets');
  box.hidden = !b.sets;
  setEls = [];
  if (!b.sets) return box.replaceChildren();
  const dice = b.lanes.flatMap((ln, l) => ln.die ? [[ln, l]] : []);
  setEls = [...dice[0][0].nums].sort((x, y) => x - y).map(v => {
    const tile = el('span', 'set'), pips = el('span', 'pips');
    pips.append(...dice.map(([ln, l]) => { const i = el('i'); i.style.setProperty('--c', laneColour(ln, l)); return i; }));
    tile.append(el('b', '', v), pips);
    return tile;
  });
  box.replaceChildren(...setEls);
  box.setAttribute('aria-label', `Sets: cross a number in all ${dice.length} colors for ${b.sets.points} points`);
}
function paintSets(g, p) {
  const v = setsView(g, p);
  if (!v) return;
  v.forEach((x, k) => {
    const t = setEls[k];
    t.classList.toggle('done', x.done);
    t.classList.toggle('dead', x.dead && !x.done);
    [...t.lastChild.children].forEach((i, j) => i.classList.toggle('on', x.have[j]));
    t.setAttribute('aria-label', `${x.value}: ${x.done ? 'a set' : x.dead ? 'can no longer be a set' : `${x.have.filter(Boolean).length} of ${x.have.length} colors`}`);
  });
}
// A lane with a lock and fewer numbers than the board's longest (Sprint's red) is drawn short: same cells, lock aligned.
function shortLane(row, b, ln) {
  const m = Math.max(...b.lanes.map(x => x.nums.length)), on = ln.lock && ln.nums.length < m;
  row.classList.toggle('short', on);
  if (on) { row.style.setProperty('--n', ln.nums.length); row.style.setProperty('--m', m); }
}

// ---- Taps on the sheet.
// A free cross can be taken now on this sheet: physical any time; digital in the bonus phase; online on your own sheet.
const bonusNow = () => {
  const g = S.g, t = g?.turn;
  if (!g || g.status !== 'playing' || rolling || !g.players[S.sel]?.bonus.length) return false;
  return !t || (t.phase === 'bonus' && (!inRoom() || S.sel === O.view.you));
};
async function tapCell(l, i) {
  const g = S.g;
  if (!g || g.status !== 'playing') return;
  const b = B(), p = S.sel, ln = b.lanes[l];
  const target = bonusNow() && bonusTargets(g, p).some(x => x.lane === l && x.index === i);
  let ok = false;
  if (target) {
    if (inRoom()) ok = await onlineSend({ type: 'bonus', n: g.turn.n, lane: l, index: i });
    else ok = change({ type: 'bonus', player: p, lane: l, index: i });
  } else if (g.mode === 'physical') {
    // The lock cell below enough marks closes (or reopens) the colour as locked by someone away from this device.
    if (ln.lock && i === ln.nums.length - 1 && !canMark(b, g.players[p], g.closed, l, i)) ok = change({ type: 'close', lane: l });
    else ok = change({ type: 'mark', player: p, lane: l, index: i });
  } else {
    if (!choosingNow()) return;
    ok = change({ type: 'choose', player: p, lane: l, index: i }); // add, move, swap or take back (engine cellChoice)
  }
  if (ok) { buzz(10); if ($('picker').open) $('picker').close(); }
}
// Digital: the selected player can pick right now.
// Online: only on this phone's own sheet; the others are there to look at.
const choosingNow = () => { const t = S.g?.turn; return !!t && !rolling && S.g.status === 'playing' && t.phase === 'choose' && !t.done[S.sel] && (!inRoom() || S.sel === O.view.you); };

// One cell from sheetView: lv is its lane, cv the cell (with its lane index added).
function paintCell(btn, lv, cv) {
  const g = S.g, sheet = g.players[S.sel], b = B(), ln = b.lanes[cv.lane], playing = g.status === 'playing', t = g.turn;
  const lock = cv.lock, marked = cv.marked, skip = !lock && cv.skipped;
  // Digital: pick (an accent X), legal (ring), swap (muted, dashed ring: tapping it replaces what conflicts), none.
  const choice = g.mode === 'digital' && choosingNow() ? cv.choice ?? 'none' : 'none';
  const target = cv.freeTarget && bonusNow();
  const mine = t && t.phase === 'choose' && !rolling ? cv.picked : null;
  // Coloured only while the player is still choosing; once they end their turn the pick shows as a plain X.
  const shownPick = !!mine && !t.done[S.sel], ended = !!mine && !shownPick;
  const wasX = btn.classList.contains('x');
  btn.classList.toggle('x', marked || ended);
  btn.classList.toggle('pop', (marked || ended) && !wasX && popMarks);
  btn.classList.toggle('free', cv.free);
  btn.classList.toggle('skip', skip);
  btn.classList.toggle('legal', choice === 'legal');
  btn.classList.toggle('swap', choice === 'swap');
  btn.classList.toggle('target', target);
  btn.classList.toggle('pick', shownPick);
  // A tentative X shows which dice made it: styled like a white die for the white sum, the lane's colour for white plus colour.
  btn.classList.toggle('pw', shownPick && mine === 'white');
  btn.classList.toggle('pc', shownPick && mine === 'colour');
  btn.classList.toggle('held', lock && (marked || ended));
  const kids = [el('span', 'n', cellText(cv.value))];
  btn.classList.toggle('two', Array.isArray(cv.value)); // a shared box: two numbers in one cell
  kids[0].style.setProperty('--len', kids[0].textContent.length);
  let label = `${lv.name} ${Array.isArray(cv.value) ? orList(cv.value.map(String)) : cv.value}`;
  if (lock) {
    kids.push(tpl(lv.closed || marked || ended ? 'lockIcon' : 'openIcon'));
    if (!lv.closed && !marked && !ended && lv.lockNeed > 0) kids.push(el('small', '', `${sheet.marks[cv.lane].length}/${b.marksBeforeLast}`));
    label += ' and lock' + (marked || ended ? ', crossed, locked by this player' : lv.closed ? ', closed' : lv.lockNeed > 0 ? `, needs ${lv.lockNeed} more ${lv.lockNeed === 1 ? 'cross' : 'crosses'}` : ', ready');
  } else label += marked || ended ? ', crossed' : skip ? ', skipped' : '';
  if (cv.star) { kids.push(tpl('starIcon')); label += ', star'; }
  if (cv.free) label += ', a free cross';
  // Only rebuild the cell when what it shows changes, so a focused cell keeps its focus.
  const sig = kids.map(k => k.outerHTML).join('');
  if (btn.dataset.sig !== sig) { btn.replaceChildren(...kids); btn.dataset.sig = sig; }
  if (target) label += ', tap for your free cross';
  else if (shownPick) label += `, picked with ${mine === 'white' ? 'the white dice' : `a white and the ${ln.name.toLowerCase()} die`}, tap to take back`;
  else if (choice === 'swap') label += ', conflicts with a pick, tap to swap';
  btn.setAttribute('aria-label', label);
  let can;
  if (!playing) can = false;
  else if (target) can = true;
  else if (g.mode === 'physical') can = canMark(b, sheet, g.closed, cv.lane, cv.index) || (lock && !g.players.some(pl => pl.locks[cv.lane]));
  else can = choice !== 'none';
  btn.disabled = !can;
}

// Closed lanes sink below the open ones (each group in its usual order), sliding there (FLIP) when the order changes.
function placeLanes(g) {
  const want = [...laneEls.filter((_, l) => !g.closed[l]), ...laneEls.filter((_, l) => g.closed[l])];
  const box = $('lanes');
  if (want.every((row, k) => box.children[k] === row)) return;
  const before = new Map(laneEls.map(r => [r, r.getBoundingClientRect().top]));
  box.append(...want);
  if (still() || box.offsetParent === null) return;
  for (const r of laneEls) {
    const dy = before.get(r) - r.getBoundingClientRect().top;
    if (dy) r.animate([{ transform: `translateY(${dy}px)` }, { transform: 'none' }], { duration: 500, easing: 'cubic-bezier(.2, .8, .2, 1)' });
  }
}

// ---- Rendering
// Keep the screen on while a game is in play: a sleeping phone stops polling and shows as Away online (as in Keep).
let wake = null; // a promise of the WakeLockSentinel while one is held or asked for
function keepAwake(on) {
  if (!on) { const w = wake; wake = null; w?.then(s => s?.release()).catch(() => {}); return; }
  if (wake || document.hidden || !navigator.wakeLock) return;
  const p = wake = navigator.wakeLock.request('screen').then(
    s => { s.addEventListener('release', () => { if (wake === p) wake = null; }); return s; }, // the browser drops it when hidden
    () => { if (wake === p) wake = null; return null; });
}
document.addEventListener('visibilitychange', () => { if (!document.hidden) keepAwake(S.g?.status === 'playing'); });

function render() {
  save();
  keepAwake(S.g?.status === 'playing');
  const rollOff = !!S.roll, playing = !!S.g && !rollOff, lobby = inRoom() && !O.view.game;
  $('setupPage').hidden = playing || lobby || rollOff;
  $('lobbyPage').hidden = !lobby;
  $('rollPage').hidden = !rollOff;
  $('gamePage').hidden = !playing;
  $('gamesLink').hidden = playing || rollOff;
  $('undo').hidden = !playing || inRoom(); // online: no undo
  $('undo').disabled = !S.hist.length;
  for (const id of ['scoresBtn', 'exitBtn']) $(id).hidden = !playing;
  for (const id of ['newBtn', 'restart']) $(id).hidden = !playing || inRoom();
  $('conn').hidden = !(inRoom() && O.net === 'offline');
  lobby ? renderLobby() : playing ? renderGame() : rollOff ? renderRoll() : renderSetup();
  if ($('scoresSheet').open) renderScores();
  if ($('rulesSheet').open) renderRules();
}

const showMode = NL.segmented($('modeSeg'), v => { S.mode = v; O.error = ''; render(); });
function renderSetup() {
  showMode(S.mode);
  drawBoards($('boards'), S.board, id => { S.board = id; render(); });
  const online = S.mode === 'online';
  for (const id of ['rosterGroup', 'start']) $(id).hidden = online;
  for (const id of ['meGroup', 'joinGroup']) $(id).hidden = !online;
  if (online) { $('startHint').hidden = true; $('modeNote').textContent = 'Everyone plays on their own phone in a room, two to eight players. Dice roll on screen. The host picks the board.'; renderOnlineSetup(); drawSaves(); return; }
  $('rejoinBox').hidden = $('onlineNote').hidden = true;
  $('codeBox').hidden = !codeAsked();
  if (!$('codeNote').classList.contains('err')) $('codeNote').textContent = CODE_NOTE;
  $('modeNote').textContent = S.mode === 'physical'
    ? 'Roll your own dice at the table and tap what you cross off. Everyone can keep a sheet here, or just you.'
    : 'Roll the dice on screen. Everyone picks on this device, then taps Done. The game checks every move.';
  const waiting = !NL.settled && !S.names.length;
  const placeholder = () => { const li = el('li', 'loading'); li.setAttribute('aria-hidden', 'true'); li.append(el('span', 'skeleton line')); return li; };
  $('roster').replaceChildren(...(waiting ? [placeholder()] : []), ...S.names.map((n, i) => {
    const li = el('li'), input = el('input'), rm = el('button', 'circle remove');
    input.value = n; input.maxLength = 20;
    input.setAttribute('aria-label', `Player ${i + 1} name`);
    input.oninput = () => { S.names[i] = input.value; save(); gateStart(); };
    rm.append(tpl('xIcon'));
    rm.setAttribute('aria-label', `Remove ${n || 'player ' + (i + 1)}`);
    rm.onclick = () => { S.names.splice(i, 1); render(); };
    li.append(el('span', 'seat', i + 1), input, rm);
    return li;
  }));
  $('add').hidden = S.names.length >= MAX_PLAYERS;
  gateStart();
  drawSaves();
}
function gateStart() {
  const n = S.names.filter(x => x.trim()).length;
  $('start').disabled = !n;
  $('start').textContent = `Start ${boardOf(S.board).name}`;
  $('startHint').hidden = !!n;
  $('rosterNote').textContent = n === 1 ? 'One player: just your own sheet.' : n >= MAX_PLAYERS ? 'Five players is the most.' : 'Up to five players, in seating order.';
}

function renderChips() {
  const g = S.g, b = B(), box = $('chips'), digital = !!g.turn, m = g.status === 'playing' ? mover(g) : null;
  const choosing = digital && g.turn.phase === 'choose';
  if (box.children.length !== g.players.length) {
    box.replaceChildren(...g.players.map((_, i) => {
      const c = el('button', 'chip');
      c.append(el('span'), el('b'));
      c.onclick = () => { S.sel = i; render(); };
      return c;
    }));
  }
  [...box.children].forEach((c, i) => {
    const p = g.players[i], t = score(b, p).total, free = p.bonus.length > 0;
    c.firstChild.textContent = p.name;
    c.lastChild.textContent = hideScores() ? '' : t;
    c.setAttribute('aria-pressed', S.sel === i);
    c.classList.toggle('mover', digital && m === i);
    c.classList.toggle('done', choosing && g.turn.done[i]);
    c.classList.toggle('bonus', free);
    const off = inRoom() && !O.view.room.seats[i]?.connected;
    c.classList.toggle('off', off);
    c.setAttribute('aria-label', `${p.name}${inRoom() && i === O.view.you ? ' (you)' : ''}${hideScores() ? '' : `, ${t} points`}${digital && m === i ? ', rolling player' : ''}${choosing && g.turn.done[i] ? ', turn ended' : ''}${free ? `, ${p.bonus.length === 1 ? 'a free cross' : `${p.bonus.length} free crosses`} waiting` : ''}${off ? ', away' : ''}`);
  });
  box.hidden = g.players.length < 2 || g.status === 'over'; // results show everyone at once
}

// Who has a free cross and where it can go, in words (the targets are ringed on the sheet too).
function bonusLine(g) {
  const b = B(), t = g.turn, s = g.players[S.sel], mine = inRoom() && S.sel === O.view.you;
  const waiting = g.players.flatMap((p, i) => p.bonus.length ? [i] : []);
  if (!waiting.length || g.status !== 'playing') return '';
  if (s.bonus.length && (!inRoom() || mine)) {
    const lanes = [...new Set(bonusTargets(g, S.sel).map(x => b.lanes[x.lane].name.toLowerCase()))];
    const more = s.bonus.length > 1 ? ` (${s.bonus.length} to take)` : '';
    return `${mine ? 'You have' : `${s.name} has`} a free cross from the ${b.lanes[s.bonus[0]].name.toLowerCase()} star${more}. Tap a gold ring in ${orList(lanes)}.`;
  }
  const names = waiting.map(i => inRoom() && i === O.view.you ? 'You' : g.players[i].name), many = waiting.length > 1;
  if (inRoom()) return waiting.includes(O.view.you) ? 'You have a free cross waiting. Tap your name.' : `Waiting for ${listOf(names)} to take ${many ? 'their free crosses' : 'a free cross'}.`;
  return `${listOf(names)} ${many ? 'have' : 'has'} a free cross waiting. Tap ${many ? 'a name' : 'their name'} to take it.`;
}

function renderGame() {
  const g = S.g, b = B(), over = g.status === 'over', digital = !!g.turn;
  buildSheet(b);
  renderChips();
  $('results').hidden = !over;
  $('board').hidden = over;
  $('gamePage').classList.toggle('digital', digital && !over);
  $('tray').hidden = !digital || over;
  // One player with their own dice has no chips: a title keeps the header from looking empty.
  // Physical free crosses are told here; digital ones in the tray, where the buttons were.
  const free = !digital ? bonusLine(g) : '';
  $('status').textContent = firstLine(g) || free || (g.players.length === 1 && !digital && !over ? 'Your sheet' : '');
  $('status').hidden = !$('status').textContent;
  if (over) return renderResults();

  const sheet = g.players[S.sel], view = sheetView(g, S.sel);
  if (digital) renderTray();
  renderSkips();

  const picker = pickerOn(), targets = bonusNow();
  $('lanes').classList.toggle('choosing', digital && (choosingNow() || (targets && g.turn.phase === 'bonus')));
  placeLanes(g);
  laneEls.forEach((row, l) => {
    const lv = view[l], tag = laneTag(lv);
    row.classList.toggle('closed', lv.closed);
    row.classList.toggle('pickable', picker);
    tagEls[l].textContent = tag;
    tagEls[l].hidden = !tag || lv.anyOrder; // owner 2026-12-31: no title over the any-order row; the label and the rules still say it
    const name = `${lv.name} lane${tag ? `, ${tag.toLowerCase()}` : ''}${lv.closed ? ', closed' : ''}`;
    if (picker) { row.tabIndex = 0; row.setAttribute('role', 'button'); row.setAttribute('aria-label', `${name}, open large`); }
    else { row.removeAttribute('tabindex'); row.setAttribute('role', 'group'); row.setAttribute('aria-label', name); }
    cellEls[l].forEach((c, i) => { paintCell(c, lv, { ...lv.cells[i], lane: l }); if (picker) c.tabIndex = -1; else c.removeAttribute('tabindex'); });
  });
  if ($('picker').open) paintPicker();

  // Digital: only the roller, while choosing, may tick the next box; a ticked one is tentative (accent) until the roll
  // resolves. When the roller has nothing to end the turn with, that box is offered (dashed ring): it is the way out.
  const t = g.turn, tent = digital && t.phase === 'choose' && !!t.picks[S.sel]?.penalty;
  const canTick = digital && choosingNow() && S.sel === t.active;
  penEls.forEach((btn, k) => {
    const next = k === sheet.penalties;
    btn.classList.toggle('on', k < sheet.penalties || (next && tent));
    btn.classList.toggle('tent', next && tent);
    btn.classList.toggle('offer', next && canTick && !canEnd(g, S.sel));
    btn.disabled = digital ? !(next && canTick) : k > sheet.penalties || k < sheet.penalties - 1; // physical: tap the next box to add, the last taken one to remove
    btn.setAttribute('aria-label', `Penalty ${k + 1}${k < sheet.penalties ? ', taken' : next && tent ? ', ticked this turn' : ''}`);
  });
  $('eq').hidden = hideScores();
  const sc = score(b, sheet);
  sc.lanes.forEach((v, l) => {
    eqEls.parts[l].textContent = v;
    markRisky(eqEls.parts[l], b.lanes[l], sc.risky[l]);
  });
  if (eqEls.sets) eqEls.sets.textContent = sc.setPoints;
  paintSets(g, S.sel);
  eqEls.pen.textContent = sc.penalty;
  eqEls.total.replaceChildren(el('small', '', 'Total'), String(sc.total));
}
// A risky lane's score box carries its multiplier as things stand (x0 when it scores nothing); none when it is x1.
const riskyX = (ln, met) => ln.risky ? (met ? ln.risky.mult : ln.risky.fail) : 1;
function markRisky(box, ln, met) {
  const m = riskyX(ln, met);
  if (m === 1) return box.removeAttribute('data-mark');
  box.dataset.mark = `x${m}`;
}

// Who won the roll for first player, until play is under way: the first roll, or with your own dice (no turns kept
// here) the first cross, penalty or closed colour, with the order of play after them. Online every phone shows it.
function firstLine(g) {
  const t = g.turn, f = g.first, n = g.players.length;
  if (!g.rolls || g.status !== 'playing') return '';
  if (t ? t.n > 1 || t.phase !== 'roll' : g.closed.some(Boolean) || g.players.some(p => p.penalties || p.marks.some(m => m.length))) return '';
  const vals = g.rolls.filter(r => r[f] !== null).map(r => r[f]);
  const who = inRoom() && f === O.view.you ? 'You go' : `${g.players[f].name} goes`;
  const then = t ? '' : ` Then ${listOf([...Array(n - 1).keys()].map(k => g.players[(f + 1 + k) % n].name))}.`;
  return `${who} first: rolled ${vals.join(', then ')}${vals.length > 1 ? ' after a tie' : ''}.${then}`;
}

function renderTray() {
  const g = S.g, t = g.turn, dice = t.dice;
  $('tray').classList.toggle('compact', S.compact);
  $('trayToggle').setAttribute('aria-expanded', !S.compact);
  $('trayToggle').setAttribute('aria-label', S.compact ? 'Bigger dice' : 'Smaller dice');
  const fresh = t.phase === 'choose', bonus = t.phase === 'bonus';
  dieEls.forEach((d, k) => {
    const { slot, die, name, lane } = d, v = dice ? dieValue(dice, d, k) : null;
    const gone = k >= 2 && g.closed[lane] && (v == null || !fresh);
    slot.classList.toggle('gone', gone);
    slot.classList.toggle('idle', !fresh && !gone);
    slot.setAttribute('aria-label', gone ? `${name} die, out of the game` : v ? `${name} die, ${v}` : `${name} die`);
    if (!rolling && v && die.dataset.shown !== String(v)) { showDie(die, v); die.dataset.shown = v; }
  });
  $('sum').textContent = dice && fresh && !rolling ? whiteSum(dice) : '';
  const myRoll = inRoom() && O.view.you === t.active;
  $('sumLabel').textContent = fresh ? 'White sum' : bonus ? 'Free crosses' : g.players.length === 1 ? 'Ready to roll' : myRoll ? 'Your roll' : `${g.players[t.active].name} rolls`;
  $('roll').hidden = t.phase !== 'roll' || (inRoom() && !myRoll); // online: only the roller's phone rolls
  $('roll').disabled = rolling || busy;
  // End turn: the roller needs a pick or a ticked penalty first; anyone else may end with nothing. Online it is always
  // this phone's own turn, whichever sheet is showing.
  const done = $('doneBtn'), p = inRoom() ? O.view.you : S.sel, mine = fresh && t.done[p];
  done.hidden = !fresh;
  done.disabled = rolling || busy || (fresh && !mine && !canEnd(g, p));
  done.classList.toggle('reopen', !!mine);
  done.textContent = mine ? 'Change picks' : 'End turn';
  // The bonus phase has no button: the free crosses are taken on the sheet, and this says whose and where.
  $('trayMsg').hidden = !bonus;
  $('trayMsg').textContent = bonus ? bonusLine(g) : '';
}

async function roll() {
  if (rolling) return;
  if (inRoom()) return onlineSend({ type: 'roll' }); // the server rolls; its view spins the dice on every phone
  // rolling goes up before the change renders, or that render would set the new faces at once (a flash before the spin)
  rolling = true;
  if (!change({ type: 'roll' })) { rolling = false; return; }
  return spin();
}
async function spin() {
  const d = S.g.turn.dice;
  rolling = true;
  buzz([8, 40, 8]);
  render();
  await Promise.all(dieEls.map((de, k) => {
    const v = dieValue(d, de, k);
    if (v == null) return null;
    de.die.dataset.shown = v;
    return showDie(de.die, v, 2, k);
  }));
  if (!rolling) return; // undone mid-roll
  rolling = false;
  render();
  $('sum').classList.remove('pop'); void $('sum').offsetWidth; $('sum').classList.add('pop');
}
function doneTap() {
  const t = S.g?.turn;
  if (!t || rolling || t.phase !== 'choose') return;
  if (inRoom()) { // one request: this phone's final picks, or reopening them
    const you = O.view.you, k = t.picks[you];
    buzz(8);
    return onlineSend(t.done[you] ? { type: 'reopen', n: t.n } : { type: 'done', n: t.n, picks: { white: k.white, colour: k.colour, penalty: !!k.penalty } });
  }
  if (change({ type: 'done', player: S.sel, value: !t.done[S.sel] })) buzz(8);
}

// ---- Who goes first (Dots and Boxes' roll, for 2 to 5 players): a D6 each, digital (the tray's dice) or physical (tap
// what your die showed). Only those tied for the highest roll again, in any order.
let rcards = [], tossing = false;
const d6 = () => { const a = new Uint8Array(1); do crypto.getRandomValues(a); while (a[0] >= 252); return (a[0] % 6) + 1; }; // unbiased
const lastRoll = (r, i) => r.rounds.findLast(x => x[i] !== null)?.[i] ?? null;
function settleRound() {
  const r = S.roll, who = rollers(r.rounds, r.names.length);
  if (who.every(i => r.cur[i] !== null)) { r.rounds.push(r.cur.map((v, i) => who.includes(i) ? v : null)); r.cur = r.names.map(() => null); }
}
const inRound = (r, i) => rollWinner(r.rounds, r.names.length) === null && rollers(r.rounds, r.names.length).includes(i);
async function rollDie(i) {
  const r = S.roll;
  // Online the server rolls: your own die, or one for a player whose phone has been away a minute.
  if (r.online) return inRound(r, i) && r.cur[i] === null && onlineSend(i === O.view.you ? { type: 'firstRoll' } : { type: 'skip', seat: i });
  if (tossing || !inRound(r, i) || r.cur[i] !== null) return;
  const v = d6(), die = rcards[i].die;
  tossing = true;
  r.cur[i] = v;
  buzz([8, 40, 8]);
  renderRoll();
  await showDie(die, v, 2, i);
  die.dataset.shown = v;
  tossing = false;
  if (S.roll !== r) return; // left the page mid-roll
  settleRound();
  render();
}
function enterDie(i, v) {
  const r = S.roll;
  if (!inRound(r, i)) return;
  r.cur[i] = v;
  buzz(6);
  settleRound();
  render();
}
const showRollDice = NL.segmented($('rollSeg'), v => { const r = S.roll; Object.assign(r, { dice: v, rounds: [], cur: r.names.map(() => null) }); render(); });
function renderRoll() {
  const r = S.roll, n = r.names.length, win = rollWinner(r.rounds, n), who = rollers(r.rounds, n), digital = r.dice === 'digital';
  const you = r.online ? O.view.you : -1, away = i => r.online && i !== you && !O.view.room.seats[i]?.connected;
  showRollDice(r.dice);
  $('rollSeg').hidden = $('rollBack').hidden = !!r.online;
  if (rcards.length !== n) {
    rcards = r.names.map((_, i) => {
      const card = el('div', 'rcard glass'), name = el('div', 'who'), slot = el('div', 'slot'), btn = el('button', 'btn primary'), pad = el('div', 'pad');
      slot.setAttribute('role', 'img');
      const die = mountDie(slot);
      showDie(die, (i % 6) + 1);
      btn.onclick = () => rollDie(i);
      pad.setAttribute('role', 'group');
      const keys = [1, 2, 3, 4, 5, 6].map(v => { const b = el('button', '', v); b.onclick = () => enterDie(i, v); pad.append(b); return b; });
      card.append(name, slot, btn, pad);
      return { card, name, slot, die, btn, pad, keys };
    });
    $('rcards').replaceChildren(...rcards.map(c => c.card));
  }
  rcards.forEach((c, i) => {
    const name = r.names[i], v = r.cur[i] ?? lastRoll(r, i), playing = win === null && who.includes(i);
    c.name.textContent = i === you ? `${name} (you)` : name;
    c.card.classList.toggle('win', win === i);
    c.card.classList.toggle('out', win === null && !who.includes(i));
    c.slot.hidden = !digital;
    c.slot.classList.toggle('idle', win === null && r.cur[i] === null);
    c.slot.setAttribute('aria-label', v ? `${name} rolled ${v}` : `${name}'s die, not rolled yet`);
    // Online every phone spins a die as its roll arrives.
    if (!tossing && v && c.die.dataset.shown !== String(v)) { showDie(c.die, v, r.online ? 2 : 0, i); c.die.dataset.shown = v; }
    c.btn.hidden = !digital || !playing || (r.online && i !== you && !away(i)) || (r.online && r.cur[i] !== null);
    c.btn.disabled = tossing || busy || r.cur[i] !== null;
    c.btn.textContent = r.online && i !== you ? `Roll for ${name}` : r.rounds.length ? 'Roll again' : 'Roll';
    c.btn.setAttribute('aria-label', `${c.btn.textContent} for ${name}`);
    c.pad.hidden = digital;
    c.pad.setAttribute('aria-label', `${name} rolled`);
    const shown = r.cur[i] ?? (playing ? null : v); // a tie-break starts with nothing pressed
    c.keys.forEach((b, k) => { b.setAttribute('aria-pressed', shown === k + 1); b.disabled = !playing; });
  });
  const order = w => listOf([...Array(n - 1).keys()].map(k => r.names[(w + 1 + k) % n]));
  $('rollMsg').textContent = r.online && O.error ? O.error : tossing ? 'Rolling…'
    : win !== null ? `${r.names[win]} rolled ${lastRoll(r, win)} and goes first. Then ${order(win)}.`
    : r.rounds.length && r.cur.every(d => d === null) ? `${listOf(who.map(i => r.names[i]))} tied on ${lastRoll(r, who[0])}, so ${digital ? 'they roll again' : 'they roll again and tap the new numbers'}.`
    : r.online && (!who.includes(you) || r.cur[you] !== null) ? `Waiting for ${listOf(who.filter(i => r.cur[i] === null).map(i => r.names[i]))} to roll.`
    : r.online ? 'Everyone taps Roll. Highest goes first.'
    : digital ? 'Everyone rolls. Highest goes first.' : 'Everyone rolls a die and taps what it showed. Highest goes first.';
  $('startGame').hidden = win === null || tossing;
  $('fixRoll').hidden = win === null || digital;
  // Focus never stays on <body> or on a button that just went away: move it to what comes next.
  const a = document.activeElement;
  if (a === document.body || ($('rollPage').contains(a) && (a.disabled || !a.offsetParent))) {
    const to = !$('startGame').hidden ? $('startGame') : rcards.map(c => c.btn).find(b => !b.hidden && !b.disabled);
    to?.focus({ preventScroll: true });
  }
}
$('startGame').onclick = () => { if (S.roll.online) { S.roll = null; return render(); } const r = S.roll, w = rollWinner(r.rounds, r.names.length); if (w !== null) begin(r.mode, r.names, r.board, w, r.rounds, r.code); };
$('fixRoll').firstElementChild.onclick = () => { S.roll.rounds.pop(); render(); };
$('rollBack').onclick = () => { S.roll = null; render(); };

// ---- Big lane picker: one lane, large, six cells to a row (the last number with its lock takes two).
let pickLane = 0, bigCells = [];
function openPicker(l) {
  if (!S.g || S.g.status !== 'playing') return;
  const ln = B().lanes[l], n = ln.nums.length;
  pickLane = l;
  bigCells = ln.nums.map((_, i) => {
    const c = el('button', ln.lock && i === n - 1 ? 'cell lock' : 'cell');
    c.onclick = () => tapCell(pickLane, i);
    return c;
  });
  $('pickerCells').replaceChildren(...bigCells);
  $('pickerName').textContent = `${ln.name} lane`;
  $('picker').style.setProperty('--lane', laneColour(ln, l));
  paintPicker();
  $('picker').showModal();
}
function paintPicker() {
  const g = S.g, lv = sheetView(g, S.sel)[pickLane];
  bigCells.forEach((c, i) => paintCell(c, lv, { ...lv.cells[i], lane: pickLane }));
  $('pickerNote').textContent = `${g.players[S.sel].name}. ${lv.closed ? 'This color is closed.' : bonusNow() && lv.cells.some(c => c.freeTarget) ? 'Tap the gold ring for your free cross.' : 'Tap a number to cross it off.'}`;
}
$('pickerDone').onclick = () => $('picker').close();

// ---- Standings, for the Scores sheet and the results.
function standingsList(list, g) {
  const b = boardFor(g), rows = standings(b, g.players);
  list.replaceChildren(...rows.map(r => {
    const li = el('li', r.rank === 1 ? 'glass first' : 'glass'), subs = el('div', 'subs');
    r.lanes.forEach((v, l) => {
      const ln = b.lanes[l], m = riskyX(ln, r.risky[l]), s = el('span', '', m === 1 ? v : `${v} x${m}`);
      s.style.setProperty('--c', laneColour(ln, l));
      s.setAttribute('aria-label', `${ln.name} ${v}${ln.risky ? `, ${r.crosses[l]} crosses, ${r.risky[l] ? 'risky lane met' : 'risky lane missed'}` : ''}`);
      subs.append(s);
    });
    if (b.sets) {
      const s = el('span', '', `Sets ${r.sets.length} · ${r.setPoints}`);
      s.style.setProperty('--c', 'var(--free)');
      s.setAttribute('aria-label', `${r.sets.length} ${r.sets.length === 1 ? 'set' : 'sets'}, ${r.setPoints} points`);
      subs.append(s);
    }
    const pen = el('span', '', r.penalty ? `−${r.penalty}` : '0');
    pen.setAttribute('aria-label', `Penalties ${r.penalty}`);
    subs.append(pen);
    li.append(el('span', 'rank', r.rank), el('span', 'who', g.players[r.i].name), el('span', 'tot', r.total), subs);
    return li;
  }));
}
function winnersLine(g) {
  const rows = standings(boardFor(g), g.players), top = rows.filter(r => r.rank === 1).map(r => g.players[r.i].name);
  return g.players.length === 1 ? `${rows[0].total} points` : top.length > 1 ? `Tie between ${listOf(top)}` : `${top[0]} wins`;
}
// What the special lanes did, one line each: a risky lane met or missed, and free crosses taken.
function resultNotes(g) {
  const b = boardFor(g), rows = g.players.map(p => score(b, p)), solo = g.players.length === 1, out = [];
  b.lanes.forEach((ln, l) => {
    if (!ln.risky) return;
    const r = ln.risky, plain = r.mult === 1 && r.fail === 0;
    const say = (sc, p) => `${solo ? '' : `${p.name} `}${sc.crosses[l]} ${sc.crosses[l] === 1 ? 'cross' : 'crosses'}, ${plain ? (sc.risky[l] ? `scored ${sc.lanes[l]}` : 'scored nothing') : `x${riskyX(ln, sc.risky[l])} for ${sc.lanes[l]}`}`;
    out.push(`${plain ? `${ln.name} needed ${r.min} crosses` : `${ln.name} was risky (x${r.mult} with ${r.min} crosses)`}: ${rows.map((sc, i) => say(sc, g.players[i])).join('; ')}.`);
  });
  if (b.sets) {
    const say = sc => sc.sets.length ? `${listOf(sc.sets.map(v => `${v}s`))}, ${sc.setPoints} points` : 'none';
    out.push(`Sets: ${solo ? say(rows[0]) : g.players.map((p, i) => `${p.name} ${say(rows[i])}`).join('; ')}.`);
  }
  if (b.lanes.some(ln => ln.stars.length)) {
    const n = rows.map(sc => sc.free.reduce((a, c) => a + c, 0));
    out.push(`Free crosses from stars: ${solo ? n[0] : g.players.map((p, i) => `${p.name} ${n[i]}`).join(', ')}.`);
  }
  return out;
}
function renderResults() {
  const g = S.g, b = boardFor(g);
  $('resultsWhy').textContent = `${b.name}. ${endLine(g)}`;
  // Online: Play again is a rematch vote (it starts when everyone has tapped it), Change players leaves the room.
  const r = inRoom() && O.view.room, voted = r ? r.rematch : [], mine = r && voted.includes(O.view.you);
  $('again').textContent = !r ? 'Play again' : mine ? 'Waiting for the others' : 'Rematch';
  $('again').disabled = !!mine || busy;
  $('players').textContent = r ? 'Leave' : 'Change players or board';
  const yes = voted.map(i => r.seats[i].name), no = r ? r.seats.filter((_, i) => !voted.includes(i)).map(s => s.name) : [];
  $('votes').textContent = !r ? '' : O.error || (voted.length ? `Ready for a rematch: ${listOf(yes)}.${no.length ? ` Waiting for ${listOf(no)}.` : ''}` : 'Rematch starts when everyone taps it, on the same board.');
  $('votes').hidden = !r;
  if (revealing) return; // the count is running; leave its rows alone
  const rows = revealRows(g);
  if (revealPending && !still()) { revealPending = false; runReveal(g, rows); return; }
  revealPending = false;
  finishReveal(g, rows);
}

// ---- Finish screen: one row per player (rank, name, each lane + ... - penalties = total), which is also the ranking.
// On the move that ends the game it counts up one column at a time for everyone at once, 1 s a column with the
// counting box white, then a 0.5 s beat in which the rows re-sort by the score so far. Tap or Skip to jump.
const COUNT_MS = 1000, BEAT_MS = 500;
function revealRows(g) {
  const b = boardFor(g);
  return g.players.map((p, i) => {
    const row = el('li', 'rrow glass'), eq = el('div', 'eq');
    const box = (c, label) => { const x = el('span', 't', '0'); if (c) x.style.setProperty('--c', c); x.setAttribute('aria-label', label); return x; };
    const sc = score(b, p);
    const parts = b.lanes.map((ln, l) => { const x = box(laneColour(ln, l), ln.name); markRisky(x, ln, sc.risky[l]); return x; });
    if (b.sets) parts.push(box('var(--free)', 'Sets')); // counted like one more lane
    const pen = box(null, 'Penalties'), total = box(null, 'Total');
    total.classList.add('total');
    const op = t => el('i', 'op', t);
    eq.append(...parts.flatMap((x, l) => l ? [op('+'), x] : [x]), op('−'), pen, op('='), total);
    const rank = el('span', 'rank', '');
    row.append(rank, el('span', 'who', p.name), eq);
    row.style.setProperty('--k', parts.length);
    return { row, rank, boxes: [...parts, pen, total], target: [...sc.lanes, ...(b.sets ? [sc.setPoints] : []), sc.penalty, sc.total], i, L: parts.length };
  });
}
const showBox = (r, col, v) => { r.boxes[col].textContent = col === r.L ? (v ? `−${v}` : '0') : v; };
// Score from the columns counted so far (lanes, then penalties, which subtract; the total column is the total).
const soFar = (r, cols) => cols > r.L + 1 ? r.target[r.L + 1] : r.target.slice(0, Math.min(cols, r.L)).reduce((a, b) => a + b, 0) - (cols > r.L ? r.target[r.L] : 0);
// Puts the rows in order of the score so far (ties keep seating order), sliding them there (FLIP), and updates ranks.
function placeRows(rows, cols, slide) {
  const list = $('reveal'), before = new Map(rows.map(r => [r, r.row.getBoundingClientRect().top]));
  const sorted = [...rows].sort((a, b) => soFar(b, cols) - soFar(a, cols) || a.i - b.i);
  list.append(...sorted.map(r => r.row));
  sorted.forEach(r => { r.rank.textContent = cols ? 1 + rows.filter(o => soFar(o, cols) > soFar(r, cols)).length : ''; });
  if (!slide || still()) return;
  for (const r of rows) {
    const dy = before.get(r) - r.row.getBoundingClientRect().top;
    if (dy) r.row.animate([{ transform: `translateY(${dy}px)` }, { transform: 'none' }], { duration: 400, easing: 'cubic-bezier(.2, .8, .2, 1)' });
  }
}
function finishReveal(g, rows) {
  $('reveal').replaceChildren(...rows.map(r => r.row));
  const best = Math.max(...rows.map(r => r.target.at(-1)));
  rows.forEach(r => {
    r.target.forEach((v, col) => showBox(r, col, v));
    r.boxes.forEach(b => b.classList.remove('now', 'mute'));
    const win = r.target.at(-1) === best;
    r.row.classList.toggle('win', win);
    r.row.classList.toggle('dim', !win && g.players.length > 1);
    r.rank.classList.toggle('first', win);
  });
  placeRows(rows, Infinity, false);
  $('resultsTitle').textContent = winnersLine(g);
  const notes = resultNotes(g);
  $('resultsNotes').replaceChildren(...notes.map(t => el('li', '', t)));
  $('resultsNotes').hidden = !notes.length;
  $('skip').hidden = true;
  $('after').hidden = false;
}
async function runReveal(g, rows) {
  const my = ++revealToken, cols = rows[0].target.length;
  revealing = true;
  $('reveal').replaceChildren(...rows.map(r => r.row));
  rows.forEach(r => r.boxes.forEach(b => b.classList.add('mute')));
  $('resultsTitle').textContent = 'Final count';
  $('resultsNotes').hidden = true;
  $('skip').hidden = false;
  $('after').hidden = true;
  const live = () => my === revealToken;
  const wait = ms => new Promise(r => setTimeout(r, ms));
  await wait(400);
  for (let col = 0; col < cols && live(); col++) {
    buzz(6);
    rows.forEach(r => { r.boxes[col].classList.remove('mute'); r.boxes[col].classList.add('now'); });
    // Every box ticks up one point at a time at a shared pace, so the column lands in exactly COUNT_MS.
    const max = Math.max(1, ...rows.map(r => Math.abs(r.target[col])));
    await new Promise(done => {
      const t0 = performance.now();
      const tick = () => {
        if (!live()) return done();
        const p = Math.min(1, (performance.now() - t0) / COUNT_MS), v = Math.floor(p * max);
        rows.forEach(r => showBox(r, col, Math.sign(r.target[col]) * Math.min(Math.abs(r.target[col]), v)));
        p < 1 ? setTimeout(tick, 16) : done(); // timers, so the count still finishes in a background tab
      };
      tick();
    });
    if (!live()) return;
    rows.forEach(r => { r.boxes[col].classList.remove('now'); r.boxes[col].classList.add('mute'); });
    placeRows(rows, col + 1, true);
    await wait(BEAT_MS);
  }
  if (!live()) return;
  revealing = false;
  finishReveal(g, rows);
  buzz([10, 60, 10]);
}
function skipReveal() {
  if (!revealing) return;
  stopReveal();
  renderResults();
}
$('skip').onclick = e => { e.stopPropagation(); skipReveal(); };
$('results').onclick = skipReveal; // tap anywhere on the reveal

function renderScores() {
  const g = S.g, name = g && boardFor(g).name;
  $('scoreList').hidden = !g || hideScores();
  $('scoresLede').textContent = !g ? 'Start a game to see the scores here.'
    : hideScores() ? 'Scores are hidden until the end. Change this in Settings.'
    : g.status === 'over' ? `${name}. Final scores.`
    : g.turn ? `${name}, turn ${g.turn.n}. Lanes, penalties and totals for everyone.` : `${name}. Lanes, penalties and totals for everyone, live.`;
  if (g) standingsList($('scoreList'), g);
}

// ---- Rules: the common rules are fixed text; the sheet, this board and scoring are written from the board's data.
function renderRules() {
  const b = (S.g ? boardFor(S.g) : boardOf(S.roll?.board ?? (inRoom() ? O.view.room.board : S.board))) || BOARDS[0];
  const items = (list, lines) => list.replaceChildren(...lines.map(t => el('li', '', t)));
  $('rulesBoard').textContent = `${S.g ? 'This game is on' : 'Board chosen:'} ${b.name}. ${b.blurb}`;
  // Physical dice on a shuffled board: each phone may keep its own sheet, so the code is how they match.
  $('rulesCode').hidden = !(b.code && S.g.mode === 'physical' && !inRoom());
  $('rulesCode').textContent = `Board code ${b.code}. Playing on more than one phone? Give the others this board code so every sheet matches.`;
  items($('rulesSheetList'), sheetRules(b));
  const special = boardRules(b);
  $('rulesBoardName').textContent = b.name;
  items($('rulesBoardList'), special);
  $('rulesBoardBox').hidden = !special.length;
  items($('rulesScoring'), scoringRules(b));
}

const showTheme = NL.segmented($('themeSeg'), v => { NL.theme.set(v); showTheme(v); });
const showHaptics = NL.segmented($('hapticsSeg'), v => { prefs.haptics = v; savePrefs(); showHaptics(v); buzz(10); });
const showPicker = NL.segmented($('pickerSeg'), v => { prefs.picker = v; savePrefs(); showPicker(v); render(); });
const showScoresPref = NL.segmented($('scoresSeg'), v => { prefs.scores = v; savePrefs(); showScoresPref(v); render(); });
NL.menu($('menu'));
const closeMenu = () => { if ($('menu').classList.contains('open')) $('menu').querySelector('.menu-trigger').click(); };
const inProgress = () => !!S.g && S.g.status === 'playing' && S.hist.length > 0;
// Restart and New game stay in the open menu for their second tap (data-keep-open), then close it.
const chip = id => $(id).querySelector('span');
twoTap($('restart'), on => { chip('restart').textContent = on ? 'Tap again to restart' : 'Restart'; }, inProgress, () => !!S.g, () => { closeMenu(); restart(); });
// Exit (Bank's End game) and New game confirm in a sheet, so they need no second tap.
$('exitBtn').onclick = () => {
  const fin = S.g?.status === 'over', online = inRoom();
  $('endTitle').textContent = online ? (fin ? 'Leave the room?' : 'Leave this game?') : fin ? 'Leave the final scores?' : 'End this game?';
  // Online games are not saved here: the server holds them, and a seat is kept while the game lasts.
  $('endNote').textContent = online ? (fin ? 'Your seat goes to whoever joins next.' : 'Your seat stays in the game, and the others can skip your turns. Rejoin from Online while the game lasts.')
    : fin ? 'Save the result to see it again later.' : 'Save it to pick up later from Saved games.';
  $('saveExit').hidden = online;
  $('discard').textContent = online ? 'Leave' : fin ? 'Exit without saving' : 'End without saving';
  $('keep').textContent = fin ? 'Back to scores' : 'Keep playing';
  $('endSheet').showModal();
};
// Back to the start screen at once with the save in the list; the upload finishes in the background.
$('saveExit').onclick = async () => {
  if (await saveNow($('endNote'))) { $('endSheet').close(); toSetup(); }
};
$('discard').onclick = () => {
  $('endSheet').close();
  if (!inRoom()) return toSetup();
  if (S.g?.status === 'over') return leaveSeat();
  leaveRoom('', true); // mid-game: the seat stays, so keep the room to rejoin
};
$('keep').onclick = () => $('endSheet').close();
$('newBtn').onclick = () => { $('newNote').textContent = 'Same players, board and dice, fresh sheets. Save this game to pick it up later from Saved games.'; $('newSheet').showModal(); };
$('saveNew').onclick = async () => {
  if (await saveNow($('newNote'))) { $('newSheet').close(); restart(); }
};
$('newNoSave').onclick = () => { $('newSheet').close(); restart(); };
$('newKeep').onclick = () => $('newSheet').close();

// ---- Sheets: Esc and a backdrop click close them.
for (const d of document.querySelectorAll('dialog')) d.onclick = e => { if (e.target === d) d.close(); };
const still = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
// Sheets swipe away like an iPhone's: that lives in the shared platform.js.
for (const d of document.querySelectorAll('dialog.sheet')) {
  const h = d.querySelector('h2'); // focus the title on open, so a tall sheet opens at its top, not scrolled to its Done button
  if (h) { h.tabIndex = -1; h.autofocus = true; }
}
$('scoresBtn').onclick = () => { renderScores(); $('scoresSheet').showModal(); };
$('rulesBtn').onclick = () => { renderRules(); $('rulesSheet').showModal(); };
$('settingsBtn').onclick = () => { showTheme(NL.theme.get()); showHaptics(prefs.haptics); showPicker(prefs.picker); showScoresPref(prefs.scores); $('settingsSheet').showModal(); };
for (const id of ['scores', 'rules', 'settings']) $(`${id}Done`).onclick = () => $(`${id}Sheet`).close();

// ---- Wiring
$('add').onsubmit = e => {
  e.preventDefault();
  const n = $('newName').value.trim();
  if (!n || S.names.length >= MAX_PLAYERS) return;
  S.names.push(n);
  $('newName').value = '';
  render();
  if (S.names.length < MAX_PLAYERS) $('newName').focus(); // stay put so several names can be typed in a row
};
$('start').onclick = start;
$('undo').onclick = undo;
$('roll').onclick = roll;
$('doneBtn').onclick = doneTap;
$('again').onclick = () => inRoom() ? onlineSend({ type: 'REMATCH' }) : restart();
$('players').onclick = () => inRoom() ? leaveSeat() : toSetup();
$('trayToggle').onclick = () => { S.compact = !S.compact; render(); };
narrow.addEventListener('change', render);

// ---- Start: a room link joins (or fills in the code); a reload while in a room reopens it.
const linkCode = new URLSearchParams(location.search).get('room');
if (linkCode !== null) history.replaceState(null, '', location.pathname); // handled once, so a reload does not join again
const joinLink = () => {
  S.mode = 'online';
  $('joinCode').value = linkCode.toUpperCase();
  if (S.myName.trim()) enterRoom('join');
  else { O.error = 'Enter your name, then tap Join.'; queueMicrotask(() => $('meName').focus()); }
};
if (linkCode && /^[A-Za-z]{6}$/.test(linkCode)) {
  // A game on this phone goes to Saved games first; if that fails it stays open and the link does nothing.
  if (S.g) saveGame().then(() => { toSetup(); joinLink(); render(); }, () => {});
  else joinLink();
} else if (!S.g && S.mode === 'online') {
  let again = null;
  try { again = sessionStorage.getItem(IN_ROOM); } catch {}
  const mem = roomMemory();
  if (mem && again === mem.id) net.open(mem.id);
}
fixSel();
render();
if (!S.g) refreshSaves();
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js', { scope: '/crossix2/' }).catch(() => {});
