/* ═══════════════════════════════════════════════════════════════════
   KARTI — party.js
   PARTY GAMES — the second drawer of the box.

   One button on Home opens a shelf of board games that have nothing to
   do with the card duel: two people, one phone, no deck building, no
   collection, no internet. Sit down, play, shout at each other, go home.

   WHAT THIS FILE IS
     · the hub screen (the shelf of tiles)
     · the shared plumbing every board game here borrows: the screen it
       lives on, the frame (title bar / turn strip / board / button bar),
       the square-board sizer, the setup sheet (who is playing, how hard
       is the machine), the result screen, and a tiny results ledger.

   WHAT IT IS NOT
     · it owns no rules. js/chess.js and js/dama.js hold their own
       engines and register themselves here.

   HOUSE RULES THIS FILE OBEYS
     · index.html and css/ belong to other parts of the build, so this
       file builds its own <section class="screen" id="scr-party"> at
       runtime and injects its stylesheet once, the way js/mp.js does.
     · nothing here ever puts transform / filter / backdrop-filter /
       will-change on anything that could be an ancestor of .tabbar.
       The tab bar lives inside #scr-home; we are a sibling screen, and
       we keep it that way.
     · persistence goes in its own localStorage key (karti_party_v1).
       The card game's save is not ours to touch.
   ═══════════════════════════════════════════════════════════════════ */
'use strict';

(function(){

const K = window.KARTI;
if (!K) return;

const esc = K.esc;
const ico = (n, l) => (window.ICO ? window.ICO(n, l) : '');

/* ── our own corner of localStorage ────────────────────────────────
   rec  : {chess:{w,l,d}, dama:{w,l,d}}   — results against the machine
   pref : {chess:{mode,level,side}, ...}  — last setup used
   Deliberately NOT inside karti_save_* : a party game is not part of
   anybody's card-game profile and must survive a profile switch. */
const STORE = 'karti_party_v1';
let ST = { rec:{}, pref:{} };
try {
  const j = JSON.parse(localStorage.getItem(STORE) || 'null');
  if (j && typeof j === 'object'){
    ST.rec  = (j.rec  && typeof j.rec  === 'object') ? j.rec  : {};
    ST.pref = (j.pref && typeof j.pref === 'object') ? j.pref : {};
  }
} catch(e){}
function persist(){ try { localStorage.setItem(STORE, JSON.stringify(ST)); } catch(e){} }

function record(id, outcome, extra){    /* outcome: 'w' | 'l' | 'd' */
  const r = ST.rec[id] || (ST.rec[id] = { w:0, l:0, d:0 });
  if (outcome === 'w' || outcome === 'l' || outcome === 'd') r[outcome]++;
  persist();
  /* …and forward to the record book, which is a different thing: this ledger
     is local to the party shelf and never leaves the phone, while js/stats.js
     is what the profile and the leaderboard read. Every party game funnels
     through here, so ONE forward covers chess, dama, IL-KIRI and all four
     klabb games. It was missing, and the effect was quiet in the worst way —
     the games played fine and simply never appeared in the record book.
     Guarded and wrapped: stats.js is optional, and a fault in the record book
     must never take down a game that has just finished. */
  try {
    /* `extra` rides through the SAME door rather than tempting a game into a
       second KARTI_STATS.record() of its own. IL-KIRI had exactly that, to
       attach a leaderboard score, and it double-counted online: stats.js
       dedupes on `id|result|moves|score`, so the extra score CHANGED the
       signature and the second call was counted as a separate match --
       two plays, two wins and a streak of 2 for one game. Offline, with no
       score, the signature matched and it was absorbed, which is why it was
       invisible for so long. */
    if (window.KARTI_STATS && KARTI_STATS.record)
      KARTI_STATS.record(id, Object.assign({ result: outcome }, extra || {}));
  } catch (e) {}
  return r;
}
/* The shelf tile's little W-L-D badge, ticked WITHOUT paying anyone.

   js/progress.js wraps `record` BY NAME to fire the XP/chips award as a side
   effect of the call. That is exactly right for a game that ends on the party
   result card — one call, one screen, one payment. It is exactly wrong for a
   game that has moved to the podium: those pay themselves explicitly through
   KARTI_XP.awardPlay under a match id, so calling `record` as well pays the
   same match twice with no id to refuse the second one by.

   The obvious fix - just don't call record - loses something quiet: this
   ledger is the ONLY source for the W-L badge under each tile on the party
   shelf, so the badge silently stops counting for that game. Hence a sibling
   the wrapper does not know about. It deliberately does NOT forward to
   KARTI_STATS either: a podium game writes to the record book itself under
   its match id, and a second write would double the profile and the
   leaderboard. Local shelf ledger only. */
function tally(id, outcome){
  const r = ST.rec[id] || (ST.rec[id] = { w:0, l:0, d:0 });
  if (outcome === 'w' || outcome === 'l' || outcome === 'd') r[outcome]++;
  persist();
  return r;
}
function recOf(id){ return ST.rec[id] || { w:0, l:0, d:0 }; }
function pref(id, patch){
  const p = ST.pref[id] || (ST.pref[id] = {});
  if (patch){ Object.assign(p, patch); persist(); }
  return p;
}

/* ═══════════════════════════════════════════════════════════════════
   THE SHELF
   Games register themselves; the hub only knows what a tile looks
   like. `status:'soon'` tiles are real entries with no open() — they
   are on the shelf so the section reads as a collection rather than
   two lonely buttons, and so the next two games have a home to move
   into when their (original, un-trademarked) names are settled.
   ═══════════════════════════════════════════════════════════════════ */
const GAMES = [];
function register(def){
  const at = GAMES.findIndex(g => g.id === def.id);
  if (at >= 0) GAMES[at] = def; else GAMES.push(def);
  GAMES.sort((a, b) => (a.order || 99) - (b.order || 99));
}
/* The other half of register(), which was missing and cost somebody a
   workaround: a game file that decides a tile should not be there any more —
   a placeholder it has outgrown, a variant it has folded into another — can
   take it off the shelf instead of squatting on the id to hide it. */
function unregister(id){
  const at = GAMES.findIndex(g => g.id === id);
  if (at < 0) return false;
  GAMES.splice(at, 1);
  if (live) hub();
  return true;
}

/* ── two shelves, and one of the tiles is a door ───────────────────
   A flat grid of tiles is a list you have to read; labelled sections
   are a thing you can scan. It began as two — BOARD GAMES (a board and
   pieces) and CARD GAMES (a deck in your hand).

   Then the card shelf started outgrowing the screen, because games
   played with an ordinary pack are ENDLESS: there are six already and
   there is no natural end to the list, since every family on this
   island plays two more. A third shelf was tried and it only moved the
   problem — the hub became three headings and thirteen tiles, and you
   still had to scroll past somebody else's classics to reach ours.

   So the six go behind ONE TILE. Card games holds SKARTA — our own
   108-card deck, our own art — and PLAYING CARDS, which opens a screen
   listing every standard-pack game we have. The hub stays six tiles
   however many card games we add, and adding the seventh costs nothing:
   it lands behind the door automatically, because the door lists
   whatever answers to `deck`, never a hand-written menu.

   The split is by WHAT IS IN YOUR HAND, not by whether it is cards:
     BOARD GAMES    a board and pieces
     CARD GAMES     a deck that is OURS, and the door to the other kind
     (behind it)    a standard pack; games the island already knew

   "Playing cards" is not a phrase invented here — js/stats.js has been
   filing bixkla, briscola and sette e mezzo under exactly that word
   since the record book was written. */
const SHELVES = [
  { kind:'board', title:'Board games', note:'A board, pieces, and nowhere to hide.' },
  { kind:'card',  title:'Card games',  note:'A deck, a hand, and a straight face.' },
  /* Everything that is neither. A word game needs no board and no deck — it
     needs a room full of people and something to lie about — so filing it
     under either of the others would be a lie about what it is. Empty until
     something declares kind:'other', and an empty shelf does not draw. */
  { kind:'other', title:'Other',       note:'No board, no cards. Just the room.' }
];

/* Games played with a standard pack — the ones behind the door. Kept as a
   LIST HERE rather than as a `kind` in each game's own file on purpose:
   those files are stable, several are edited by other hands, and the
   shelving is a decision about this screen, not a fact about how bixkla
   works. A new game may simply declare kind:'deck' and skip this. */
const STANDARD_PACK = { bixkla:1, briscola:1, sette:1, cheat:1, rummy:1, gin:1 };

/* Which shelf a game belongs on. Deliberately forgiving: this convention was
   invented after js/klabb.js and js/kiri-ui.js were already being written, and
   a game landing on the wrong shelf because it said `cat:'cards'` instead of
   `kind:'card'` is our bug, not theirs. Order: the pack it uses, then what
   they said, then the other spelling, then what their icon gives away, then
   board — which is what everything here was before there were any shelves. */
function shelfOf(g){
  const said = String(g.kind || g.cat || '').toLowerCase();
  if (said === 'other') return 'other';
  if (said === 'deck' || said === 'playing' || STANDARD_PACK[g.id]) return 'deck';
  if (said === 'card' || said === 'cards') return 'card';
  if (said === 'board' || said === 'boards') return 'board';
  if (g.icon === 'cards' || g.icon === 'discard' || g.icon === 'deck') return 'card';
  return 'board';
}

/* the two that are coming, under names nobody's lawyer owns. They are
   registered here so the shelf reads as a collection rather than two lonely
   buttons; each one turns real the moment its own file registers over the
   top of this entry with an open(). */
register({
  id:'skarta', order:30, kind:'card', name:'SKARTA', icon:'discard', status:'soon',
  tag:'Get rid of your hand before the rest of the table gets rid of theirs. ' +
      'Matching colours, matching numbers, and one card that ruins somebody\'s evening.'
});
/* There is deliberately NO "playing cards" placeholder. The four games in the
   ordinary pack — Bixkla, Briscola, Sette e Mezzo, Il-Gidba — each put their
   own tile on the card shelf, because that is what they are: four games, not
   one wrapper called PLAYING CARDS with four games hiding inside it. */
register({
  id:'kiri', order:40, kind:'board', name:'IL-KIRI', icon:'coin', status:'soon',
  tag:'Buy half of Malta, charge your friends rent for landing on it, and watch a ' +
      'friendship end over a garage in Marsa.'
});

/* ── the emblem on a tile ──────────────────────────────────────────
   art/ui/logo-<id>.png. THE ART HAS LANDED — 29 emblems are on disk as of
   build 302, so this note no longer says "coming"; it said so for long
   enough that it was read as fact and repeated. The tile is still built to
   look FINISHED without one, because not every game has an emblem (karti and
   suspett among them): the piece sprite or the icon sits in the same frame,
   and the <img> is only swapped in once the browser has actually decoded it.
   A broken-image glyph never appears, because the <img> is never in the
   document until it has loaded.
   Names are always CSS text beside the emblem, never inside it. */
const LOGO_DIR = 'art/ui/';
/* ONE sentinel decides for the whole shelf, exactly the way detectArt() in
   js/game.js probes art/petard.jpg to decide whether there is an art pack at
   all. Five tiles asking five separate questions would be five 404s in the
   console every time the hub opens; this is one, once, and none at all once
   the files land. `null` means we have not looked yet. */
let logoPack = null, logoProbing = false;
function logoProbe(){
  if (logoProbing || logoPack !== null) return;
  /* not while the art pack itself is missing: on a build with no art/ there is
     nothing to find and no reason to ask */
  if (!(K.ART && K.ART.base)) { logoPack = false; return; }
  logoProbing = true;
  const img = new Image();
  img.onload  = () => {
    logoPack = true; logoProbing = false;
    /* Repaint ONLY if the shelf is still what is on screen. `live` merely
       means the party section is open — a game is open inside it too, and
       hub() calls currentGame.leave(), so a slow image landing mid-game
       would not just paint over the board, it would QUIT the game. Harmless
       because of the `!currentGame` guard on the next line, and that guard is
       now load-bearing rather than theoretical: logo-chess.png EXISTS, so
       this onload fires on every hub open. Do not drop it. */
    /* …and `!currentGame` is NOT enough on its own. A SETUP SHEET has no
       currentGame — setup() nulls it deliberately — so this repainted the
       hub straight over a sheet the player was reading and bounced them
       back to the shelf. Measured: the sheet survived 400ms. Ask what is
       actually on screen instead of inferring it from the absence of a
       game. */
    if (live && !currentGame && onScreen === 'hub') hub();
  };
  img.onerror = () => { logoPack = false; logoProbing = false; };
  img.src = LOGO_DIR + 'logo-chess.png';
}
function logoInto(host, g){
  if (!host) return;
  if (logoPack !== true){ logoProbe(); return; }
  const img = new Image();
  img.onload = () => {
    if (!host.isConnected) return;
    host.innerHTML = '';
    img.className = 'pt-logo';
    img.alt = '';
    img.setAttribute('aria-hidden', 'true');
    host.appendChild(img);
    host.classList.remove('noart');    /* real art won: drop the stand-in */
  };
  img.onerror = () => {};              /* that one game has no emblem yet */
  img.src = LOGO_DIR + 'logo-' + g.id + '.png';
}

/* ═══════════════════════════════════════════════════════════════════
   THE SCREEN
   go() in js/game.js only knows the screens listed in its SCREENS
   array, and that array is not ours to edit — so we do our own
   showing and hiding. The MutationObserver is the safety net: if
   anything at all navigates the app while we are up (a restored
   session, a back gesture, another module calling go()), we notice
   another screen switching itself on and step aside instead of
   floating over it.
   ═══════════════════════════════════════════════════════════════════ */
let scr = null, live = false, watching = false;

function screenEl(){
  if (scr && scr.isConnected) return scr;
  scr = document.getElementById('scr-party');
  if (!scr){
    scr = document.createElement('section');
    scr.className = 'screen';
    scr.id = 'scr-party';
    (document.getElementById('app') || document.body).appendChild(scr);
  }
  return scr;
}

/* ── THE SHELF REMEMBERS WHERE YOUR FINGER LEFT IT ──────────────────
   Every screen this file paints — the hub, the room behind the door,
   a setup sheet, a board — is built by REPLACING screenEl().innerHTML.
   That throws the old scroller away, so coming back out of a game
   rebuilt the shelf from scratch and dropped you at the top. With
   twenty-five tiles on it that is a real cost: the games near the
   bottom took a scroll every single time.

   So each scrolling screen gets a key, and its scroller is tracked:
   a passive listener writes the live position into SHELFY as you
   move, and the next paint of that same screen puts it back. Reading
   the position from a listener rather than capturing it "on the way
   out" is deliberate — there is no single way out. You can leave by
   the game's own back arrow, by the Android back gesture (js/nav.js
   clicks the same control), by a result card, or by another screen
   switching itself on and tripping standDown(). A listener has
   already recorded the answer before any of them happen.

   Restoring is clamped to the new content (a shorter list must not be
   scrolled past its end) and repeated across a couple of frames,
   because tile artwork resolves asynchronously and the first frame
   can measure a scrollHeight that is still growing. `restoring`
   keeps those programmatic scrolls from being mistaken for a finger
   and overwriting the very number we are putting back. */
const SHELFY = Object.create(null);
let restoring = false;

function trackScroll(key, node){
  if (!node) return;
  node.addEventListener('scroll', () => {
    if (!restoring) SHELFY[key] = node.scrollTop;
  }, { passive:true });

  const want = SHELFY[key] || 0;
  if (!want) return;
  restoring = true;
  const put = () => {
    const max = node.scrollHeight - node.clientHeight;
    /* max <= 0 means the screen is not laid out yet (or is off screen);
       write the raw value and let a later pass clamp it honestly. */
    node.scrollTop = max > 0 ? Math.min(want, max) : want;
  };
  put();
  if (typeof requestAnimationFrame === 'function'){
    requestAnimationFrame(() => { put(); requestAnimationFrame(put); });
  }
  setTimeout(() => { put(); restoring = false; }, 240);
}

/* leaving the shelf for Home is the one honest "I am done here": the
   next time Party Games is opened it should start at the top. */
function forgetScroll(){ for (const k in SHELFY) delete SHELFY[k]; }

function watch(){
  if (watching || typeof MutationObserver !== 'function') return;
  const app = document.getElementById('app');
  if (!app) return;
  watching = true;
  /* subtree:true is REQUIRED — the class we care about changes on the
     screens INSIDE #app, and an observer without it only ever hears
     about #app's own attributes. It was silently doing nothing.
     The records are filtered back down to direct children of #app so
     the callback stays cheap even while our own board is repainting
     sixty-four squares. */
  new MutationObserver(recs => {
    if (!live) return;
    for (const r of recs){
      const t = r.target;
      if (t === scr || !t.parentNode || t.parentNode !== app) continue;
      if (t.classList && t.classList.contains('screen') &&
          t.classList.contains('on')){ standDown(); return; }
    }
  }).observe(app, { attributes:true, attributeFilter:['class'], subtree:true });
}

function show(){
  injectCSS();
  const el = screenEl();
  const app = document.getElementById('app');
  if (app) for (const s of app.children){
    if (s !== el && s.classList && s.classList.contains('screen')) s.classList.remove('on');
  }
  el.classList.add('on');
  live = true;
  watch();
}

/* another screen took over: let go of ours quietly, and stop any
   thinking the game on it was doing. */
function standDown(){
  live = false;
  if (scr) scr.classList.remove('on');
  if (currentGame && currentGame.leave) { try { currentGame.leave(); } catch(e){} }
  currentGame = null;
}

function close(){
  standDown();
  forgetScroll();
  if (K.go) K.go('home');
}

/* ═══════════════════════════════════════════════════════════════════
   THE HUB
   ═══════════════════════════════════════════════════════════════════ */
let currentGame = null;      /* {leave()} of whatever is on screen */
/* WHICH of this file's screens is painted right now: 'hub', 'deck',
   'setup' or 'game'. Anything that repaints on a late callback (a slow
   image, a presence poll) must check this rather than guess from
   currentGame — a setup sheet and the hub both have no game. */
let onScreen = '';

function open(){
  show();
  hub();
}

function hub(){
  if (currentGame && currentGame.leave){ try { currentGame.leave(); } catch(e){} }
  currentGame = null;
  onScreen = 'hub';
  const el = screenEl();
  el.innerHTML =
    '<div class="tbar">' +
      '<button class="iconbtn" id="pt-home" aria-label="Back to home">' +
        '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 18l-6-6 6-6"/></svg></button>' +
      '<h2>Party Games</h2>' +
    '</div>' +
    '<div class="scroll">' +
      '<p class="blurb">Put the cards down. These are the games your nannu plays on the ' +
      'kazin table — <b>each of you on your own phone</b>, wherever you are. Against the ' +
      'machine when nobody is about, and across one screen when there is no signal.</p>' +
      SHELVES.map(s =>
        '<div class="pt-shelf" id="pt-shelf-' + s.kind + '">' +
          '<div class="pt-head"><h3>' + esc(s.title) + '</h3>' +
            '<span class="pt-rule"></span></div>' +
          '<p class="pt-subn">' + esc(s.note) + '</p>' +
          '<div class="pt-grid" id="pt-grid-' + s.kind + '"></div>' +
        '</div>').join('') +
      '<p class="pt-foot">More on the way, under names of our own. Nobody here has ' +
      'ever finished a game of IL-KIRI either, but that is rather the point of it.</p>' +
    '</div>';

  /* live games first inside each shelf, then the ones still being built */
  const sorted = sortedGames();
  SHELVES.forEach(s => {
    const grid = el.querySelector('#pt-grid-' + s.kind);
    let n = 0;
    sorted.forEach(g => {
      if (shelfOf(g) !== s.kind) return;
      n++;
      tileInto(grid, g);
    });
    /* THE DOOR. It is the last tile on the card shelf rather than a
       heading of its own, because it is the same KIND of thing as the
       tiles beside it — something you tap to get to cards — and a player
       should not have to learn that one row of this screen behaves
       differently from the others. */
    if (s.kind === 'card'){
      const deck = sorted.filter(g => shelfOf(g) === 'deck');
      if (deck.length){ n++; doorInto(grid, deck); }
    }
    /* an empty shelf is not a shelf */
    el.querySelector('#pt-shelf-' + s.kind).hidden = !n;
  });

  el.querySelector('#pt-home').onclick = close;
  /* LAST, after every tile is in the grid: the scroller has to have its
     full height before a remembered position can be clamped against it. */
  trackScroll('hub', el.querySelector('.scroll'));
}

function sortedGames(){
  return GAMES.slice().sort((a, b) =>
    ((a.status === 'soon') - (b.status === 'soon')) || ((a.order || 99) - (b.order || 99)));
}

/* one tile, used by the hub and by the room behind the door, so a game
   cannot look like two different things in two places */
function tileInto(grid, g){
  const soon = g.status === 'soon';
  const r = recOf(g.id);
  const played = r.w + r.l + r.d;
  const b = document.createElement(soon ? 'div' : 'button');
  b.className = 'pt-tile' + (soon ? ' soon' : '');
  if (!soon) b.type = 'button';
  b.innerHTML =
    /* `noart` is the DEFAULT and logoInto() removes it if a painted emblem
       actually loads. Written that way round on purpose: it is correct for
       the game that has no art, for the build with no art pack at all, and
       for the phone whose download fails — three paths, one rule. */
    '<span class="pt-tio noart" data-logo="' + esc(g.id) + '">' +
      (g.sprite ? pieceSVG(g.sprite) : ico(g.icon || 'deck')) + '</span>' +
    '<span class="pt-tin">' + esc(g.name) + '</span>' +
    (g.mt ? '<span class="pt-timt">' + esc(g.mt) + '</span>' : '') +
    '<span class="pt-tit">' + esc(g.tag || '') + '</span>' +
    '<span class="pt-tib">' +
      (soon ? '<span class="pt-pill soon">' + ico('lock') + ' Coming soon</span>'
            : '<span class="pt-pill live">' + ico('check') + ' Playable</span>' +
              (played ? '<span class="pt-rec">' + r.w + 'W ' + r.l + 'L ' + r.d + 'D</span>' : '')) +
    '</span>';
  if (soon) b.setAttribute('aria-disabled', 'true');
  else b.onclick = () => openWhenReady(g, b);
  grid.appendChild(b);
  logoInto(b.querySelector('[data-logo]'), g);
  return b;
}

/* ── THE LOAD GUARD ─────────────────────────────────────────────────
   The modules stream in AFTER boot (the loader in index.html walks its
   `files` array one script at a time). A game's tile appears the moment its
   own file registers — but a game may still lean on a later module (its
   REBBIEH end-screen, KARTI_MP for online, a shared deck), and the app is
   not fully wired until the loader has finished. Tapping a tile in that
   window opened a half-loaded game — the bug the owner hit going "too fast
   to party games".

   So a tile NEVER opens a half-loaded game. If everything has landed
   (window.KARTI_LOADED, set by the loader) and the game reports itself ready
   (its own optional `ready()`), it opens instantly. Otherwise the tile shows
   a brief "Loading…" and opens the instant the `karti:loaded` event fires —
   no dead tap, no broken screen, and the wait is usually a blink. */
function gameReady(g){
  if (!g || !g.open) return false;                 /* no door at all */
  if (!window.KARTI_LOADED) return false;          /* modules still streaming */
  /* a game may add its own readiness check (e.g. its UI global is present);
     forgiving — a thrown or missing predicate counts as "the flag is enough". */
  if (typeof g.ready === 'function'){ try { return !!g.ready(); } catch (e){ return true; } }
  return true;
}
let readyWaiters = 0;
function openWhenReady(g, tileEl){
  if (!g || !g.open) return;
  if (gameReady(g)){ g.open(); return; }
  /* not ready yet — show a loading state on the tapped tile and open the
     instant the app finishes loading. Guarded against double-taps and against
     the hub being torn down while we wait. */
  let restore = null;
  if (tileEl){
    const pill = tileEl.querySelector('.pt-pill');
    if (pill && !tileEl.dataset.loading){
      tileEl.dataset.loading = '1';
      const was = pill.innerHTML;
      pill.innerHTML = '<span class="pt-spin" aria-hidden="true"></span> Loading…';
      pill.classList.add('loading');
      restore = () => { pill.innerHTML = was; pill.classList.remove('loading');
        delete tileEl.dataset.loading; };
    } else if (tileEl.dataset.loading){
      return;                                       /* already waiting on this tile */
    }
  }
  readyWaiters++;
  const start = Date.now();
  const fire = () => {
    if (gameReady(g)){
      if (restore) restore();
      /* only open if the player is still looking at the shelf — a wait that
         outlives the screen must not yank them back into a game. */
      if (live && !currentGame) g.open();
      return true;
    }
    return false;
  };
  const onLoaded = () => { cleanup(); fire(); };
  let poll = 0;
  const cleanup = () => {
    removeEventListener('karti:loaded', onLoaded);
    if (poll) clearInterval(poll);
    readyWaiters = Math.max(0, readyWaiters - 1);
  };
  addEventListener('karti:loaded', onLoaded, { once:true });
  /* belt and braces: the event is a single shot fired once by the loader, so a
     tap that lands the same tick it fires still resolves via this poll. Also
     covers a game whose own ready() flips true slightly after KARTI_LOADED. */
  poll = setInterval(() => {
    if (fire()){ cleanup(); return; }
    if (Date.now() - start > 20000){ cleanup(); if (restore) restore(); } /* never wait forever */
  }, 120);
}

/* ── the PLAYING CARDS tile ────────────────────────────────────────
   Built from the list it opens, never from a written-down number: it
   names the games and counts the playable ones itself, so adding a
   seventh standard-pack game updates this tile without anybody
   remembering to. */
function doorInto(grid, deck){
  const live = deck.filter(g => g.status !== 'soon');
  const b = document.createElement('button');
  b.type = 'button';
  b.className = 'pt-tile pt-door';
  b.innerHTML =
    '<span class="pt-tio">' + ico('deck') + '</span>' +
    '<span class="pt-tin">PLAYING CARDS</span>' +
    '<span class="pt-timt">Il-karti tas-soltu</span>' +
    '<span class="pt-tit">' +
      esc(deck.slice(0, 4).map(g => g.name).join(' · ')) +
      (deck.length > 4 ? ' and ' + (deck.length - 4) + ' more' : '') + '</span>' +
    '<span class="pt-tib">' +
      '<span class="pt-pill live">' + ico('arrow-right') + ' ' +
        live.length + ' game' + (live.length === 1 ? '' : 's') + '</span>' +
    '</span>';
  b.onclick = deckRoom;
  grid.appendChild(b);
  return b;
}

/* ── behind the door ───────────────────────────────────────────────
   The same tiles, on their own screen, with its own way back to the
   hub. It builds from shelfOf() every time it opens, so it is never a
   menu that can fall out of step with what is actually registered. */
function deckRoom(){
  if (currentGame && currentGame.leave){ try { currentGame.leave(); } catch(e){} }
  currentGame = null;
  onScreen = 'deck';
  const el = screenEl();
  el.innerHTML =
    '<div class="tbar">' +
      '<button class="iconbtn" id="pt-dback" aria-label="Back to party games">' +
        '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 18l-6-6 6-6"/></svg></button>' +
      '<h2>Playing Cards</h2>' +
    '</div>' +
    '<div class="scroll">' +
      '<p class="blurb">One ordinary pack, and the games this island already ' +
      'knew. <b>Following suit is not compulsory</b> in any of the trick games ' +
      'here — that is the rule the whole family plays by, not a bug.</p>' +
      '<div class="pt-grid" id="pt-dgrid"></div>' +
      '<p class="pt-foot">Every one of these can be played with the machine, or ' +
      'with everybody on their own phone.</p>' +
    '</div>';
  const grid = el.querySelector('#pt-dgrid');
  sortedGames().forEach(g => { if (shelfOf(g) === 'deck') tileInto(grid, g); });
  el.querySelector('#pt-dback').onclick = hub;
  /* the room behind the door is a shelf too, and holds six card games:
     it gets its own memory rather than sharing the hub's. */
  trackScroll('deck', el.querySelector('.scroll'));
}

/* ═══════════════════════════════════════════════════════════════════
   SHARED PLUMBING FOR A BOARD GAME
   ═══════════════════════════════════════════════════════════════════ */

/* ── the setup sheet: who is playing, and how hard ─────────────────
   Identical questions for chess and for dama, so it is asked once,
   here, and each game just says what to do with the answers. */
function setup(cfg){
  /* cfg: {id, title, sub, levels:[{k,name,note,icon}], sides:[{k,name},{k,name}],
           blurb, onStart(opts), onBack, onOnline} */
  if (currentGame && currentGame.leave){ try { currentGame.leave(); } catch(e){} }
  currentGame = null;
  onScreen = 'setup';
  const el = screenEl();
  const p = pref(cfg.id);

  /* ── which opponent is the HEADLINE ──────────────────────────────
     Online first: the point of the thing is two people playing each
     other, not one phone being handed across a table. Pass-the-phone
     still works and is still here — it is simply last.

     "First" is not the same as "assumed": the owner's own devices
     cannot reach the relay at all while Tailscale is on, so if the
     last presence poll failed we say so in plain words and start the
     sheet on the phone instead of dead-ending somebody on a door that
     does not open. */
  const canOnline = typeof cfg.onOnline === 'function';
  const M = window.KARTI_MP;
  const relayDown = !!(canOnline && M && M.PR && M.PR.tried && M.PR.err);
  let mode = (p.mode === 'pnp' || p.mode === 'ai' || p.mode === 'online')
               ? p.mode : (canOnline ? 'online' : 'ai');
  if (mode === 'online' && (!canOnline || relayDown)) mode = 'ai';
  /* dataset values are ALWAYS strings and the level keys are numbers —
     compare as strings both ways or nothing ever looks selected, which
     is exactly how the first build shipped a difficulty picker with no
     difficulty picked. */
  /* LEVELS AND SIDES ARE BOTH OPTIONAL, and were not always. This sheet
     was written for the two-player boards, where every game has three
     difficulties and two colours; the party games added since do not —
     a drawing game has no sides at all and a quiz has no side to pick.
     Reading cfg.sides[0].k off an absent list threw the moment the tile
     was tapped, which is how seven live games shipped unreachable. Both
     lists now default to empty and each row is only drawn if it has
     something to put in it. */
  const LVLS  = Array.isArray(cfg.levels) ? cfg.levels : [];
  const SIDES = Array.isArray(cfg.sides)  ? cfg.sides  : [];
  const lvl0  = LVLS.length ? String((LVLS[1] || LVLS[0]).k) : '';
  let level = LVLS.some(l => String(l.k) === String(p.level)) ? String(p.level) : lvl0;
  let side  = SIDES.length
                ? (SIDES.some(s => s.k === p.side) ? p.side : SIDES[0].k)
                : null;
  const r = recOf(cfg.id);

  el.innerHTML =
    '<div class="tbar">' +
      '<button class="iconbtn" id="pt-back" aria-label="Back to party games">' +
        '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 18l-6-6 6-6"/></svg></button>' +
      '<h2>' + esc(cfg.title) + '</h2>' +
    '</div>' +
    '<div class="scroll">' +
      '<p class="blurb">' + cfg.blurb + '</p>' +
      /* a board that was walked away from mid-game gets first billing —
         cfg.resume is {line, go}, and any other start binning it is the
         game's own business (its newGame clears its save slot) */
      (cfg.resume
        ? '<div class="pt-opts" style="margin-bottom:2px">' +
            '<button class="pt-opt" id="pt-resume">' + ico('play') +
              '<b>Carry on with the saved board</b><i>' + esc(cfg.resume.line || '') + '</i>' +
            '</button>' +
          '</div>'
        : '') +
      '<div class="tiny pt-lbl">Who is playing</div>' +
      '<div class="pt-opts" id="pt-mode">' +
        /* Online is a DOOR, not a mode: tapping Start on it hands you to the
           room list with this game already picked. */
        (canOnline
          ? '<button class="pt-opt" data-v="online">' + ico('users') +
            '<b>Somebody online</b><i>Open a room, or take one that is waiting.</i></button>'
          : '') +
        '<button class="pt-opt" data-v="ai">' + ico('coach') +
          '<b>You vs the phone</b><i>It does not get tired.</i></button>' +
        '<button class="pt-opt sub" data-v="pnp">' + ico('users') +
          '<b>Pass the phone</b><i>Two of you, one screen, no internet.</i></button>' +
      '</div>' +
      (relayDown
        ? '<p class="pt-warn">The KARTI server cannot be reached from this phone right ' +
          'now, so an online game would not get past the room list. <b>If Tailscale is ' +
          'on, turn it off.</b> The phone and pass-the-phone both work with no internet ' +
          'at all.</p>'
        : '') +
      '<div id="pt-aibits">' +
        (LVLS.length
          ? '<div class="tiny pt-lbl">How hard</div>' +
            '<div class="pt-opts" id="pt-lvl">' +
              LVLS.map(l => '<button class="pt-opt" data-v="' + esc(l.k) + '">' +
                ico(l.icon || 'diff-2') + '<b>' + esc(l.name) + '</b><i>' +
                esc(l.note || '') + '</i></button>').join('') +
            '</div>'
          : '') +
        (SIDES.length
          ? '<div class="tiny pt-lbl">You play</div>' +
            '<div class="pt-opts two" id="pt-side">' +
              SIDES.map(s => '<button class="pt-opt" data-v="' + esc(s.k) + '">' +
                '<span class="pt-swatch ' + esc(s.cls || '') + '"></span><b>' + esc(s.name) + '</b>' +
                '<i>' + esc(s.note || '') + '</i></button>').join('') +
            '</div>'
          : '') +
      '</div>' +
      (r.w + r.l + r.d
        ? '<p class="pt-ledger">Against the phone so far: <b>' + r.w + '</b> won, <b>' + r.l +
          '</b> lost, <b>' + r.d + '</b> drawn.</p>'
        : '') +
      /* Start is NOT in here — see below. */
      '<div style="height:8px"></div>' +
    '</div>' +
    /* THE START BUTTON IS PINNED, OUTSIDE THE SCROLLING COLUMN.
       It used to live at the bottom of the scroll, and choosing an opponent
       reveals the difficulty and side rows and GROWS the sheet — measured at
       390x660 it pushed Start from y=382 to y=767 in a 660px window, 107px
       below the bottom edge. The tap simply landed on nothing, and you had to
       notice the sheet had grown and scroll to find it. Reachable at 440x894
       too whenever the relay-down warning is showing, which is the owner's own
       phone with Tailscale on. Chess now has its own door; this fixes the
       shared sheet for dama and for every game that uses it next. */
    '<div class="pt-startbar">' +
      '<button class="btn primary" id="pt-start"></button>' +
    '</div>';

  const sync = () => {
    el.querySelectorAll('#pt-mode .pt-opt').forEach(b =>
      b.classList.toggle('on', b.dataset.v === mode));
    el.querySelectorAll('#pt-lvl .pt-opt').forEach(b =>
      b.classList.toggle('on', b.dataset.v === String(level)));
    el.querySelectorAll('#pt-side .pt-opt').forEach(b =>
      b.classList.toggle('on', b.dataset.v === side));
    el.querySelector('#pt-aibits').hidden = (mode !== 'ai');
    /* The button says what the next tap actually DOES. Online, the next thing
       on screen is a room — not another menu asking which game this is, which
       is a question the player has already answered twice by getting here. */
    const b = el.querySelector('#pt-start');
    const label = mode === 'online' ? 'Find somebody to play' : 'Start';
    const icon  = mode === 'online' ? 'users' : 'play';
    b.innerHTML = window.ILB ? window.ILB(icon, label) : label;
  };
  el.querySelectorAll('#pt-mode .pt-opt').forEach(b =>
    b.onclick = () => { mode = b.dataset.v; sync(); });
  el.querySelectorAll('#pt-lvl .pt-opt').forEach(b =>
    b.onclick = () => { level = b.dataset.v; sync(); });
  el.querySelectorAll('#pt-side .pt-opt').forEach(b =>
    b.onclick = () => { side = b.dataset.v; sync(); });
  sync();

  el.querySelector('#pt-back').onclick = cfg.onBack || hub;
  { const rb = el.querySelector('#pt-resume');
    if (rb && cfg.resume && cfg.resume.go) rb.onclick = cfg.resume.go; }
  el.querySelector('#pt-start').onclick = () => {
    pref(cfg.id, { mode, level, side });
    if (mode === 'online'){ cfg.onOnline(); return; }
    cfg.onStart({ mode, level, side });
  };
}

/* ── LEAVING A LIVE ONLINE GAME — the one gate every door goes through
   The report that forced this: "I was in a duel with a friend and when
   I went back it went out — no confirm the game will end or continue
   without me." The frame's back arrow used to route straight out of a
   live online match: the other player was left parked, a staked ante
   was silently forfeited, and nobody was asked anything.

   guardLeave(go) is the fix, and it is deliberately in the SHARED
   frame, not in thirty game files: any door that walks out of a live
   online match calls it instead of `go()` directly.

     · Not online, or the match is already over (the game's own
       published live() hook is the judge) → go() at once, exactly as
       today. Offline back arrows stay instant; result screens stay
       instant.
     · Live online → hand the decision to KARTI_MP.askLeave(opts, go),
       js/mp.js's confirm sheet. The OPTS carry honest words that
       differ by what actually happens: at a TWO-SEAT table leaving
       hands the other player the win; at a BIGGER table the game
       carries on without you (the machine takes the chair). A STAKED
       table adds that walking out forfeits the ante — that is already
       the behaviour, it was just unsaid.
     · KARTI_MP.askLeave not shipped yet → go(), i.e. today's
       behaviour, so this file is safe to ship before or after mp.js
       grows the sheet. Nothing here ever blocks the way out. */
function onlineLiveNow(){
  try {
    const MPX = window.KARTI_MP;
    if (!MPX || !MPX.MP || !MPX.MP.live) return false;
    const P2 = window.KARTI_PARTY;
    const net = P2 && P2.online && P2.online[MPX.MP.game];
    /* the game's own hook knows "over" better than the room flag does */
    if (net && typeof net.live === 'function') return !!net.live();
    return true;
  } catch(e){ return false; }
}
function leaveAskOpts(why){
  const TT = (en, mt) => (window.KARTI_LANG ? KARTI_LANG.t(en, mt) : en);
  const MPX = window.KARTI_MP;
  let seats = [], mySeat = -1, stake = null, game = '';
  try { seats = (MPX.rosterSeats && MPX.rosterSeats()) || []; } catch(e){}
  try { mySeat = MPX.MP.mySeat; game = MPX.MP.game || ''; } catch(e){}
  try { stake = MPX.stakeInfo ? MPX.stakeInfo() : null; } catch(e){}
  let twoSeat = seats.length === 2;
  let rival = twoSeat ? seats.find(s => s && s.seat !== mySeat) : null;
  let rivalHuman = !!(rival && rival.kind === 'human');
  /* THE DUEL PATH (chess, dama, the card duel) has no roster, so the
     seats list above is empty and this sheet used to claim "the machine
     takes your chair" — a lie twice over: nothing takes the chair, and
     for chess and dama the opponent now takes the WIN (their online
     halves publish soleWin). Say exactly what will happen: the rival by
     name for the boards, and the honest "the game ends here" for the
     card duel, which pays nobody on a walk-out. */
  if (!seats.length && MPX && MPX.MP && MPX.MP.live){
    twoSeat = true;
    if ((game === 'chess' || game === 'dama') && MPX.MP.peerName){
      rival = { name: MPX.MP.peerName, kind: 'human' };
      rivalHuman = true;
    }
  }
  const staked = !!(stake && stake.staked && stake.live && !stake.settled);
  const ante = staked ? (stake.ante | 0) : 0;
  /* the sentence must be the TRUTH for this table, not one vague line */
  let body;
  if (twoSeat && rivalHuman)
    body = TT('If you leave now, ' + rival.name + ' takes the win.',
              'Jekk titlaq issa, ' + rival.name + ' jieħu r-rebħa.');
  else if (twoSeat)
    body = TT('If you leave now, the game ends here.',
              'Jekk titlaq issa, il-logħba tispiċċa hawn.');
  else
    body = TT('The game carries on without you — the machine takes your chair.',
              'Il-logħba tkompli mingħajrek — il-magna tieħu s-siġġu tiegħek.');
  if (staked)
    body += ' ' + TT('Walking out forfeits your ante of ' + ante + ' coins.',
                     'Jekk toħroġ titlef l-ante tiegħek ta’ ' + ante + ' muniti.');
  return {
    kind: why || 'back', game, twoSeat,
    rival: rival ? rival.name : '', rivalHuman,
    staked, ante,
    title: TT('Leave the game?', 'Titlaq mil-logħba?'),
    body,
    yes: TT('Leave', 'Itlaq'),
    no:  TT('Stay', 'Ibqa’')
  };
}
function guardLeave(go, why){
  const out = () => { try { go(); } catch(e){} };
  try {
    if (!onlineLiveNow()){ out(); return; }
    const MPX = window.KARTI_MP;
    if (MPX && typeof MPX.askLeave === 'function'){
      MPX.askLeave(leaveAskOpts(why), out);
      return;
    }
  } catch(e){}
  out();                     /* no sheet yet → today's behaviour */
}

/* ── the game frame ────────────────────────────────────────────────
   Title bar, a whose-turn strip, two thin capture rails, the board,
   and a bar of buttons. Everything is flex; the board host takes the
   slack and the sizer below makes the board the biggest square that
   fits in it. Nothing scrolls. */
let lastCtx = null;
function frame(o){
  /* o: {title, onBack, leave, barCls, buttons:[{id,label,icon,cls}]} */
  onScreen = 'game';
  const el = screenEl();
  /* the frame before this one is about to be thrown away — let go of its
     ResizeObserver rather than leaving it watching a detached node */
  if (lastCtx && lastCtx.stopFit){ try { lastCtx.stopFit(); } catch(e){} }
  /* remember how to stop whatever is being built, so that if the app
     navigates out from under us (see the MutationObserver above) the
     game's pending AI move is cancelled instead of waking up later and
     painting into a screen nobody is looking at */
  currentGame = o.leave ? { leave: o.leave } : null;
  el.innerHTML = '';
  const wrap = document.createElement('div');
  wrap.className = 'pt-wrap';
  wrap.innerHTML =
    '<div class="tbar">' +
      '<button class="iconbtn" id="pt-back" aria-label="Back">' +
        '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 18l-6-6 6-6"/></svg></button>' +
      '<h2>' + esc(o.title) + '</h2>' +
      '<span class="pt-badge" id="pt-badge"></span>' +
    '</div>' +
    /* the connection line: empty and hidden offline, and the only place an
       online game ever says anything about the network */
    '<div class="pt-net" id="pt-net" role="status" aria-live="polite" hidden></div>' +
    '<div class="pt-turn" id="pt-turn" role="status" aria-live="polite"></div>' +
    /* the capture rails sit INSIDE the host, hugging the board, so the
       three of them stay together as one object however much vertical
       slack the phone has left over */
    '<div class="pt-host" id="pt-host"><div class="pt-stack">' +
      '<div class="pt-rail" id="pt-rail-top"></div>' +
      '<div class="pt-board" id="pt-board"></div>' +
      '<div class="pt-rail" id="pt-rail-bot"></div>' +
    '</div></div>' +
    '<div class="pt-bar ' + esc(o.barCls || '') + '" id="pt-bar"></div>';
  el.appendChild(wrap);

  const ctx = {
    root: wrap,
    board: wrap.querySelector('#pt-board'),
    host:  wrap.querySelector('#pt-host'),
    turn:  wrap.querySelector('#pt-turn'),
    net:   wrap.querySelector('#pt-net'),
    badge: wrap.querySelector('#pt-badge'),
    railTop: wrap.querySelector('#pt-rail-top'),
    railBot: wrap.querySelector('#pt-rail-bot'),
    bar:   wrap.querySelector('#pt-bar')
  };
  /* the back arrow goes BACK — but out of a LIVE ONLINE match it goes
     through the confirm gate first (see guardLeave above). Offline and
     post-game it is exactly the old instant door. */
  { const backGo = o.onBack || hub;
    wrap.querySelector('#pt-back').onclick = () => guardLeave(backGo, 'back'); }

  (o.buttons || []).forEach(b => {
    const el2 = document.createElement('button');
    el2.className = 'btn sm ' + (b.cls || 'ghost');
    el2.id = b.id;
    el2.innerHTML = window.ILB ? window.ILB(b.icon, esc(b.label)) : esc(b.label);
    ctx.bar.appendChild(el2);
  });
  ctx.btn = id => wrap.querySelector('#' + id);

  fit(ctx);
  lastCtx = ctx;
  return ctx;
}

/* the board is always the biggest whole-pixel-per-square square that
   fits the slack. Rounded down to a multiple of 8 so squares are all
   the same width and no hairline seams appear between them. */
function fit(ctx){
  /* stopFit() has to stop it DEAD. Every game that sizes its own board calls
     stopFit() the line after frame() returns — synchronously, which is BEFORE
     the requestAnimationFrame below has fired. Disconnecting the observer on
     its own left that one queued frame alive, and it then stamped a square
     width AND height back onto #pt-board a tick later, silently overriding
     whatever the game had just asked for. Measured: is-sqaq's own
     `width:min(94vw,50vh,520px)` never applied once, and KELMA's column
     (board + rack + buttons) was squashed into a 360px square and had its
     action row clipped off the bottom by .pt-host's overflow:hidden. */
  let dead = false;
  const doIt = () => {
    if (dead || !ctx.host.isConnected) return;
    const w = ctx.host.clientWidth, h = ctx.host.clientHeight;
    if (!w || !h) return;
    /* the two rails share the host with the board, so take them off the
       height before dividing — otherwise the board pushes them off the
       bottom of a short phone */
    const rails = ctx.railTop.offsetHeight + ctx.railBot.offsetHeight;
    /* THE FRAME IS PART OF THE BOARD. Everything here is border-box, so eight
       squares of width/8 were drawn inside width MINUS the border and the last
       row and column lost 4-6px under overflow:hidden — every piece on the
       home row had its base cut off. Size the squares first, add the frame. */
    const rim = 2 * (ctx.board.clientLeft || 0);
    const sq = Math.max(24, Math.floor((Math.min(w, h - rails) - rim) / 8));
    ctx.board.style.width = ctx.board.style.height = (sq * 8 + rim) + 'px';
    ctx.board.style.setProperty('--sq', sq + 'px');
  };
  doIt();
  requestAnimationFrame(doIt);
  if (typeof ResizeObserver === 'function'){
    const ro = new ResizeObserver(doIt);
    ro.observe(ctx.host);
    ctx.stopFit = () => { dead = true; ro.disconnect(); };
  } else {
    window.addEventListener('resize', doIt);
    ctx.stopFit = () => { dead = true; window.removeEventListener('resize', doIt); };
  }
}

/* ── the turn strip ────────────────────────────────────────────────
   The single most important thing on the screen: whose move is it. */
function setTurn(ctx, o){
  /* o: {cls, who, note, alert} */
  ctx.turn.className = 'pt-turn' + (o.alert ? ' alert' : '');
  ctx.turn.innerHTML =
    '<span class="pt-dot ' + esc(o.cls || '') + '"></span>' +
    '<span class="pt-who">' + esc(o.who || '') + '</span>' +
    (o.note ? '<span class="pt-note">' + esc(o.note) + '</span>' : '');
}

/* ── the connection line ───────────────────────────────────────────
   Online only. js/mp.js owns the socket and knows what it is doing;
   this is the one strip of the board screen it is allowed to talk
   through, so a dropped opponent is visible without a toast that
   scrolls away or a modal over the board. */
function setNet(ctx, text, tone){
  if (!ctx || !ctx.net) return;
  if (!text){ ctx.net.hidden = true; ctx.net.textContent = ''; return; }
  ctx.net.className = 'pt-net' + (tone ? ' ' + tone : '');
  ctx.net.hidden = false;
  ctx.net.textContent = text;
}

/* ═══════════════════════════════════════════════════════════════════
   TAKEBACK — "undo", but online, where it has to be ASKED FOR
   ───────────────────────────────────────────────────────────────────
   Offline, undo is a button: your board, your business. Online it is
   a REQUEST, and it only happens when EVERY other player in the game
   has said yes. One decline ends it, quietly — nobody gets a banner
   announcing that they were refused.

   This factory is deliberately game-agnostic so chess, dama, SKARTA
   and IL-KIRI can all use the same one rather than each inventing a
   half-version of it. A game hands it four things and forgets about
   the protocol:

     cfg.peers      how many OTHER players must agree (1 for chess)
     cfg.send(k,o)  put a message on the wire: k is 'ask' | 'yes' |
                    'no', o is {n, id, ck}
     cfg.rollback(n)  take n plies off THIS client's own history
     cfg.mark(n)      the fingerprint of the position n plies back, or
                      null if this client cannot go back that far
     cfg.note(text, tone)   one line of feedback for the player
     cfg.ask(o, yes, no)    put the question on screen

   THE ONE RULE THAT MATTERS: nothing is rolled back anywhere until
   every answer is in, and a client whose board would not land on the
   SAME position declines instead. The ask carries the fingerprint of
   the position it wants to get back to; a client that cannot match it
   says no. Two boards never diverge — in the worst case the takeback
   simply does not happen.
   ═══════════════════════════════════════════════════════════════════ */
const TAKE_TTL  = 30000;    /* an unanswered request dies after this */
const TAKE_COOL = 15000;    /* and you may not ask again inside this */

function takeback(cfg){
  let mine = null;       /* my outstanding request  */
  let theirs = null;     /* a request I must answer */
  let lastAsk = 0;
  let mineTimer = null, theirsTimer = null;
  const peers = Math.max(1, cfg.peers || 1);

  function clearMine(){ clearTimeout(mineTimer); mineTimer = null; mine = null; }
  function clearTheirs(){ clearTimeout(theirsTimer); theirsTimer = null; theirs = null; }

  function request(n){
    if (mine) return { ok:false, why:'You have already asked. Give them a moment.' };
    if (theirs) return { ok:false, why:'Answer their request first.' };
    const wait = TAKE_COOL - (Date.now() - lastAsk);
    if (lastAsk && wait > 0)
      return { ok:false, why:'Not so fast — you can ask again in ' +
                             Math.ceil(wait / 1000) + 's.' };
    const ck = cfg.mark(n);
    if (!ck) return { ok:false, why:'There is nothing to take back.' };
    lastAsk = Date.now();
    mine = { id: (Date.now() ^ Math.floor(Math.random() * 0xFFFFFF)) >>> 0,
             n: n, yes: 0, need: peers, ck: ck };
    cfg.send('ask', { n: n, id: mine.id, ck: ck });
    say();
    mineTimer = setTimeout(() => {
      if (!mine) return;
      clearMine();
      cfg.note('Nobody answered the takeback. Carry on.', 'warn');
      if (cfg.after) cfg.after();
    }, TAKE_TTL);
    return { ok:true };
  }

  function say(){
    if (!mine) return;
    cfg.note('Takeback asked — waiting for ' + (mine.need - mine.yes) + ' of ' +
             mine.need + '. Nothing has moved yet.', 'warn');
  }

  /* a message from another player */
  function incoming(m){
    if (!m || typeof m !== 'object') return;
    if (m.kind === 'ask'){
      if (theirs) return;                       /* one question at a time */
      const n = Math.max(1, Math.min(8, m.n | 0));
      /* WOULD OUR BOARD LAND IN THE SAME PLACE? If not, decline. A takeback
         that only half-happens is worse than no takeback at all. */
      const ck = cfg.mark(n);
      if (!ck || (m.ck && ck !== m.ck)){ cfg.send('no', { id: m.id | 0 }); return; }
      theirs = { id: m.id | 0, n: n };
      cfg.ask({ n: n },
        () => {                                  /* allow */
          const t = theirs; clearTheirs();
          if (!t) return;
          cfg.send('yes', { id: t.id });
          cfg.rollback(t.n);
          cfg.note('Takeback allowed. Back ' + t.n + (t.n === 1 ? ' move.' : ' moves.'), '');
        },
        () => {                                  /* decline, quietly */
          const t = theirs; clearTheirs();
          if (t) cfg.send('no', { id: t.id });
        });
      theirsTimer = setTimeout(() => {
        const t = theirs;
        if (!t) return;
        clearTheirs();
        cfg.send('no', { id: t.id });            /* unanswered is a no */
        if (cfg.dismiss) cfg.dismiss();
      }, TAKE_TTL);
      return;
    }
    if (!mine || (m.id | 0) !== mine.id) return;   /* an answer to nothing */
    if (m.kind === 'no'){
      clearMine();
      cfg.note('They would rather carry on. Your move.', '');
      if (cfg.after) cfg.after();
      return;
    }
    if (m.kind === 'yes'){
      mine.yes++;
      if (mine.yes < mine.need){ say(); return; }
      const t = mine; clearMine();
      cfg.rollback(t.n);
      cfg.note('Takeback allowed. Back ' + t.n + (t.n === 1 ? ' move.' : ' moves.'), '');
      if (cfg.after) cfg.after();
    }
  }

  /* the game moved on, or ended: no request survives that */
  function cancel(quiet){
    const had = !!mine || !!theirs;
    if (theirs){ cfg.send('no', { id: theirs.id }); if (cfg.dismiss) cfg.dismiss(); }
    clearMine(); clearTheirs();
    if (had && !quiet) cfg.note('', '');
  }

  return { request, incoming, cancel, busy: () => !!mine, asked: () => !!theirs };
}

/* ── the result screen ─────────────────────────────────────────────
   An honest full-stop, not a toast that scrolls away: what happened,
   why, a line of mouth, and the two things you might want next. */
function result(ctx, o){
  /* o: {tone:'win'|'lose'|'draw', head, why, quip, buttons:[{label,icon,cls,go}]} */
  const old = ctx.root.querySelector('.pt-over');
  if (old) old.remove();
  const over = document.createElement('div');
  over.className = 'pt-over ' + (o.tone || 'draw');
  over.setAttribute('role', 'dialog');
  over.setAttribute('aria-modal', 'true');
  over.setAttribute('aria-label', o.head);
  over.innerHTML =
    '<div class="pt-card">' +
      '<div class="pt-crest">' + ico(o.tone === 'win' ? 'trophy' : o.tone === 'lose' ? 'flag' : 'shield') + '</div>' +
      '<h3>' + esc(o.head) + '</h3>' +
      '<p class="pt-why">' + esc(o.why || '') + '</p>' +
      (o.quip ? '<p class="pt-quip">' + esc(o.quip) + '</p>' : '') +
      '<div class="pt-acts"></div>' +
    '</div>';
  const acts = over.querySelector('.pt-acts');
  (o.buttons || []).forEach(b => {
    const el2 = document.createElement('button');
    el2.className = 'btn ' + (b.cls || 'ghost');
    el2.innerHTML = window.ILB ? window.ILB(b.icon || 'play', esc(b.label)) : esc(b.label);
    el2.onclick = b.go;
    acts.appendChild(el2);
  });
  ctx.root.appendChild(over);
  const first = acts.querySelector('button');
  if (first) first.focus();
}

/* a small yes/no over the board — used by Resign, which is the one
   button in here you do not want to hit by accident. */
function confirm(ctx, o){
  const old = ctx.root.querySelector('.pt-ask');
  if (old) old.remove();
  const ask = document.createElement('div');
  ask.className = 'pt-over pt-ask';
  ask.innerHTML =
    '<div class="pt-card">' +
      '<h3>' + esc(o.head) + '</h3>' +
      '<p class="pt-why">' + esc(o.why || '') + '</p>' +
      '<div class="pt-acts">' +
        '<button class="btn hot" id="pt-yes">' + esc(o.yes || 'Yes') + '</button>' +
        '<button class="btn ghost" id="pt-no">' + esc(o.no || 'No, carry on') + '</button>' +
      '</div>' +
    '</div>';
  ctx.root.appendChild(ask);
  ask.querySelector('#pt-yes').onclick = () => { ask.remove(); o.go(); };
  ask.querySelector('#pt-no').onclick  = () => { ask.remove(); if (o.onNo) o.onNo(); };
  ask.querySelector('#pt-no').focus();
}

/* ═══════════════════════════════════════════════════════════════════
   THE PIECE SPRITE
   The app's own sprite lives in index.html and is not ours to add to,
   so the chess figures get a second, private sprite appended to
   <body> at runtime — same idea, same 24x24 grid, same currentColor
   rule, so a piece takes the colour of its square's text and scales
   with the board. Drawn here rather than typed as ♔♕♖: the Unicode
   chess block is rendered as EMOJI by some phone fonts, and this app
   does not do emoji in its chrome.

   The paths carry no fill/stroke of their own — the CSS below sets
   fill, stroke, stroke-width and paint-order on the <svg>, and all
   four inherit into the <use> shadow tree. That is what gives the
   white pieces a dark rim on a light square and the dark pieces a
   pale rim on a dark one.
   ═══════════════════════════════════════════════════════════════════ */
const SPRITE =
/* The king is the piece that MUST be unmistakable at 50px — an early
   draft read as a second bishop on the phone. It gets a tall cross, a
   spread crown with two horns, and the widest base on the board. */
'<symbol id="pt-p-k" viewBox="0 0 24 24">' +
  '<path d="M10.9 .8h2.2v2.1h2.1v2.2h-2.1v2.6h-2.2V5.1H8.8V2.9h2.1z"/>' +
  '<path d="M12 7.4c-3.9 0-7 2.3-7 5.1 0 1.5.9 2.8 2.4 3.7l-.6 2.9h10.4l-.6-2.9c1.5-.9 2.4-2.2 2.4-3.7 0-2.8-3.1-5.1-7-5.1zm-5 3.9l1.5 1.9 1.6-2.6 1.9 2.9 1.9-2.9 1.6 2.6L17 11.3l-.4 2.6H7.4z"/>' +
  '<path d="M4.6 19.9h14.8v3.3H4.6z"/></symbol>' +
'<symbol id="pt-p-q" viewBox="0 0 24 24">' +
  '<path d="M3.1 7.6l1.9 6.6h14l1.9-6.6-4.4 3.3-2.4-5.1L12 11 9.9 5.8 7.5 10.9z"/>' +
  '<circle cx="3.1" cy="6.3" r="1.5"/><circle cx="7.6" cy="4.7" r="1.5"/>' +
  '<circle cx="12" cy="3.9" r="1.6"/><circle cx="16.4" cy="4.7" r="1.5"/>' +
  '<circle cx="20.9" cy="6.3" r="1.5"/>' +
  '<path d="M5.2 15.2h13.6l.6 3.3H4.6z"/>' +
  '<path d="M4.3 19.4h15.4v3.1H4.3z"/></symbol>' +
'<symbol id="pt-p-r" viewBox="0 0 24 24">' +
  '<path d="M5.1 2.6h3.1v2.2h2.3V2.6h3v2.2h2.3V2.6h3.1v5.6H5.1z"/>' +
  '<path d="M6.9 8.6h10.2l.9 9.3H6z"/>' +
  '<path d="M4.4 18.7h15.2v3.8H4.4z"/></symbol>' +
'<symbol id="pt-p-b" viewBox="0 0 24 24">' +
  '<circle cx="12" cy="3.3" r="1.7"/>' +
  /* the mitre, with the traditional slit cut out of it — that notch is
     what stops a bishop reading as a fat pawn at board size */
  '<path d="M12 4.9c-2.8 2-4.6 4.4-4.6 6.6 0 1.8 1 3.2 2.5 4h4.2c1.5-.8 2.5-2.2 2.5-4 ' +
    '0-2.2-1.8-4.6-4.6-6.6zm.6 2.2l2.6 3.2-1.3 1-2.6-3.2z"/>' +
  '<path d="M8.2 15.9h7.6l.8 2.8H7.4z"/>' +
  '<path d="M5.5 19.4h13v3.1h-13z"/></symbol>' +
'<symbol id="pt-p-n" viewBox="0 0 24 24">' +
  '<path d="M9 19.2h9.4c.3-5.2-.4-8.7-2.4-11-1.1-1.3-2.4-2-3-3l1.6-2.4-2-1.3-.9 1.4-1.7-2.3-1.7 1.2.8 2.5-2.9 3.7c-.9 1.1-.8 2.4.2 3.1.9.7 2.2.4 2.9-.5l1.2-1.4c.3.9 0 1.8-.9 2.6-1.8 1.8-3.7 3.1-3.9 5.4z"/>' +
  '<path d="M5.4 19.4h13.2v3.1H5.4z"/></symbol>' +
'<symbol id="pt-p-p" viewBox="0 0 24 24">' +
  '<circle cx="12" cy="5.6" r="2.9"/>' +
  '<path d="M9.4 8.6c-1 .9-1.6 2-1.6 3.2 0 1.7 1.1 3.1 2.6 3.9l-1 4.1h5.2l-1-4.1c1.5-.8 2.6-2.2 2.6-3.9 0-1.2-.6-2.3-1.6-3.2z"/>' +
  '<path d="M6.4 19.4h11.2v3.1H6.4z"/></symbol>' +
/* the dama crown — worn by a kinged stone */
'<symbol id="pt-crown" viewBox="0 0 24 24">' +
  '<path d="M3.4 6.6l3.9 3.1L12 3.4l4.7 6.3 3.9-3.1-1.7 10.1H5.1z"/>' +
  '<path d="M5.4 18.9h13.2v2.4H5.4z"/></symbol>';

function injectSprite(){
  if (document.getElementById('pt-sprite')) return;
  const holder = document.createElement('div');
  holder.id = 'pt-sprite';
  holder.setAttribute('aria-hidden', 'true');
  holder.style.cssText = 'position:absolute;width:0;height:0;overflow:hidden';
  holder.innerHTML = '<svg xmlns="http://www.w3.org/2000/svg"><defs>' + SPRITE + '</defs></svg>';
  document.body.appendChild(holder);
}

/* a piece glyph: <span class="pt-pc"> holding one <use> */
function pieceSVG(sym){
  return '<svg class="pt-pcs" viewBox="0 0 24 24" aria-hidden="true" focusable="false">' +
         '<use href="#' + sym + '"></use></svg>';
}

/* ═══════════════════════════════════════════════════════════════════
   THE STYLESHEET
   Injected once. Everything is scoped to #scr-party so it cannot
   reach a single rule in css/ or in the shell.
   ═══════════════════════════════════════════════════════════════════ */
function injectCSS(){
  injectSprite();
  if (document.getElementById('pt-runtime-css')) return;
  const st = document.createElement('style');
  st.id = 'pt-runtime-css';
  st.textContent =
    '#scr-party{--lite:#E7D6AC;--dark:#4B3369;--edge:rgba(0,0,0,.35);' +
      '--pcw:#FFF7E6;--pcb:#241134;--rimw:#3A2210;--rimb:#FFD98A;' +
      '--sel:#3DDC84;--hint:rgba(61,220,132,.62);--last:rgba(255,197,66,.42);' +
      '--danger:#FF5468}' +

    /* ── hub ── */
    '#scr-party .pt-shelf[hidden]{display:none}' +
    '#scr-party .pt-head{display:flex;align-items:center;gap:10px;margin:18px 0 2px}' +
    '#scr-party .pt-head h3{flex:0 0 auto;font-family:var(--disp);font-weight:900;' +
      'font-size:12px;letter-spacing:.16em;text-transform:uppercase;color:var(--gold)}' +
    '#scr-party .pt-rule{flex:1;height:1px;background:linear-gradient(90deg,' +
      'rgba(255,197,66,.45),rgba(255,255,255,.05))}' +
    '#scr-party .pt-subn{font-size:11.5px;line-height:1.5;color:var(--dim2);margin:0 2px 9px;' +
      'text-transform:none;letter-spacing:0}' +
    '#scr-party .pt-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px;' +
      'margin:4px 0 14px}' +
    /* the emblem, once art/ui/logo-<id>.png exists. Until then the same frame
       holds the piece sprite or the icon and nothing looks unfinished. */
    '#scr-party .pt-logo{width:34px;height:34px;object-fit:contain;display:block;' +
      'margin-top:-2px;filter:drop-shadow(0 2px 4px rgba(0,0,0,.5))}' +
    '#scr-party .pt-tile.soon .pt-logo{opacity:.5;filter:grayscale(.6)}' +
    '#scr-party .pt-tile{display:flex;flex-direction:column;align-items:flex-start;gap:6px;' +
      'text-align:left;min-height:172px;padding:13px 12px 11px;border-radius:16px;color:var(--txt);' +
      'background:linear-gradient(180deg,var(--panel2),var(--panel));border:1px solid var(--line2);' +
      'box-shadow:0 6px 0 -2px rgba(0,0,0,.45),0 10px 22px rgba(0,0,0,.4);' +
      'transition:background .15s var(--ease)}' +
    '#scr-party button.pt-tile:active{background:var(--panel2)}' +
    '#scr-party .pt-tile.soon{opacity:.62;box-shadow:none;border-style:dashed;' +
      'background:rgba(255,255,255,.03)}' +
    '#scr-party .pt-tio{font-size:26px;line-height:0;color:var(--gold);display:block;height:34px;' +
      'display:flex;align-items:center}' +
    /* ── THE STAND-IN EMBLEM ─────────────────────────────────────────
       Eleven of the thirty-nine games have no painted logo yet, and on a
       shelf where twenty-seven do, a bare gold outline beside them reads
       as a picture that failed to load rather than a choice. Same 34px
       box, so nothing moves: the icon is simply set in a struck medallion
       — a warm disc with a lip of light on top and a shadow under it, the
       way the painted emblems are lit. It is not pretending to be the art;
       it is a coin where the art will go, and it looks finished. */
    '#scr-party .pt-tio.noart{width:34px;height:34px;justify-content:center;border-radius:50%;' +
      'background:radial-gradient(circle at 50% 32%,rgba(255,197,66,.30),rgba(255,197,66,.10) 60%,' +
      'rgba(0,0,0,.30));box-shadow:inset 0 1px 0 rgba(255,255,255,.30),' +
      'inset 0 -2px 3px rgba(0,0,0,.40),0 2px 4px rgba(0,0,0,.45);' +
      'border:1px solid rgba(255,197,66,.34)}' +
    '#scr-party .pt-tio.noart .ico{width:19px;height:19px;' +
      'filter:drop-shadow(0 1px 0 rgba(0,0,0,.45))}' +
    '#scr-party .pt-tile.soon .pt-tio.noart{background:radial-gradient(circle at 50% 32%,' +
      'rgba(255,255,255,.12),rgba(0,0,0,.30));border-color:rgba(255,255,255,.14);box-shadow:none}' +
    '#scr-party .pt-tio .pt-pcs{width:30px;height:30px;fill:var(--gold);stroke:none}' +
    '#scr-party .pt-tile.soon .pt-tio .pt-pcs{fill:var(--dim2)}' +
    '#scr-party .pt-tile.soon .pt-tio{color:var(--dim2)}' +
    '#scr-party .pt-tin{font-family:var(--disp);font-weight:900;font-size:15px;letter-spacing:.06em;' +
      'line-height:1.1}' +
    '#scr-party .pt-timt{font-size:10px;letter-spacing:.14em;font-weight:700;color:var(--gold);' +
      'text-transform:uppercase;margin-top:-3px}' +
    '#scr-party .pt-tile.soon .pt-timt{color:var(--dim2)}' +
    '#scr-party .pt-tit{font-size:11.5px;line-height:1.5;color:var(--dim);flex:1;' +
      'text-transform:none;letter-spacing:0;font-weight:400}' +
    '#scr-party .pt-tib{display:flex;flex-wrap:wrap;gap:5px;align-items:center;margin-top:2px}' +
    '#scr-party .pt-pill{display:inline-flex;align-items:center;gap:4px;padding:3px 8px;' +
      'border-radius:999px;font-size:9.5px;font-weight:900;letter-spacing:.09em;' +
      'text-transform:uppercase}' +
    '#scr-party .pt-pill.live{background:rgba(61,220,132,.16);color:var(--ok);' +
      'border:1px solid rgba(61,220,132,.38)}' +
    '#scr-party .pt-pill.soon{background:rgba(255,255,255,.05);color:var(--dim2);' +
      'border:1px solid var(--line)}' +
    /* the load-guard state: a game tapped before the app finished loading */
    '#scr-party .pt-pill.loading{background:rgba(255,197,66,.16);color:var(--gold);' +
      'border:1px solid rgba(255,197,66,.42)}' +
    '#scr-party .pt-spin{width:9px;height:9px;border-radius:50%;' +
      'border:1.6px solid rgba(255,197,66,.35);border-top-color:var(--gold);' +
      'display:inline-block;animation:ptSpin .7s linear infinite}' +
    '@keyframes ptSpin{to{transform:rotate(360deg)}}' +
    'body.reduced #scr-party .pt-spin{animation:none}' +
    '#scr-party .pt-rec{font:700 9.5px/1 ui-monospace,SFMono-Regular,Menlo,monospace;' +
      'letter-spacing:.06em;color:var(--dim2)}' +
    '#scr-party .pt-startbar{flex:0 0 auto;padding:10px calc(var(--sar) + 14px) calc(var(--sab) + 14px) calc(var(--sal) + 14px);background:linear-gradient(180deg,rgba(14,11,20,0) 0%,rgba(14,11,20,.92) 38%,rgba(14,11,20,.98) 100%)}' +
    '#scr-party .pt-startbar .btn{width:100%;margin:0}' +
    '#scr-party .pt-foot{font-size:11.5px;line-height:1.6;color:var(--dim2);margin:0 2px 24px}' +

    /* ── setup ── */
    '#scr-party .pt-lbl{margin:16px 0 8px}' +
    '#scr-party .pt-opts{display:grid;gap:8px}' +
    '#scr-party .pt-opt{display:grid;grid-template-columns:24px 1fr;column-gap:11px;row-gap:2px;' +
      'align-items:center;text-align:left;width:100%;min-height:56px;padding:9px 13px;' +
      'border-radius:14px;color:var(--txt);background:rgba(255,255,255,.04);' +
      'border:1px solid var(--line);transition:background .15s,border-color .15s}' +
    '#scr-party .pt-opt>.ico,#scr-party .pt-opt>.pt-swatch{grid-row:1/3;font-size:20px;color:var(--dim)}' +
    '#scr-party .pt-opt b{font-family:var(--disp);font-size:12.5px;letter-spacing:.06em;' +
      'text-transform:uppercase}' +
    '#scr-party .pt-opt i{font-style:normal;font-size:11.5px;line-height:1.4;color:var(--dim)}' +
    '#scr-party .pt-opt.on{background:rgba(255,197,66,.13);border-color:rgba(255,197,66,.5)}' +
    '#scr-party .pt-opt.on>.ico{color:var(--gold)}' +
    '#scr-party .pt-opt:active{background:rgba(255,255,255,.09)}' +
    '#scr-party .pt-swatch{width:22px;height:22px;border-radius:50%;display:block;' +
      'border:2px solid rgba(0,0,0,.4)}' +
    '#scr-party .pt-swatch.w{background:linear-gradient(180deg,#FFF9EC,#D8C6A4)}' +
    '#scr-party .pt-swatch.b{background:linear-gradient(180deg,#4A2C63,#1B0E29);' +
      'border-color:rgba(255,217,138,.6)}' +
    '#scr-party .pt-swatch.r{background:radial-gradient(circle at 34% 28%,#FF8A6B,#D93A20 60%,#8C1E0C)}' +
    /* pass-the-phone is still here, it is simply not the headline any more */
    '#scr-party .pt-opt.sub{opacity:.78}' +
    '#scr-party .pt-opt.sub.on{opacity:1}' +
    '#scr-party .pt-warn{font-size:11.5px;line-height:1.6;margin:10px 2px 0;padding:9px 11px;' +
      'border-radius:12px;text-transform:none;letter-spacing:0;color:#FFD98A;' +
      'background:rgba(255,197,66,.10);border:1px solid rgba(255,197,66,.32)}' +
    '#scr-party .pt-ledger{font-size:12px;line-height:1.6;color:var(--dim);margin:16px 2px 0;' +
      'text-transform:none;letter-spacing:0}' +

    /* ── the game frame ── */
    '#scr-party .pt-wrap{flex:1;min-height:0;display:flex;flex-direction:column}' +
    '#scr-party .pt-badge{flex:0 0 auto;font:900 10px/1 var(--disp);letter-spacing:.1em;' +
      'text-transform:uppercase;color:var(--dim2);padding:6px 9px;border-radius:999px;' +
      'background:rgba(255,255,255,.05);border:1px solid var(--line)}' +
    '#scr-party .pt-turn{flex:0 0 auto;display:flex;align-items:center;gap:9px;min-height:42px;' +
      'padding:7px 12px;border-radius:13px;margin-bottom:7px;' +
      'background:rgba(255,255,255,.05);border:1px solid var(--line)}' +
    /* Several games say whose turn it is in their own strip under the board and
       never write here — and an empty 49px slab under the title bar is 49px of
       board thrown away on every one of them (kaxxi, aqleb, erbgha, ballun).
       Collapsed, not display:none, so the instant a game DOES write into it the
       strip comes straight back with no re-layout of the board. */
    '#scr-party .pt-turn:empty{min-height:0;padding:0;margin:0;border:0;background:none}' +
    '#scr-party .pt-turn.alert{background:rgba(255,84,104,.14);border-color:rgba(255,84,104,.45)}' +
    '#scr-party .pt-dot{flex:0 0 auto;width:16px;height:16px;border-radius:50%;' +
      'border:2px solid rgba(0,0,0,.45);background:#888}' +
    '#scr-party .pt-dot.w{background:linear-gradient(180deg,#FFF9EC,#D8C6A4)}' +
    '#scr-party .pt-dot.b{background:linear-gradient(180deg,#4A2C63,#1B0E29);' +
      'border-color:rgba(255,217,138,.7)}' +
    '#scr-party .pt-dot.r{background:radial-gradient(circle at 34% 28%,#FF8A6B,#D93A20 60%,#8C1E0C)}' +
    '#scr-party .pt-who{font-family:var(--disp);font-weight:900;font-size:12px;letter-spacing:.09em;' +
      'text-transform:uppercase;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}' +
    '#scr-party .pt-note{margin-left:auto;flex:0 0 auto;font-size:10.5px;font-weight:700;' +
      'letter-spacing:.08em;text-transform:uppercase;color:var(--dim)}' +
    '#scr-party .pt-turn.alert .pt-note{color:var(--danger)}' +
    '#scr-party .pt-rail{flex:0 0 auto;min-height:24px;width:100%;display:flex;align-items:center;' +
      'gap:2px;padding:2px 3px;overflow:hidden;color:var(--dim2)}' +
    '#scr-party .pt-rail .pt-mini{width:17px;height:17px;flex:0 0 auto;opacity:.9}' +
    '#scr-party .pt-rail .pt-edge{margin-left:6px;font:700 10px/1 ui-monospace,SFMono-Regular,' +
      'Menlo,monospace;color:var(--gold)}' +
    /* The board slot bleeds 6px OUT of the screen's 12px side padding, leaving a
       6px gutter to the glass instead of 12. That padding is right for reading
       text and wrong for a board: it is the widest thing on the phone and every
       one of these boards is width-bound, so those 12px were coming straight off
       the square. 366 -> 378 is +7% on the side and +14% on the area of every
       board game. The title bar, the turn strip and the button bar keep the
       full 12px — only the board reaches further out. */
    '#scr-party .pt-host{flex:1;min-height:0;display:flex;align-items:center;justify-content:center;' +
      'overflow:hidden;margin-left:-6px;margin-right:-6px}' +
    /* width:100% is load-bearing. The stack is a flex item of .pt-host, so
       without it it shrink-wraps its widest child — and a game whose board is
       `width:100%` (il-forka, kelma) then resolved that 100% against a box that
       was only as wide as its own content. Measured: IL-FORKA's keyboard came
       out 288px wide on a 390px phone. The board inside is still centred, so
       nothing that sizes itself in px (chess, dama, is-sqaq) moves. */
    '#scr-party .pt-stack{display:flex;flex-direction:column;align-items:center;' +
      'justify-content:center;width:100%}' +
    '#scr-party .pt-bar{flex:0 0 auto;display:grid;grid-template-columns:repeat(3,minmax(0,1fr));' +
      'gap:8px;margin-top:7px}' +
    /* online has no Undo (see js/mp.js), so its bar is two across, not three */
    '#scr-party .pt-bar.two{grid-template-columns:repeat(2,minmax(0,1fr))}' +
    '#scr-party .pt-net{flex:0 0 auto;display:flex;align-items:center;gap:8px;min-height:34px;' +
      'padding:6px 11px;border-radius:11px;margin-bottom:6px;font-size:11.5px;line-height:1.4;' +
      'color:var(--dim);background:rgba(255,255,255,.05);border:1px solid var(--line)}' +
    '#scr-party .pt-net.warn{background:rgba(255,197,66,.12);border-color:rgba(255,197,66,.4);' +
      'color:#FFD98A}' +
    '#scr-party .pt-net.bad{background:rgba(255,84,104,.12);border-color:rgba(255,84,104,.42);' +
      'color:#FFB3BC}' +
    '#scr-party .pt-net[hidden]{display:none}' +
    '#scr-party .pt-bar .btn{min-height:46px;font-size:11px;letter-spacing:.06em;padding:4px 6px}' +

    /* ── the board ── */
    '#scr-party .pt-board{--sq:40px;position:relative;display:grid;' +
      'grid-template-columns:repeat(8,var(--sq));grid-template-rows:repeat(8,var(--sq));' +
      'border-radius:8px;overflow:hidden;border:2px solid rgba(0,0,0,.5);' +
      'box-shadow:0 10px 28px rgba(0,0,0,.55)}' +
    '#scr-party .pt-sq{position:relative;display:block;padding:0;border:0;width:var(--sq);' +
      'height:var(--sq);background:var(--lite);color:#3A2A14}' +
    '#scr-party .pt-sq.d{background:var(--dark);color:#E8DAFF}' +
    '#scr-party .pt-sq .pt-co{position:absolute;font:700 8px/1 ui-monospace,SFMono-Regular,' +
      'Menlo,monospace;opacity:.5;pointer-events:none}' +
    '#scr-party .pt-sq .pt-co.f{right:2px;bottom:2px}' +
    '#scr-party .pt-sq .pt-co.r{left:2px;top:2px}' +
    '#scr-party .pt-sq.last::before{content:"";position:absolute;inset:0;background:var(--last)}' +
    '#scr-party .pt-sq.sel::after{content:"";position:absolute;inset:0;' +
      'box-shadow:inset 0 0 0 3px var(--sel)}' +
    '#scr-party .pt-sq.chk::after{content:"";position:absolute;inset:0;' +
      'box-shadow:inset 0 0 0 3px var(--danger);background:rgba(255,84,104,.28)}' +
    /* legal-move marks: a dot on an empty square, a ring on a capture */
    '#scr-party .pt-mark{position:absolute;left:50%;top:50%;width:30%;height:30%;' +
      'margin:-15% 0 0 -15%;border-radius:50%;background:var(--hint);pointer-events:none;' +
      'box-shadow:0 0 0 1px rgba(0,0,0,.3)}' +
    '#scr-party .pt-mark.cap{width:88%;height:88%;margin:-44% 0 0 -44%;background:none;' +
      'box-shadow:inset 0 0 0 4px var(--hint)}' +
    '#scr-party .pt-pc{position:absolute;inset:8%;display:block;pointer-events:none;' +
      'line-height:0}' +
    '#scr-party .pt-pcs{width:100%;height:100%;display:block;' +
      'paint-order:stroke fill;stroke-width:1.1;stroke-linejoin:round}' +
    '#scr-party .pt-w .pt-pcs,#scr-party .pt-mini.pt-w{fill:var(--pcw);stroke:var(--rimw)}' +
    '#scr-party .pt-b .pt-pcs,#scr-party .pt-mini.pt-b{fill:var(--pcb);stroke:var(--rimb)}' +
    '#scr-party .pt-mini{paint-order:stroke fill;stroke-width:1.4;stroke-linejoin:round}' +
    /* dama stones */
    '#scr-party .pt-stone{position:absolute;inset:12%;border-radius:50%;pointer-events:none;' +
      'display:grid;place-items:center}' +
    '#scr-party .pt-stone.w{background:radial-gradient(circle at 34% 28%,#FFFCF2,#E4D2AC 58%,#B79E70);' +
      'box-shadow:inset 0 -3px 5px rgba(0,0,0,.28),0 2px 4px rgba(0,0,0,.45),' +
      '0 0 0 2px rgba(58,34,16,.55)}' +
    '#scr-party .pt-stone.b{background:radial-gradient(circle at 34% 28%,#FF8A6B,#D93A20 55%,#8C1E0C);' +
      'box-shadow:inset 0 -3px 5px rgba(0,0,0,.42),0 2px 4px rgba(0,0,0,.5),' +
      '0 0 0 2px rgba(42,7,0,.5)}' +
    '#scr-party .pt-stone .ico,#scr-party .pt-stone .pt-pcs{width:52%;height:52%}' +
    '#scr-party .pt-stone.w .pt-pcs{fill:#8A6200;stroke:none}' +
    '#scr-party .pt-stone.b .pt-pcs{fill:#FFE9B0;stroke:none}' +

    /* ── result / confirm overlay ──
       position:absolute inside .pt-wrap. .pt-wrap is inside #scr-party,
       which is a sibling of #scr-home — the tab bar is NOT below any of
       this, so the opacity animation here cannot reach it. No transform
       anywhere in this block, on purpose. */
    '#scr-party .pt-over{position:absolute;inset:0;z-index:20;display:flex;align-items:center;' +
      'justify-content:center;padding:20px;background:rgba(8,5,15,.86);' +
      'animation:ptFade .2s var(--ease) both}' +
    '@keyframes ptFade{from{opacity:0}to{opacity:1}}' +
    '#scr-party .pt-card{width:100%;max-width:330px;padding:22px 18px 18px;border-radius:20px;' +
      'text-align:center;background:linear-gradient(180deg,var(--panel2),var(--panel));' +
      'border:1px solid var(--line2);box-shadow:0 18px 44px rgba(0,0,0,.6)}' +
    '#scr-party .pt-crest{font-size:36px;line-height:1;margin-bottom:10px;color:var(--gold)}' +
    '#scr-party .pt-over.lose .pt-crest{color:var(--bad)}' +
    '#scr-party .pt-over.draw .pt-crest{color:var(--dim)}' +
    '#scr-party .pt-card h3{font-size:19px;letter-spacing:.05em;text-transform:uppercase}' +
    '#scr-party .pt-why{font-size:12.5px;line-height:1.6;color:var(--dim);margin:9px 2px 0}' +
    '#scr-party .pt-quip{font-size:12.5px;line-height:1.65;color:var(--txt);margin:11px 2px 0;' +
      'font-style:italic;opacity:.92}' +
    '#scr-party .pt-acts{display:grid;gap:9px;margin-top:18px}' +
    '#scr-party .pt-acts .btn{min-height:50px;font-size:12.5px}' +

    /* ── promotion picker ── */
    '#scr-party .pt-promo{display:grid;grid-template-columns:repeat(4,1fr);gap:9px;margin-top:16px}' +
    '#scr-party .pt-promo button{aspect-ratio:1;border-radius:14px;background:var(--lite);' +
      'border:1px solid rgba(0,0,0,.35);display:grid;place-items:center;padding:8px}' +
    '#scr-party .pt-promo button:active{background:#F2E4C0}' +
    '#scr-party .pt-promo .pt-pcs{width:100%;height:100%}' +

    /* ── very short phones: give the board every pixel we can ── */
    '@media (max-height:700px){' +
      '#scr-party .pt-turn{min-height:36px;margin-bottom:5px}' +
      '#scr-party .pt-rail{min-height:18px}' +
      '#scr-party .pt-rail .pt-mini{width:14px;height:14px}' +
      '#scr-party .pt-bar .btn{min-height:44px}}';
  document.head.appendChild(st);
}

/* ── Escape = back, while we are the screen on top ─────────────────
   Registered once. It does nothing at all unless our screen is live,
   so it cannot interfere with the card game's own Escape handling. */
document.addEventListener('keydown', e => {
  if (!live || e.key !== 'Escape') return;
  const el = screenEl();
  const over = el.querySelector('.pt-over');
  if (over){ over.remove(); return; }
  const back = el.querySelector('#pt-back');
  if (back){ back.click(); return; }
  close();
});

/* ── the way in from Home ──────────────────────────────────────────
   ONE delegated listener rather than a binding on a particular
   element. Home's buttons are static markup in index.html but the
   screen around them is repainted by renderHome() whenever coins or
   decks change, and a listener attached to a node that gets replaced
   is a dead button nobody notices. This survives all of that, and it
   means the only edit index.html needs is the markup itself:

     <button class="btn primary pick" id="btn-party"> ... </button>

   Any element with a data-party attribute opens the hub too, so a
   second entry point can be added later without touching this file. */
document.addEventListener('click', e => {
  const t = e.target && e.target.closest && e.target.closest('#btn-party,[data-party]');
  if (!t) return;
  e.preventDefault();
  open();
});

/* Keep Home's game count honest. The static "NN games" in index.html went
   stale twice (26, then 34, while the shelf really held 47) because every
   new game bumps the shelf but nobody re-counts the prose. The shelf IS the
   count, so stamp it from here. Only the leading number is replaced — the
   copy, and whatever language it is in, stays the markup's own. Runs on
   'load', by which point every game file has registered its tile. */
function stampHomeCount(){
  const el = document.querySelector('#btn-party .sub');
  if (el && GAMES.length) el.textContent = el.textContent.replace(/^\d+/, GAMES.length);
}
if (document.readyState === 'complete') stampHomeCount();
else window.addEventListener('load', stampHomeCount);

/* ── THE DOOR TO THE SHARED ONLINE LOBBY ───────────────────────────
   The lobby is js/mp.js's, and the way in has always been
   KARTI_MP.openFor(game). But a game screen only ever holds
   `P = window.KARTI_PARTY`, so several of them were written against
   P.openLobby(game) / P.lobbyFor(game) — a name that was NEVER
   published here. `if (P.openLobby)` was therefore always false, and
   every one of those "Play online" buttons fell straight through to
   its own last-resort branch: a toast saying online was not open on
   the server yet, or a dead screen saying to open the lobby from the
   party shelf. IL-KODIĊI is seated on the relay, registered in
   KARTI_MP.GAMES, and its canStart() has no gate — the game was ready
   the whole time and the button simply never reached the lobby.

   Publishing the name the game screens already ask for fixes them all
   at once, and keeps the knowledge of WHERE the lobby lives in one
   place instead of copied into every game file. Returns false rather
   than throwing if js/mp.js is not on the phone, so a caller that
   checks can still fall back to its own offer. */
function openLobby(game){
  const MP = window.KARTI_MP;
  if (!MP || !MP.openFor || !game) return false;
  /* openFor() does its own honest degrade for a game that has not
     shipped its online half, so there is nothing to second-guess here. */
  try { MP.openFor(game); return true; } catch(e){ return false; }
}

/* ═══════════════════════════════════════════════════════════════════
   PUBLIC FACE
   js/chess.js and js/dama.js load after this file and call register().
   index.html calls KARTI_PARTY.open() from the home screen button.
   ═══════════════════════════════════════════════════════════════════ */
window.KARTI_PARTY = {
  open, close, hub, register, unregister,
  /* THE SHELF, READABLE.
     register() has always been write-only, which meant js/mp.js — the one
     file that owns the shared online lobby — could not read the seat range,
     the difficulty names or the rules panel a game hangs on its own tile, and
     had to reach for each game's global by name instead. This hands the list
     over so the lobby can ask the shelf "what did you publish?" without
     knowing that any particular game exists.

     A COPY, not the array. Nothing outside this file may reorder the shelf. */
  games: () => GAMES.slice(),
  /* show() puts our screen up WITHOUT painting the hub over it — js/mp.js
     needs that to drop an online board straight onto the screen. */
  show, standDown,
  isLive: () => live,
  /* the way into js/mp.js's shared online lobby, under the two names the
     game screens on this shelf were already written against. See the
     block above openLobby() for what was broken. */
  openLobby, lobbyFor: openLobby,
  /* the shared kit the two games are built out of */
  ui: { screenEl, frame, setTurn, setNet, result, confirm, setup, fit, pieceSVG,
        sprite: injectSprite, css: injectCSS, ico, esc, takeback },
  /* the shared takeback machinery — see the block above. Any game seating two
     or more players online should build one of these rather than roll its own. */
  takeback, TAKE_TTL, TAKE_COOL,
  /* the leave-a-live-online-game confirm gate (see guardLeave above the
     frame). Games whose leave doors do NOT go through the frame's back
     arrow (Għarraqhom, L-Ispjun, Il-Kiri, a mid-match "New" button) call
     this instead of walking out directly. Additive export. */
  guardLeave,
  /* filled in by js/chess.js and js/dama.js: the online controller for each
     game — {start, remote, note, stop, live}. js/mp.js is the only caller. */
  online: {},
  /* the ledger */
  record, tally, recOf, pref
};

})();
