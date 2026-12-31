/* ═══════════════════════════════════════════════════════════════════
   KARTI — poker-ui.js
   TEXAS HOLD'EM — the table. The rules live in js/poker.js; this file
   is the screen, the runner and the wire, and it follows
   js/rummy-ui.js's shape deliberately: a match is (opts, seed, log),
   every move goes through one doMove() gate, and rollback is cutting
   the log and replaying it.

   WHAT THIS FILE IS
     · the shelf tile and the setup sheet (seats, stack, blinds, the
       machine), with the rules FOLDED shut so starting a game is short
     · the felt: the rail of other seats, the five in the middle, the
       pot, your own two cards, and the three buttons a turn is made
       of — FOLD, CHECK/CALL and a raise control a thumb can drive
     · the showdown, the side pots paid out one by one, and the table
       tally read off st.book
     · the runner: log, seed, autosave (karti_poker_v1), undo offline
     · the poker kit shelf — felts, card backs, table trim

   TWO MODES
     FREE (ĦIELES)   table chips and nothing else. They exist for the
                     life of the table and touch nobody's wallet. This
                     is the whole game and it ships on its own.
     COINS           the same rules over the player's real KARTI coins.
                     Written, tested, and HIDDEN behind
                     COINS_MODE_READY — read the comment on that
                     constant before you so much as think about
                     flipping it.

   HOUSE RULES OBEYED
     · borrows #scr-party through KARTI_PARTY, injects its own CSS
       once, never touches css/ or the tab bar's ancestors;
     · draws card faces through KARTI_KLABB.deck, so the pack on this
       felt is the pack on every other felt;
     · no unicode suits, no emoji; sounds only through KARTI_SFX ids
       that already exist;
     · every player-visible string is a T(en, mt) pair at its call
       site — js/lang.js's rule, and a missing side falls back to the
       other language, never to a bare key;
     · the back arrow goes BACK. It never asks "are you sure": the
       table is autosaved on every move and the setup sheet offers it
       again at the top.
   ═══════════════════════════════════════════════════════════════════ */
'use strict';

(function(){

const K = window.KARTI;
const P = window.KARTI_PARTY;
const KLB = window.KARTI_KLABB;
const R = window.KARTI_POKER;
if (!K || !P || !KLB || !R || !R.engine) return;

const E = R.engine;
const DECK = KLB.deck;
const esc = K.esc || (s => String(s == null ? '' : s));
const ico = (n, l) => (window.ICO ? window.ICO(n, l) : '');
const clone = o => JSON.parse(JSON.stringify(o));

/* ── the one language switch (js/lang.js) ────────────────────────── */
const T = (en, mt) => window.KARTI_LANG ? KARTI_LANG.t(en, mt) : en;

/* THE LOBBY'S STAKE, read-only. When the shared lobby started this table
   FOR CHIPS (js/mp.js: the host's Stakes control), the real pot is named
   on the badge so nobody mistakes which money is on the table. The verbs
   all live in mp.js/progress.js: the ante went out at 'began', the pot
   pays on the result card — this function can only READ. */
function stakeBadge(){
  try {
    const si = window.KARTI_MP && KARTI_MP.stakeInfo && KARTI_MP.stakeInfo();
    if (si && si.staked && si.live) return T('Pot ' + si.pot, 'Pot ' + si.pot);
  } catch (e){}
  return null;
}

/* ═══════════════════════════════════════════════════════════════════
   COINS_MODE_READY — THE FLAG. READ THIS BEFORE CHANGING IT.

   false, and it must stay false until one specific piece of work is
   done, which is NOT in this file.

   WHY. The relay broadcasts ONE shared seed to every seat at a table.
   Every client derives the whole deal from that seed — that is how
   skarta and rummy agree on a shuffle without sending a card. In
   poker it means every phone at the table can compute EVERY
   opponent's hole cards. Offline against the machine that is
   harmless. With money on it, it is not a game, it is a robbery with
   a progress bar.

   WHAT UNBLOCKS IT. js/poker.js's deal is already injectable — see
   DEALERS there. DEALERS.private takes hole cards delivered PER SEAT,
   and nothing else in the engine changes. What is missing is on the
   relay side and belongs to another workstream:
     1. deal hole cards to each seat privately, not from a shared seed;
     2. deliver the five community cards street by street, so a client
        cannot read the river off its own state before it is turned;
     3. a SHOWDOWN REVEAL message, because a client cannot score a
        hand it was never sent (settle() scores such a seat as -1 on
        purpose, so this fails loudly rather than quietly).

   Until all three exist, flipping this constant ships a cheat. The
   coins path below is written and reachable ONLY through this flag so
   it does not rot in the meantime — it is not dead code, it is code
   with the door locked.
   ═══════════════════════════════════════════════════════════════════ */
const COINS_MODE_READY = false;

/* the wallet, touched from exactly two places and only when the flag
   above is on. KARTI.S.coins is the same balance the card shop spends. */
function coinBalance(){
  try { return (K.S && K.S.coins | 0) || 0; } catch(e){ return 0; }
}
function coinMove(n){
  if (!COINS_MODE_READY || !n) return false;
  try {
    K.S.coins = Math.max(0, (K.S.coins | 0) + n);
    if (K.save) K.save();
    return true;
  } catch(e){ return false; }
}

/* ── our corner of localStorage ──────────────────────────────────── */
const STORE = 'karti_poker_v1';
const SAVE_V = 1;
let ST = { v:1, pref:{}, rec:{ w:0, l:0, d:0 }, save:null,
           /* the vs-dealer bankroll: table chips, kept between visits so
              the grind means something. hands/won feed the badge line. */
           dealer:{ bank:1000, hands:0, won:0 } };
try {
  const j = JSON.parse(localStorage.getItem(STORE) || 'null');
  if (j && typeof j === 'object'){
    ST.pref = (j.pref && typeof j.pref === 'object') ? j.pref : {};
    ST.rec  = (j.rec  && typeof j.rec  === 'object') ? j.rec  : ST.rec;
    ST.save = (j.save && j.save.v === SAVE_V) ? j.save : null;
    if (j.dealer && typeof j.dealer === 'object')
      ST.dealer = { bank: Math.max(0, j.dealer.bank | 0),
                    hands: j.dealer.hands | 0, won: j.dealer.won | 0 };
  }
} catch(e){}
let persistPending = 0;
function persist(){
  if (persistPending) return;
  persistPending = setTimeout(() => {
    persistPending = 0;
    try { localStorage.setItem(STORE, JSON.stringify(ST)); } catch(e){}
  }, 0);
}
/* iOS kills a backgrounded tab without ceremony — flush inline */
function persistNow(){
  if (!persistPending) return;
  clearTimeout(persistPending);
  persistPending = 0;
  try { localStorage.setItem(STORE, JSON.stringify(ST)); } catch(e){}
}
document.addEventListener('visibilitychange', () => { if (document.hidden) persistNow(); });
window.addEventListener('pagehide', persistNow);

function pref(patch){
  if (patch){ Object.assign(ST.pref, patch); persist(); }
  return ST.pref;
}
function saveSlot(snap){ ST.save = snap || null; persist(); }

/* ── UI-only preferences in their OWN key (il-kiri's dock rule): a UI
   preference is not the game, so binning a table must never forget how
   you keep the rules folded. ─────────────────────────────────────── */
const UIKEY = 'karti_poker_ui_v1';
let rulesOpen = false;
let setupOpen = false;               /* the setup sheet's rules — CLOSED */
try { rulesOpen = localStorage.getItem(UIKEY + '.rules') === '1'; } catch(e){}
try { setupOpen = localStorage.getItem(UIKEY + '.setup') === '1'; } catch(e){}
function setSetupOpen(open){
  setupOpen = !!open;
  try { localStorage.setItem(UIKEY + '.setup', setupOpen ? '1' : '0'); } catch(e){}
}

/* the machine, by the club's own names — read off klabb's published
   lobby so a difficulty is called the same thing at every table */
function levels(){
  try {
    const L = KLB.lobby && KLB.lobby.levels;
    if (Array.isArray(L) && L.length) return L;
  } catch(e){}
  return [{ level:1, name:'Gentle', note:'Will miss things.' },
          { level:2, name:'Normal', note:'Plays properly.' },
          { level:3, name:'Ruthless', note:'Plays to win.' }];
}
function levelName(k){
  const L = levels().find(x => x.level === k);
  return (L && L.name) || 'MAKNA';
}
function levelWords(k){
  /* the club's English names, given a Maltese voice. The NAME is the
     machine's name in both languages; only the note is translated. */
  if (k === 1) return { n: T('Gentle', 'Kalm'),    i: T('Will miss things.', 'Jitlef affarijiet.') };
  if (k === 3) return { n: T('Ruthless', 'Bla ħniena'), i: T('Plays to win.', 'Jilgħab biex jirbaħ.') };
  return { n: T('Normal', 'Normali'), i: T('Plays properly.', 'Jilgħab sew.') };
}

/* ═══════════════════════════════════════════════════════════════════
   NAMING A HAND — the engine returns a packed integer and never a
   word, because engine state is shared and audited (js/lang.js rule
   5). The words live here, at the point of display, in both languages.
   FLOP, TURN and RIVER are NAMES and stay themselves in both.
   ═══════════════════════════════════════════════════════════════════ */
function handName(v){
  const c = E.catOf(v);
  const k = E.kicksOf(v);
  switch (c){
    case E.CAT.SFLUSH:
      return k[0] === 14 ? T('Royal flush', 'Sekwenza rjali')
                         : T('Straight flush', 'Sekwenza tal-istess kulur');
    case E.CAT.QUADS:    return T('Four of a kind', 'Erbgħa l-istess');
    case E.CAT.BOAT:     return T('Full house', 'Tlieta u par');
    case E.CAT.FLUSH:    return T('Flush', 'Kulur');
    case E.CAT.STRAIGHT: return T('Straight', 'Sekwenza');
    case E.CAT.TRIPS:    return T('Three of a kind', 'Tlieta l-istess');
    case E.CAT.TWOPAIR:  return T('Two pair', 'Żewġ pari');
    case E.CAT.PAIR:     return T('Pair', 'Par');
    default:             return T('High card', 'L-ogħla karta');
  }
}
const STREET_NAME = ['PREFLOP', 'FLOP', 'TURN', 'RIVER'];

/* ═══════════════════════════════════════════════════════════════════
   DRAWING — klabb's pack, our chips, and the shelf mark
   ═══════════════════════════════════════════════════════════════════ */
function rr(x, y, w, h, r){
  const n = v => Math.round(v * 100) / 100;
  return 'M' + n(x+r) + ' ' + n(y) + 'H' + n(x+w-r) + 'A' + r + ' ' + r + ' 0 0 1 ' + n(x+w) + ' ' + n(y+r) +
         'V' + n(y+h-r) + 'A' + r + ' ' + r + ' 0 0 1 ' + n(x+w-r) + ' ' + n(y+h) +
         'H' + n(x+r) + 'A' + r + ' ' + r + ' 0 0 1 ' + n(x) + ' ' + n(y+h-r) +
         'V' + n(y+r) + 'A' + r + ' ' + r + ' 0 0 1 ' + n(x+r) + ' ' + n(y) + 'Z';
}
function cardFrame(x, y, w, h, t){
  return '<path fill-rule="evenodd" d="' + rr(x, y, w, h, 1.5) +
         rr(x + t, y + t, w - 2*t, h - 2*t, 0.8) + '"/>';
}
/* the tile mark: two cards face down and a chip in front of them —
   the silhouette of a bet, which is what this game is. Geometry only,
   one weight, told apart by shape, exactly like the klabb marks. */
const TILE_MARK =
  '<g transform="rotate(-13 8 12)">' + cardFrame(2.6, 3.2, 8.4, 12.6, 1) + '</g>' +
  '<g transform="rotate(11 15 11)">' + cardFrame(11.4, 2.4, 8.4, 12.6, 1) + '</g>' +
  '<path fill-rule="evenodd" d="M12 15.1a4.5 4.5 0 1 0 0 9 4.5 4.5 0 0 0 0-9zm0 1.6a2.9 2.9 0 1 1 0 5.8 2.9 2.9 0 0 1 0-5.8z"/>' +
  '<path d="M11.2 14.9h1.6v1.9h-1.6zM11.2 22.4h1.6v1.9h-1.6z' +
    'M7.1 18.6h1.9v1.6H7.1zM15 18.6h1.9v1.6H15z"/>';

let defsDone = false;
function injectDefs(){
  if (defsDone || document.getElementById('pk-defs')) { defsDone = true; return; }
  defsDone = true;
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('id', 'pk-defs');
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('style', 'position:absolute;width:0;height:0;overflow:hidden;pointer-events:none');
  svg.innerHTML = '<symbol id="pk-t-poker" viewBox="0 0 24 24">' + TILE_MARK + '</symbol>';
  document.body.appendChild(svg);
}

/* ONE CHIP, drawn — the dealer button, a blind marker and the little
   disc beside a seat's bet all come out of here. Geometry, one colour
   from CSS, told apart by the letter on it. */
function chip(txt, cls){
  return '<span class="pk-chip' + (cls ? ' ' + cls : '') + '" aria-hidden="true">' +
         '<svg viewBox="0 0 24 24" focusable="false">' +
         '<circle class="pk-chip-o" cx="12" cy="12" r="11"/>' +
         '<circle class="pk-chip-i" cx="12" cy="12" r="7.4"/>' +
         '<path class="pk-chip-e" d="M12 .6v3.4M12 20v3.4M.6 12h3.4M20 12h3.4' +
           'M3.9 3.9l2.4 2.4M17.7 17.7l2.4 2.4M20.1 3.9l-2.4 2.4M6.3 17.7l-2.4 2.4"/>' +
         '</svg><i>' + esc(txt || '') + '</i></span>';
}

/* one card of OURS. Face drawing is klabb's; the button, the data and
   the highlight are ours. */
function cardBtn(c, o){
  o = o || {};
  const w = o.w || 52;
  const face = o.face !== false && c >= 0;
  const body = !face ? DECK.cardBack() : DECK.cardFace(c);
  const label = !face ? T('Face-down card', 'Karta bil-wiċċ għal isfel') : DECK.nameOf(c);
  return '<span class="kb-card pk-c' + (o.lit ? ' pk-lit' : '') + (o.dim ? ' pk-dim' : '') +
    (face ? '' : ' down') + (o.cls ? ' ' + o.cls : '') + '"' +
    ' data-cid="' + c + '"' +
    ' style="width:' + w + 'px;height:' + Math.round(w * 1.4) + 'px' +
      (o.left != null ? ';margin-left:' + o.left + 'px' : '') + '"' +
    ' aria-hidden="true">' + body + '</span>';
}
/* an empty community slot — the felt reads as laid on purpose even
   before a card lands on it */
function slot(w){
  return '<span class="pk-slot" style="width:' + w + 'px;height:' +
         Math.round(w * 1.4) + 'px" aria-hidden="true"></span>';
}
/* THE DECK — three sheets, the origin every dealt card comes out of */
function deckHTML(w){
  return '<span class="pk-deck" aria-hidden="true">' +
         cardBtn(-1, { face:false, w }) + '</span>';
}
/* the cards a screen reader must be told about. cardBtn() paints
   aria-hidden spans — correct, they are pictures — so the row that
   holds them carries the words. Without this a blind player has never
   been able to read their own hole cards. */
function cardsLabel(cards, faceDown){
  if (!cards || !cards.length) return '';
  if (faceDown) return cards.length + ' ' + T('face-down cards', 'karti bil-wiċċ għal isfel');
  return cards.map(c => DECK.nameOf(c)).join(', ');
}

/* ═══════════════════════════════════════════════════════════════════
   MOTION — the deal, the fan, the refusal.

   Three rules this whole section obeys, and they are not negotiable:

   1. TRANSFORM AND OPACITY ONLY. Never margin, width, top or left.
   2. DECORATION, NEVER TRAFFIC. Every animation here runs AFTER the
      DOM already says the truth. The felt is innerHTML-replaced on
      every state change, so this is FLIP with only the Invert-and-Play
      half: the cards are already in their final places, we put them
      back at the deck for a moment and let them fly home. If a move
      lands mid-flight — and online the relay can outrun any
      choreography — finishAll() ends the old one instantly. Nothing is
      ever queued behind an animation, no turn is ever delayed, and no
      outcome depends on one.
   3. DETERMINISTIC. Not one Math.random() in here. Two phones at the
      same online table compute the same tilt from the card's index, so
      no tilt ever has to go on the wire.
   ═══════════════════════════════════════════════════════════════════ */
const MO_FLIGHT = 260;              /* one card's flight, ms           */
const MO_MAX_AIR = 12;              /* concurrent flying cards, capped:
                                       each promoted layer is a GPU
                                       texture, and a phone's budget is
                                       small. The stagger is stretched
                                       to honour this, never the count. */
function moStagger(n){
  if (n <= 1) return 0;
  const budget = Math.min(60, Math.round(MO_FLIGHT / (n - 1)));
  const cap = Math.ceil(MO_FLIGHT / (MO_MAX_AIR - 1));
  return Math.max(cap, budget);
}
/* --ease from index.html as a literal: a WAAPI easing is not a CSS
   property and cannot resolve var(). */
const MO_EASE = 'cubic-bezier(.22,.9,.28,1)';

/* the OS setting and the app's own toggle both mean it */
function noMotion(){
  try {
    return document.body.classList.contains('reduced') ||
           (window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches);
  } catch(e){ return false; }
}

let moAnims = [], moPend = [];
function moFinishAll(){
  const p = moPend; moPend = [];
  for (let i = 0; i < p.length; i++){ try { p[i](); } catch(e){} }
  const a = moAnims; moAnims = [];
  for (let i = 0; i < a.length; i++){ try { a[i].finish(); } catch(e){} }
}
function moTrack(a, el){
  moAnims.push(a);
  const off = () => {
    if (el) el.style.willChange = '';
    const i = moAnims.indexOf(a);
    if (i >= 0) moAnims.splice(i, 1);
  };
  a.addEventListener('finish', off);
  a.addEventListener('cancel', off);
}
function moSkipOnTap(root){
  root.addEventListener('pointerdown', () => { if (moAnims.length) moFinishAll(); }, true);
}

/* ── THE FAN ───────────────────────────────────────────────────────
   Static geometry, written once per render. 3deg a card capped at a
   26deg total spread, and the outer cards dropping 10px on a quadratic
   — the way a real held hand curves. Two knobs, not a moved origin, so
   rotation and drop can be tuned separately against a viewport that
   must never scroll. */
function fanCards(els, n){
  if (n < 2){ els.forEach(e => { e.style.removeProperty('--fr');
                                 e.style.removeProperty('--fy'); e._moRest = ''; }); return; }
  const SPREAD = Math.min(4.5, 26 / (n - 1));
  const half = (n - 1) / 2;
  /* the outer cards drop, quadratically — but only once there are
     enough of them for a curve to mean anything. On two held cards a
     uniform drop is not a curve, it is just 10px of wasted headroom. */
  const LIFT = (n >= 5 && half > 0) ? 10 / (half * half) : 0;
  els.forEach((el, i) => {
    const d = i - half;
    const fr = +(d * SPREAD).toFixed(2);
    const fy = Math.round(LIFT * d * d);
    el.style.setProperty('--fr', fr + 'deg');
    el.style.setProperty('--fy', fy + 'px');
    /* the resting transform, kept so a flight ends exactly on it
       instead of snapping off a transform:none keyframe */
    el._moRest = 'translateY(' + fy + 'px) rotate(' + fr + 'deg)';
  });
}

/* ── THE DEAL ──────────────────────────────────────────────────────
   Invert-and-Play. Every getBoundingClientRect() is read BEFORE any
   style is written; interleaving reads and writes is the layout-thrash
   failure mode. */
function dealIn(els, from, opt){
  opt = opt || {};
  if (!els.length || !from || !from.width) return;
  if (noMotion()){
    /* reduced motion: no flight, no stagger, no arc — a 120ms fade,
       and the cards are already exactly where they belong. */
    els.forEach(el => {
      try { moTrack(el.animate([{ opacity:0 }, { opacity:1 }],
        { duration:120, easing:'linear', fill:'backwards' }), el); } catch(e){}
    });
    return;
  }
  const step = moStagger(els.length);
  const rects = els.map(el => el.getBoundingClientRect());   /* READ … */
  els.forEach((el, i) => {                                   /* … WRITE */
    const r = rects[i];
    if (!r.width) return;
    const dx = Math.round(from.left + from.width / 2 - (r.left + r.width / 2));
    const dy = Math.round(from.top + from.height / 2 - (r.top + r.height / 2));
    const tilt = -8 + (i % 3) * 6;             /* -8 / -2 / +4, by index */
    const rest = el._moRest || '';
    const delay = i * step;
    /* face-down out of the deck, turning over as it lands: scaleX
       through zero at 82%, face swapped in at the crossing. One
       animation, one timer, no second SVG in the DOM. */
    let reveal = null;
    if (opt.flip && el.firstChild){
      const faceHTML = el.innerHTML;
      let did = false;
      reveal = () => {
        if (did) return; did = true;
        if (el.isConnected){ el.innerHTML = faceHTML; el.classList.remove('down'); }
      };
      el.innerHTML = DECK.cardBack();
      el.classList.add('down');
      moPend.push(reveal);
      setTimeout(reveal, delay + Math.round(MO_FLIGHT * 0.82));
    }
    el.style.willChange = 'transform,opacity';
    let a;
    try {
      a = el.animate([
        { offset:0,   opacity:.85,
          transform:'translate3d(' + dx + 'px,' + dy + 'px,0) rotate(' + tilt + 'deg) scale(.92) ' + rest },
        { offset:.55, opacity:1,
          transform:'translate3d(' + Math.round(dx * .42) + 'px,' + Math.round(dy * .42 - 14) + 'px,0) ' +
                    'rotate(' + (tilt * .4).toFixed(1) + 'deg) scale(1.02) ' + rest },
        { offset:.82, opacity:1,
          transform:'scale3d(' + (opt.flip ? '.06' : '1') + ',1,1) ' + rest },
        { offset:1,   opacity:1, transform: rest || 'none' }
      ], { duration: MO_FLIGHT, delay, easing: MO_EASE, fill:'backwards' });
    } catch(e){ el.style.willChange = ''; if (reveal) reveal(); return; }
    moTrack(a, el);
  });
}

/* ── SEQUENTIAL REVEAL ─────────────────────────────────────────────
   A showdown that lands in one lump is a showdown nobody reads. One
   row at a time, 110ms apart, opacity and a small rise — and the whole
   thing is skipped outright under reduced motion, where the rows are
   simply there and the ticker carries the result. */
function revealRows(els){
  if (noMotion()) return;
  els.forEach((el, i) => {
    try {
      moTrack(el.animate([
        { opacity:0, transform:'translateY(6px)' },
        { opacity:1, transform:'none' }
      ], { duration:180, delay: i * 110, easing: MO_EASE, fill:'backwards' }), el);
    } catch(e){}
  });
}

/* ── REFUSAL ───────────────────────────────────────────────────────
   Silence on tap is the classic mobile failure. A refused control
   shakes (transform only), rings red, buzzes, and SAYS the rule —
   which is the whole reason these controls carry aria-disabled and not
   disabled: a disabled button is out of the tab order and can never
   explain itself. */
function refuse(el, why){
  cue('ui.error', { gain: 0.9 }, true);
  try { const S = window.KARTI_SFX; if (S && S.haptic) S.haptic('no'); } catch(e){}
  if (el){
    el.classList.add('pk-bad');
    setTimeout(() => { try { el.classList.remove('pk-bad'); } catch(e){} }, 900);
    if (!noMotion()){
      try {
        moTrack(el.animate([
          { transform:'translateX(0px)' },
          { transform:'translateX(-5px)', offset:.25 },
          { transform:'translateX(5px)',  offset:.55 },
          { transform:'translateX(-3px)', offset:.8 },
          { transform:'translateX(0px)' }
        ], { duration:220, easing:'linear' }), el);
      } catch(e){}
    }
  }
  if (why) say(why);
}

/* ── THE TICKER ────────────────────────────────────────────────────
   The hint line doubles as the event ticker: role="status" and
   aria-live="polite" are set on it in table(), so everything the
   motion says is also spoken. Replaced, never appended; clears back to
   the hint after 2200ms. */
let sayUntil = 0, sayTimer = 0;
function say(html){
  if (!UI || !UI.say) return;
  UI.say.innerHTML = html;
  sayUntil = Date.now() + 2200;
  clearTimeout(sayTimer);
  const m = M;
  sayTimer = setTimeout(() => {
    sayUntil = 0;
    if (M === m && M && !M.dead && UI) render();
  }, 2200);
}

/* ── FOCUS, ACROSS AN innerHTML REPLACEMENT ────────────────────────
   Nothing used to restore it, which made this table unusable with a
   keyboard or a switch: every render dropped focus to <body> — and a
   poker table re-renders on every chip anybody moves. preventScroll is
   mandatory: the shell is 100dvh with overflow hidden and a
   focus-scroll would shift the felt. */
function focusKey(){
  const a = document.activeElement;
  if (!a || !UI || !UI.root || !UI.root.contains(a) || a === UI.root) return null;
  if (a.hasAttribute('data-act')) return 'a|' + a.getAttribute('data-act');
  if (a.id) return 'i|' + a.id;
  return null;
}
function refocus(key){
  if (!key || !UI || !UI.root) return;
  const kind = key.charAt(0), v = key.slice(2);
  const q = '"' + String(v).replace(/["\\]/g, '\\$&') + '"';
  let el = null;
  try {
    /* PICK THE FOCUSABLE ONE: the same data-act can sit on a decorated
       wrapper and on the real button, and focusing the wrapper silently
       drops focus to <body>. */
    const all = kind === 'a' ? UI.root.querySelectorAll('[data-act=' + q + ']')
                             : UI.root.querySelectorAll('#' + CSS.escape(v));
    for (let i = 0; i < all.length && !el; i++)
      if (all[i].tabIndex >= 0 && all[i].offsetParent !== null) el = all[i];
  } catch(e){ return; }
  if (el && el.focus){
    try { el.focus({ preventScroll:true }); } catch(e){ try { el.focus(); } catch(e2){} }
  }
}

/* ═══════════════════════════════════════════════════════════════════
   SOUND — existing ids only, through one gate so a FAST test run does
   not machine-gun the mixer. (klabb's spacer idea, one level.)
   ═══════════════════════════════════════════════════════════════════ */
let cueAt = 0;
function cue(id, opts, big){
  const S = window.KARTI_SFX;
  if (!S) return;
  const now = Date.now();
  if (!big && now - cueAt < 45) return;
  cueAt = Math.max(cueAt, now);
  try { S.play(id, opts); } catch(e){}
}
function cueIn(ms, fn){
  const m = M;
  setTimeout(() => { if (M === m && M && !M.dead){ try { fn(); } catch(e){} } }, ms);
}

/* ═══════════════════════════════════════════════════════════════════
   THE RUNNER — (opts, seed, log) and one door for every move.
   ═══════════════════════════════════════════════════════════════════ */
let M = null;
let UI = null;
let FAST = false;
const moveSubs = [];
const stateSubs = [];
function fire(list, a){ for (const f of list.slice()){ try { f(a); } catch(e){} } }

/* THE ONE PLACE ANYTHING IN POKER TOUCHES Math.random: a brand-new
   local match choosing its seed, which is skarta's pattern. From here
   on the seed is data, the engine is pure, and every phone replaying
   the same log lands on the same table. */
function newSeed(){ return (Math.random() * 0xFFFFFFFF) >>> 0; }

function buildState(opts, seed, log){
  const st = E.deal(opts, seed >>> 0);
  for (let i = 0; i < log.length; i++) E.apply(st, log[i]);
  return st;
}

function startMatch(opts, seed, log){
  stopThinking();
  M = {
    opts: clone(opts || {}),
    seed: (seed == null ? newSeed() : seed) >>> 0,
    log: log ? clone(log) : [],
    st: null, ctx: null,
    tmp: {},                       /* raiseTo: the slider's value      */
    timer: 0, dead: false, finished: false,
    recorded: 0,                   /* book rows already sent to the record */
    net: null, meta: null
  };
  M.st = buildState(M.opts, M.seed, M.log);
  M.recorded = M.st.book.length;   /* a restored save does not re-count */
  applyMeta();
  return M;
}
function applyMeta(){
  if (!M || !M.meta || !M.st) return;
  M.meta.forEach((m, i) => {
    const s = M.st.seats[i];
    if (!s || !m) return;
    if (m.name) s.name = m.name;
    if (m.own)  s.own  = m.own;
    if (m.lvl)  s.lvl  = m.lvl;
  });
}
function stopThinking(){
  if (M && M.timer){ clearTimeout(M.timer); M.timer = 0; }
}
function ownerOf(i){
  if (!M) return 'ai';
  const s = M.st.seats[i];
  return s && s.own ? s.own : 'ai';
}
const isLocal = i => { const o = ownerOf(i); return o === 'me' || o === 'hot'; };

function doMove(seat, move, src){
  if (!M || M.dead) return { ok:false, err:'no game' };
  if (E.over(M.st)) return { ok:false, err:'game over' };
  const t = E.turn(M.st);
  if (t !== seat) return { ok:false, err:'not seat ' + seat + "'s turn (it is " + t + ')' };
  if (!E.check(M.st, move, seat)) return { ok:false, err:'illegal move' };
  const rec = clone(move);
  rec.seat = seat;
  const idx = M.log.length;
  M.log.push(rec);
  E.apply(M.st, rec);
  autosave();
  fire(moveSubs, { seat, move:clone(move), index:idx, src:src || 'local' });
  fire(stateSubs, { reason:'move', index:idx });
  return { ok:true, index:idx };
}

function rollbackTo(n){
  if (!M) return null;
  n = Math.max(0, Math.min(M.log.length, n | 0));
  stopThinking();
  M.log = M.log.slice(0, n);
  M.st = buildState(M.opts, M.seed, M.log);
  applyMeta();
  M.tmp = {};
  M.recorded = Math.min(M.recorded, M.st.book.length);
  autosave();
  fire(stateSubs, { reason:'rollback', index:n });
  return n;
}
/* offline undo point: back to the start of THIS player's last decision.
   It never crosses back over a settled hand — undoing a pot that has
   already been paid out is not a thing this table does. */
function undoPoint(){
  if (!M) return -1;
  for (let i = M.log.length - 1; i >= 0; i--){
    const mv = M.log[i];
    if (mv.t === 'next' || mv.t === 'street') return -1;
    if (isLocal(mv.seat)) return i;
  }
  return -1;
}

function snapshot(){
  if (!M) return null;
  return { v:SAVE_V, gid:'poker', opts:clone(M.opts), seed:M.seed, log:clone(M.log) };
}
function autosave(){
  if (!M || M.net) return;
  if (E.over(M.st)){ saveSlot(null); return; }
  saveSlot(snapshot());
}

/* ═══════════════════════════════════════════════════════════════════
   THE SOUND OF A MOVE — one subscriber; rollback replays are silent by
   construction because they never pass through doMove. The record book
   (W/L, offline only) hangs here too: a TABLE is the result, not a
   hand, so it is written when the table breaks — see finish().
   ═══════════════════════════════════════════════════════════════════ */
moveSubs.push(ev => {
  if (!M || M.dead) return;
  const mv = ev.move, mine = ev.seat >= 0 && isLocal(ev.seat);
  const st = M.st;
  switch (mv.t){
    case 'show':  cue('card.open',  { gain: mine ? 0.8 : 0.6 }); return;
    case 'fold':  cue('card.throw', { gain: mine ? 0.8 : 0.55 }); return;
    case 'check': cue('ui.tap',     { gain: mine ? 0.85 : 0.5 }); return;
    case 'call':  cue('coin.tick',  { gain: mine ? 0.9 : 0.6 }); return;
    case 'bet': {
      const s = st.seats[ev.seat];
      /* an all-in is the loud one, and it is allowed to be */
      if (s && s.allin) cue('pack.charge', { gain: mine ? 1 : 0.8 }, true);
      else { cue('chain.add', { gain: mine ? 0.9 : 0.65 }, true);
             cueIn(90, () => cue('coin.tick', { gain: 0.6 }, true)); }
      return;
    }
    case 'street':
      if (st.phase === 'handover'){
        /* the pot going across the felt, and the cards turning over */
        if (st.show && st.show.showdown) cue('card.open', { gain: 0.9 }, true);
        cueIn(320, () => cue('money.pay', { gain: 0.95 }, true));
      } else {
        cue('card.deal', { gain: 0.75 }, true);
        const S = window.KARTI_SFX;
        if (S && S.run && st.street === 1) cueIn(70, () => S.run('card.deal', 2, 110, { gain: 0.5 }));
      }
      return;
    case 'next':
      cue('card.shuffle', { gain: 0.8 }, true);
      cueIn(240, () => { const S = window.KARTI_SFX;
        if (S && S.run) S.run('card.deal', Math.min(M ? M.st.n * 2 : 6, 8), 85, { gain: 0.5 }); });
      return;
  }
});

/* ═══════════════════════════════════════════════════════════════════
   THE STYLESHEET — injected once, scoped to #scr-party. The kb-* face
   rules are repeated here from js/klabb.js's runtime sheet because
   that sheet only exists once a klabb game has been OPENED, and a
   poker felt must not depend on somebody having played Briscola
   first. Identical rules twice is harmless; a pack styled by luck is
   not.

   THE IDENTITY: kazin green, not rummy's navy and not skarta's black.
   A ring of light over the middle of the cloth, a gold rail round the
   edge, and chips — the three things that make a table read as poker
   at a glance on a phone.
   ═══════════════════════════════════════════════════════════════════ */
function injectCSS(){
  injectDefs();
  if (document.getElementById('pk-runtime-css')) return;
  const st = document.createElement('style');
  st.id = 'pk-runtime-css';
  st.textContent =
    /* THE THEMED TOKENS. Gold is the app's --kx-accent (the equipped
       theme's accent), never a hard-coded hex of our own — so a player
       who dressed the app dresses this felt with it. The felt greens are
       the stock cloth; js/deck-kit.js repaints .pk-table whenever a felt
       is equipped, exactly as on every other card table. */
    '#scr-party{--pk-felt:#155238;--pk-felt2:#08281B;' +
      '--pk-gold:var(--kx-accent,var(--gold,#FFC542));' +
      '--pk-ink:var(--kx-ink,#F4EFFF);--pk-hot:var(--kx-accent-2,#E63950)}' +

    /* ── the card faces (klabb's rules, restated — see header) ── */
    /* TRANSFORM, NEVER MARGIN. margin-top is a layout property; a lift
       riding on it re-lays the whole row every frame. */
    '#scr-party .kb-card{position:relative;flex:0 0 auto;padding:0;border:0;background:none;' +
      'border-radius:7px;line-height:0;display:block;' +
      'box-shadow:0 2px 4px rgba(0,0,0,.5),0 6px 14px rgba(0,0,0,.35);' +
      'transition:transform .16s var(--ease),box-shadow .13s var(--ease)}' +
    '#scr-party .kb-svg{width:100%;height:100%;display:block;border-radius:7px;' +
      'overflow:hidden;font-family:var(--body),-apple-system,"Segoe UI",Roboto,Arial,sans-serif}' +
    '#scr-party .kb-stock{fill:#FCF7EA;stroke:rgba(0,0,0,.34);stroke-width:1.1}' +
    '#scr-party .kb-svg.kb-r{fill:#C7192B;color:#C7192B}' +
    '#scr-party .kb-svg.kb-b{fill:#17131B;color:#17131B}' +
    '#scr-party .kb-idx text{font-weight:800;font-size:25px;letter-spacing:-.02em;' +
      'fill:currentColor;stroke:none}' +
    '#scr-party .kb-panel{fill:#F4E7C6;stroke:currentColor;stroke-width:1.5}' +
    '#scr-party .kb-ink{fill:currentColor;stroke:none}' +
    '#scr-party .kb-face{fill:#FCF7EA;stroke:currentColor;stroke-width:1.5}' +
    '#scr-party .kb-hair{stroke:currentColor;stroke-width:1.1;opacity:.55;fill:none}' +

    /* ── ours ── */
    /* THE FAN, as static geometry. --fr / --fy are written once per
       render by fanCards(); nothing animates them, which is exactly why
       reduced motion keeps the fan and only kills the transition. Two
       hole cards get a small held-pair spread; the board never fans. */
    '#scr-party .pk-c{transform-origin:50% 50%;' +
      'transform:translateY(var(--fy,0px)) rotate(var(--fr,0deg))}' +
    '#scr-party .pk-c.pk-lit{box-shadow:0 0 0 2.5px var(--pk-gold),0 6px 14px rgba(0,0,0,.5)}' +
    '#scr-party .pk-c.pk-dim{opacity:.42}' +
    '#scr-party .pk-c.pk-dim .kb-svg{filter:grayscale(.85)}' +
    '#scr-party .pk-slot{display:block;flex:0 0 auto;border-radius:7px;' +
      'border:1.5px dashed rgba(255,255,255,.17);background:rgba(0,0,0,.14)}' +
    /* THE DECK — motion needs an origin. Without a deck on the felt the
       cards fly in from an invisible point and the eye reads it as
       noise rather than as dealing. Three sheets, drawn with offset
       shadows so it costs one node. */
    '#scr-party .pk-deck{position:absolute;left:11px;top:11px;z-index:1;line-height:0;' +
      'pointer-events:none}' +
    '#scr-party .pk-deck .kb-card{box-shadow:0 4px 10px rgba(0,0,0,.5),' +
      '2px -2px 0 -1px #0A2A1C,2px -2px 0 0 rgba(255,255,255,.12),' +
      '4px -4px 0 -1px #0A2A1C,4px -4px 0 0 rgba(255,255,255,.08)}' +
    /* the refusal ring — pre-painted, opacity only, no blur */
    '#scr-party .pk-bad{position:relative}' +
    '#scr-party .pk-bad::after{content:"";position:absolute;inset:-3px;border-radius:11px;' +
      'border:1.5px solid #FF6B7A;pointer-events:none;opacity:1}' +
    /* ILLEGAL IS NOT DISABLED. A disabled button leaves the tab order
       and can never say why it refused; aria-disabled keeps the control
       reachable and hangs the actual rule off data-why. */
    '#scr-party [aria-disabled="true"]{cursor:default}' +
    '#scr-party .pk-act[aria-disabled="true"]{opacity:.34}' +
    /* NOT YOUR GO: your own cards go quiet. Both compositor-tier. */
    '#scr-party .pk-me.pk-off .h{opacity:.55;filter:saturate(.5)}' +
    /* the legal action breathes — a pre-painted ring faded with
       opacity, never an animated box-shadow */
    '#scr-party .pk-act.pk-go{position:relative}' +
    '#scr-party .pk-act.pk-go::after{content:"";position:absolute;inset:-3px;border-radius:13px;' +
      'border:2px solid var(--pk-gold);pointer-events:none;opacity:.3;' +
      'animation:pkBreath 2.4s var(--ease) infinite}' +
    '@keyframes pkBreath{0%,100%{opacity:.2}50%{opacity:.66}}' +
    /* ── reduced motion: kill the transitions and the keyframes, KEEP
       the fan. The fan is geometry, not motion — nothing about it
       moves — and the game stays fully playable without it. ── */
    '@media (prefers-reduced-motion:reduce){' +
      '#scr-party .kb-card{transition:none}' +
      '#scr-party .pk-act.pk-go::after{animation:none;opacity:.5}}' +
    'body.reduced #scr-party .kb-card{transition:none}' +
    'body.reduced #scr-party .pk-act.pk-go::after{animation:none;opacity:.5}' +

    /* ── one chip ── */
    '#scr-party .pk-chip{position:relative;display:inline-grid;place-items:center;' +
      'width:19px;height:19px;flex:0 0 auto;vertical-align:middle}' +
    '#scr-party .pk-chip svg{grid-area:1/1;width:100%;height:100%;display:block}' +
    '#scr-party .pk-chip i{grid-area:1/1;font:900 8px/1 var(--disp);font-style:normal;' +
      'color:#241800;letter-spacing:0}' +
    '#scr-party .pk-chip-o{fill:#EFE3C8;stroke:rgba(0,0,0,.45);stroke-width:1}' +
    '#scr-party .pk-chip-i{fill:#FFF8E6;stroke:rgba(0,0,0,.2);stroke-width:.8}' +
    '#scr-party .pk-chip-e{stroke:#B4212F;stroke-width:2.6;stroke-linecap:round;fill:none}' +
    '#scr-party .pk-chip.sb .pk-chip-e{stroke:#2C6FD1}' +
    '#scr-party .pk-chip.bb .pk-chip-e{stroke:#1F8A4C}' +

    /* ── the felt ── */
    '#scr-party .pt-host.pk-host{align-items:stretch;justify-content:stretch;overflow:visible}' +
    '#scr-party .pk-table{flex:1;min-height:0;width:100%;display:flex;flex-direction:column;' +
      'gap:5px;padding:7px 7px 8px;border-radius:16px;position:relative;' +
      'background:radial-gradient(120% 85% at 50% 34%,#1E7A50 0%,var(--pk-felt) 46%,var(--pk-felt2) 100%);' +
      'border:1px solid rgba(0,0,0,.5);box-shadow:inset 0 2px 0 rgba(255,255,255,.07),' +
      'inset 0 -18px 34px rgba(0,0,0,.42)}' +

    /* ── the rail of other seats ── */
    '#scr-party .pk-opps{flex:0 0 auto;display:flex;gap:6px;overflow-x:auto;overflow-y:hidden;' +
      'padding:2px 2px 4px;-webkit-overflow-scrolling:touch;scrollbar-width:none}' +
    '#scr-party .pk-opps::-webkit-scrollbar{display:none}' +
    '#scr-party .pk-opp{flex:0 0 auto;position:relative;display:flex;flex-direction:column;' +
      'align-items:center;gap:2px;min-width:66px;padding:4px 7px 5px;border-radius:11px;' +
      'background:rgba(0,0,0,.30);border:1px solid rgba(255,255,255,.09)}' +
    '#scr-party .pk-opp.on{background:rgba(255,197,66,.17);border-color:rgba(255,197,66,.6)}' +
    '#scr-party .pk-opp.fold{opacity:.42}' +
    '#scr-party .pk-opp.out{opacity:.3}' +
    '#scr-party .pk-opp .n{font:900 8.5px/1.2 var(--disp);letter-spacing:.07em;' +
      'text-transform:uppercase;color:rgba(255,255,255,.68);max-width:82px;' +
      'white-space:nowrap;overflow:hidden;text-overflow:ellipsis}' +
    '#scr-party .pk-opp.on .n{color:var(--pk-gold)}' +
    '#scr-party .pk-opp .h{display:flex;gap:2px;line-height:0}' +
    '#scr-party .pk-opp .st{font:900 12px/1 var(--disp);color:#FFF}' +
    '#scr-party .pk-opp .bt{display:flex;align-items:center;gap:3px;' +
      'font:700 9px/1 ui-monospace,SFMono-Regular,Menlo,monospace;color:#FFE9B0;' +
      'padding:1px 5px 1px 2px;border-radius:999px;background:rgba(0,0,0,.4);' +
      'border:1px solid rgba(255,197,66,.35)}' +
    '#scr-party .pk-opp .mk{position:absolute;top:-5px;right:-4px}' +
    /* the button/blind chip sits over the top-right corner, so a marked
       seat's NAME is given the room back — otherwise the chip lands on
       the last letter and "NORMAL 1" reads as "NORMAL" */
    '#scr-party .pk-opp.mkd .n{padding-right:13px}' +
    '#scr-party .pk-opp .tag{font:900 8px/1.3 var(--disp);letter-spacing:.09em;' +
      'text-transform:uppercase;color:rgba(255,255,255,.5)}' +
    '#scr-party .pk-opp.win .tag{color:var(--pk-gold)}' +

    /* ── the middle: the pot, and the five ── */
    '#scr-party .pk-mid{flex:1 1 auto;min-height:104px;position:relative;display:flex;' +
      'flex-direction:column;align-items:center;justify-content:center;gap:8px;' +
      'padding:9px 8px 7px;border-radius:14px;overflow:hidden;' +
      'background:radial-gradient(105% 130% at 50% 40%,rgba(255,255,255,.09) 0%,' +
      'rgba(255,255,255,0) 62%),rgba(0,0,0,.15);' +
      'border:1px solid rgba(0,0,0,.35)}' +
    /* the etched ring: an empty middle still reads as laid on purpose */
    '#scr-party .pk-mid::before{content:"";position:absolute;inset:6px;border-radius:9px;' +
      'border:1px solid rgba(255,255,255,.07);pointer-events:none}' +
    '#scr-party .pk-pot{position:relative;z-index:1;display:flex;align-items:center;gap:6px;' +
      'padding:3px 12px 3px 5px;border-radius:999px;background:rgba(0,0,0,.42);' +
      'border:1px solid rgba(255,197,66,.4);box-shadow:0 2px 8px rgba(0,0,0,.4)}' +
    '#scr-party .pk-pot b{font:900 15px/1 var(--disp);color:var(--pk-gold)}' +
    '#scr-party .pk-pot i{font:900 8.5px/1 var(--disp);font-style:normal;letter-spacing:.13em;' +
      'text-transform:uppercase;color:rgba(255,255,255,.55)}' +
    '#scr-party .pk-board{position:relative;z-index:1;display:flex;gap:4px;align-items:center}' +
    '#scr-party .pk-street{position:absolute;left:10px;bottom:6px;font:900 9.5px/1 var(--disp);' +
      'letter-spacing:.17em;color:rgba(255,255,255,.2);pointer-events:none}' +
    '#scr-party .pk-mode{position:absolute;right:10px;bottom:6px;font:900 9.5px/1 var(--disp);' +
      'letter-spacing:.17em;color:rgba(255,255,255,.2);pointer-events:none}' +

    /* ── the showdown board: every seat that showed, with its hand ── */
    /* it takes the SAME slack the middle had, so the felt never opens a
       hole under the result at the one moment everybody is reading it */
    '#scr-party .pk-show{flex:1 1 auto;min-height:0;width:100%;overflow-y:auto;' +
      'display:flex;flex-direction:column;justify-content:center;gap:3px;padding:4px 2px;' +
      '-webkit-overflow-scrolling:touch}' +
    '#scr-party .pk-sr{display:flex;align-items:center;gap:7px;padding:3px 8px;' +
      'border-radius:9px;background:rgba(0,0,0,.26)}' +
    '#scr-party .pk-sr.win{background:rgba(255,197,66,.16);' +
      'box-shadow:inset 0 0 0 1px rgba(255,197,66,.4)}' +
    '#scr-party .pk-sr .who{flex:1;min-width:0;font:900 9.5px/1.3 var(--disp);' +
      'letter-spacing:.06em;text-transform:uppercase;color:rgba(255,255,255,.8);' +
      'white-space:nowrap;overflow:hidden;text-overflow:ellipsis}' +
    '#scr-party .pk-sr.win .who{color:var(--pk-gold)}' +
    '#scr-party .pk-sr .hn{font:700 10px/1.3 var(--body);color:rgba(255,255,255,.62);' +
      'white-space:nowrap}' +
    '#scr-party .pk-sr .pl{font:900 10px/1 var(--disp);color:#7CE8AE;white-space:nowrap}' +
    '#scr-party .pk-sr .h{display:flex;gap:2px;line-height:0}' +

    /* ── the hint line ── */
    '#scr-party .pk-say{flex:0 0 auto;font:700 11px/1.45 var(--body);' +
      'color:rgba(255,255,255,.82);text-align:center;padding:0 8px;min-height:16px}' +
    '#scr-party .pk-say b{color:var(--pk-gold);font-weight:900}' +

    /* ── your own seat ── */
    '#scr-party .pk-me{flex:0 0 auto;display:flex;align-items:center;justify-content:center;' +
      'gap:10px;padding:4px 8px 0}' +
    '#scr-party .pk-me .h{display:flex;gap:4px;line-height:0}' +
    '#scr-party .pk-me .info{display:flex;flex-direction:column;gap:3px;align-items:flex-start}' +
    '#scr-party .pk-me .st{font:900 18px/1 var(--disp);color:#FFF}' +
    '#scr-party .pk-me .st i{display:block;font:700 8.5px/1.4 var(--disp);font-style:normal;' +
      'letter-spacing:.13em;text-transform:uppercase;color:rgba(255,255,255,.45)}' +
    '#scr-party .pk-me .bt{display:flex;align-items:center;gap:4px;' +
      'font:700 10px/1 ui-monospace,SFMono-Regular,Menlo,monospace;color:#FFE9B0;' +
      'padding:2px 7px 2px 3px;border-radius:999px;background:rgba(0,0,0,.4);' +
      'border:1px solid rgba(255,197,66,.35)}' +
    '#scr-party .pk-me .hn{font:700 10px/1.3 var(--body);color:#9FE8C0}' +

    /* ── the buttons a turn is made of ── */
    '#scr-party .pk-acts{flex:0 0 auto;display:flex;gap:7px;justify-content:center;' +
      'padding:5px 2px 0}' +
    '#scr-party .pk-act{flex:1 1 0;min-width:0;min-height:46px;padding:0 8px;border-radius:12px;' +
      'font:900 11px/1.15 var(--disp);letter-spacing:.06em;text-transform:uppercase;' +
      'color:#241800;background:linear-gradient(180deg,#FFD979,var(--pk-gold));' +
      'border:1px solid #FFE9B0;box-shadow:0 3px 0 -1px rgba(0,0,0,.4);' +
      '-webkit-tap-highlight-color:transparent}' +
    '#scr-party .pk-act small{display:block;font-size:8.5px;letter-spacing:.06em;opacity:.75;' +
      'margin-top:2px;font-weight:800}' +
    '#scr-party .pk-act.ghost{color:var(--txt);background:rgba(255,255,255,.08);' +
      'border-color:rgba(255,255,255,.2);box-shadow:none}' +
    '#scr-party .pk-act.hot{color:#FFF;background:linear-gradient(180deg,#E8556A,#B4212F);' +
      'border-color:#F0899A}' +
    '#scr-party .pk-act[disabled]{opacity:.34}' +
    '#scr-party .pk-act:not([disabled]):not([aria-disabled="true"]):active' +
      '{transform:translateY(2px);box-shadow:none}' +

    /* ── THE RAISE CONTROL. A thumb, not a mouse: a full-width range
       with a 30px thumb, four preset chips above it that are real 44px
       targets, and the amount printed big enough to read without
       looking for it. It slides UP over the buttons rather than
       reflowing the felt, so tapping RAISE never moves the cards. ── */
    '#scr-party .pk-bet{position:absolute;left:6px;right:6px;bottom:6px;z-index:26;' +
      'display:flex;flex-direction:column;gap:7px;padding:10px 11px 11px;border-radius:14px;' +
      'background:linear-gradient(180deg,#1B6446,#0B2E20);' +
      'border:1px solid rgba(255,197,66,.4);box-shadow:0 -6px 26px rgba(0,0,0,.55);' +
      'transform:translateY(112%);opacity:0;visibility:hidden;pointer-events:none;' +
      'transition:transform .2s var(--ease),opacity .2s var(--ease),visibility 0s .2s}' +
    '#scr-party .pk-bet.open{transform:none;opacity:1;visibility:visible;pointer-events:auto;' +
      'transition:transform .2s var(--ease),opacity .2s var(--ease)}' +
    '@media (prefers-reduced-motion:reduce){#scr-party .pk-bet{transition:none}}' +
    'body.reduced #scr-party .pk-bet{transition:none}' +
    '#scr-party .pk-bet-h{display:flex;align-items:baseline;justify-content:space-between;gap:8px}' +
    '#scr-party .pk-bet-h b{font:900 22px/1 var(--disp);color:var(--pk-gold)}' +
    '#scr-party .pk-bet-h i{font:700 9.5px/1.3 var(--disp);font-style:normal;' +
      'letter-spacing:.11em;text-transform:uppercase;color:rgba(255,255,255,.55);text-align:right}' +
    '#scr-party .pk-pre{display:flex;gap:6px}' +
    '#scr-party .pk-pre button{flex:1 1 0;min-height:44px;padding:0 4px;border-radius:10px;' +
      'font:900 9.5px/1.2 var(--disp);letter-spacing:.05em;text-transform:uppercase;' +
      'color:var(--txt);background:rgba(255,255,255,.08);border:1px solid rgba(255,255,255,.2);' +
      '-webkit-tap-highlight-color:transparent}' +
    '#scr-party .pk-pre button[aria-pressed="true"]{color:var(--pk-gold);' +
      'border-color:rgba(255,197,66,.6);background:rgba(255,197,66,.14)}' +
    '#scr-party .pk-pre button[disabled]{opacity:.3}' +
    '#scr-party .pk-sl{display:flex;align-items:center;gap:9px}' +
    '#scr-party .pk-sl input[type=range]{flex:1;min-width:0;height:34px;margin:0;' +
      'background:none;-webkit-appearance:none;appearance:none}' +
    '#scr-party .pk-sl input[type=range]::-webkit-slider-runnable-track{height:8px;' +
      'border-radius:999px;background:rgba(255,255,255,.16)}' +
    '#scr-party .pk-sl input[type=range]::-webkit-slider-thumb{-webkit-appearance:none;' +
      'width:30px;height:30px;margin-top:-11px;border-radius:50%;background:var(--pk-gold);' +
      'border:2px solid #FFF3D0;box-shadow:0 2px 6px rgba(0,0,0,.5)}' +
    '#scr-party .pk-sl input[type=range]::-moz-range-track{height:8px;border-radius:999px;' +
      'background:rgba(255,255,255,.16)}' +
    '#scr-party .pk-sl input[type=range]::-moz-range-thumb{width:30px;height:30px;' +
      'border-radius:50%;background:var(--pk-gold);border:2px solid #FFF3D0}' +
    '#scr-party .pk-nud{width:44px;height:44px;flex:0 0 auto;border-radius:12px;' +
      'font:900 20px/1 var(--disp);color:var(--txt);background:rgba(255,255,255,.09);' +
      'border:1px solid rgba(255,255,255,.2);-webkit-tap-highlight-color:transparent}' +
    '#scr-party .pk-nud[disabled]{opacity:.3}' +
    '#scr-party .pk-bet-go{display:flex;gap:7px}' +
    '#scr-party .pk-bet-go .pk-act{min-height:46px}' +

    /* ── the table tally ── */
    '#scr-party .pk-book{width:100%;max-width:320px;margin:6px auto;border-collapse:collapse}' +
    '#scr-party .pk-book td{padding:4px 8px;font-size:11.5px;color:rgba(255,255,255,.8);' +
      'border-bottom:1px solid rgba(255,255,255,.1)}' +
    '#scr-party .pk-book td.n{text-align:right;font:700 11px/1.4 ui-monospace,SFMono-Regular,' +
      'Menlo,monospace;white-space:nowrap}' +
    '#scr-party .pk-book tr.win td{color:var(--pk-gold)}' +
    '#scr-party .pk-book tr.out td{color:rgba(255,255,255,.36)}' +
    '#scr-party .pk-book td i{font-style:normal;color:rgba(255,255,255,.45);font-size:10px}' +

    /* ── the rules: a panel that HIDES AND SLIDES, not a wall. It drops
       from the top of the table and stops well above your cards,
       because a rule is only useful next to the thing it applies to.
       No scrim — the table under it stays live. ── */
    '#scr-party .pk-rules{position:absolute;top:0;left:0;right:0;z-index:30;max-height:54%;' +
      'display:flex;flex-direction:column;border-radius:14px;overflow:hidden;' +
      'background:linear-gradient(180deg,#175B3D,#092A1D);border:1px solid rgba(255,255,255,.16);' +
      'box-shadow:0 14px 30px rgba(0,0,0,.55);' +
      'transform:translateY(-108%);opacity:0;visibility:hidden;pointer-events:none;' +
      'transition:transform .26s var(--ease),opacity .26s var(--ease),visibility 0s .26s}' +
    '#scr-party .pk-rules.open{transform:none;opacity:1;visibility:visible;pointer-events:auto;' +
      'transition:transform .26s var(--ease),opacity .26s var(--ease)}' +
    '@media (prefers-reduced-motion:reduce){#scr-party .pk-rules{transition:none}}' +
    'body.reduced #scr-party .pk-rules{transition:none}' +
    '#scr-party .pk-rules-h{flex:0 0 auto;display:flex;align-items:center;' +
      'justify-content:space-between;padding:9px 4px 2px 14px}' +
    '#scr-party .pk-rules-h h4{margin:0;font:900 12px/1 var(--disp);letter-spacing:.1em;' +
      'text-transform:uppercase;color:var(--pk-gold)}' +
    '#scr-party .pk-rules-x{width:44px;height:44px;margin:-6px 0;border:0;background:none;' +
      'color:var(--txt);cursor:pointer;display:grid;place-items:center;' +
      '-webkit-tap-highlight-color:transparent}' +
    '#scr-party .pk-rules-x svg{width:16px;height:16px;stroke:currentColor;fill:none;' +
      'stroke-width:2.2;stroke-linecap:round}' +
    '#scr-party .pk-rules-b{min-height:0;overflow-y:auto;padding:2px 14px 12px;' +
      '-webkit-overflow-scrolling:touch}' +
    '#scr-party .pk-rules-b ul{margin:0;padding:0}' +
    '#scr-party .pk-rules-b li{font-size:12px;line-height:1.6;color:var(--dim);' +
      'margin:0 0 6px 14px}' +
    '#scr-party .pk-rules-b .pk-tallyh{font:900 10px/1 var(--disp);letter-spacing:.11em;' +
      'text-transform:uppercase;color:rgba(255,255,255,.5);margin:6px 0 2px}' +
    /* the hand ladder, best first — the one table a poker rules card
       cannot do without */
    '#scr-party .pk-ladder{width:100%;margin:2px 0 8px;border-collapse:collapse}' +
    '#scr-party .pk-ladder td{padding:2px 6px;font-size:11px;color:var(--dim);' +
      'border-bottom:1px solid rgba(255,255,255,.07)}' +
    '#scr-party .pk-ladder td.k{width:22px;text-align:right;font:900 10px/1 var(--disp);' +
      'color:rgba(255,255,255,.35)}' +
    '#scr-party .pk-ladder td b{color:rgba(255,255,255,.85)}' +

    /* ── short screens (landscape phones) ──
       A landscape phone gets ~200px of felt and the portrait stack
       cannot fit it — so the felt becomes TWO COLUMNS: the rail across
       the top, the middle on the left, your own seat and its buttons on
       the right. Nothing sits below the fold. ── */
    '@media (max-height:520px){' +
      '#scr-party .pk-table{display:grid;column-gap:9px;row-gap:3px;padding:5px 6px 6px;' +
        'grid-template-columns:minmax(0,1.15fr) minmax(0,1fr);' +
        'grid-template-rows:auto minmax(62px,1fr) auto;' +
        'grid-template-areas:"opps opps" "mid me" "acts acts";' +
        'overflow-y:auto;-webkit-overflow-scrolling:touch}' +
      '#scr-party .pk-opps{grid-area:opps}' +
      '#scr-party .pk-opp{min-width:56px;padding:2px 5px 3px}' +
      '#scr-party .pk-opp .st{font-size:10px}' +
      '#scr-party .pk-opp .tag{display:none}' +
      '#scr-party .pk-mid{grid-area:mid;min-height:0;padding:5px 6px 4px;gap:5px}' +
      '#scr-party .pk-street,#scr-party .pk-mode{display:none}' +
      '#scr-party .pk-show{grid-area:mid;max-height:none}' +
      '#scr-party .pk-say{display:none}' +
      '#scr-party .pk-me{grid-area:me;flex-direction:column;align-items:center;gap:5px;' +
        'align-self:center;padding:0}' +
      '#scr-party .pk-me .info{align-items:center}' +
      '#scr-party .pk-acts{grid-area:acts;padding-top:2px}' +
      '#scr-party .pk-act{min-height:38px;font-size:10px}' +
      '#scr-party .pk-bet{bottom:4px;padding:7px 9px 8px;gap:5px}' +
      '#scr-party .pk-bet-h b{font-size:18px}' +
      '#scr-party .pk-pre button{min-height:38px}' +
      '#scr-party .pk-nud{width:38px;height:38px}}' +

    /* ── THE SETUP SHEET'S OWN FACE — the green cloth worn as a badge.
       The identity piece is the thing everybody pictures when you say
       poker: two cards face down with a stack of chips on them, and
       the five in the middle behind. Scoped to .pk-menu so not one rule
       of it can reach another game's sheet. ── */
    '#scr-party .pk-menu .pt-lbl{color:#8FD8B4}' +
    '#scr-party .pk-menu .pk-hero{position:relative;display:flex;align-items:center;' +
      'justify-content:center;margin:2px 0 12px;padding:20px 8px 19px;border-radius:16px;' +
      'overflow:hidden;' +
      'background:radial-gradient(120% 130% at 50% 20%,#1E7A50 0%,var(--pk-felt) 52%,var(--pk-felt2) 100%);' +
      'border:1px solid rgba(0,0,0,.5);box-shadow:inset 0 2px 0 rgba(255,255,255,.07),' +
      'inset 0 -14px 26px rgba(0,0,0,.4)}' +
    '#scr-party .pk-menu .pk-hero::before{content:"";position:absolute;inset:6px;' +
      'border-radius:11px;border:1px solid rgba(255,255,255,.07);pointer-events:none}' +
    '#scr-party .pk-menu .pk-hero-in{position:relative;display:flex;flex-direction:column;' +
      'align-items:center;gap:9px}' +
    '#scr-party .pk-menu .pk-hero-b{display:flex;gap:3px}' +
    '#scr-party .pk-menu .pk-hero-h{display:flex;position:relative}' +
    '#scr-party .pk-menu .pk-hero-h .kb-card:first-child{transform:rotate(-9deg)}' +
    '#scr-party .pk-menu .pk-hero-h .kb-card:last-child{transform:rotate(8deg);margin-left:-14px}' +
    '#scr-party .pk-menu .pk-hero-st{display:flex;flex-direction:column-reverse;' +
      'margin-left:10px;align-self:flex-end}' +
    '#scr-party .pk-menu .pk-hero-st .pk-chip{width:25px;height:25px;margin-top:-17px}' +
    '#scr-party .pk-menu .pk-hero-cap{position:absolute;right:11px;bottom:7px;' +
      'font:900 9.5px/1 var(--disp);letter-spacing:.18em;color:rgba(255,255,255,.3)}' +
    '#scr-party .pk-menu .pk-warn{font-size:11.5px;line-height:1.6;margin:8px 2px 0;' +
      'padding:9px 11px;border-radius:12px;text-transform:none;letter-spacing:0;' +
      'color:#FFE0B0;background:rgba(255,180,60,.10);border:1px solid rgba(255,180,60,.3)}' +
    '#scr-party .pk-menu .pk-why{font-size:11.5px;line-height:1.6;margin:8px 2px 0;' +
      'padding:9px 11px;border-radius:12px;text-transform:none;letter-spacing:0;' +
      'color:#CFF0DE;background:rgba(60,200,130,.09);border:1px solid rgba(60,200,130,.3)}' +
    '#scr-party .pk-step{display:flex;align-items:center;gap:10px;justify-content:center;' +
      'padding:4px 0}' +
    '#scr-party .pk-step .v{font:900 24px/1 var(--disp);color:var(--pk-gold);min-width:96px;' +
      'text-align:center}' +
    '#scr-party .pk-step .v i{display:block;font:700 9px/1.4 var(--disp);font-style:normal;' +
      'letter-spacing:.12em;color:var(--dim);text-transform:uppercase}' +
    '#scr-party .pk-rnd{width:46px;height:46px;border-radius:12px;font:900 22px/1 var(--disp);' +
      'color:var(--txt);background:rgba(255,255,255,.09);border:1px solid rgba(255,255,255,.2)}' +
    '#scr-party .pk-rnd[disabled]{opacity:.35}' +
    '#scr-party .pk-fold-h{display:flex;align-items:center;gap:10px;width:100%;text-align:left;' +
      'border:0;background:none;padding:2px 0;margin:0;color:var(--txt);cursor:pointer;' +
      'min-height:44px;-webkit-tap-highlight-color:transparent}' +
    '#scr-party .pk-fold-h span{flex:1;min-width:0}' +
    '#scr-party .pk-fold-h b{display:block;font:900 10px/1.4 var(--disp);letter-spacing:.11em;' +
      'text-transform:uppercase;color:var(--gold,#FFC542)}' +
    '#scr-party .pk-fold-h i{display:block;font-style:normal;font-size:10.5px;line-height:1.4;' +
      'color:var(--dim);margin-top:3px}' +
    '#scr-party .pk-fold-h em{flex:0 0 auto;width:24px;height:24px;display:grid;' +
      'place-items:center;color:var(--dim)}' +
    '#scr-party .pk-fold-h em svg{width:15px;height:15px;stroke:currentColor;fill:none;' +
      'stroke-width:2.2;stroke-linecap:round;stroke-linejoin:round;transform:rotate(90deg);' +
      'transition:transform .22s var(--ease)}' +
    '#scr-party .pk-fold-h[aria-expanded="true"] em svg{transform:rotate(-90deg)}' +
    '#scr-party .pk-fold-b{display:grid;grid-template-rows:0fr;' +
      'transition:grid-template-rows .28s var(--ease)}' +
    '#scr-party .pk-fold-b.open{grid-template-rows:1fr}' +
    '#scr-party .pk-fold-i{overflow:hidden;min-height:0}' +
    '#scr-party .pk-fold-i .pk-fold-c{transform:translateY(-10px);opacity:0;' +
      'transition:transform .28s var(--ease),opacity .28s var(--ease)}' +
    '#scr-party .pk-fold-b.open .pk-fold-i .pk-fold-c{transform:none;opacity:1}' +
    '@media (prefers-reduced-motion:reduce){#scr-party .pk-fold-b,' +
      '#scr-party .pk-fold-i .pk-fold-c{transition:none}}' +
    'body.reduced #scr-party .pk-fold-b,body.reduced #scr-party .pk-fold-i .pk-fold-c' +
      '{transition:none}' +

    /* ── THE ENTRY MODE BUTTONS — big, few, one clear primary. The same
       clean shape as il-bomba/kanun's menu, felt-green primary. ── */
    /* NOTE: the class is .pk-way, NOT .pk-mode — the felt already owns
       .pk-mode (the absolute FREE/COINS badge, line ~561), so reusing it
       here pinned these buttons to the bottom-right. Distinct name. */
    '#scr-party .pk-modes{display:flex;flex-direction:column;gap:9px;margin:2px 0 6px}' +
    '#scr-party .pk-way{display:flex;align-items:center;gap:12px;width:100%;text-align:left;' +
      'padding:14px 12px;border-radius:14px;cursor:pointer;-webkit-tap-highlight-color:transparent;' +
      'background:rgba(255,255,255,.05);border:1px solid rgba(255,255,255,.12);color:var(--txt)}' +
    '#scr-party .pk-way.primary{background:linear-gradient(180deg,#1E9A62,var(--pk-felt,#12603E));' +
      'border-color:rgba(255,255,255,.22);box-shadow:0 3px 0 -1px rgba(0,0,0,.4),' +
      'inset 0 1px 0 rgba(255,255,255,.14)}' +
    '#scr-party .pk-way:not([disabled]):active{transform:translateY(1px)}' +
    '#scr-party .pk-wi{flex:0 0 auto;width:36px;height:36px;border-radius:10px;display:grid;' +
      'place-items:center;background:rgba(0,0,0,.22)}' +
    '#scr-party .pk-way.primary .pk-wi{background:rgba(0,0,0,.20)}' +
    '#scr-party .pk-wi svg{width:20px;height:20px;stroke:currentColor;fill:none;stroke-width:2;' +
      'stroke-linecap:round;stroke-linejoin:round}' +
    '#scr-party .pk-wt{flex:1;min-width:0;display:flex;flex-direction:column;gap:2px}' +
    '#scr-party .pk-wt b{font:900 14px/1.15 var(--disp);letter-spacing:.02em}' +
    '#scr-party .pk-wt i{font-style:normal;font-size:11px;line-height:1.35;color:var(--dim)}' +
    '#scr-party .pk-way.primary .pk-wt i{color:rgba(255,255,255,.82)}' +
    '#scr-party .pk-wchev{flex:0 0 auto;width:22px;height:22px;display:grid;place-items:center;' +
      'color:var(--dim)}' +
    '#scr-party .pk-way.primary .pk-wchev{color:rgba(255,255,255,.8)}' +
    '#scr-party .pk-wchev svg{width:14px;height:14px;stroke:currentColor;fill:none;stroke-width:2.4;' +
      'stroke-linecap:round;stroke-linejoin:round}' +
    /* the menu rules sheet: the in-felt panel, floated fixed over the menu */
    '#scr-party .pk-menu-rules{position:fixed;left:10px;right:10px;top:56px}' +

    '@media (max-height:520px){#scr-party .pk-menu .pk-hero{padding:12px 8px 13px}}' +

    /* ══════════ THE VS-DEALER TABLE (Casino Hold'em) ══════════
       One player, the house opposite, and the classic printed layout:
       the dealer's arc at the top, the five in the middle inside the
       etched ring, the ANTE and CALL spots printed ON the cloth like a
       real casino baize, your two cards big at the bottom. Same felt
       host class (.pk-table) so the equipped deck-kit felt dresses it;
       every colour rides the themed tokens above. */
    '#scr-party .pkd-table{gap:6px}' +
    '#scr-party .pkd-house{flex:0 0 auto;display:flex;flex-direction:column;' +
      'align-items:center;gap:5px;padding:6px 8px 2px}' +
    '#scr-party .pkd-plate{display:flex;align-items:center;gap:8px;padding:3px 14px;' +
      'border-radius:999px;background:rgba(0,0,0,.38);' +
      'border:1px solid color-mix(in srgb,var(--pk-gold) 40%,transparent)}' +
    '#scr-party .pkd-plate b{font:900 11px/1 var(--disp);letter-spacing:.16em;' +
      'color:var(--pk-gold)}' +
    '#scr-party .pkd-plate i{font:800 8.5px/1 var(--disp);font-style:normal;' +
      'letter-spacing:.13em;text-transform:uppercase;color:rgba(255,255,255,.5)}' +
    '#scr-party .pkd-house .h{display:flex;gap:5px;line-height:0}' +
    '#scr-party .pkd-hstat{min-height:15px;font:800 10.5px/1.4 var(--disp);' +
      'letter-spacing:.08em;text-transform:uppercase;color:rgba(255,255,255,.62)}' +
    '#scr-party .pkd-hstat.q{color:#7CE8AE}' +
    '#scr-party .pkd-hstat.nq{color:#8FD8E8}' +
    /* the middle: ring, board, and the printed bet spots */
    '#scr-party .pkd-mid{flex:1 1 auto;min-height:150px;position:relative;display:flex;' +
      'flex-direction:column;align-items:center;justify-content:center;gap:11px;' +
      'padding:10px 8px;border-radius:14px;overflow:hidden;' +
      'background:radial-gradient(105% 130% at 50% 40%,rgba(255,255,255,.09) 0%,' +
      'rgba(255,255,255,0) 62%),rgba(0,0,0,.15);border:1px solid rgba(0,0,0,.35)}' +
    '#scr-party .pkd-mid::before{content:"";position:absolute;inset:6px;border-radius:10px;' +
      'border:1px solid rgba(255,255,255,.07);pointer-events:none}' +
    '#scr-party .pkd-mid .pk-board{position:relative;z-index:1}' +
    '#scr-party .pkd-spots{position:relative;z-index:1;display:flex;gap:26px;' +
      'align-items:flex-start}' +
    '#scr-party .pkd-spot{display:flex;flex-direction:column;align-items:center;gap:3px}' +
    '#scr-party .pkd-ring{width:52px;height:52px;border-radius:50%;display:grid;' +
      'place-items:center;border:1.6px dashed color-mix(in srgb,var(--pk-gold) 55%,transparent);' +
      'background:rgba(0,0,0,.18);box-shadow:inset 0 2px 8px rgba(0,0,0,.35)}' +
    '#scr-party .pkd-spot.live .pkd-ring{border-style:solid;' +
      'box-shadow:inset 0 2px 8px rgba(0,0,0,.35),0 0 12px ' +
      'color-mix(in srgb,var(--pk-gold) 28%,transparent)}' +
    '#scr-party .pkd-spot.dead{opacity:.45}' +
    '#scr-party .pkd-ring .pk-chip{width:30px;height:30px}' +
    '#scr-party .pkd-ring b{font:900 12px/1 var(--disp);color:var(--pk-ink)}' +
    '#scr-party .pkd-spot i{font:900 8.5px/1.3 var(--disp);font-style:normal;' +
      'letter-spacing:.14em;text-transform:uppercase;color:rgba(255,255,255,.55)}' +
    '#scr-party .pkd-spot em{font:800 10px/1 ui-monospace,SFMono-Regular,Menlo,monospace;' +
      'font-style:normal;color:#FFE9B0;min-height:10px}' +
    /* the verdict, laid over the middle */
    '#scr-party .pkd-banner{position:absolute;left:8px;right:8px;bottom:8px;z-index:2;' +
      'display:flex;align-items:center;justify-content:center;gap:9px;padding:8px 12px;' +
      'border-radius:11px;background:rgba(0,0,0,.55);backdrop-filter:blur(3px);' +
      'border:1px solid rgba(255,255,255,.14);text-align:center}' +
    '#scr-party .pkd-banner b{font:900 13px/1.25 var(--disp);letter-spacing:.05em;' +
      'color:var(--pk-ink)}' +
    '#scr-party .pkd-banner.win{border-color:color-mix(in srgb,var(--pk-gold) 65%,transparent);' +
      'background:color-mix(in srgb,var(--pk-gold) 16%,rgba(0,0,0,.6))}' +
    '#scr-party .pkd-banner.win b{color:var(--pk-gold)}' +
    '#scr-party .pkd-banner.lose{border-color:color-mix(in srgb,var(--pk-hot) 55%,transparent)}' +
    '#scr-party .pkd-banner.lose b{color:#F0A9B4}' +
    '#scr-party .pkd-banner .amt{font:900 16px/1 var(--disp);color:var(--pk-gold);' +
      'white-space:nowrap}' +
    '#scr-party .pkd-banner.lose .amt{color:#F0A9B4}' +
    /* your seat */
    '#scr-party .pkd-me{flex:0 0 auto;display:flex;align-items:center;' +
      'justify-content:center;gap:12px;padding:2px 8px 0}' +
    '#scr-party .pkd-me .h{display:flex;gap:4px;line-height:0}' +
    '#scr-party .pkd-me .info{display:flex;flex-direction:column;gap:3px;' +
      'align-items:flex-start}' +
    '#scr-party .pkd-me .st{font:900 18px/1 var(--disp);color:var(--pk-ink)}' +
    '#scr-party .pkd-me .st i{display:block;font:700 8.5px/1.4 var(--disp);' +
      'font-style:normal;letter-spacing:.13em;text-transform:uppercase;' +
      'color:rgba(255,255,255,.45)}' +
    '#scr-party .pkd-me .hn{font:700 10.5px/1.3 var(--body);color:#9FE8C0}' +
    /* the ante stepper, printed small over the buttons */
    '#scr-party .pkd-ante{display:flex;align-items:center;justify-content:center;gap:8px;' +
      'padding:2px 0}' +
    '#scr-party .pkd-ante .pk-rnd{width:40px;height:40px;font-size:18px}' +
    '#scr-party .pkd-ante .v{font:900 20px/1 var(--disp);color:var(--pk-gold);' +
      'min-width:74px;text-align:center}' +
    '#scr-party .pkd-ante .v i{display:block;font:700 8.5px/1.5 var(--disp);' +
      'font-style:normal;letter-spacing:.13em;color:rgba(255,255,255,.45);' +
      'text-transform:uppercase}' +
    /* the paytable, in the rules panel */
    '#scr-party .pkd-pay{width:100%;margin:2px 0 8px;border-collapse:collapse}' +
    '#scr-party .pkd-pay td{padding:3px 6px;font-size:11px;color:var(--dim);' +
      'border-bottom:1px solid rgba(255,255,255,.07)}' +
    '#scr-party .pkd-pay td.n{text-align:right;font:800 11px/1.4 ui-monospace,' +
      'SFMono-Regular,Menlo,monospace;color:var(--pk-gold);white-space:nowrap}' +
    '@media (max-height:520px){' +
      '#scr-party .pkd-mid{min-height:0;gap:6px}' +
      '#scr-party .pkd-spots{gap:16px}' +
      '#scr-party .pkd-ring{width:42px;height:42px}}';
  document.head.appendChild(st);
}

/* ═══════════════════════════════════════════════════════════════════
   THE FELT
   ═══════════════════════════════════════════════════════════════════ */
function table(){
  const ctx = M.ctx;
  ctx.host.classList.add('pk-host');
  ctx.host.innerHTML =
    '<div class="pk-table" id="pk-table">' +
      '<div class="pk-opps" id="pk-opps"></div>' +
      '<div class="pk-mid" id="pk-mid"></div>' +
      /* the hint line is also the event ticker: everything the motion
         says, it says out loud too */
      '<div class="pk-say" id="pk-say" role="status" aria-live="polite"></div>' +
      '<div class="pk-me" id="pk-me"></div>' +
      '<div class="pk-acts" id="pk-acts"></div>' +
      /* the raise control lives OVER the buttons, never reflowing the
         felt — tapping RAISE must not move the cards */
      '<div class="pk-bet" id="pk-bet" aria-hidden="true"></div>' +
      /* the rules panel lives OVER the table; render() never touches
         it — only paintRules() does */
      '<div class="pk-rules" id="pk-rulespanel" aria-hidden="true">' +
        '<div class="pk-rules-h"><h4 id="pk-rules-t"></h4>' +
          '<button class="pk-rules-x" id="pk-rules-x" aria-label="' +
            esc(T('Put the rules away', 'Warrab ir-regoli')) + '">' +
            '<svg viewBox="0 0 24 24" aria-hidden="true">' +
            '<path d="M6 6l12 12M18 6L6 18"/></svg></button></div>' +
        '<div class="pk-rules-b" id="pk-rules-b"></div>' +
      '</div>' +
    '</div>';
  const root = ctx.host.querySelector('#pk-table');
  UI = {
    ctx, root,
    opps: root.querySelector('#pk-opps'),
    mid:  root.querySelector('#pk-mid'),
    say:  root.querySelector('#pk-say'),
    me:   root.querySelector('#pk-me'),
    acts: root.querySelector('#pk-acts'),
    bet:  root.querySelector('#pk-bet'),
    rules: root.querySelector('#pk-rulespanel'),
    wide: () => Math.max(240, root.clientWidth - 24)
  };
  root.querySelector('#pk-rules-x').addEventListener('click', () => setRules(false));
  /* tap anywhere OUTSIDE the rules panel puts it away — the table under
     it stays live, so this must never eat the tap itself */
  ctx.root.addEventListener('pointerdown', e => {
    if (!rulesOpen || !UI || !UI.rules) return;
    const rb = ctx.btn && ctx.btn('pk-rules');
    if (!UI.rules.contains(e.target) && !(rb && rb.contains(e.target))) setRules(false);
  }, true);
  /* any tap skips a deal still in the air — you will see it hundreds of
     times and it must never be something you have to sit through */
  moSkipOnTap(root);
  /* one delegated listener for the whole felt */
  root.addEventListener('click', e => {
    if (!M || M.dead) return;
    const t = e.target && e.target.closest && e.target.closest('[data-act]');
    if (!t || t.disabled) return;
    e.preventDefault();
    /* aria-disabled, not disabled: the control is still here, still
       focusable, and it answers with the rule rather than nothing */
    if (t.getAttribute('aria-disabled') === 'true'){
      refuse(t, t.getAttribute('data-why') || '');
      return;
    }
    onTap(t);
  });
  /* the slider is an input, not a button — its own listener */
  root.addEventListener('input', e => {
    if (!M || M.dead) return;
    const t = e.target;
    if (!t || t.id !== 'pk-slider') return;
    M.tmp.raiseTo = clampRaise(+t.value);
    paintBetPanel();
  });
  return UI;
}

const mySeat = () => (M ? E.meSeat(M.st) : 0);

/* ── the raise amount, kept inside what the rules will actually take.
   The slider steps in big blinds so a thumb lands on a legal number,
   and the two ends are always exactly the minimum and the whole
   stack — never a rounded-off value that would be refused. ── */
function clampRaise(v){
  const st = M.st, me = mySeat();
  const r = E.betRange(st, me);
  if (!r.can) return 0;
  v = Math.round(v);
  if (v <= r.min) return r.min;
  if (v >= r.max) return r.max;
  /* snap to a whole big blind, then keep it inside the ends */
  const bb = st.bb;
  const snapped = Math.round(v / bb) * bb;
  return Math.max(r.min, Math.min(r.max, snapped || v));
}

function onTap(t){
  const st = M.st, me = mySeat();
  const mine = E.turn(st) === me;
  const a = t.getAttribute('data-act');

  if (a === 'rules'){ setRules(!rulesOpen); return; }
  if (a === 'betclose'){ setBet(false); return; }
  if (a === 'betopen'){
    if (!mine) return;
    const r = E.betRange(st, me);
    if (!r.can) return;
    M.tmp.raiseTo = clampRaise(M.tmp.raiseTo || r.min);
    setBet(true);
    return;
  }
  if (a === 'preset'){
    const r = E.betRange(st, me);
    if (!r.can) return;
    M.tmp.raiseTo = clampRaise(+t.getAttribute('data-v'));
    cue('ui.tap', { gain: 0.8 }, true);
    paintBetPanel();
    return;
  }
  if (a === 'nudge'){
    const r = E.betRange(st, me);
    if (!r.can) return;
    const step = st.bb * (+t.getAttribute('data-v'));
    M.tmp.raiseTo = clampRaise((M.tmp.raiseTo || r.min) + step);
    cue('ui.tap', { gain: 0.7 }, true);
    paintBetPanel();
    return;
  }
  if (!mine) return;
  if (a === 'fold')  { setBet(false); tryMove({ t:'fold' }); return; }
  if (a === 'check') { setBet(false); tryMove({ t:'check' }); return; }
  if (a === 'call')  { setBet(false); tryMove({ t:'call' }); return; }
  if (a === 'raise'){
    const amt = clampRaise(M.tmp.raiseTo || 0);
    setBet(false);
    tryMove({ t:'bet', a: amt });
    return;
  }
}

function nag(err){
  if (/turn/.test(String(err))) return '⚠ ' + T('Not your go yet.', 'Għadu mhux imissek.');
  return '⚠ ' + T('The rules said no. Take it up with the rules.',
                  'Ir-regoli qalu le. Mur ilmenta magħhom.');
}
function tryMove(mv){
  const me = mySeat();
  mv.seat = me;
  const r = doMove(me, mv, 'tap');
  if (!r.ok){
    cue('ui.error', { gain: 0.9 }, true);
    if (K.toast) K.toast(nag(r.err));
    return;
  }
  M.tmp.raiseTo = 0;
  render();
}

function setBet(open){
  if (!UI || !UI.bet) return;
  const was = UI.bet.classList.contains('open');
  UI.bet.classList.toggle('open', !!open);
  UI.bet.setAttribute('aria-hidden', open ? 'false' : 'true');
  if (open && !was) cue('ui.sheet', { gain: 0.75 }, true);
  if (open) paintBetPanel();
}

/* the raise panel's own paint — the amount, the presets and the slider.
   Kept apart from render() so dragging the slider does not repaint the
   whole felt sixty times a second. */
function paintBetPanel(){
  if (!UI || !UI.bet || !M) return;
  const st = M.st, me = mySeat();
  const r = E.betRange(st, me);
  if (!r.can){ UI.bet.innerHTML = ''; return; }
  const s = st.seats[me];
  const amt = clampRaise(M.tmp.raiseTo || r.min);
  M.tmp.raiseTo = amt;
  const pot = E.potOf(st);
  const toCall = Math.max(0, st.betToMatch - s.bet);
  /* the four sizes a person actually wants: the minimum, half the pot,
     the pot, and everything. Any that land on the same number as
     another are still drawn — a preset that quietly vanishes is worse
     than one that agrees with its neighbour. */
  const presets = [
    { v: r.min, label: st.betToMatch > 0 ? T('Min raise', 'L-inqas') : T('Min bet', 'L-inqas') },
    { v: clampRaise(st.betToMatch + Math.round((pot + toCall) * 0.5)), label: T('½ pot', 'Nofs il-pott') },
    { v: clampRaise(st.betToMatch + (pot + toCall)), label: T('Pot', 'Il-pott') },
    { v: r.max, label: T('All in', 'Kollox') }
  ];
  const verb = st.betToMatch > 0 ? T('Raise to', 'Għolli sa') : T('Bet', 'Imħatra');
  UI.bet.innerHTML =
    '<div class="pk-bet-h"><b>' + amt + '</b>' +
      '<i>' + esc(verb) + ' · ' +
      esc(T('you have', 'għandek') + ' ' + (s.stack + s.bet)) + '</i></div>' +
    '<div class="pk-pre">' + presets.map(p =>
      '<button type="button" data-act="preset" data-v="' + p.v + '"' +
        ' aria-pressed="' + (p.v === amt ? 'true' : 'false') + '"' +
        (p.v < r.min || p.v > r.max ? ' disabled' : '') + '>' + esc(p.label) +
        '<br>' + p.v + '</button>').join('') + '</div>' +
    '<div class="pk-sl">' +
      '<button class="pk-nud" type="button" data-act="nudge" data-v="-1" aria-label="' +
        esc(T('Less', 'Inqas')) + '"' + (amt <= r.min ? ' disabled' : '') + '>&minus;</button>' +
      '<input type="range" id="pk-slider" min="' + r.min + '" max="' + r.max + '"' +
        ' step="1" value="' + amt + '" aria-label="' + esc(T('How much to raise to',
        'Kemm tgħolli')) + '">' +
      '<button class="pk-nud" type="button" data-act="nudge" data-v="1" aria-label="' +
        esc(T('More', 'Aktar')) + '"' + (amt >= r.max ? ' disabled' : '') + '>+</button>' +
    '</div>' +
    '<div class="pk-bet-go">' +
      '<button class="pk-act ghost" type="button" data-act="betclose">' +
        esc(T('Back', 'Lura')) + '</button>' +
      '<button class="pk-act" type="button" data-act="raise">' +
        esc(amt >= r.max ? T('All in', 'Kollox') : verb) + ' <small>' + amt + '</small></button>' +
    '</div>';
}

/* ── the table tally, as one small table: chips, hands taken and the
   biggest pot. Derived from st.book and the stacks, never stored
   twice. ── */
function tallyRows(st){
  const t = E.tally(st);
  const rows = st.seats.map((p, i) => {
    const broke = p.stack <= 0;
    const streak = t[i].streak > 1 ? ' · ' + t[i].streak + T(' straight', ' wara xulxin') : '';
    const best = t[i].best > 0 ? ' <i>(' + T('best pot', 'l-akbar pott') + ' ' + t[i].best + ')</i>' : '';
    return '<tr class="' + (broke ? 'out' : (t[i].streak > 0 ? 'win' : '')) + '">' +
      '<td>' + esc(p.name) + (p.gone ? '<i> · ' + esc(T('left the table', 'telaq mill-mejda')) + '</i>'
                            : broke ? '<i> · ' + esc(T('broke', 'fallut')) + '</i>' : '') + '</td>' +
      '<td class="n">' + p.stack + ' · ' + t[i].won +
        (t[i].won === 1 ? T(' hand', ' id') : T(' hands', ' idejn')) + streak + best + '</td></tr>';
  }).join('');
  return rows ? '<table class="pk-book">' + rows + '</table>' : '';
}

/* how many of the community cards are up right now */
function boardW(short){ return short ? 26 : 34; }

function render(){
  if (!M || M.dead || !M.ctx || !UI) return;
  /* the DOM is about to be rebuilt: end whatever is still in the air
     rather than queueing behind it. A move that has arrived is already
     committed — the animation was only ever decoration over it. */
  moFinishAll();
  const fkey = focusKey();
  const st = M.st;
  const t = E.turn(st);
  const done = E.over(st);
  const me = mySeat();
  const mine = t === me;
  const short = (UI.root.clientHeight || 500) < 430;   /* a landscape phone */
  const showing = st.phase === 'handover' && st.show;
  const meS = st.seats[me];

  /* somebody who walked out must be SAID to have walked out */
  const goneNow = st.seats.map(p => !!p.gone);
  if (M.tmp.goneSeen){
    st.seats.forEach((p, i) => {
      if (goneNow[i] && !M.tmp.goneSeen[i] && i !== me && K.toast)
        K.toast(esc(p.name) + ' ' + T('left the table.', 'telaq mill-mejda.'));
    });
  }
  M.tmp.goneSeen = goneNow;

  /* — the rail of other seats: stack, what is in front of them, and
       whether they are still in the hand — */
  const b = E.blinds(st);
  const wonNow = showing ? (st.book[st.book.length - 1] || {}).won || {} : {};
  UI.opps.innerHTML = st.seats.map((p, i) => {
    if (i === me) return '';
    const mark = i === st.button ? chip('D')
               : i === b.sb ? chip('S', 'sb')
               : i === b.bb ? chip('B', 'bb') : '';
    const reveal = showing && st.show.reveal.indexOf(i) >= 0;
    const cards = p.out ? ''
      : '<span class="h">' +
        (reveal && p.hole.length === 2
          ? p.hole.map(c => cardBtn(c, { w: short ? 17 : 21 })).join('')
          : (p.folded ? '' : [0, 1].map(() => cardBtn(-1, { face:false, w: short ? 17 : 21 })).join(''))) +
        '</span>';
    const tag = p.out ? T('OUT', 'BARRA')
              : p.folded ? T('FOLD', 'WARRAB')
              : p.allin ? T('ALL IN', 'KOLLOX')
              : (wonNow[i] ? '+' + wonNow[i] : '');
    return '<div class="pk-opp' + (t === i ? ' on' : '') + (p.folded ? ' fold' : '') +
        (p.out ? ' out' : '') + (wonNow[i] ? ' win' : '') + (mark ? ' mkd' : '') +
        '" data-seat="' + i + '">' +
      (mark ? '<span class="mk">' + mark + '</span>' : '') +
      '<span class="n">' + esc(p.name) + '</span>' +
      cards +
      '<span class="st">' + p.stack + '</span>' +
      (p.bet > 0 ? '<span class="bt">' + chip('') + p.bet + '</span>'
                 : (tag ? '<span class="tag">' + esc(tag) + '</span>' : '')) +
      '</div>';
  }).join('');
  const on = UI.opps.querySelector('.pk-opp.on');
  if (on && on.scrollIntoView){
    try { on.scrollIntoView({ block:'nearest', inline:'center', behavior:'instant' }); } catch(e){
      try { on.scrollIntoView(false); } catch(e2){} }
  }

  /* — the middle: the pot and the five. During a showdown the middle
       becomes the showdown instead, because that is the one moment
       everybody is looking at the same thing. — */
  const bw = boardW(short);
  const pot = showing ? ((st.book[st.book.length - 1] || {}).pot | 0) : E.potOf(st);
  if (showing && st.show.showdown){
    UI.mid.className = 'pk-show';
    UI.mid.innerHTML = showdownHTML(st, me, short);
  } else {
    UI.mid.className = 'pk-mid';
    const up = st.board.length;
    UI.mid.innerHTML =
      deckHTML(bw) +
      '<div class="pk-pot">' + chip('') + '<i>' + esc(T('Pot', 'Il-pott')) + '</i><b>' +
        pot + '</b></div>' +
      '<div class="pk-board" role="img" aria-label="' +
        esc(T('The board', 'Il-mejda') + ': ' +
             (up ? cardsLabel(st.board) : T('nothing yet', 'xejn s\'issa'))) + '">' +
        st.board.map(c => cardBtn(c, { w: bw })).join('') +
        Array.from({ length: Math.max(0, 5 - up) }, () => slot(bw)).join('') +
      '</div>' +
      (showing
        ? '<div class="pk-say" style="padding-top:2px">' + wonLine(st, me) + '</div>'
        : '') +
      '<span class="pk-street" aria-hidden="true">' + STREET_NAME[st.street] + '</span>' +
      '<span class="pk-mode" aria-hidden="true">' +
        esc(st.mode === 'coins' ? T('COINS', 'MUNITI') : T('FREE', 'ĦIELES')) + '</span>';
  }

  /* — the hint line, which is also the ticker. A refusal that is still
       being read holds the line; the hint comes back on its own. — */
  if (sayUntil <= Date.now()) UI.say.innerHTML = done ? '' : sayLine(st, me, t, mine);

  /* — your own seat: two cards, your stack, what you have in front of
       you, and — the moment there is a board — what you actually have — */
  const myHand = (meS.hole.length === 2 && st.board.length >= 3 && !meS.folded)
    ? E.best5(meS.hole.concat(st.board)) : null;
  UI.me.innerHTML =
    /* the cards themselves are aria-hidden pictures, so the row that
       holds them carries the words — without this a blind player has
       never been able to read their own hole cards */
    '<span class="h" role="img" aria-label="' +
      esc(T('Your cards', 'Il-karti tiegħek') + ': ' +
           (meS.hole.length === 2 ? cardsLabel(meS.hole)
                                  : T('not dealt yet', 'għadhom ma tqassmux'))) + '">' +
      (meS.hole.length === 2
        ? meS.hole.map(c => cardBtn(c, {
            w: short ? 40 : 56,
            dim: meS.folded,
            lit: !!(showing && st.show.reveal.indexOf(me) >= 0 &&
                    myHand && myHand.cards.indexOf(c) >= 0)
          })).join('')
        : slot(short ? 40 : 56) + slot(short ? 40 : 56)) +
    '</span>' +
    '<span class="info">' +
      '<span class="st">' + meS.stack +
        '<i>' + esc(meS.folded ? T('folded', 'warrabt')
                  : meS.allin ? T('all in', 'kollox')
                  : T('your chips', 'iċ-ċipep tiegħek')) + '</i></span>' +
      (meS.bet > 0 ? '<span class="bt">' + chip('') + meS.bet + '</span>' : '') +
      (myHand && !meS.folded
        ? '<span class="hn">' + esc(handName(myHand.v)) + '</span>' : '') +
    '</span>';

  /* — NOT YOUR GO: your own cards go quiet. Turn-based with no
       interrupts is the simplification this table has never cashed in:
       if you cannot act, it should be unmistakable without reading. — */
  UI.me.classList.toggle('pk-off', !(mine && !done && !showing));

  /* ── THE MOTION, always AFTER the markup. The felt already says the
       truth; this only decorates it. ── */
  const deckEl = UI.mid.querySelector('.pk-deck');
  const deckRect = deckEl ? deckEl.getBoundingClientRect() : null;

  /* your two cards: fanned as a held pair, and flown in face-down out
     of the deck the first time they appear */
  const holeEls = [].slice.call(UI.me.querySelectorAll('.pk-c'));
  fanCards(holeEls, holeEls.length);
  const holeKey = meS.hole.join(',');
  if (M.tmp.seenHole !== holeKey){
    M.tmp.seenHole = holeKey;
    if (holeEls.length && deckRect) dealIn(holeEls, deckRect, { flip:true });
  }

  /* the community cards: each street's new cards travel out of the
     deck. The board never fans — five cards laid on a table are laid
     flat, and rotating them would read as a hand, not a board. */
  const boardEls = [].slice.call(UI.mid.querySelectorAll('.pk-board .pk-c'));
  const seenBoard = M.tmp.seenBoard | 0;
  if (boardEls.length > seenBoard && deckRect && !showing)
    dealIn(boardEls.slice(seenBoard), deckRect, { flip:true });
  M.tmp.seenBoard = boardEls.length;

  /* the showdown, one row at a time — a result that lands in one lump
     is a result nobody reads */
  const showKey = showing ? 'h' + st.handNo : '';
  if (showKey && M.tmp.seenShow !== showKey && UI.mid.classList.contains('pk-show'))
    revealRows([].slice.call(UI.mid.querySelectorAll('.pk-sr')));
  M.tmp.seenShow = showKey;

  /* — the three buttons a turn is made of — */
  paintActs(st, me, t, mine, done, showing);

  /* landscape scrolls the whole table — whenever it is HIS decision,
     the buttons must be above the fold. scrollTop arithmetic, and only
     when actually cut off, so a player reading the middle is not
     yanked about. */
  if (mine && !done){
    const rr2 = UI.root.getBoundingClientRect();
    const ar = UI.acts.getBoundingClientRect();
    const cut = ar.bottom - rr2.bottom;
    if (cut > 1) UI.root.scrollTop += cut + 4;
  }

  if (rulesOpen) paintRules();
  paintTurn(t, done, showing);
  paintBar();
  /* focus last, after every innerHTML in this render has landed */
  refocus(fkey);
  if (done){ finish(done); return; }
  step();
}

/* the showdown, as a row per seat: the two cards, what it came to, and
   what it took. Winners are lit; the rest are told plainly. */
function showdownHTML(st, me, short){
  const sh = st.show;
  const won = {};
  sh.pots.forEach(p => p.winners.forEach(i => { won[i] = (won[i] | 0) + p.take[i]; }));
  const rows = sh.reveal.map(i => {
    const p = st.seats[i];
    const b5 = (p.hole.length === 2 && sh.board.length >= 5)
      ? E.best5(p.hole.concat(sh.board)) : null;
    return '<div class="pk-sr' + (won[i] ? ' win' : '') + '">' +
      '<span class="h">' + p.hole.map(c => cardBtn(c, { w: short ? 17 : 22 })).join('') + '</span>' +
      '<span class="who">' + esc(i === me ? T('You', 'Int') : p.name) + '</span>' +
      '<span class="hn">' + esc(b5 ? handName(b5.v) : '') + '</span>' +
      (won[i] ? '<span class="pl">+' + won[i] + '</span>' : '') +
      '</div>';
  }).join('');
  /* the five in the middle sit at the top of the list, so the reader
     can see what everybody was building on */
  return '<div class="pk-sr" style="background:none">' +
      '<span class="h">' + sh.board.map(c => cardBtn(c, { w: short ? 18 : 23 })).join('') + '</span>' +
      '<span class="who">' + esc(T('The board', 'Il-mejda')) + '</span></div>' +
    rows +
    (sh.pots.length > 1
      ? '<div class="pk-sr" style="background:none"><span class="hn">' +
        esc(T('Side pots paid separately: ', 'Il-potts tal-ġenb tħallsu għalihom: ') +
            sh.pots.map(p => p.amount).join(' · ')) + '</span></div>'
      : '');
}

function wonLine(st, me){
  const row = st.book[st.book.length - 1];
  if (!row) return '';
  const names = (row.winners || []).map(i => i === me ? T('You', 'Int') : st.seats[i].name);
  if (!names.length) return '';
  if (names.length > 1)
    return '<b>' + esc(names.join(' + ')) + '</b> ' +
           esc(T('split the pot.', 'qasmu l-pott.'));
  const mineWin = row.winners[0] === me;
  return '<b>' + esc(names[0]) + '</b> ' +
    esc(row.showdown ? T('takes it.', 'ħadu.') : T('takes it — nobody called.', 'ħadu — ħadd ma sejjaħ.')) +
    (mineWin ? '' : '');
}

function sayLine(st, me, t, mine){
  const s = st.seats[me];
  if (st.phase === 'show')
    return esc(T('Showdown — cards going face up…', 'Il-wirja — il-karti qed jinkixfu…'));
  if (st.phase === 'handover')
    return esc(T('Next hand…', 'L-id li jmiss…'));
  if (t === -1) return '…';
  if (!mine)
    return esc(st.seats[t] ? st.seats[t].name + ' ' + T('is thinking.', 'qiegħed jaħseb.') : '…');
  const toCall = Math.max(0, st.betToMatch - s.bet);
  if (toCall === 0)
    return '<b>' + esc(T('Your go.', 'Imissek.')) + '</b> ' +
      esc(T('Check it, or put something in.', 'Għaddi, jew poġġi xi ħaġa fih.'));
  if (toCall >= s.stack)
    return '<b>' + esc(T('It is all your chips to call.', 'Iċ-ċipep kollha tiegħek biex issejjaħ.')) +
      '</b> ' + esc(T('Fold, or go with it.', 'Warrab, jew mur bih.'));
  return '<b>' + esc(toCall + ' ' + T('to call.', 'biex issejjaħ.')) + '</b> ' +
    esc(T('The pot is ', 'Il-pott hu ') + E.potOf(st) + '.');
}

/* whose go it is, in words a player can act on — the text a refused
   control speaks when it is tapped */
function notYourGo(st, t){
  return (t >= 0 && st.seats[t])
    ? st.seats[t].name + ' ' + T('has the go.', 'għandu l-mossa.')
    : T('Not your go yet.', 'Għadu mhux imissek.');
}

function paintActs(st, me, t, mine, done, showing){
  if (done || showing || st.phase === 'handover' || st.phase === 'show'){
    UI.acts.innerHTML = ''; setBet(false); return;
  }
  const s = st.seats[me];
  const toCall = Math.max(0, st.betToMatch - s.bet);
  const r = E.betRange(st, me);
  const can = mine && !s.folded && !s.allin;
  /* CALL says what it costs and RAISE says what it would take — a
     poker button with no number on it makes you do arithmetic with
     your thumb hovering, which is how people misclick a stack away. */
  /* NOT disabled — aria-disabled, with the rule attached. A greyed-out
     poker button that cannot be reached with a keyboard and cannot say
     why it refused is two bugs, not a style. */
  const whyAct = !mine ? notYourGo(st, t)
    : s.folded ? T('You folded this hand.', 'Warrabt din l-id.')
    : s.allin  ? T('You are already all in — nothing left to decide.',
                   'Diġà kollox — m\'hemm xejn x\'tiddeċiedi.')
    : T('Not your go yet.', 'Għadu mhux imissek.');
  const whyBet = !can ? whyAct
    : T('You cannot raise here — calling all in is the only move left.',
        'Ma tistax tgħolli hawn — issejjaħ kollox hu l-uniku mod.');
  const dis = (okNow, why) => okNow ? '' : ' aria-disabled="true" data-why="' + esc(why) + '"';
  /* the move that is actually available breathes, so what you can
     legally do right now is never something you have to work out */
  const go = can ? ' pk-go' : '';
  UI.acts.innerHTML =
    '<button class="pk-act ghost" type="button" data-act="fold"' + dis(can, whyAct) + '>' +
      esc(T('Fold', 'Warrab')) + '</button>' +
    (toCall === 0
      ? '<button class="pk-act' + go + '" type="button" data-act="check"' + dis(can, whyAct) + '>' +
        esc(T('Check', 'Għaddi')) + '</button>'
      : '<button class="pk-act' + go + '" type="button" data-act="call"' + dis(can, whyAct) + '>' +
        esc(toCall >= s.stack ? T('Call all in', 'Sejjaħ kollox') : T('Call', 'Sejjaħ')) +
        '<small>' + Math.min(toCall, s.stack) + '</small></button>') +
    '<button class="pk-act hot" type="button" data-act="betopen"' +
      dis(can && r.can, whyBet) + '>' +
      esc(st.betToMatch > 0 ? T('Raise', 'Għolli') : T('Bet', 'Imħatra')) +
      (r.can ? '<small>' + (r.min >= r.max ? T('all in', 'kollox') : T('from', 'minn') + ' ' + r.min) +
               '</small>' : '') +
    '</button>';
  if (!can || !r.can) setBet(false);
}

function paintTurn(t, done, showing){
  const st = M.st;
  if (done){ P.ui.setTurn(M.ctx, { cls:'', who:done.head, note:'' }); return; }
  const who = showing ? T('Showdown', 'Il-wirja')
            : st.phase === 'show' ? T('Showdown', 'Il-wirja')
            : st.phase === 'handover' ? T('Next hand…', 'L-id li jmiss…')
            : t === -1 ? T('The table…', 'Il-mejda…')
            : isLocal(t) ? T('Your turn', 'Imissek')
            : st.seats[t].name + ' ' + T('is thinking…', 'qiegħed jaħseb…');
  const note = STREET_NAME[st.street] + ' · ' + T('pot', 'pott') + ' ' +
    (showing ? ((st.book[st.book.length - 1] || {}).pot | 0) : E.potOf(st)) +
    (st.book.length ? ' · ' + T('hand', 'id') + ' ' + st.handNo : '');
  P.ui.setTurn(M.ctx, { cls: (t >= 0 && isLocal(t)) ? 'w' : '', who, note });
}
function paintBar(){
  const b = M.ctx.btn('pk-undo');
  if (b) b.disabled = !(undoPoint() >= 0) || !!M.net;
}

/* the beat between moves — table beats and the machine, timered. The
   handover beat is the long one on purpose: a showdown that clears
   itself in half a second is a showdown nobody read. */
function step(){
  stopThinking();
  const st = M.st;
  /* THE SHOWDOWN WAIT (online): this seat owes the table its own two
     cards, once. The beat is short — a reveal is not a decision — and
     the last show to land settles the pot on every client at once. */
  if (st.phase === 'show'){
    const me = mySeat();
    if (M.net && !st.shown[me] && !st.seats[me].folded && !st.seats[me].out){
      M.timer = setTimeout(() => {
        M.timer = 0;
        if (M && !M.dead) doShow();
      }, FAST ? 1 : 420);
    }
    return;
  }
  const t = E.turn(st);
  if (t === -1){
    const ms = FAST ? 1
             : st.phase === 'handover' ? 3200
             : (st.street === 0 ? 700 : 900);
    M.timer = setTimeout(() => {
      M.timer = 0;
      if (!M || M.dead) return;
      const opts = E.legal(M.st, -1);
      if (!opts.length) return;
      doMove(-1, opts[0], 'auto');
      render();
    }, ms);
    return;
  }
  if (t < 0 || isLocal(t)) return;
  if (ownerOf(t) === 'net') return;
  /* ONLINE: the HOST alone decides a machine seat's move and relays it
     (rummy's iDrive rule). Without this gate every client runs think()
     for the same seat AND broadcasts it — every peer then receives
     duplicate copies that arrive after the turn moved on, get refused,
     and read as a cheating seat. One brain, one wire message. */
  if (M.net && !M.net.host) return;
  M.timer = setTimeout(() => {
    M.timer = 0;
    if (!M || M.dead) return;
    if (E.turn(M.st) !== t) return;
    let mv = null;
    try { mv = E.think(M.st, t, M.st.seats[t].lvl || 2); } catch(e){ mv = null; }
    if (!mv || !E.check(M.st, mv, t)){
      if (window.__PK_TEST) window.__PK_TEST.badAI = (window.__PK_TEST.badAI || 0) + 1;
      mv = (E.legal(M.st, t) || [])[0];
    }
    if (!mv) return;
    mv.seat = t;
    window.KARTI_BANTER && KARTI_BANTER.moved('poker');   /* the bot talks */
    doMove(t, mv, 'ai');
    render();
  }, FAST ? 1 : (520 + ((Date.now() % 5) * 90)));
}

/* ═══════════════════════════════════════════════════════════════════
   THE END — which is the TABLE breaking up, never a hand. A hand is a
   pot; the table ends when one seat has every chip, or when this
   player has none left to post a blind with.
   ═══════════════════════════════════════════════════════════════════ */
/* Settle the pot by name. mp.js's ceremony hangs off KARTI_PARTY.ui.result,
   which the podium path never calls, so the podium asks for the settle
   itself. Idempotent twice over — mp.js's settled flag and progress.js's
   id guard — and a friendly or offline table has no stakeLive record, so
   this returns null and not a chip moves. */
function settleStake(tone){
  try {
    const MPX = window.KARTI_MP;
    if (MPX && MPX.MP && MPX.MP.stakeLive && MPX.stakeSettle) return MPX.stakeSettle(tone);
  } catch (e){}
  return null;
}
/* the reward block rebbieh animates: this game's own pay, and the pot */
function rewardOf(pay, stk){
  const r = {};
  if (pay && pay.counted){ r.xp = pay.xp; r.chips = pay.chips; r.wonBonus = pay.wonBonus; }
  if (stk){ r.staked = stk.ante; if (stk.kind === 'win') r.pot = stk.pot; }
  return (r.xp || r.chips || r.staked) ? r : null;
}

function finish(done){
  if (M.finished) return;
  M.finished = true;
  stopThinking();
  setBet(false);
  cueIn(260, () => cue(done.tone === 'win' ? 'game.win'
                     : done.tone === 'lose' ? 'game.lose' : 'ui.toast', { gain: 1 }, true));
  /* ONE decision, up here, because the money follows the screen. On the
     podium path the pay goes through KARTI_XP.awardPlay by hand — the wrap
     progress.js hangs on P.ui.result never fires when P.ui.result is never
     called, and a game that forgot that would quietly stop paying. On the
     card path the old wiring still does the paying, untouched. */
  const R2 = window.KARTI_REBBIEH;
  const useR2 = !!(R2 && R2.show && window.KARTI_XP && KARTI_XP.awardPlay);
  const outc = done.tone === 'win' ? 'w' : done.tone === 'lose' ? 'l' : 'd';
  let pay = null;
  /* the record book, once per TABLE. Offline only — an online table's
     result is the room's business. */
  if (!M.net && !M.recordedTable){
    M.recordedTable = true;
    ST.rec[outc] = (ST.rec[outc] | 0) + 1; persist();
    if (useR2){
      /* the pay first (it hands back the figures the podium animates),
         then the record book under the SAME match id, so its own forward
         into the ladder is refused as already paid */
      const id = 'pk' + M.seed.toString(36);
      try {
        pay = KARTI_XP.awardPlay({ game:'poker', won: done.tone === 'win',
                                   draw: done.tone === 'draw', id });
      } catch(e){}
      try {
        if (window.KARTI_STATS && KARTI_STATS.record)
          KARTI_STATS.record('poker', { result: outc, id });
      } catch(e){}
    }
    /* `record` is wrapped by progress.js to PAY, so on the podium path - which
       has already paid through awardPlay above - it would pay this same table
       twice. `tally` is the same party-shelf ledger without the award, which
       keeps the W-L badge under the Poker tile honest on both paths. */
    try {
      if (useR2) P.tally && P.tally('poker', outc);
      else if (typeof P.record === 'function') P.record('poker', outc);
    } catch(e){}
  } else if (M.net && useR2){
    /* an online table pays here too — this used to ride on the P.ui.result
       wrap — at the ranked rate when the room is playing for a real pot */
    try {
      pay = KARTI_XP.awardPlay({ game:'poker', won: done.tone === 'win',
                                 draw: done.tone === 'draw',
                                 id: 'pk' + M.seed.toString(36),
                                 ranked: !!(window.KARTI_MP && KARTI_MP.MP && KARTI_MP.MP.stakeLive) });
    } catch(e){}
  }
  /* COINS MODE settles here and nowhere else: the buy-in came off the
     balance when the table opened, and whatever is left in front of the
     player goes back on now. Locked behind the flag at the top of this
     file — in FREE mode not one line of this runs, and the balance is
     never read, let alone written. */
  let purse = '';
  if (COINS_MODE_READY && M.st.mode === 'coins' && !M.cashed){
    M.cashed = true;
    const left = M.st.seats[mySeat()].stack | 0;
    if (left > 0) coinMove(left);
    const buyIn = M.opts.stack | 0;
    const net = left - buyIn;
    purse = ' ' + (net > 0 ? T('You are up ', 'Int rebaħt ') + net
                 : net < 0 ? T('You are down ', 'Int tlift ') + (-net)
                 : T('You broke even.', 'Ħriġt patta.'));
  }
  saveSlot(null);
  /* WHICH DOORS THE FINISHED TABLE OFFERS depends on where the table stood.
     OFFLINE the two doors are the sim's own: a fresh table, or the shelf.
     ONLINE neither of those is honest — the room owns any rematch, and
     walking off through P.hub() would abandon the socket and the seat
     instead of handing them back — so every door leads back to the room
     list through the net-leave path, exactly the shape chess, dama and gin
     already use and the same door this file's own online stop card opens.
     NET is read at CLICK time from the module var rather than M.net,
     because leave() nulls M before onLeave gets to run. */
  const netBack = () => { const nx = NET; leave(); if (nx && nx.onLeave) nx.onLeave(); else P.hub(); };
  if (useR2){
    const stk = settleStake(done.tone || 'draw');
    const me = mySeat();
    /* the standings ARE the stacks: whoever holds the chips holds the
       table, eliminated seats fall to the bottom on nothing */
    const KR_BORDER = ['gold', 'ruby', 'ice', 'jade', 'neon', 'fire', 'ice', 'silver'];
    const rows = M.st.seats.map((s, i) => ({ s, i }))
      .sort((a, b) => (b.s.stack | 0) - (a.s.stack | 0) || a.i - b.i)
      .map((x, i) => ({
        name: x.s.name, place: i + 1,
        you: x.i === me,
        bot: ownerOf(x.i) === 'ai',
        score: (x.s.stack | 0) + ' ' + T('chips', 'ċips'),
        border: KR_BORDER[x.i % KR_BORDER.length]
      }));
    R2.show({
      lang: window.KARTI_LANG ? KARTI_LANG.lang() : 'en',
      title: done.head,
      subtitle: done.why + purse,
      rows,
      xp: pay && pay.counted
        ? { level: pay.level, gained: pay.xp, leveledUp: !!pay.levelled,
            /* fractions unknown to us; a satisfying near-full bar */
            before: 0, after: pay.levelled ? 1 : 0.7 }
        : null,
      reward: rewardOf(pay, stk),
      sound: id => cue(id, { gain: 0.6 }),
      /* the same doors the card below offers, nothing invented: the sim's
         own two offline, the one honest door back to the rooms online */
      playAgainLabel: M.net ? T('Back to the rooms', 'Lura lejn il-kmamar')
                            : T('New table', 'Mejda ġdida'),
      onPlayAgain: M.net ? netBack : () => newGame(M.opts),
      onLeave: M.net ? netBack : () => P.hub()
    });
    return;
  }
  P.ui.result(M.ctx, {
    tone: done.tone || 'draw',
    head: done.head, why: done.why + purse, quip: done.quip,
    buttons: M.net
      ? [ { label: T('Back to the rooms', 'Lura lejn il-kmamar'), icon:'back', cls:'primary',
            go: netBack } ]
      : [
          { label: T('New table', 'Mejda ġdida'), icon:'refresh', cls:'primary',
            go: () => newGame(M.opts) },
          { label: T('Back to the shelf', 'Lura lejn l-ixkaffa'), icon:'back', cls:'ghost',
            go: () => P.hub() }
        ]
  });
}

/* ═══════════════════════════════════════════════════════════════════
   OPENING A GAME
   ═══════════════════════════════════════════════════════════════════ */
function newGame(opts, snap){
  injectCSS();
  P.show();
  const m = snap ? (snap.opts ? startMatch(snap.opts, snap.seed, snap.log) : null)
                 : startMatch(opts);
  if (!m) return;
  /* the chairs: you, and the machine by its club name */
  M.meta = M.st.seats.map((s, i) => ({
    name: i === 0 ? T('You', 'Int') : levelWords(s.lvl).n + ' ' + i,
    own: s.own, lvl: s.lvl
  }));
  applyMeta();
  M.finished = false;
  /* COINS MODE takes the buy-in at the door, not at the end: a player
     must not be able to sit down, lose, and close the app. Behind the
     flag, so FREE mode never touches the balance. */
  if (COINS_MODE_READY && !snap && M.st.mode === 'coins'){
    coinMove(-(M.opts.stack | 0));
  }
  openBoard(() => menu());
  render();
  cue('game.start', { gain: 0.9 }, true);
  cueIn(280, () => {
    cue('card.shuffle', { gain: 0.85 }, true);
    const S = window.KARTI_SFX;
    if (S && S.run) cueIn(220, () => S.run('card.deal', Math.min(M ? M.st.n * 2 : 6, 8), 85, { gain: 0.5 }));
  });
}

function openBoard(onBack){
  M.ctx = P.ui.frame({
    /* POKER is the game's NAME and stays itself in both languages */
    title: 'POKER',
    /* THE BACK ARROW GOES BACK. No "are you sure": the table is
       autosaved after every single move and the setup sheet offers it
       again at the top, so a confirm here would be a popup that
       protects nothing. */
    onBack,
    leave: () => leave(),
    buttons: [
      { id:'pk-undo',  label:T('Undo', 'Erġa lura'), icon:'back',    cls:'ghost' },
      { id:'pk-rules', label:T('Rules', 'Regoli'),   icon:'book',    cls:'ghost' },
      { id:'pk-new',   label:T('New', 'Ġdida'),      icon:'refresh', cls:'ghost' }
    ]
  });
  if (M.ctx.stopFit) M.ctx.stopFit();
  /* WHAT THIS TABLE IS PLAYING FOR, on the frame badge. A staked online
     room (host picked "for chips" in the lobby) names its REAL pot; every
     other sitting is table chips and says Free. Read-only off js/mp.js —
     the game's own stacks stay the sim's play money either way, and
     nothing here can move a wallet chip (mp.js owns every verb). */
  M.ctx.badge.textContent = (stakeBadge() || (M.st.mode === 'coins' ? T('Coins', 'Muniti') : T('Free', 'Ħieles'))) +
    ' · ' + M.st.sb + '/' + M.st.bb;
  table();
  const u = M.ctx.btn('pk-undo');
  if (u) u.onclick = () => {
    const n = undoPoint();
    if (n < 0) return;
    rollbackTo(n);
    M.finished = false;
    setBet(false);
    const o = M.ctx.root.querySelector('.pt-over'); if (o) o.remove();
    render();
  };
  M.ctx.btn('pk-rules').onclick = () => setRules(!rulesOpen);
  paintRules();   /* remembered open stays open across hands and reloads */
  const nb = M.ctx.btn('pk-new');
  if (nb) nb.onclick = () => {
    P.ui.confirm(M.ctx, {
      head: T('Throw this table in?', 'Twaqqa’ din il-mejda?'),
      why:  T('The chips go back in the rack and you sit down at a fresh table.',
              'Iċ-ċipep jerġgħu lura fil-kaxxa u toqgħod bilqiegħda f’mejda ġdida.'),
      yes:  T('Deal fresh', 'Qassam mill-ġdid'),
      no:   T('No, carry on', 'Le, kompli'),
      go: () => newGame(M.opts)
    });
  };
}

function leave(){
  stopThinking();
  if (M){
    autosave();
    persistNow();
    M.dead = true;
  }
  M = null; UI = null;
}

/* ── the rules card. One game, told once, in both languages, and the
   hand ladder underneath it because a poker rules card without one is
   half a rules card. ─────────────────────────────────────────────── */
function rulesFor(st){
  const sb = st ? st.sb : 10, bb = st ? st.bb : 20;
  const free = !st || st.mode !== 'coins';
  return [
    T('<b>Two cards each</b>, face down, and <b>five in the middle</b> everybody shares. ' +
      'Your hand is the best five out of those seven.',
      '<b>Żewġ karti kull wieħed</b>, bil-wiċċ għal isfel, u <b>ħamsa fin-nofs</b> li ' +
      'jaqsmu lkoll. Idejk hija l-aqwa ħamsa minn dawk is-seba’.'),
    T('The <b>button</b> moves one seat left every hand. The two seats after it post the ' +
      'small blind (' + sb + ') and the big blind (' + bb + ') before a card is dealt.',
      'Il-<b>buttuna</b> timxi siġġu wieħed lejn ix-xellug kull id. Iż-żewġ siġġijiet ta’ ' +
      'warajha jpoġġu l-blind iż-żgħir (' + sb + ') u l-blind il-kbir (' + bb + ') qabel ' +
      'ma titqassam karta.'),
    T('<b>Heads-up it is the other way round</b>: with two players the button posts the ' +
      'small blind and acts first before the flop, then last on every street after it.',
      '<b>Meta tkunu tnejn hija bil-maqlub</b>: il-buttuna tpoġġi l-blind iż-żgħir u tilgħab ' +
      'l-ewwel qabel il-flop, imbagħad l-aħħar f’kull street ta’ wara.'),
    T('Four rounds of betting: <b>PREFLOP</b>, then the <b>FLOP</b> (three cards), the ' +
      '<b>TURN</b> (a fourth) and the <b>RIVER</b> (a fifth).',
      'Erba’ rawnds ta’ mħatri: <b>PREFLOP</b>, imbagħad il-<b>FLOP</b> (tliet karti), ' +
      'it-<b>TURN</b> (ir-raba’) u r-<b>RIVER</b> (il-ħames).'),
    T('On your go: <b>fold</b> and you are out of the hand, <b>check</b> if nobody has bet, ' +
      '<b>call</b> to match, or <b>raise</b>. A raise must be at least as big as the last one.',
      'Meta jmissek: <b>warrab</b> u toħroġ mill-id, <b>għaddi</b> jekk ħadd ma poġġa xejn, ' +
      '<b>sejjaħ</b> biex tilħaq, jew <b>għolli</b>. Kull żieda trid tkun tal-anqas daqs ' +
      'tal-aħħar waħda.'),
    T('<b>All in</b> is legal whenever you like — but an all-in for LESS than a full raise ' +
      'does not reopen the betting to anybody who has already acted. They may call or fold.',
      '<b>Kollox</b> tista’ tagħmlu meta trid — imma kollox għal INQAS minn żieda sħiħa ma ' +
      'jerġax jiftaħ l-imħatri għal min diġà lagħab. Dawk jistgħu biss isejħu jew iwarrbu.'),
    T('If more than one of you is left after the river, you <b>show</b>. Best five wins; ' +
      'identical hands <b>split the pot</b>, and the odd chip goes to the first seat left ' +
      'of the button.',
      'Jekk tibqgħu aktar minn wieħed wara r-river, <b>turu l-karti</b>. L-aqwa ħamsa jirbaħ; ' +
      'idejn identiċi <b>jaqsmu l-pott</b>, u ċ-ċipp żejjed imur lill-ewwel siġġu fuq ix-xellug ' +
      'tal-buttuna.'),
    T('<b>Side pots</b>: if somebody is all in for less than the rest, they can only win the ' +
      'part of the pot they actually paid into. Everything above it is fought over by the ' +
      'others.',
      '<b>Potts tal-ġenb</b>: jekk xi ħadd imur kollox għal inqas mill-oħrajn, jista’ jirbaħ ' +
      'biss il-parti tal-pott li ħallas fiha. Kull ma hu fuqha jiġġieldu għalih l-oħrajn.'),
    T('The <b>ace is high</b> — and also low, but only in the smallest straight there is, ' +
      'A-2-3-4-5. It never wraps: Q-K-A-2-3 is nothing at all.',
      'L-<b>ass hu l-ogħla</b> — u anke l-inqas, imma biss fl-iżgħar sekwenza li hemm, ' +
      'A-2-3-4-5. Qatt ma jdur: Q-K-A-2-3 mhi xejn.'),
    free
      ? T('<b>These chips are the table’s, not yours.</b> They exist while this table does ' +
          'and nothing here touches your KARTI coins.',
          '<b>Dawn iċ-ċipep huma tal-mejda, mhux tiegħek.</b> Jeżistu sakemm teżisti din ' +
          'il-mejda u xejn hawn ma jmiss il-muniti KARTI tiegħek.')
      : T('<b>These are your KARTI coins.</b> The buy-in came off when you sat down; whatever ' +
          'is in front of you goes back on when the table breaks up.',
          '<b>Dawn huma l-muniti KARTI tiegħek.</b> Il-buy-in tneħħa meta poġġejt bilqiegħda; ' +
          'kull ma jkollok quddiemek jerġa’ lura meta tinħall il-mejda.'),
    T('The table ends when one seat has every chip — or when you have none left to post a ' +
      'blind with.',
      'Il-mejda tispiċċa meta siġġu wieħed ikollu ċ-ċipep kollha — jew meta ma jibqagħlekx ' +
      'biex tpoġġi blind.')
  ];
}
/* the ladder, best first. Table rather than a list because that is
   what it is: a ranking, and a reader wants to scan it. */
function ladderHTML(){
  const rows = [
    [T('Straight flush', 'Sekwenza tal-istess kulur'), T('five in a row, all one suit', 'ħamsa wara xulxin, kollha l-istess kulur')],
    [T('Four of a kind', 'Erbgħa l-istess'),           T('all four of one rank', 'l-erbgħa kollha tal-istess valur')],
    [T('Full house', 'Tlieta u par'),                  T('three of one, two of another', 'tlieta ta’ waħda, tnejn ta’ oħra')],
    [T('Flush', 'Kulur'),                              T('five of one suit', 'ħamsa tal-istess kulur')],
    [T('Straight', 'Sekwenza'),                        T('five in a row, any suits', 'ħamsa wara xulxin, kwalunkwe kulur')],
    [T('Three of a kind', 'Tlieta l-istess'),          T('three of one rank', 'tlieta tal-istess valur')],
    [T('Two pair', 'Żewġ pari'),                       T('two pairs', 'żewġ pari')],
    [T('Pair', 'Par'),                                 T('two of one rank', 'tnejn tal-istess valur')],
    [T('High card', 'L-ogħla karta'),                  T('none of the above', 'xejn minn ta’ fuq')]
  ];
  return '<table class="pk-ladder">' + rows.map((r, i) =>
    '<tr><td class="k">' + (i + 1) + '</td><td><b>' + esc(r[0]) + '</b> — ' + esc(r[1]) +
    '</td></tr>').join('') + '</table>';
}

/* ── the rules panel: hide and slide, never a wall. State lives in its
   own UI key so it survives games and reloads. ── */
/* THE STANDING RULE: nothing may ever cover the player's own two cards.
   Portrait leaves the 54% CSS cap miles clear of them; a landscape
   phone does not. So the cap is taken off the seat's actual position
   rather than trusting a percentage. */
function clampRules(){
  if (!UI || !UI.rules || !UI.me) return;
  try {
    const hr = UI.me.getBoundingClientRect();
    const rc = UI.root.getBoundingClientRect();
    if (hr.height > 0 && rc.height > 0){
      const room = Math.floor(hr.top - rc.top - 6);
      UI.rules.style.maxHeight =
        Math.min(Math.max(80, room), Math.floor(rc.height * 0.54)) + 'px';
    }
  } catch(e){}
}
window.addEventListener('resize', () => { if (UI && rulesOpen) clampRules(); });

function paintRules(){
  if (!UI || !UI.rules) return;
  clampRules();
  const st = M ? M.st : null;
  UI.rules.querySelector('#pk-rules-t').textContent =
    'POKER — ' + T('the rules', 'ir-regoli');
  UI.rules.querySelector('#pk-rules-b').innerHTML =
    (st && st.book.length
      ? '<div class="pk-tallyh">' + esc(T('This table', 'Din il-mejda')) + '</div>' + tallyRows(st)
      : '') +
    '<ul>' + rulesFor(st).map(r => '<li>' + r + '</li>').join('') + '</ul>' +
    '<div class="pk-tallyh">' + esc(T('What beats what', 'X’jirbaħ lil xiex')) + '</div>' +
    ladderHTML();
  UI.rules.classList.toggle('open', rulesOpen);
  UI.rules.setAttribute('aria-hidden', rulesOpen ? 'false' : 'true');
  const rb = M && M.ctx && M.ctx.btn && M.ctx.btn('pk-rules');
  if (rb) rb.setAttribute('aria-expanded', rulesOpen ? 'true' : 'false');
}
function setRules(open){
  rulesOpen = !!open;
  try { localStorage.setItem(UIKEY + '.rules', rulesOpen ? '1' : '0'); } catch(e){}
  paintRules();
}

/* ═══════════════════════════════════════════════════════════════════
   THE SETUP SHEET — the mode, the seats, the stack, the blinds and the
   machine, with the rules FOLDED SHUT by default: the sheet's job is
   dealing, and the rules are one tap away.

   No pass-the-phone (poker is a hidden hand and eight people cannot
   look away) and no online door — see the note by the Deal button.
   ═══════════════════════════════════════════════════════════════════ */
/* the three houses a table can play, small to deep. The stack is
   quoted in BIG BLINDS as well as chips, because "1000" means nothing
   and "50 big blinds" means everything. */
const HOUSES = [
  { id:'fast', sb:10,  bb:20,  bbs:25,
    en:['Quick', 'Twenty-five big blinds. Somebody is all in by the third hand.'],
    mt:['Ħafifa', 'Ħamsa u għoxrin blind kbir. Sat-tielet id xi ħadd ikun mar kollox.'] },
  { id:'club', sb:10,  bb:20,  bbs:50,
    en:['Club', 'Fifty big blinds. Room to play, and room to be wrong twice.'],
    mt:['Tal-Każin', 'Ħamsin blind kbir. Spazju biex tilgħab, u biex tiżbalja darbtejn.'] },
  { id:'deep', sb:25,  bb:50,  bbs:100,
    en:['Deep', 'A hundred big blinds. The long evening.'],
    mt:['Fonda', 'Mitt blind kbir. Il-lejla twila.'] }
];
const houseOf = id => HOUSES.find(h => h.id === id) || HOUSES[1];

/* ═══════════════════════════════════════════════════════════════════
   THE ENTRY SCREEN — MINIMAL BY DESIGN
   The first thing a player sees is not the settings wall: it is the
   hero, a short line, and the ONE choice this game can honestly offer —
   PLAY WITH AI — plus a How-to-play that slides the rules up. Seats,
   stakes and difficulty live one tap deeper, on the AI setup (below),
   with defaults already chosen so PLAY WITH AI is the fast path.

   NO PLAY-ONLINE BUTTON. Online poker is intentionally not enabled
   (every phone would share one seed and could read every hand), so
   rather than a dead button somebody re-adds next month, a short line
   says why and the game is honestly you-against-the-machine. NO
   pass-the-phone either: poker is a hidden hand.
   ═══════════════════════════════════════════════════════════════════ */
let menuRulesOpen = false;
const MENU_CHEV =
  '<span class="pk-wchev"><svg viewBox="0 0 24 24" aria-hidden="true">' +
    '<path d="M9 6l6 6-6 6"/></svg></span>';

function menuRulesSheet(el){
  /* a sliding rules sheet for the menu — the same clean slide-up as the
     in-felt panel (reuses .pk-rules), floated fixed over the menu. */
  let sheet = el.querySelector('#pk-menu-rules');
  if (!sheet){
    sheet = document.createElement('div');
    sheet.className = 'pk-rules pk-menu-rules';
    sheet.id = 'pk-menu-rules';
    sheet.setAttribute('aria-hidden', 'true');
    sheet.innerHTML =
      '<div class="pk-rules-h"><h4>POKER — ' + esc(T('the rules', 'ir-regoli')) + '</h4>' +
        '<button class="pk-rules-x" id="pk-menu-rules-x" aria-label="' +
          esc(T('Put the rules away', 'Warrab ir-regoli')) + '">' +
          '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>' +
        '</button></div>' +
      '<div class="pk-rules-b">' +
        '<ul>' + rulesFor(null).map(r => '<li>' + r + '</li>').join('') + '</ul>' +
        '<div class="pk-tallyh">' + esc(T('What beats what', 'X’jirbaħ lil xiex')) + '</div>' +
        ladderHTML() +
      '</div>';
    el.appendChild(sheet);
    sheet.querySelector('#pk-menu-rules-x').addEventListener('click', () => toggleMenuRules(el, false));
  }
  return sheet;
}
function toggleMenuRules(el, open){
  const sheet = menuRulesSheet(el);
  menuRulesOpen = (open == null) ? !menuRulesOpen : !!open;
  sheet.classList.toggle('open', menuRulesOpen);
  sheet.setAttribute('aria-hidden', menuRulesOpen ? 'false' : 'true');
  try { sheet.style.maxHeight = Math.max(180, Math.floor(window.innerHeight * 0.66)) + 'px'; } catch(e){}
  cue(menuRulesOpen ? 'ui.sheet' : 'ui.back', { gain:0.6 }, true);
}

function menu(){
  injectCSS();
  P.show();
  stopThinking(); M = null; UI = null;
  menuRulesOpen = false;
  const el = P.ui.screenEl();

  /* THE IDENTITY PIECE: two cards face down with a stack of chips
     leaning on them, and the five in the middle behind. Decoration
     only — spans, aria-hidden, nothing tappable. The default house's
     blinds sit in the corner cap, same as the old sheet. */
  const H = houseOf(pref().house);
  const mkc = DECK.mk;
  const hero =
    '<div class="pk-hero" aria-hidden="true">' +
      '<span class="pk-hero-in">' +
        '<span class="pk-hero-b">' +
          [mkc(0, 1), mkc(1, 13), mkc(0, 12), mkc(2, 7), mkc(3, 2)].map(f =>
            '<span class="kb-card" style="width:26px;height:36px">' +
            DECK.cardFace(f) + '</span>').join('') +
        '</span>' +
        '<span style="display:flex;align-items:flex-end">' +
          '<span class="pk-hero-h">' +
            '<span class="kb-card" style="width:40px;height:56px">' + DECK.cardBack() + '</span>' +
            '<span class="kb-card" style="width:40px;height:56px">' + DECK.cardBack() + '</span>' +
          '</span>' +
          '<span class="pk-hero-st">' + chip('') + chip('') + chip('') + '</span>' +
        '</span>' +
      '</span>' +
      '<span class="pk-hero-cap">' + H.sb + '/' + H.bb + '</span>' +
    '</div>';

  el.innerHTML =
    '<div class="pt-wrap pk-menu">' +
    '<div class="tbar">' +
      '<button class="iconbtn" id="pk-back" aria-label="' + esc(T('Back', 'Lura')) + '">' +
        '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 18l-6-6 6-6"/></svg></button>' +
      '<h2>POKER</h2>' +
    '</div>' +
    '<div class="scroll">' +
      hero +
      '<p class="blurb">' +
        T('Two cards of your own, five in the middle, and four rounds of finding out who ' +
          'is telling the truth. Best five out of seven takes the pot.',
          'Żewġ karti tiegħek, ħamsa fin-nofs, u erba’ rawnds biex tara min qed jgħid ' +
          'il-verità. L-aqwa ħamsa minn seba’ jieħu l-pott.') +
      '</p>' +

      /* a half-played table comes FIRST, gold, the skarta way */
      (ST.save
        ? '<button class="btn primary" id="pk-res" style="margin:2px 0 10px">' +
          esc(T('Carry on the saved table', 'Kompli l-mejda mħażna')) + '</button>'
        : '') +

      '<div class="pk-modes">' +
        '<button class="pk-way primary" id="pk-m-ai">' +
          '<span class="pk-wi"><svg viewBox="0 0 24 24" aria-hidden="true">' +
            '<rect x="5" y="8" width="14" height="11" rx="2"/><path d="M12 8V4M9 4h6"/>' +
            '<circle cx="9.5" cy="13" r="1"/><circle cx="14.5" cy="13" r="1"/></svg></span>' +
          '<span class="pk-wt"><b>' + esc(T('Play with AI', 'Ilgħab kontra l-magna')) + '</b>' +
            '<i>' + esc(T('You against the machine. Straight in.',
                          'Int kontra l-magna. Dritt.')) + '</i></span>' +
          MENU_CHEV +
        '</button>' +
        '<button class="pk-way" id="pk-m-dealer">' +
          '<span class="pk-wi"><svg viewBox="0 0 24 24" aria-hidden="true">' +
            '<path d="M3 10l9-6 9 6M5 10v9M19 10v9M9 10v9M15 10v9M3 19h18"/></svg></span>' +
          '<span class="pk-wt"><b>' + esc(T('Vs the dealer — Il-Bank', 'Kontra l-Bank')) + '</b>' +
            '<i>' + esc(T('Casino Hold’em. Ante up, beat the house.',
                          'Casino Hold’em. Poġġi l-ante, egħleb il-bank.')) + '</i></span>' +
          MENU_CHEV +
        '</button>' +
        '<button class="pk-way" id="pk-m-rules">' +
          '<span class="pk-wi"><svg viewBox="0 0 24 24" aria-hidden="true">' +
            '<path d="M4 5h9a3 3 0 0 1 3 3v11a2 2 0 0 0-2-2H4zM20 5h-9a3 3 0 0 0-3 3"/></svg></span>' +
          '<span class="pk-wt"><b>' + esc(T('How to play', 'Kif tilgħab')) + '</b>' +
            '<i>' + esc(T('The rules, in a minute.', 'Ir-regoli, f’minuta.')) + '</i></span>' +
          MENU_CHEV +
        '</button>' +
      '</div>' +

      /* ONLINE IS OPEN — the relay deals each seat its own two hole cards
         privately EVERY HAND (the host's net.redeal → the private hook
         below), so no phone can read another's hand. Free chips only;
         coins stay behind COINS_MODE_READY. */
      '<div class="pk-modes">' +
        '<button class="pk-way" id="pk-m-online">' +
          '<span class="pk-wi"><svg viewBox="0 0 24 24" aria-hidden="true">' +
            '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c3 3 3 15 0 18M12 3c-3 3-3 15 0 18"/></svg></span>' +
          '<span class="pk-wt"><b>' + esc(T('Play online', 'Ilgħab onlajn')) + '</b>' +
            '<i>' + esc(T('A real table, cards dealt in secret. Free chips.',
                          'Mejda vera, il-karti mqassma bil-moħbi. Ċipep b’xejn.')) + '</i></span>' +
          MENU_CHEV +
        '</button>' +
      '</div>' +
      '<div style="height:16px"></div>' +
    '</div></div>';

  el.querySelector('#pk-back').onclick = () => { cue('ui.back', { gain:0.7 }); P.hub(); };
  el.querySelector('#pk-m-ai').onclick = () => { cue('ui.tap', { gain:0.6 }); setupSheet(); };
  const dl = el.querySelector('#pk-m-dealer');
  if (dl) dl.onclick = () => { cue('ui.tap', { gain:0.6 }); dealerGame(); };
  const on = el.querySelector('#pk-m-online');
  if (on) on.onclick = () => { cue('ui.tap', { gain:0.6 }); goOnline(); };
  el.querySelector('#pk-m-rules').onclick = () => toggleMenuRules(el, true);
  const rs = el.querySelector('#pk-res');
  if (rs) rs.onclick = () => { if (ST.save) newGame(null, ST.save); };

  /* a tap outside the rules sheet puts it away */
  el.addEventListener('pointerdown', e => {
    if (!menuRulesOpen) return;
    const sheet = el.querySelector('#pk-menu-rules');
    if (sheet && !sheet.contains(e.target)) toggleMenuRules(el, false);
  }, true);
  ensureRelang();
}

function setupSheet(){
  injectCSS();
  P.show();
  stopThinking(); M = null; UI = null;
  const el = P.ui.screenEl();
  const p = pref();
  let seats = Math.max(E.MIN_SEATS, Math.min(E.MAX_SEATS, p.seats || 4));
  let lvl   = p.lvl || 2;
  let house = houseOf(p.house).id;
  /* the mode is FREE and only FREE while COINS_MODE_READY is off. It is
     read out of the prefs anyway so that a build with the flag on picks
     up whatever the player last chose, instead of silently resetting. */
  let mode  = COINS_MODE_READY ? ((p.mode === 'coins') ? 'coins' : 'free') : 'free';

  function paint(){
    const H = houseOf(house);
    const stack = H.bb * H.bbs;
    const words = h => (window.KARTI_LANG && KARTI_LANG.mt() ? h.mt : h.en);

    /* THE IDENTITY PIECE: two cards face down with a stack of chips
       leaning on them, and the five in the middle behind. Decoration
       only — spans, aria-hidden, nothing tappable. */
    const mkc = DECK.mk;
    const hero =
      '<div class="pk-hero" aria-hidden="true">' +
        '<span class="pk-hero-in">' +
          '<span class="pk-hero-b">' +
            [mkc(0, 1), mkc(1, 13), mkc(0, 12), mkc(2, 7), mkc(3, 2)].map(f =>
              '<span class="kb-card" style="width:26px;height:36px">' +
              DECK.cardFace(f) + '</span>').join('') +
          '</span>' +
          '<span style="display:flex;align-items:flex-end">' +
            '<span class="pk-hero-h">' +
              '<span class="kb-card" style="width:40px;height:56px">' +
                DECK.cardBack() + '</span>' +
              '<span class="kb-card" style="width:40px;height:56px">' +
                DECK.cardBack() + '</span>' +
            '</span>' +
            '<span class="pk-hero-st">' + chip('') + chip('') + chip('') + '</span>' +
          '</span>' +
        '</span>' +
        '<span class="pk-hero-cap">' + H.sb + '/' + H.bb + '</span>' +
      '</div>';

    el.innerHTML =
      '<div class="pt-wrap pk-menu">' +
      '<div class="tbar">' +
        '<button class="iconbtn" id="pk-back" aria-label="' + esc(T('Back', 'Lura')) + '">' +
          '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 18l-6-6 6-6"/></svg></button>' +
        '<h2>' + esc(T('Play with AI', 'Kontra l-magna')) + '</h2>' +
      '</div>' +
      '<div class="scroll">' +
        hero +

        '<div class="tiny pt-lbl">' + esc(T('What is on the table', 'X’hemm fuq il-mejda')) + '</div>' +
        '<div class="pt-opts' + (COINS_MODE_READY ? ' two' : '') + '" id="pk-mode">' +
          '<button class="pt-opt' + (mode === 'free' ? ' on' : '') + '" data-mode="free">' +
            ico('cards') + '<b>' + esc(T('Free — Ħieles', 'Ħieles')) + '</b><i>' +
            esc(T('Table chips. They exist while the table does and nothing here touches ' +
                  'your KARTI coins.',
                  'Ċipep tal-mejda. Jeżistu sakemm teżisti l-mejda u xejn hawn ma jmiss ' +
                  'il-muniti KARTI tiegħek.')) + '</i></button>' +
          (COINS_MODE_READY
            ? '<button class="pt-opt' + (mode === 'coins' ? ' on' : '') + '" data-mode="coins">' +
              coinIco() + '<b>' + esc(T('KARTI coins', 'Muniti KARTI')) + '</b><i>' +
              esc(T('Your real balance. The buy-in comes off when you sit down.',
                    'Il-bilanċ veru tiegħek. Il-buy-in jitneħħa meta toqgħod bilqiegħda.')) +
              '</i></button>'
            : '') +
        '</div>' +
        (COINS_MODE_READY && mode === 'coins'
          ? '<p class="pk-why">' + esc(T('Your balance: ', 'Il-bilanċ tiegħek: ') +
              coinBalance()) + '</p>'
          : '') +

        '<div class="tiny pt-lbl">' + esc(T('How many at the table', 'Kemm madwar il-mejda')) + '</div>' +
        '<div class="pk-step">' +
          '<button class="pk-rnd" id="pk-s-dn"' + (seats <= E.MIN_SEATS ? ' disabled' : '') +
            ' aria-label="' + esc(T('Fewer players', 'Inqas plejers')) + '">&minus;</button>' +
          '<span class="v">' + seats + '<i>' +
            esc(seats === 2 ? T('heads-up', 'wiċċ imb wiċċ') : T('players', 'plejers')) +
            '</i></span>' +
          '<button class="pk-rnd" id="pk-s-up"' + (seats >= E.MAX_SEATS ? ' disabled' : '') +
            ' aria-label="' + esc(T('More players', 'Aktar plejers')) + '">+</button>' +
        '</div>' +
        (seats === 2
          ? '<p class="pk-why">' + esc(T('Heads-up runs the blinds the other way round: the ' +
              'button posts the small blind and acts first before the flop, then last after ' +
              'it. That is the real rule, not a shortcut.',
              'Wiċċ imb wiċċ il-blinds imorru bil-maqlub: il-buttuna tpoġġi l-blind iż-żgħir ' +
              'u tilgħab l-ewwel qabel il-flop, imbagħad l-aħħar wara. Dik hi r-regola vera, ' +
              'mhux xi qtugħ ta’ triq.')) + '</p>'
          : '') +

        '<div class="tiny pt-lbl">' + esc(T('The stakes', 'Il-kobor tal-logħba')) + '</div>' +
        '<div class="pt-opts" id="pk-house">' + HOUSES.map(h => {
          const w = words(h);
          return '<button class="pt-opt' + (h.id === house ? ' on' : '') + '" data-h="' + h.id + '">' +
            ico(h.id === 'deep' ? 'trophy' : 'coin') + '<b>' + esc(w[0]) + ' — ' +
            h.sb + '/' + h.bb + '</b><i>' + esc(w[1]) + ' ' +
            esc(T('Everyone starts on ', 'Kulħadd jibda b’ ') + (h.bb * h.bbs) + '.') +
            '</i></button>';
        }).join('') + '</div>' +

        '<div class="tiny pt-lbl">' + esc(T('How sharp is the machine', 'Kemm hi taħraq il-magna')) +
        '</div>' +
        '<div class="pt-opts" id="pk-lvl">' + levels().map(o => {
          const w = levelWords(o.level);
          return '<button class="pt-opt' + (o.level === lvl ? ' on' : '') +
            '" data-lvl="' + o.level + '">' +
            ico('diff-' + Math.min(3, o.level)) + '<b>' + esc(w.n) + '</b><i>' +
            esc(w.i) + '</i></button>';
        }).join('') + '</div>' +

        (ST.rec.w + ST.rec.l
          ? '<p class="pt-ledger">' +
            T('Tables so far: <b>' + ST.rec.w + '</b> broken, <b>' + ST.rec.l + '</b> lost.',
              'Mwejjed s’issa: <b>' + ST.rec.w + '</b> rebħin, <b>' + ST.rec.l + '</b> mitlufin.') +
            '</p>'
          : '') +

        '<div class="pt-acts" style="margin-top:18px;display:grid;gap:9px">' +
          '<button class="btn primary" id="pk-go">' +
            esc(T('Deal — you vs ' + (seats - 1) + ' machine' + (seats - 1 === 1 ? '' : 's'),
                  'Qassam — int kontra ' + (seats - 1) + ' magn' + (seats - 1 === 1 ? 'a' : 'i'))) +
          '</button>' +
        '</div>' +

        /* ── the rules, FOLDED. Closed by default: the sheet's job is
           dealing, and eleven lines printed every single time is a wall
           nobody reads twice. ── */
        '<div class="kb-rules" style="margin:16px 2px 20px;padding:2px 14px;border-radius:14px;' +
          'background:rgba(255,255,255,.04);border:1px solid var(--line)">' +
          '<button type="button" class="pk-fold-h" id="pk-srules-h" aria-controls="pk-srules-b"' +
            ' aria-expanded="' + (setupOpen ? 'true' : 'false') + '">' +
            '<span><b>' + esc(T('The rules, as this table plays them',
                                'Ir-regoli, kif tilgħabhom din il-mejda')) + '</b>' +
            '<i id="pk-srules-i">' + esc(setupOpen
                ? T('Tap to fold them away.', 'Agħfas biex twarrabhom.')
                : T('Tap to read them.', 'Agħfas biex taqrahom.')) + '</i></span>' +
            '<em aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M9 6l6 6-6 6"/></svg></em>' +
          '</button>' +
          '<div class="pk-fold-b' + (setupOpen ? ' open' : '') + '" id="pk-srules-b">' +
            '<div class="pk-fold-i"><div class="pk-fold-c">' +
              '<ul style="margin:6px 0 10px;padding:0">' +
              rulesFor({ sb: H.sb, bb: H.bb, mode }).map(r =>
                '<li style="font-size:12px;line-height:1.65;color:var(--dim);' +
                'margin:0 0 6px 16px">' + r + '</li>').join('') +
              '</ul>' +
              '<div style="font:900 10px/1 var(--disp);letter-spacing:.11em;' +
                'text-transform:uppercase;color:var(--dim);margin:2px 0 4px">' +
                esc(T('What beats what', 'X’jirbaħ lil xiex')) + '</div>' +
              ladderHTML() +
            '</div></div></div>' +
        '</div>' +
      '</div></div>';

    el.querySelector('#pk-back').onclick = () => { cue('ui.back', { gain:0.7 }); menu(); };
    el.querySelectorAll('[data-mode]').forEach(b => b.onclick = () => {
      mode = b.dataset.mode === 'coins' ? 'coins' : 'free'; paint(); });
    el.querySelector('#pk-s-dn').onclick = () => {
      if (seats > E.MIN_SEATS){ seats--; cue('ui.tap', { gain:0.8 }, true); paint(); } };
    el.querySelector('#pk-s-up').onclick = () => {
      if (seats < E.MAX_SEATS){ seats++; cue('ui.tap', { gain:0.8 }, true); paint(); } };
    el.querySelectorAll('[data-h]').forEach(b => b.onclick = () => { house = b.dataset.h; paint(); });
    el.querySelectorAll('[data-lvl]').forEach(b => b.onclick = () => { lvl = +b.dataset.lvl; paint(); });
    el.querySelector('#pk-go').onclick = () => {
      const HH = houseOf(house);
      pref({ seats, lvl, house, mode });
      /* the coins door refuses politely rather than dealing a table the
         player cannot pay for. Unreachable while the flag is off. */
      if (COINS_MODE_READY && mode === 'coins' && coinBalance() < HH.bb * HH.bbs){
        cue('ui.denied', { gain: 0.9 }, true);
        if (K.toast) K.toast('⚠ ' + T('Not enough coins for that buy-in.',
                                      'M’għandekx biżżejjed muniti għal dak il-buy-in.'));
        return;
      }
      newGame({ seats, humans:1, lvl, mode,
                stack: HH.bb * HH.bbs, sb: HH.sb, bb: HH.bb, deal:'seed' });
    };
    /* the fold toggles WITHOUT repainting, so the slide actually slides */
    const sh = el.querySelector('#pk-srules-h');
    if (sh) sh.onclick = () => {
      setSetupOpen(!setupOpen);
      sh.setAttribute('aria-expanded', setupOpen ? 'true' : 'false');
      const bb2 = el.querySelector('#pk-srules-b');
      if (bb2) bb2.classList.toggle('open', setupOpen);
      const hint = el.querySelector('#pk-srules-i');
      if (hint) hint.textContent = setupOpen
        ? T('Tap to fold them away.', 'Agħfas biex twarrabhom.')
        : T('Tap to read them.', 'Agħfas biex taqrahom.');
      cue(setupOpen ? 'ui.sheet' : 'ui.back', { gain: 0.8 }, true);
    };
  }
  paint();
  ensureRelang();
}

/* the screens repaint themselves when the language switch is thrown —
   only what we own, and only what is actually on screen. Registered once;
   it dispatches to whichever of our screens is showing (entry menu, the
   AI setup, or a live felt). */
function ensureRelang(){
  if (!window.KARTI_LANG || !KARTI_LANG.onChange || ensureRelang._sub) return;
  ensureRelang._sub = KARTI_LANG.onChange(() => {
    try {
      if (M && UI){ render(); paintRules(); return; }
      const el = P.ui.screenEl();
      if (!el || !el.isConnected) return;
      if (el.querySelector('#pk-go')) setupSheet();
      else if (el.querySelector('.pk-modes')) menu();
    } catch(e){}
  });
}

/* ═══════════════════════════════════════════════════════════════════
   ONLINE — REAL TABLES, WITH EVERY HAND'S DEAL KEPT SECRET BY THE WIRE
   ───────────────────────────────────────────────────────────────────
   Poker deals a FRESH secret every hand, so the start deal is not
   enough: the HOST asks the relay for a new private deal per hand
   through net.redeal() ({t:'redeal'} → each seat its own {t:'mine'}).
   The relay shuffles the pool with its OWN entropy — the host learns
   nothing about who holds what, and no phone ever holds another
   player's hole cards. This seat's own two arrive on the private hook
   and enter the engine as a 'given' (DEALERS.private's inbox).

   THE COMMUNITY CARDS are public by nature — they get turned face up
   for everybody — so they ride boardFor(seed, handNo): every phone
   derives the identical five without a card crossing the wire, and the
   host EXCLUDES exactly those five from the pool it has dealt, so a
   hole card can never collide with the board. (A client can read its
   own run early — free-chips honesty; per-street delivery belongs to
   the coins workstream, see COINS_MODE_READY.)

   THE SHOWDOWN is the 'show' move: each live seat reveals its OWN two
   on the ordered wire, exactly as at a real table, and the engine only
   settles once every live hand is face up. A show naming a card this
   client can already see is refused as a cheat (see poker.js check()).
   A hand won on folds is won WITHOUT showing — half the game.

   The shape mirrors js/rummy-ui.js: local moves go out through the
   onMove feed, remote moves come in through apply(), the table's own
   beats (turning a card, paying a pot) replay locally off the log. */
let NET = null;

/* what the HOST asks the relay to deal for hand N: the 47 cards that
   are not this hand's public board, two to each seat. */
function planHand(seed, handNo){
  const run = E.boardFor(seed, handNo);
  const items = [];
  for (let c = 0; c < 52; c++) if (run.indexOf(c) < 0) items.push(c);
  return { items, each: 2 };
}

/* HOST ONLY: ask the relay for this hand's private deal — paced client-
   side under the relay's per-room re-deal bucket (burst 3, then one per
   5s) so a run of instant fold-out hands can never trip E_FLOOD. */
function netDealHand(){
  if (!M || M.dead || !M.online || !NET || !NET.host || !NET.redeal) return;
  if (M.st.done) return;
  const mo = M.online;
  const hand = M.st.handNo;
  const wait = Math.max(0, (mo.nextRedealAt || 0) - Date.now());
  const go = () => {
    if (!M || M.dead || M.online !== mo || !NET) return;
    if (M.st.handNo !== hand || M.st.done) return;
    mo.nextRedealAt = Date.now() + 5200;
    NET.redeal(planHand(mo.seed, hand));
  };
  if (wait <= 0) go();
  else setTimeout(go, wait + 30);
}

/* this seat's own two cards — and the derived board — enter the match
   as a 'given', the engine's private-deal inbox. It rides the LOG (so a
   rebuild replays it) and never the wire: encWire has no shape for it,
   and the onMove feed skips src 'auto' besides. */
function giveHand(pair){
  const holes = {};
  holes[M.online.meG] = pair;
  const mv = { t: 'given', seat: -1,
               g: { holes, run: E.boardFor(M.online.seed, M.st.handNo) } };
  const idx = M.log.length;
  M.log.push(mv);
  E.apply(M.st, mv);
  fire(moveSubs, { seat: -1, move: clone(mv), index: idx, src: 'auto' });
  fire(stateSubs, { reason: 'move', index: idx });
  cue('card.deal', { gain: 0.7 }, true);
  render();
}

/* our own showdown reveal: log it, apply it, and let the onMove feed
   carry it to the table (src 'show' — not 'net', not 'auto', so it goes
   out). Like quit it bypasses doMove: shows do not wait for a turn. */
function doShow(){
  if (!M || M.dead || !M.net) return;
  const st = M.st;
  const me = mySeat();
  if (st.phase !== 'show' || st.shown[me]) return;
  const mv = { t: 'show', c: st.seats[me].hole.slice(), seat: me };
  if (!E.check(st, mv, me)) return;
  const idx = M.log.length;
  M.log.push(mv);
  E.apply(st, mv);
  fire(moveSubs, { seat: me, move: clone(mv), index: idx, src: 'show' });
  fire(stateSubs, { reason: 'move', index: idx });
  render();
}

/* the moment a fresh hand turns, two things happen: the HOST deals it
   (net.redeal), and a hand that arrived EARLY — the host was a beat
   ahead of our handover timer — lands now. Registered once. */
moveSubs.push(ev => {
  if (!M || M.dead || !M.net || !M.online || !ev || !ev.move) return;
  if (ev.move.t !== 'next') return;
  if (NET && NET.host) netDealHand();
  if (M.online.pendingHole && !M.st.done){
    const pair = M.online.pendingHole;
    M.online.pendingHole = null;
    giveHand(pair);
  }
});

function onlineStart(cfg){
  cfg = cfg || {};
  const chairs = (cfg.seats || []).filter(Boolean);
  const n = chairs.length;
  if (n < E.MIN_SEATS || n > E.MAX_SEATS)
    throw new Error('POKER: seats ' + E.MIN_SEATS + ' to ' + E.MAX_SEATS + ', not ' + n);

  /* room seat → game seat (poker deals to 0..n-1 in order) */
  const toGame = {}, toRoom = [];
  chairs.forEach((s, g) => {
    const room = (typeof s.seat === 'number') ? s.seat : g;
    toGame[room] = g; toRoom[g] = room;
  });
  const meG = (toGame[cfg.you] !== undefined) ? toGame[cfg.you] : 0;
  const iAmHost = (cfg.you === (cfg.host | 0));
  const lvl = (chairs.map(s => s && s.level).find(v => v)) || 2;
  const H = houseOf(pref().house);

  stopThinking();
  if (M){ try { leave(); } catch(e){} }

  /* Build the match in PRIVATE mode from the off. No holes are known yet —
     they arrive on the private hook, hand by hand — so every seat starts
     face down, which is exactly right: this client knows nobody's cards
     until the relay tells it its own. The board is derived and public. */
  const opts = { seats: n, humans: n, lvl, mode: 'free', deal: 'private',
                 stack: H.bb * H.bbs, sb: H.sb, bb: H.bb,
                 given: { holes: {}, run: E.boardFor(cfg.seed >>> 0, 1) } };
  const m = startMatch(opts, cfg.seed >>> 0);
  if (!m) throw new Error('POKER would not deal ' + n + ' seats');
  M.online = { toGame, toRoom, meG, seed: cfg.seed >>> 0,
               pendingHole: null, nextRedealAt: 0 };
  M.meta = chairs.map((s, g) => ({
    name: String(s.name || ('Player ' + (g + 1))).slice(0, 14),
    own:  g === meG ? 'me' : (s.kind === 'cpu' ? 'ai' : 'net'),
    lvl:  s.level || lvl
  }));
  applyMeta();

  NET = Object.assign({}, cfg.net, { host: iAmHost, toGame, toRoom, me: meG });
  M.net = NET;
  M.finished = false;
  injectCSS();
  P.show();
  openBoard(() => { const nx = NET; leave(); if (nx && nx.onLeave) nx.onLeave(); else P.hub(); });
  render();
  cue('game.start', { gain: 0.9 }, true);
  /* the HOST deals hand 1 the moment the table stands. Everybody else
     just waits for their own two to arrive on the private hook. */
  if (iAmHost) netDealHand();
  return snapshot();
}

/* THE PRIVATE HAND. The relay pushed THIS seat, and only this seat, its
   own two hole cards (mp.js routes {t:'mine'} here) — once per HAND now,
   through the host's net.redeal. This is the ONLY place this client
   learns a hole card, and it is its own. Never re-broadcast; the relay
   already kept the secret. A deal that arrives while the last hand is
   still being paid out is the NEXT hand's — it is held and lands the
   moment 'next' turns the table (see the moveSubs subscriber above). */
function onlinePrivate(d){
  if (!M || M.dead || !M.online) return;
  if (!Array.isArray(d) || d.length < 2) return;
  const pair = [d[0] | 0, d[1] | 0];
  const st = M.st;
  const me = M.online.meG;
  if (st.done || st.phase === 'handover' || st.seats[me].hole.length === 2){
    M.online.pendingHole = pair;     /* latest wins, exactly like the relay */
    return;
  }
  giveHand(pair);
}

function onlineRemote(seat, wire){
  if (!M || M.dead || !NET) return null;
  const g = NET.toGame[seat];
  if (g === undefined) return { ok:false, why:'a move from a chair not at this table' };
  const mv = E.decWire(wire);
  if (!mv) return { ok:false, why:'a move this table does not know how to make' };
  if (mv.t === 'quit'){ doQuit(g); render(); return null; }
  /* flush the table's own beats first — the wire outruns a timer */
  let guard = 0;
  while (E.turn(M.st) === -1 && guard++ < 12){
    const opts = E.legal(M.st, -1);
    if (!opts.length) break;
    if (!doMove(-1, opts[0], 'auto').ok) break;
  }
  /* a SHOWDOWN REVEAL — like quit it rides outside the turn order (the
     flush above has just walked us onto the river if we were a beat
     behind the shower's client). check() is the lie detector: a shown
     hand naming a card this client can already see stops the table. */
  if (mv.t === 'show'){
    mv.seat = g;
    if (!E.check(M.st, mv, g)){
      const who = (M.st.seats[g] ? M.st.seats[g].name : 'that chair');
      return { ok: false, why: 'a shown hand that cannot be true, from ' + who };
    }
    const idx = M.log.length;
    M.log.push(mv);
    E.apply(M.st, mv);
    fire(moveSubs, { seat: g, move: clone(mv), index: idx, src: 'net' });
    fire(stateSubs, { reason: 'move', index: idx });
    render();
    return null;
  }
  mv.seat = g;
  const r = doMove(g, mv, 'net');
  if (!r.ok){
    const who = (M.st.seats[g] ? M.st.seats[g].name : 'that chair');
    return { ok:false, why: String(r.err || 'refused') + ' from ' + who };
  }
  render();
  return null;
}

/* a seat walking out: the engine's own QUIT move, THROUGH THE LOG.
   The engine made quit commutative on purpose (it folds the live hand,
   marks the chair gone so no future hand deals it, and touches no card
   and no RNG), so every client lands on the same table whichever order
   the quit arrives in relative to other moves. The old shape here —
   fold if it happened to be their turn locally, else poke s.gone
   directly — was asymmetric (turn differs by local timing) and the
   direct poke never entered the log, so any rebuild lost it. doMove()
   cannot carry it (quit ignores turn order by design), so it is pushed
   and applied here exactly the way buildState() will replay it. */
function doQuit(g){
  if (!M || M.dead || E.over(M.st)) return;
  const mv = { t: 'quit', seat: g };
  if (!E.check(M.st, mv, g)) return;               /* already gone: idempotent */
  const idx = M.log.length;
  M.log.push(mv);
  E.apply(M.st, mv);
  autosave();
  fire(moveSubs, { seat: g, move: clone(mv), index: idx, src: 'net' });
  fire(stateSubs, { reason: 'move', index: idx });
}

function onlineNote(text, tone){ if (M && M.ctx) P.ui.setNet(M.ctx, text || '', tone || ''); }
function onlineStop(why, tone){
  if (!M || M.dead || !M.ctx) return;
  const ctx = M.ctx;
  stopThinking();
  M.finished = true;
  P.ui.setNet(ctx, '', '');
  P.ui.result(ctx, {
    tone: tone === 'cheat' ? 'lose' : 'draw',
    head: tone === 'cheat' ? T('No deal', 'L-ebda qsim') : T('Cut off', 'Maqtugħ'),
    why: why || T('The table stopped.', 'Il-mejda waqfet.'),
    quip: T('Nothing was counted. Nobody loses a hand over a dropped line.',
            'Xejn ma ġie magħdud. Ħadd ma jitlef id fuq linja maqtugħa.'),
    buttons: [{ label: T('Back to the rooms', 'Lura lejn il-kmamar'), icon:'back', cls:'primary',
                go: () => { const nx = NET; leave(); if (nx && nx.onLeave) nx.onLeave(); else P.hub(); } }]
  });
}

const NET_HOOKS = {
  live:   () => !!(M && !M.dead && !E.over(M.st)),
  phase:  () => !M ? 'idle' : (E.over(M.st) ? 'over' : 'play'),
  seed:   () => (M ? M.seed : null),
  gameId: () => (M ? 'poker' : null),
  turn:   () => (M && NET) ? (NET.toRoom[E.turn(M.st)] != null ? NET.toRoom[E.turn(M.st)] : -1) : -1,
  over:   () => (M ? E.over(M.st) : null),
  moveCount: () => (M ? M.log.length : 0),
  /* local moves go out; remote and table beats never echo back onto the wire.
     A local move fires through moveSubs (see doMove); this forwards only the
     ones a person here made, encoded, stamped with the ROOM seat. */
  onMove: fn => {
    const f = info => {
      if (!M || M.dead || !NET || !info) return;
      if (info.src === 'net' || info.src === 'auto') return;   /* not ours to send */
      const w = E.encWire(info.move);
      if (!w) return;                                          /* table beats: null */
      const room = NET.toRoom[info.seat];
      fn(w, { seat: (room == null ? info.seat : room), src: info.src });
    };
    moveSubs.push(f);
    return () => { const i = moveSubs.indexOf(f); if (i >= 0) moveSubs.splice(i, 1); };
  },
  /* the relay's per-seat private deal for this table */
  private: (d /*, mates */) => onlinePrivate(d),
  apply: (seat, wire) => onlineRemote(seat, wire),
  seatGone: seat => {
    if (!M || M.dead || !NET) return;
    const g = NET.toGame[seat];
    if (g === undefined) return;
    doQuit(g); render();
  }
};

P.online = P.online || {};
P.online.poker = {
  start: onlineStart, remote: onlineRemote, note: onlineNote, stop: onlineStop,
  /* NO planDeal, ON PURPOSE: a start deal cannot know the room seed (it
     is sent before 'began'), so it cannot exclude hand 1's derived board
     from the pool. Every hand — the first included — is dealt by the
     host through net.redeal the moment the table stands. */
  live: () => NET_HOOKS.live(),
  hooks: NET_HOOKS
};

/* the online door — through the shared lobby's openFor(), exactly as
   rummy/skarta/gin do: take the poker table waiting longest, or open a
   fresh one, and keep "a private room" one tap away. */
function goOnline(){
  const MPX = window.KARTI_MP;
  if (!MPX || !MPX.MP){
    if (K && K.toast) K.toast('⚠ ' + T('Online is not available.', 'Onlajn mhux disponibbli.'));
    return;
  }
  try { MPX.mpLeave && MPX.mpLeave(); } catch(e){}
  if (MPX.openFor){ MPX.openFor('poker'); return; }
  MPX.MP.wantGame = 'poker';
  try { K && K.go && K.go('mp'); } catch(e){}
  try { MPX.mpScreen && MPX.mpScreen(); } catch(e){}
  try { MPX.start && MPX.start('create', null, null, false, 'poker'); } catch(e){}
}

/* ═══════════════════════════════════════════════════════════════════
   THE LOBBY CONTRACT — what js/mp.js reads before a card exists.

   Online is OPEN now: the relay deals each seat its own two cards
   privately, so canStart() lets a free-chip table go. Coins stay shut
   behind COINS_MODE_READY (per-street board delivery + showdown reveal).
   ═══════════════════════════════════════════════════════════════════ */

R.lobby = {
  id:'poker',
  name:'Poker',
  mt:'Il-Poker',
  minSeats: E.MIN_SEATS,
  maxSeats: E.MAX_SEATS,
  levels: levels(),
  defaultLevel: 2,
  isReady:   seat => !!(seat && (seat.kind === 'cpu' || seat.ready)),
  autoReady: seat => (seat && seat.kind === 'cpu')
    ? Object.assign({}, seat, { ready:true }) : seat,
  /* ONLINE IS OPEN (free chips). The relay deals every HAND privately now
     (net.redeal), so a table can go as soon as everybody is ready. The
     unready are named, exactly as rummy does it, so the host knows who to
     shout at rather than reading the seat count as the blocker. Coins
     remain shut behind COINS_MODE_READY. */
  canStart(seatList){
    const list = (seatList || []).filter(Boolean);
    const n = list.length;
    if (n < E.MIN_SEATS)
      return { ok:false, why: T('Poker needs two at the table.',
                                'Il-poker irid tnejn fuq il-mejda.') };
    if (n > E.MAX_SEATS)
      return { ok:false, why: T('Eight is the table.', 'Tmienja hija l-mejda.') };
    /* PEOPLE ONLY. A machine chair's secret cards would have to sit on
       the host's phone (the host plays them) — and a table where one
       phone holds another hand's secrets is not poker. Refused honestly
       rather than pretended secure. */
    const cpu = list.filter(x => x && x.kind === 'cpu');
    if (cpu.length)
      return { ok:false, why: T(
        'Online poker seats people only — a machine chair’s secret cards ' +
        'would sit on the host’s phone. Take the machine off, or play it offline.',
        'Il-poker onlajn ipoġġi nies biss — il-karti sigrieti ta’ siġġu ' +
        'tal-magna joqogħdu fuq il-mowbajl tal-host. Neħħi l-magna, jew ilgħab ' +
        'kontriha offlajn.') };
    const un = list.filter(x => x && x.kind !== 'cpu' && !x.ready);
    if (un.length)
      return { ok:false,
               why:(un.length <= 2
                     ? un.map(s => s.name || 'Somebody').join(' and ') + ' ' +
                       (un.length > 1 ? 'have' : 'has')
                     : un.length + ' people have') +
                   ' not tapped ready yet. The empty chairs never hold a deal up.' };
    return { ok:true, why:'' };
  },
  /* the shared lobby steers poker with no variant; there is only one game.
     start() delegates to the online runner so a caller that reaches the
     lobby's start (rather than net.start) still deals a private table. */
  start(seatsList, opts){ return onlineStart({
    seats: seatsList, seed: opts && opts.seed, you: 0, host: 0,
    net: (opts && opts.net) || {} }); },
  rulesHTML: () =>
    '<p>' + T('Two cards each, five in the middle, four rounds of betting — PREFLOP, FLOP, ' +
      'TURN, RIVER. Best five out of seven takes the pot; identical hands split it.',
      'Żewġ karti kull wieħed, ħamsa fin-nofs, erba’ rawnds ta’ mħatri — PREFLOP, FLOP, TURN, ' +
      'RIVER. L-aqwa ħamsa minn seba’ jieħu l-pott; idejn identiċi jaqsmuh.') + '</p>' +
    '<p>' + T('Two to eight players. Blinds, a button that moves every hand, and proper side ' +
      'pots when somebody is all in for less than the rest.',
      'Minn tnejn sa tmienja. Blinds, buttuna li timxi kull id, u potts tal-ġenb kif suppost ' +
      'meta xi ħadd imur kollox għal inqas mill-oħrajn.') + '</p>' +
    '<p>' + T('Online deals each seat its own two cards in secret — free chips only.',
              'Onlajn iqassam lil kull siġġu ż-żewġ karti tiegħu bil-moħbi — ċipep b’xejn biss.') +
    '</p>',
  blurb: T('Two cards, five in the middle, and whoever is left standing takes it.',
           'Żewġ karti, ħamsa fin-nofs, u min jibqa’ wieqaf jieħu kollox.'),
  myName(){
    try {
      const n = K.displayName && K.displayName();
      if (n && String(n).trim() && String(n).trim().toLowerCase() !== 'guest')
        return String(n).trim().slice(0, 14);
    } catch(e){}
    return T('You', 'Int');
  },
  wire: { fields: E.WIRE_FIELDS },
  takeback: false
};

/* ═══════════════════════════════════════════════════════════════════
   THE SHELF — one tile behind the PLAYING CARDS door, alongside
   bixkla, briscola, sette, cheat, rummy and gin. register() replaces
   by id, so party.js wiring the same descriptor again costs nothing.
   `kind:'deck'` is what puts it behind that door (js/party.js's
   shelfOf) without editing party.js's STANDARD_PACK list.
   ═══════════════════════════════════════════════════════════════════ */
const TILE = {
  id:'poker', order:37, kind:'deck', name:'POKER', mt:'Il-Poker',
  sprite:'pk-t-poker', icon:'cards', status:'live',
  get tag(){
    return T('Two cards of your own, five in the middle, and four rounds of finding out who ' +
             'is bluffing. Two to eight, table chips only.',
             'Żewġ karti tiegħek, ħamsa fin-nofs, u erba’ rawnds biex tara min qed jibblaffja. ' +
             'Minn tnejn sa tmienja, ċipep tal-mejda biss.') +
           (ST.save ? ' ' + T('There is a table of this half-played.',
                              'Hemm mejda minn din nofsha milgħuba.') : '');
  },
  open: () => menu(),
  seats: { min:E.MIN_SEATS, max:E.MAX_SEATS },
  levels: levels(),
  rulesHTML: () => R.lobby.rulesHTML()
};
R.shelfTile = TILE;
R.open = () => menu();
R.close = () => { leave(); P.hub(); };
P.register(TILE);

/* the shelf mark must exist before the shelf is painted */
if (document.body) injectDefs();
else document.addEventListener('DOMContentLoaded', injectDefs);

/* ═══════════════════════════════════════════════════════════════════
   IL-BANK — THE VS-DEALER TABLE (Casino Hold'em)
   ───────────────────────────────────────────────────────────────────
   The owner asked for "a normal table of poker vs dealer", and this is
   the real casino game of that shape: post the ANTE, see your two and
   the flop, then CALL (twice the ante) or FOLD; the turn and river
   come, the house turns its two, and it must QUALIFY — a pair of fours
   or better — before it is allowed to beat you. Beat it and the ante
   pays by the ladder (a flush pays double, a straight flush twenty to
   one); the house missing its own bar pays your ante and hands the
   call back untouched.

   Solo and OFFLINE by design — that is the point of a dealer game.
   Table chips only; the bankroll persists in ST.dealer between visits
   and a broke player is re-staked for free, because this is a card
   club, not a casino. The evaluator, the hand names and the pack are
   the SAME ones the ring game uses (js/poker.js's score/best5 and
   klabb's deck through deck-kit), so a flush here is a flush there.
   ═══════════════════════════════════════════════════════════════════ */
const ANTES = [10, 25, 50, 100];
const RESTAKE = 1000;
let DL = null;

/* the dealer game's own seeded RNG — the engine's mixer, deliberately,
   and the ONE Math.random it ever takes is newSeed() at the door,
   exactly the ring game's pattern. */
function dlRnd(){
  DL.rs = (DL.rs + 0x6D2B79F5) | 0;
  let t = DL.rs;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
function dlDeck(){
  const a = [];
  for (let f = 0; f < 52; f++) a.push(f);
  for (let i = a.length - 1; i > 0; i--){
    const j = Math.floor(dlRnd() * (i + 1)) % (i + 1);
    const t = a[i]; a[i] = a[j]; a[j] = t;
  }
  return a;
}

/* the house must QUALIFY: a pair of fours or better. Below that it pays
   the ante and returns the call — the one rule that makes the game. */
function dlQualifies(v){
  const c = E.catOf(v);
  if (c > E.CAT.PAIR) return true;
  if (c === E.CAT.PAIR) return E.kicksOf(v)[0] >= 4;
  return false;
}
/* the ante ladder — what the ANTE pays when you beat the house (or it
   fails to qualify), by YOUR hand. The call always pays even money. */
function dlAnteMult(v){
  const c = E.catOf(v);
  if (c === E.CAT.SFLUSH) return E.kicksOf(v)[0] === 14 ? 100 : 20;
  if (c === E.CAT.QUADS)  return 10;
  if (c === E.CAT.BOAT)   return 3;
  if (c === E.CAT.FLUSH)  return 2;
  return 1;
}
function dlPayRows(){
  return [
    [T('Royal flush', 'Sekwenza rjali'), '100:1'],
    [T('Straight flush', 'Sekwenza tal-istess kulur'), '20:1'],
    [T('Four of a kind', 'Erbgħa l-istess'), '10:1'],
    [T('Full house', 'Tlieta u par'), '3:1'],
    [T('Flush', 'Kulur'), '2:1'],
    [T('Straight or less', 'Sekwenza jew inqas'), '1:1']
  ];
}

function dlPersist(){ persist(); }
function dlTimer(fn, ms){
  const d = DL;
  const id = setTimeout(() => {
    if (DL !== d || !DL || DL.dead) return;
    try { fn(); } catch(e){}
  }, FAST ? 1 : ms);
  d.timers.push(id);
  return id;
}
function dlStopTimers(){
  if (!DL) return;
  DL.timers.forEach(clearTimeout);
  DL.timers = [];
}

function dealerGame(seed){
  injectCSS();
  P.show();
  stopThinking(); M = null; UI = null;
  DL = {
    rs: ((seed == null ? newSeed() : seed) | 0),
    ante: Math.max(ANTES[0], ST.dealer.lastAnte | 0 || 25),
    phase: 'ante',                 /* ante · decide · reveal · done */
    you: [], house: [], board: [], up: 0, houseUp: false,
    res: null, timers: [], dead: false, rules: false, ctx: null
  };
  DL.ctx = P.ui.frame({
    /* IL-BANK is the table's NAME and stays itself in both languages */
    title: 'IL-BANK',
    onBack: () => { dlLeave(); menu(); },
    leave: () => dlLeave(),
    buttons: [
      { id: 'pkd-pays', label: T('Payouts', 'Il-ħlasijiet'), icon: 'book', cls: 'ghost' }
    ]
  });
  if (DL.ctx.stopFit) DL.ctx.stopFit();
  DL.ctx.badge.textContent = 'Casino Hold’em';
  const host = DL.ctx.host;
  host.classList.add('pk-host');
  host.innerHTML =
    '<div class="pk-table pkd-table" id="pkd-root">' +
      '<div class="pkd-house" id="pkd-house"></div>' +
      '<div class="pkd-mid" id="pkd-mid"></div>' +
      '<div class="pk-say" id="pkd-say"></div>' +
      '<div class="pkd-me" id="pkd-me"></div>' +
      '<div class="pkd-ante" id="pkd-antebar"></div>' +
      '<div class="pk-acts" id="pkd-acts"></div>' +
      '<div class="pk-rules" id="pkd-rules" aria-hidden="true">' +
        '<div class="pk-rules-h"><h4>IL-BANK — ' + esc(T('the payouts', 'il-ħlasijiet')) + '</h4>' +
          '<button class="pk-rules-x" id="pkd-rules-x" aria-label="' +
            esc(T('Put the payouts away', 'Warrab il-ħlasijiet')) + '">' +
            '<svg viewBox="0 0 24 24" aria-hidden="true">' +
            '<path d="M6 6l12 12M18 6L6 18"/></svg></button></div>' +
        '<div class="pk-rules-b">' +
          '<ul style="margin:0;padding:0">' + [
            T('<b>Post the ante</b> and the house deals: two to you, two to itself face ' +
              'down, and the flop.',
              '<b>Poġġi l-ante</b> u l-bank iqassam: tnejn lilek, tnejn lilu wiċċhom ' +
              '’l isfel, u l-flop.'),
            T('<b>Call — twice the ante — or fold.</b> Fold and the ante stays on the felt.',
              '<b>Sejjaħ — id-doppju tal-ante — jew warrab.</b> Twarrab u l-ante jibqa’ ' +
              'fuq il-mejda.'),
            T('The turn and river come, and the house shows. It must <b>qualify with a ' +
              'pair of fours or better</b> — anything less and your ante is paid even ' +
              'money and the call comes straight back.',
              'Jiġu t-turn u r-river, u l-bank juri. Irid <b>jikkwalifika b’par ta’ ' +
              'erbgħat jew aħjar</b> — inqas minn hekk u l-ante titħallas u s-sejħa ' +
              'tiġi lura kif kienet.'),
            T('Beat a qualified house and the <b>call pays even money</b> while the ' +
              '<b>ante pays by the ladder below</b>. A stand-off hands both back.',
              'Irbaħ lil bank ikkwalifikat u <b>is-sejħa titħallas indaqs</b> filwaqt li ' +
              '<b>l-ante titħallas skont is-sellum t’hawn taħt</b>. Draw jroddhom ' +
              'it-tnejn lura.')
          ].map(r => '<li style="font-size:12px;line-height:1.6;color:var(--dim);' +
                     'margin:0 0 6px 14px">' + r + '</li>').join('') + '</ul>' +
          '<div class="pk-tallyh">' + esc(T('The ante ladder', 'Is-sellum tal-ante')) + '</div>' +
          '<table class="pkd-pay">' + dlPayRows().map(r =>
            '<tr><td>' + esc(r[0]) + '</td><td class="n">' + r[1] + '</td></tr>').join('') +
          '</table>' +
        '</div>' +
      '</div>' +
    '</div>';
  DL.el = {
    root:  host.querySelector('#pkd-root'),
    house: host.querySelector('#pkd-house'),
    mid:   host.querySelector('#pkd-mid'),
    say:   host.querySelector('#pkd-say'),
    me:    host.querySelector('#pkd-me'),
    ante:  host.querySelector('#pkd-antebar'),
    acts:  host.querySelector('#pkd-acts'),
    rules: host.querySelector('#pkd-rules')
  };
  host.querySelector('#pkd-rules-x').addEventListener('click', () => dlRules(false));
  DL.ctx.btn('pkd-pays').onclick = () => dlRules(!DL.rules);
  DL.el.root.addEventListener('click', e => {
    if (!DL || DL.dead) return;
    const t = e.target && e.target.closest && e.target.closest('[data-act]');
    if (!t || t.disabled) return;
    e.preventDefault();
    dlTap(t.getAttribute('data-act'));
  });
  dlPaint();
  cue('game.start', { gain: 0.85 }, true);
}

function dlLeave(){
  dlStopTimers();
  if (DL) DL.dead = true;
  DL = null;
  persistNow();
}
function dlRules(open){
  if (!DL) return;
  DL.rules = !!open;
  DL.el.rules.classList.toggle('open', DL.rules);
  DL.el.rules.setAttribute('aria-hidden', DL.rules ? 'false' : 'true');
  cue(DL.rules ? 'ui.sheet' : 'ui.back', { gain: 0.6 }, true);
}

function dlTap(a){
  if (a === 'ante-'){ dlAnteStep(-1); return; }
  if (a === 'ante+'){ dlAnteStep(1); return; }
  if (a === 'deal'){ dlDeal(); return; }
  if (a === 'call'){ dlCall(); return; }
  if (a === 'dfold'){ dlFold(); return; }
  if (a === 'dnext'){ dlNext(); return; }
  if (a === 'restake'){
    ST.dealer.bank = RESTAKE; dlPersist();
    cue('money.pay', { gain: 0.9 }, true);
    if (K.toast) K.toast(T('The club re-stakes you. Table chips — nobody is counting.',
                           'Il-każin reġa’ tak iċ-ċipep. Tal-mejda — ħadd mhu jgħodd.'));
    dlPaint(); return;
  }
}
function dlAnteStep(dir){
  const i = ANTES.indexOf(DL.ante);
  const j = Math.max(0, Math.min(ANTES.length - 1, (i < 0 ? 1 : i) + dir));
  if (ANTES[j] === DL.ante) return;
  DL.ante = ANTES[j];
  ST.dealer.lastAnte = DL.ante; dlPersist();
  cue('ui.tap', { gain: 0.7 }, true);
  dlPaint();
}

function dlDeal(){
  if (DL.phase !== 'ante') return;
  if (ST.dealer.bank < DL.ante * 3) return;      /* the button said re-stake */
  ST.dealer.bank -= DL.ante; dlPersist();
  const deck = dlDeck();
  DL.you   = [deck.pop(), deck.pop()];
  DL.house = [deck.pop(), deck.pop()];
  DL.board = [deck.pop(), deck.pop(), deck.pop(), deck.pop(), deck.pop()];
  DL.up = 0; DL.houseUp = false; DL.res = null;
  DL.phase = 'deal';
  cue('card.shuffle', { gain: 0.8 }, true);
  dlPaint();
  dlTimer(() => { DL.up = 3; DL.phase = 'decide';
                  cue('card.deal', { gain: 0.8 }, true); dlPaint(); }, 560);
}

function dlFold(){
  if (DL.phase !== 'decide') return;
  DL.phase = 'done';
  DL.res = { kind: 'fold', net: -DL.ante };
  ST.dealer.hands++; dlPersist();
  cue('card.throw', { gain: 0.8 }, true);
  dlPaint();
}

function dlCall(){
  if (DL.phase !== 'decide') return;
  if (ST.dealer.bank < DL.ante * 2) return;
  ST.dealer.bank -= DL.ante * 2; dlPersist();
  DL.phase = 'reveal';
  cue('chain.add', { gain: 0.9 }, true);
  dlPaint();
  dlTimer(() => { DL.up = 4; cue('card.deal', { gain: 0.75 }, true); dlPaint(); }, 520);
  dlTimer(() => { DL.up = 5; cue('card.deal', { gain: 0.75 }, true); dlPaint(); }, 1040);
  dlTimer(() => { DL.houseUp = true; cue('card.open', { gain: 0.9 }, true);
                  dlResolve(); dlPaint(); }, 1680);
}

function dlResolve(){
  const anteS = DL.ante, callS = DL.ante * 2;
  const you = E.best5(DL.you.concat(DL.board));
  const hou = E.best5(DL.house.concat(DL.board));
  const qual = dlQualifies(hou.v);
  const mult = dlAnteMult(you.v);
  let back = 0, kind;
  if (!qual){ back = anteS * (1 + mult) + callS; kind = 'noqual'; }
  else if (you.v > hou.v){ back = anteS * (1 + mult) + callS * 2; kind = 'win'; }
  else if (you.v === hou.v){ back = anteS + callS; kind = 'push'; }
  else { back = 0; kind = 'lose'; }
  ST.dealer.bank += back;
  ST.dealer.hands++;
  const net = back - (anteS + callS);
  if (net > 0) ST.dealer.won++;
  dlPersist();
  DL.res = { kind, net, youV: you.v, houV: hou.v, qual, mult,
             youBest: you.cards, houBest: hou.cards };
  DL.phase = 'done';
  cueIn(140, () => cue(net > 0 ? 'money.pay' : net < 0 ? 'game.lose' : 'ui.toast',
                       { gain: 0.9 }, true));
}

function dlNext(){
  if (DL.phase !== 'done') return;
  dlStopTimers();
  DL.phase = 'ante';
  DL.you = []; DL.house = []; DL.board = []; DL.up = 0;
  DL.houseUp = false; DL.res = null;
  cue('card.shuffle', { gain: 0.6 }, true);
  dlPaint();
}

function dlBanner(){
  const r = DL.res;
  if (!r) return '';
  const sign = n => (n > 0 ? '+' : '') + n;
  if (r.kind === 'fold')
    return '<div class="pkd-banner lose"><b>' +
      esc(T('Folded — the ante stays on the felt.', 'Warrabt — l-ante baqa’ fuq il-mejda.')) +
      '</b><span class="amt">' + sign(r.net) + '</span></div>';
  if (r.kind === 'noqual')
    return '<div class="pkd-banner win"><b>' +
      esc(T('The house does not qualify — ante pays, call back.',
            'Il-bank ma jikkwalifikax — l-ante titħallas, is-sejħa lura.')) +
      '</b><span class="amt">' + sign(r.net) + '</span></div>';
  if (r.kind === 'win')
    return '<div class="pkd-banner win"><b>' +
      esc(handName(r.youV) + ' — ' + T('you beat the house.', 'għelibt il-bank.')) +
      (r.mult > 1 ? ' ' + esc(T('Ante pays', 'L-ante tħallas') + ' ' + r.mult + ':1.') : '') +
      '</b><span class="amt">' + sign(r.net) + '</span></div>';
  if (r.kind === 'push')
    return '<div class="pkd-banner"><b>' +
      esc(T('Stand-off — both stakes back.', 'Draw — iż-żewġ imħatri lura.')) +
      '</b><span class="amt">' + sign(0) + '</span></div>';
  return '<div class="pkd-banner lose"><b>' +
    esc(T('The house takes it', 'Il-bank ħadha') + ' — ' + handName(r.houV) + '.') +
    '</b><span class="amt">' + sign(r.net) + '</span></div>';
}

function dlPaint(){
  if (!DL || DL.dead) return;
  const ph = DL.phase;
  const bank = ST.dealer.bank;
  const short = (DL.el.root.clientHeight || 500) < 430;
  const cw = short ? 40 : 50;         /* house + your cards               */
  const bw = short ? 26 : 34;         /* the board                        */
  const dealt = DL.you.length === 2;

  /* — the house — */
  const houseCards = dealt
    ? DL.house.map(c => cardBtn(DL.houseUp ? c : -1,
        { w: cw, face: DL.houseUp,
          lit: !!(DL.res && DL.houseUp && DL.res.kind === 'lose' &&
                  DL.res.houBest && DL.res.houBest.indexOf(c) >= 0) })).join('')
    : slot(cw) + slot(cw);
  const hstat = !DL.houseUp ? ''
    : DL.res && DL.res.qual
      ? '<span class="pkd-hstat q">' + esc(handName(DL.res.houV)) + ' · ' +
        esc(T('qualifies', 'jikkwalifika')) + '</span>'
      : '<span class="pkd-hstat nq">' + esc(T('Does not qualify', 'Ma jikkwalifikax')) +
        '</span>';
  DL.el.house.innerHTML =
    '<div class="pkd-plate"><b>IL-BANK</b><i>' + esc(T('the house', 'il-bank')) +
      '</i></div>' +
    '<span class="h">' + houseCards + '</span>' +
    (hstat || '<span class="pkd-hstat"></span>');

  /* — the middle: board and the printed spots — */
  const upCards = DL.board.slice(0, DL.up);
  const anteLive = ph !== 'ante';
  const callLive = ph === 'reveal' || (ph === 'done' && DL.res && DL.res.kind !== 'fold');
  DL.el.mid.innerHTML =
    '<div class="pk-board">' +
      upCards.map(c => cardBtn(c, { w: bw })).join('') +
      Array.from({ length: 5 - upCards.length }, () => slot(bw)).join('') +
    '</div>' +
    '<div class="pkd-spots">' +
      '<div class="pkd-spot' + (anteLive ? ' live' : '') + '">' +
        '<span class="pkd-ring">' + (anteLive ? chip('') : '<b>A</b>') + '</span>' +
        '<i>ANTE</i><em>' + (anteLive ? DL.ante : '') + '</em></div>' +
      '<div class="pkd-spot' + (callLive ? ' live' : (ph === 'done' ? ' dead' : '')) + '">' +
        '<span class="pkd-ring">' + (callLive ? chip('') : '<b>2×</b>') + '</span>' +
        '<i>CALL</i><em>' + (callLive ? DL.ante * 2 : '') + '</em></div>' +
    '</div>' +
    (ph === 'done' ? dlBanner() : '');

  /* — the hint line — */
  DL.el.say.innerHTML =
    ph === 'ante' ? esc(T('Set the ante and let the house deal.',
                          'Poġġi l-ante u ħalli l-bank iqassam.'))
    : ph === 'deal' ? esc(T('Dealing…', 'Qed iqassam…'))
    : ph === 'decide' ? '<b>' + esc(T('Call for ' + (DL.ante * 2) + ', or fold.',
                                      'Sejjaħ għal ' + (DL.ante * 2) + ', jew warrab.')) + '</b>'
    : ph === 'reveal' ? esc(T('The house shows…', 'Il-bank juri…'))
    : esc(T('Hand ' + ST.dealer.hands + ' · ' + ST.dealer.won + ' taken off the house.',
            'Id ' + ST.dealer.hands + ' · ' + ST.dealer.won + ' meħuda mill-bank.'));

  /* — your seat — */
  const myName = (dealt && DL.up >= 3)
    ? handName(E.best5(DL.you.concat(DL.board.slice(0, DL.up))).v) : '';
  DL.el.me.innerHTML =
    '<span class="h">' +
      (dealt
        ? DL.you.map(c => cardBtn(c, {
            w: short ? 44 : 56,
            dim: !!(DL.res && DL.res.kind === 'fold'),
            lit: !!(DL.res && (DL.res.kind === 'win' || DL.res.kind === 'noqual') &&
                    DL.res.youBest && DL.res.youBest.indexOf(c) >= 0)
          })).join('')
        : slot(short ? 44 : 56) + slot(short ? 44 : 56)) +
    '</span>' +
    '<span class="info">' +
      '<span class="st">' + bank + '<i>' + esc(T('your chips', 'iċ-ċipep tiegħek')) +
        '</i></span>' +
      (myName ? '<span class="hn">' + esc(myName) + '</span>' : '') +
    '</span>';

  /* — the ante stepper (only at the door) — */
  DL.el.ante.innerHTML = ph !== 'ante' ? '' :
    '<button class="pk-rnd" type="button" data-act="ante-"' +
      (DL.ante <= ANTES[0] ? ' disabled' : '') + ' aria-label="' +
      esc(T('Smaller ante', 'Ante iżgħar')) + '">&minus;</button>' +
    '<span class="v">' + DL.ante + '<i>' + esc(T('the ante', 'l-ante')) + '</i></span>' +
    '<button class="pk-rnd" type="button" data-act="ante+"' +
      (DL.ante >= ANTES[ANTES.length - 1] || bank < ANTES[Math.min(ANTES.length - 1,
        ANTES.indexOf(DL.ante) + 1)] * 3 ? ' disabled' : '') + ' aria-label="' +
      esc(T('Bigger ante', 'Ante ikbar')) + '">+</button>';

  /* — the buttons — */
  const broke = bank < DL.ante * 3;
  DL.el.acts.innerHTML =
    ph === 'ante'
      ? (broke && bank < ANTES[0] * 3
          ? '<button class="pk-act" type="button" data-act="restake">' +
            esc(T('Re-stake', 'Erġa’ ħu ċ-ċipep')) + ' <small>' + RESTAKE + '</small></button>'
          : '<button class="pk-act" type="button" data-act="deal"' +
            (broke ? ' disabled' : '') + '>' +
            esc(T('Deal', 'Qassam')) + ' <small>' +
            esc(T('ante', 'ante') + ' ' + DL.ante) + '</small></button>')
    : ph === 'decide'
      ? '<button class="pk-act ghost" type="button" data-act="dfold">' +
          esc(T('Fold', 'Warrab')) + '</button>' +
        '<button class="pk-act" type="button" data-act="call"' +
          (bank < DL.ante * 2 ? ' disabled' : '') + '>' +
          esc(T('Call', 'Sejjaħ')) + ' <small>' + (DL.ante * 2) + '</small></button>'
    : ph === 'done'
      ? '<button class="pk-act" type="button" data-act="dnext">' +
          esc(T('Next hand', 'L-id li jmiss')) + '</button>'
      : '';

  /* the frame's status pill — the same one every table fills */
  try {
    P.ui.setTurn(DL.ctx, {
      cls: (ph === 'ante' || ph === 'decide') ? 'w' : '',
      who: ph === 'ante' ? T('Ante up', 'Poġġi l-ante')
         : ph === 'deal' ? T('The house deals…', 'Il-bank iqassam…')
         : ph === 'decide' ? T('Your call', 'Is-sejħa tiegħek')
         : ph === 'reveal' ? T('The house shows…', 'Il-bank juri…')
         : DL.res && DL.res.net > 0 ? T('You take it', 'Ħadtha int')
         : DL.res && DL.res.net === 0 && DL.res.kind === 'push' ? T('Stand-off', 'Draw')
         : T('The house takes it', 'Il-bank ħadha'),
      note: 'ANTE ' + DL.ante + ' · ' + T('chips', 'ċipep') + ' ' + bank
    });
  } catch(e){}
}

/* ── test hooks — inert unless the page is opened with ?pttest ──── */
try {
  if (String(location.search).indexOf('pttest') >= 0){
    window.__PK_TEST = {
      badAI: 0,
      M: () => M,
      st: () => (M ? M.st : null),
      engine: E,
      start: opts => { newGame(opts || { seats:4, humans:1, lvl:2, mode:'free',
                                         stack:1000, sb:10, bb:20 }); return true; },
      startSeed: (opts, seed) => {
        newGame(null, { v:SAVE_V, gid:'poker', opts, seed, log:[] }); return true; },
      fast: on => { FAST = !!on; },
      doMove, rollbackTo, undoPoint, snapshot,
      render, setup: setupSheet, menu, toggleMenuRules: o => {
        try { toggleMenuRules(P.ui.screenEl(), o); } catch(e){} },
      menuRulesOpen: () => menuRulesOpen,
      betPanel: () => (UI ? UI.bet : null),
      setBet, clampRaise,
      raiseTo: v => { if (M) M.tmp.raiseTo = clampRaise(v); paintBetPanel(); },
      rules: () => rulesOpen,
      setRules,
      tally: () => (M ? E.tally(M.st) : null),
      store: () => ST,
      coinsReady: COINS_MODE_READY,
      handName,
      /* — the vs-dealer table — */
      dealer: dealerGame, dl: () => DL,
      dlDeal, dlCall, dlFold, dlNext, dlResolve,
      /* — a simulated ONLINE table: real onlineStart with a stub net.
         `sent` collects everything this client would put on the wire;
         feed the other seats with priv()/remote() exactly as mp.js
         would. Render-testing only. — */
      online(names, seed, meSeat_){
        const sent = [];
        const stub = {
          sent,
          redeal: d => { sent.push({ redeal: d }); return true; },
          onLeave: () => {}
        };
        const chairs = (names || ['HOST', 'GUEST']).map((nm, i) =>
          ({ seat: i, name: nm, kind: 'human',
             own: i === (meSeat_ | 0) ? 'me' : 'net', level: 2 }));
        onlineStart({ seats: chairs, seed: (seed == null ? 7 : seed) >>> 0,
                      you: meSeat_ | 0, host: 0, net: stub });
        return stub;
      },
      priv: d => onlinePrivate(d),
      remote: (seat, w) => onlineRemote(seat, w),
      giveHand, doShow, planHand
    };
  }
} catch(e){}

})();

/* ═══════════════════════════════════════════════════════════════════
   POKER — THE KIT SHELF (purely cosmetic, always)
   The table-edge trims only. The felts and card backs that used to be
   declared here were retired when the ONE shared deck arrived — every
   card game now wears the same back and felt, registered under game
   'karti' in js/deck-kit.js, which also migrated anything a player
   owned or wore from this shelf. The trims stay: an edge is furniture,
   not the deck. Unequipped = empty sheet = stock. The style node is
   re-appended on every change so it lands after pk-runtime-css.
   ═══════════════════════════════════════════════════════════════════ */
(function(){
'use strict';

var TRIMS = {
  'poker.trim.deheb': { e:'rgba(255,197,66,.5)',  r:'rgba(255,197,66,.26)' },
  'poker.trim.injam': { e:'rgba(150,96,46,.75)',  r:'rgba(90,58,30,.5)' }
};

function sheet(){
  var st = document.getElementById('pkx-kit-css');
  if (!st){ st = document.createElement('style'); st.id = 'pkx-kit-css'; }
  /* appendChild MOVES an existing node to the end — always after the
     game's own sheet, and #app out-specifies it besides */
  document.head.appendChild(st);
  return st;
}

function apply(){
  var XP = window.KARTI_XP;
  if (!XP) return;
  var css = '';
  var t = TRIMS[XP.equipped('trim', 'poker') || ''];
  /* the ring joins the felt's stock depth shadows instead of replacing
     them — losing the inner darkening would flatten the whole table */
  if (t) css += '#app #scr-party .pk-table{border-color:' + t.e +
    ';box-shadow:inset 0 0 0 1px ' + t.r +
    ',inset 0 2px 0 rgba(255,255,255,.07),inset 0 -18px 34px rgba(0,0,0,.42)}';
  sheet().textContent = css;
}

var STOCK_FELT = 'radial-gradient(120% 85% at 50% 34%,#1E7A50 0%,#155238 46%,#08281B 100%)';

function trimPv(t){
  return function(size){
    var s = size || 62, el = document.createElement('span');
    el.setAttribute('style', 'display:flex;align-items:center;justify-content:center;' +
      'width:' + s + 'px;height:' + s + 'px');
    el.innerHTML = '<span style="display:block;width:' + s + 'px;height:' +
      Math.round(s * .7) + 'px;border-radius:10px;box-sizing:border-box;' +
      'border:2px solid ' + t.e + ';box-shadow:inset 0 0 0 2px ' + t.r + ';' +
      'background:' + STOCK_FELT + '"></span>';
    return el;
  };
}

function boot(tries){
  var XP = window.KARTI_XP;
  if (!XP || !document.body){
    if (tries < 40) setTimeout(function(){ boot(tries + 1); }, 500);
    return;
  }
  var KIT = XP.forGame('poker');
  KIT.register([
    { slot:'trim', id:'poker.trim.deheb', level:22, name:'Xifer Indurat',
      blurb:'A gilt rail round the table, purely to intimidate.', preview:trimPv(TRIMS['poker.trim.deheb']) },
    { slot:'trim', id:'poker.trim.injam', level:38, name:'Xifer tal-Injam',
      blurb:'Worn wood, polished by forearms. Nothing says regular like this edge.', preview:trimPv(TRIMS['poker.trim.injam']) }
  ]);
  KIT.onChange(apply);
  apply();
}
boot(0);

})();
