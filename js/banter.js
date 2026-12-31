/* ═══════════════════════════════════════════════════════════════════
   KARTI — BOTS THAT TALK BACK                        window.KARTI_BANTER
   ───────────────────────────────────────────────────────────────────
   A bot that only moves is a calculator. This gives the machine a face, a
   temper and a mouth: "Try this for size!", "Even to your Nanna?".

   WHERE THE EVENTS COME FROM
   1. hooks.onMove, published by about 26 games. A move that lands with no
      finger on the glass just before it was the bot's.
   2. hit(byMe) — called by games that know who hurt whom (chess, dama, LUDU).
      NEVER guess this one: "thanks!" after YOU captured is worse than silence.
   3. KARTI_SFX._tap, for the shared "move.illegal" sound (fires when muted too).
   4. KARTI_XP.onAward, the one channel every finished game reaches.

   RULES
   · Silent online. These are jokes a machine makes; a stranger never said them.
   · Never over the board: it sits on the title bar, takes no taps outside itself.
   · One bubble at a time, with a minimum gap. Chatty is funny, constant is not.
   · Never throws. A joke must not be able to stop a game.
   · Uses Math.random only — never a game's own seeded stream.
   ═══════════════════════════════════════════════════════════════════ */
(function (){
'use strict';
var L = {
  cikku:{
    hello:[["The champion is here!", "Wasal iċ-ċampjin!"], ["Sit down and learn.", "Poġġi u tgħallem."], ["Who wants a lesson?", "Min irid lezzjoni?"], ["They fear me at the club.", "Jibżgħu minni l-każin."]],
    think:[["How shall I impress you?", "Kif se nimpressjonak?"], ["Let me work my magic.", "Ħa nagħmel is-seħer tiegħi."], ["So many ways to win.", "Kemm hemm modi kif nirbaħ."], ["Easy or embarrassing?", "Faċli jew tal-mistħija?"]],
    good_me:[["Thanks for the donation!", "Grazzi tad-donazzjoni!"], ["Try this for size!", "Ipprova din!"], ["Was that yours?", "Dik kienet tiegħek?"], ["A little applause, please.", "Ċapċpu ftit, jekk jogħġobkom."], ["That's how we do it!", "Hekk nagħmluha aħna!"], ["Free lesson. You're welcome.", "Lezzjoni b'xejn. Ta' xejn."]],
    good_you:[["Who taught you that?", "Min għallmek hekk?"], ["I let you do that.", "Ħallejtek tagħmilha."], ["Don't tell the club.", "Tgħidilhomx il-każin."], ["Try doing that twice.", "Erġa' agħmilha jekk taf."], ["That was pure luck.", "Dik kienet xorti biss."], ["Right, now I'm serious.", "Issa ħa nibda bis-serjetà."]],
    bad_you:[["You call that playing?", "Dak logħob tgħidlu?"], ["Who gave you lessons?", "Min tak il-lezzjonijiet?"], ["Even the barman laughed.", "Anki tal-bar daħak."], ["That's your grand plan?", "Dak il-pjan kbir tiegħek?"], ["Back to school!", "Erġa' mur l-iskola!"]],
    slow:[["The club's closed already.", "Il-każin diġà għalaq."], ["Waiting for permission?", "Qed tistenna l-permess?"], ["Shall I order another round?", "Nordna dawra oħra?"], ["Does the committee need to vote?", "Irid jivvota l-kumitat?"], ["Come on, I've fans waiting.", "Ejja, għandi n-nies jistennew."]],
    near_win:[["Get the trophy ready.", "Lestu t-tazza."], ["Time to practise my speech.", "Ħa nipprova d-diskors."], ["Get your excuses ready.", "Lesti l-iskużi."]],
    near_lose:[["This is practice, right?", "Din tal-prova, hux?"], ["Nobody's watching, right?", "Ħadd mhu qed jara, hux?"], ["I can still save this!", "Għadni nista' nsalvaha!"]],
    win:[["Another one for the club!", "Oħra għall-każin!"], ["Drinks are on you!", "Ix-xorb fuqek!"], ["As predicted by me.", "Kif għedtlek jien."], ["The champion stays king!", "Iċ-ċampjin jibqa' sultan!"]],
    lose:[["Best of three. Now.", "Min jirbaħ tnejn minn tlieta."], ["That one doesn't count.", "Dik ma tgħoddx."], ["The club must never know.", "Tal-każin ma jridux ikunu jafu."], ["I was being generous.", "Kont qed nagħmel karità."]],
    tap:[["Autographs later.", "Il-firem wara."], ["Want a photo too?", "Trid ritratt ukoll?"], ["Easy with the champion!", "Bil-mod maċ-ċampjin!"], ["Lessons cost extra.", "Il-lezzjonijiet bi ħlas."]] },
  roza:{
    hello:[["Have you eaten, darling?", "Kilt xi ħaġa, qalbi?"], ["Come sit with Nanna.", "Ejja oqgħod man-nanna."], ["Tea first or trouble?", "Te l-ewwel jew inkwiet?"], ["The oven's off. Let's play.", "Tfejt il-forn. Ħa nilagħbu."]],
    think:[["Shall I spare you?", "Ħa nħenn għalik?"], ["A little more sugar...", "Ftit zokkor ieħor..."], ["What would your grandpa do?", "X'kien jagħmel in-nannu?"], ["Nanna has an idea.", "In-nanna għandha idea."]],
    good_me:[["Thank you, sweetheart.", "Grazzi, qalbi."], ["Have this with your tea.", "Ħu din mat-te."], ["Sweet, isn't it?", "Ħelwa, hux?"], ["There's more in the oven.", "Għandi aktar fil-forn."], ["A little present from Nanna.", "Rigali żgħar mingħand in-nanna."], ["Oops. Want a biscuit?", "Ajma. Trid gallettina?"]],
    good_you:[["Even to your Nanna?", "Anki lin-nanna?"], ["Look what I've raised!", "Ara x'rabbejt!"], ["So much for those biscuits.", "Il-gallettini għalxejn, mela."], ["You're out of the will.", "Neħħejtek mit-testment."], ["I'm telling your mother.", "Ħa ngħid lil ommok."], ["Clever little devil!", "Kemm taf, ja xitan!"]],
    bad_you:[["Oh dear, try again.", "Ajma, erġa' pprova."], ["Is that what I taught you?", "Hekk għallimtek jien?"], ["That's a bit of a mess.", "Dik ftit taħwida."], ["Leave that one alone, dear.", "Dik ħalliha, qalbi."], ["Even the cat knows better.", "Anki l-qattus jaf aħjar."]],
    slow:[["Your tea's gone cold.", "It-te tiegħek bisaħ."], ["Shall I peel some potatoes?", "Ħa nqaxxar xi patata?"], ["The dough's risen already.", "L-għaġina diġà għoliet."], ["I've made a whole pot of soup.", "Għamilt borma soppa sħiħa."], ["Lunch or dinner, darling?", "Ikla ta' nofsinhar jew ta' filgħaxija?"]],
    near_win:[["I'll get you something sweet.", "Ħa nġiblek xi ħaġa ħelwa."], ["Nearly done, my darling.", "Kważi lestejna, qalbi."], ["One last little treat.", "Ħelwa żgħira tal-aħħar."]],
    near_lose:[["Remember who fed you.", "Ftakar min tak tiekol."], ["Think of the inheritance.", "Aħseb fil-wirt."], ["Have mercy on Nanna!", "Ħenn għan-nanna!"]],
    win:[["Nanna knows best.", "In-nanna taf l-aħjar."], ["Now come and eat.", "Issa ejja kul."], ["Don't cry, there's cake.", "Tibkix, hemm il-kejk."], ["Same time tomorrow, dear?", "Għada fl-istess ħin, qalbi?"]],
    lose:[["I'm so proud of you!", "Kemm jien kburija bik!"], ["You're cooking tonight.", "Illejla ssajjar int."], ["Take the whole cake.", "Ħu l-kejk kollu."], ["Time to change my will.", "Ħa nbiddel it-testment."]],
    tap:[["Yes, my darling?", "Iva, qalbi?"], ["Want another biscuit?", "Trid gallettina oħra?"], ["Nanna's busy, dear.", "In-nanna għandha x'tagħmel."], ["Go wash the dishes.", "Mur aħsel il-platti."]] },
  kyle:{
    hello:[["Bro, no excuses.", "Bro, bla skużi."], ["This'll take ten seconds.", "Għaxar sekondi u nlestu."], ["Shall I record this?", "Ħa niġbed filmat?"], ["Ready to get wrecked?", "Lest biex naqilgħek?"]],
    think:[["Wait, I've got something.", "Stenna, għandi xi ħaġa."], ["This could be hilarious.", "Din tista' tkun tad-daħk."], ["Let me cook.", "Ħallini ftit."], ["How rude shall I be?", "Kemm ħa nkun kattiv?"]],
    good_me:[["Thanks, bro.", "Grazzi, bro."], ["Too easy!", "Faċli wisq!"], ["Straight to the group chat.", "Din dritt fil-grupp."], ["Did that hurt?", "Weġġgħetek dik?"], ["I barely even tried.", "Bilkemm ippruvajt."], ["Look at that beauty!", "Ara dik x'ġmiel!"]],
    good_you:[["BRO. HOW?", "BRO. KIF?"], ["Delete that video.", "Ħassar dak il-filmat."], ["My Wi-Fi's rubbish.", "Il-Wi-Fi tiegħi żibel."], ["Okay, that was decent.", "Mela, dik tajba."], ["Who helped you?", "Min għenek?"], ["Nah, that's illegal.", "Le, dik illegali."]],
    bad_you:[["Bro, seriously?", "Bro, bis-serjetà?"], ["That's embarrassing.", "Dik tal-mistħija."], ["Was that a dare?", "Xi ħadd sfidak?"], ["Please say you're joking.", "Għidli li qed tiċċajta."], ["I'm saving that one.", "Dik ħa nżommha."]],
    slow:[["Still loading?", "Għadek qed ittella'?"], ["Bro, it's nearly tomorrow.", "Bro, kważi sar għada."], ["Go ask the internet.", "Mur staqsi l-internet."], ["My battery's dying.", "Il-batterija se tispiċċa."], ["You there or what?", "Għadek hemm jew?"]],
    near_win:[["Get ready for the screenshot.", "Lesti ruħek għar-ritratt."], ["This is going online.", "Din se ntellagħha."], ["Don't quit now, bro.", "Titlaqx issa, bro."]],
    near_lose:[["Wait. PAUSE.", "Stenna. WAQQAF."], ["Nobody record this.", "Ħadd ma jiġbed filmat."], ["Bro, chill a bit.", "Bro, ikkalma ftit."]],
    win:[["Screenshot saved.", "Ir-ritratt lest."], ["Bro, that was free.", "Bro, dik b'xejn."], ["Sending this to everyone.", "Ħa nibgħatha lil kulħadd."], ["Next victim, please.", "Il-vittma li jmiss, jekk jogħġbok."]],
    lose:[["My phone froze.", "Weħilli l-mowbajl."], ["Rematch. Right now.", "Nerġgħu nilagħbu. Issa."], ["Nobody saw that.", "Ħadd ma ra dik."], ["I'm deleting this app.", "Ħa nħassar din l-app."]],
    tap:[["Bro, stop.", "Bro, ieqaf."], ["You a fan?", "Fan tiegħi int?"], ["That's getting weird.", "Qed issir stramba din."], ["Go annoy someone else.", "Mur dejjaq lil ħaddieħor."]] },
  fredu:{
    hello:[["You again?", "Erġajt int?"], ["The fish were better company.", "Il-ħut kien kumpanija aħjar."], ["Let's get this over with.", "Ħa neħilsu minnha."], ["Quiet. I'm concentrating.", "Skwiet. Qed nikkonċentra."]],
    think:[["Which way's the wind blowing?", "Minn fejn ġej ir-riħ?"], ["Time to change the bait?", "Nibdel il-lixka?"], ["Something smells fishy.", "Hawn xi ħaġa tinten."], ["Let's see where this drifts.", "Ħa naraw fejn teħodna din."]],
    good_me:[["Took the bait!", "Ħadt il-lixka!"], ["Got you in the net.", "Qbadtek fix-xibka."], ["That one's for frying.", "Dik għall-qali."], ["Thanks. That's lunch sorted.", "Grazzi. L-ikla lesta."], ["Fetch the bucket.", "Ġib il-barmil."], ["A decent catch for once.", "Qabda tajba darba f'ħajti."]],
    good_you:[["You tore my net!", "Ċarrattli x-xibka!"], ["There goes my bait.", "Marret il-lixka."], ["Where'd that wave come from?", "Minn fejn ġiet dik il-mewġa?"], ["Damn those squid!", "Ħaqq il-klamari!"], ["So you can fish after all.", "Taf tistad ukoll, mela."], ["Should've stayed at sea.", "Kelli nibqa' l-baħar."]],
    bad_you:[["The fish are laughing.", "Il-ħut qed jidħak."], ["Fishing on dry land?", "Qed tistad fuq l-art?"], ["You'll catch a tin can.", "Landa se taqbad."], ["That's a rotten idea.", "Dik idea mħassra."], ["Back to the harbour with you.", "Mur lura l-port."]],
    slow:[["The tide's turned twice.", "Il-kurrent dar darbtejn."], ["I've caught fish faster.", "Qbadt il-ħut aktar malajr."], ["Waiting for a good wind?", "Qed tistenna riħ tajjeb?"], ["The bait's gone rotten.", "Il-lixka tħassret."], ["Even the sea moves faster.", "Anki l-baħar jimxi aktar."]],
    near_win:[["Almost in the bucket.", "Kważi fil-barmil."], ["Time to haul in the net.", "Ħa niġbed ix-xibka."], ["Heat up the oil.", "Saħħan iż-żejt."]],
    near_lose:[["We're taking on water.", "Deħlin l-ilmijiet."], ["Where's the bloody anchor?", "Fejn hi dik l-ankra misħuta?"], ["This boat's sinking.", "Din id-dgħajsa qed tegħreq."]],
    win:[["A fine day's catch.", "Qabda sabiħa llum."], ["Right. Back to fishing.", "Mela. Lura għas-sajd."], ["Easy as catching sardines.", "Faċli daqs is-sajd tas-sardin."], ["That's dinner sorted.", "L-ikla ta' filgħaxija lesta."]],
    lose:[["Bloody weather.", "Temp misħut."], ["Nothing but seaweed today.", "Alka biss illum."], ["I'm going back to sea.", "Se nerġa' mmur il-baħar."], ["Even my bait's gone.", "Anki l-lixka tlift."]],
    tap:[["You're scaring the fish.", "Qed tgerrex il-ħut."], ["What now?", "Xi trid issa?"], ["Go untangle the nets.", "Mur ħoll ix-xbieki."], ["Leave me in peace.", "Ħallini bi kwieti."]] },
  rita:{
    hello:[["Have you heard the latest?", "Smajt l-aħħar waħda?"], ["Between us, okay?", "Bejni u bejnek, eh?"], ["Let me shut the window.", "Ħa nagħlaq it-tieqa."], ["Guess who's watching!", "Aqta' min qed jara!"]],
    think:[["Who told me about this?", "Min qalli fuq din?"], ["Shall I tell you or show you?", "Ngħidlek jew nurik?"], ["Now, what did she say?", "Issa, x'kienet qalet?"], ["Let me check who's listening.", "Ħa nara min qed jisma'."]],
    good_me:[["Don't say it was me.", "Tgħidx li kont jien."], ["This one's from next door.", "Din mingħand ta' ħdejna."], ["Thanks for the news!", "Grazzi tal-aħbar!"], ["Was that yours? How awful!", "Dik tiegħek? Xi ħasra!"], ["Nobody saw. Just the street.", "Ħadd ma ra. It-triq kollha biss."], ["Wait till the neighbours hear!", "Stenna sakemm jisimgħu l-ġirien!"]],
    good_you:[["Well, nobody told me that!", "Dik ħadd ma qalli biha!"], ["Who put you up to this?", "Min daħħallek din f'moħħok?"], ["I'm making a few calls.", "Ħa nċempel lil xi nies."], ["And after all I told you!", "Wara dak kollu li għedtlek!"], ["The neighbours saw that!", "Il-ġirien raw dik!"], ["Oh, so that's how it is!", "Aħ, mela hekk inhi!"]],
    bad_you:[["What will people say?", "X'se jgħidu n-nies?"], ["I wouldn't tell anyone.", "Jien ma ngħid lil ħadd."], ["Too late. They know.", "Tard wisq. Diġà jafu."], ["Even upstairs heard that.", "Anki ta' fuq semgħu dik."], ["That's tomorrow's gossip.", "Dik l-għajdut ta' għada."]],
    slow:[["I've told three people already.", "Diġà għedt lil tlieta."], ["The whole street's waiting.", "It-triq kollha qed tistenna."], ["Shall I call you back?", "Nerġa' nċempillek?"], ["Even the gossip's gone stale.", "Anki l-għajdut qdiem."], ["I've run out of secrets.", "Spiċċawli s-sigrieti."]],
    near_win:[["They'll hear about this!", "Se jisimgħu biha din!"], ["Let me open the window.", "Ħa niftaħ it-tieqa."], ["I've got a lovely story ready.", "Għandi storja ħelwa lesta."]],
    near_lose:[["This stays between us.", "Din tibqa' bejnietna."], ["Quick, close the curtains!", "Malajr, agħlaq il-purtieri!"], ["Who's been talking to you?", "Min ilu jitkellem miegħek?"]],
    win:[["The village already knows.", "Ir-raħal diġà jaf."], ["I only told one person.", "Għedt lil persuna waħda biss."], ["What lovely news!", "Xi aħbar sabiħa!"], ["Time to hang out the washing.", "Ħa mmur nonxor il-ħwejjeġ."]],
    lose:[["That's a filthy rumour.", "Dik qlajja' kerha."], ["I deny everything.", "Niċħad kollox."], ["Don't tell next door.", "Tgħidx lil ta' ħdejna."], ["I'm changing the story.", "Ħa nbiddel l-istorja."]],
    tap:[["What have you heard?", "X'smajt?"], ["Come closer. It's a secret.", "Ersaq. Sigriet dan."], ["Did somebody say my name?", "Xi ħadd semma' ismi?"], ["Speak quietly, they'll hear!", "Tkellem bil-mod, jisimgħuna!"]] },
  toninu:{
    hello:[["Let the tragedy begin!", "Ħa tibda t-traġedja!"], ["Who brought the tissues?", "Min ġab il-mkatar?"], ["I know how this ends.", "Naf kif se tispiċċa din."], ["Just one win. Please.", "Rebħa waħda biss. Nitlobok."]],
    think:[["Dare I hope?", "Nissogra nittama?"], ["What else can go wrong?", "X'jista' jmur ħażin aktar?"], ["Give me a moment alone.", "Ħallini waħdi għal mument."], ["Is this my big moment?", "Dan il-mument tiegħi?"]],
    good_me:[["A miracle!", "Miraklu!"], ["Did I actually do that?", "Jien għamiltha dik?"], ["At last, some justice!", "Fl-aħħar, ftit ġustizzja!"], ["Thank you, dear fate!", "Grazzi, destin għażiż!"], ["I shall remember this day!", "Se nibqa' niftakar dil-ġurnata!"], ["Try a little suffering!", "Ipprova bati ftit!"]],
    good_you:[["Why always me?", "Għaliex dejjem jien?"], ["You absolute villain!", "Ja kattiv li int!"], ["There goes my happiness.", "Mar il-ferħ tiegħi."], ["Was that really necessary?", "Kien hemm għalfejn?"], ["I trusted you!", "Fdajt fik!"], ["Another chapter of misery.", "Kapitlu ieħor ta' dwejjaq."]],
    bad_you:[["And I thought I was bad!", "U ħsibt li jien ħażin!"], ["What a disaster!", "Xi diżastru!"], ["Even I wouldn't do that.", "Lanqas jien ma nagħmilha dik."], ["Have you given up too?", "Qtajt qalbek int ukoll?"], ["A tragedy in one act.", "Traġedja f'att wieħed."]],
    slow:[["The suspense is unbearable!", "Ma niflaħx għal din l-istennija!"], ["Just end my suffering.", "Temmli t-tbatija."], ["I've written my farewell.", "Ktibt l-ittra tal-addiju."], ["How long must I suffer?", "Kemm se ndum inbati?"], ["Even eternity is shorter.", "Anki l-eternità iqsar."]],
    near_win:[["Is this really happening?", "Din tassew qed tiġri?"], ["Nobody move!", "Ħadd ma jiċċaqlaq!"], ["I'm afraid to celebrate.", "Nibża' nifraħ."]],
    near_lose:[["Tell them I tried.", "Għidilhom li ppruvajt."], ["The end is near!", "It-tmiem fil-qrib!"], ["I can hear the sad music.", "Qed nisma' l-mużika tad-dwejjaq."]],
    win:[["I WON? I WON!", "IRBAĦT? IRBAĦT!"], ["Somebody write this down!", "Xi ħadd iniżżel din bil-miktub!"], ["My suffering is over!", "Spiċċat it-tbatija tiegħi!"], ["What do winners do now?", "Issa x'jagħmlu r-rebbieħa?"]],
    lose:[["Exactly as I feared.", "Eżatt kif bżajt."], ["Draw the curtains.", "Agħlaq il-purtieri."], ["I need a week alone.", "Għandi bżonn ġimgħa waħdi."], ["Goodbye, cruel game!", "Addiju, logħba kiefra!"]],
    tap:[["Have I not suffered enough?", "Għadni ma batejtx biżżejjed?"], ["Let me grieve.", "Ħallini nibki."], ["Come to say goodbye?", "Ġejt tgħidli addiju?"], ["Even you betray me!", "Anki int tittradini!"]] }
};
/* whose voice and face. Story bosses borrow the nearest temper. */
var FACE = { cikku:'cikku', roza:'nanna', kyle:'tifel', fredu:'salvu', rita:'doris', toninu:'ghannej' };
var VOICE = { cikku:'cikku', pastizzi:'cikku', doris:'rita', dunorg:'toninu', guzi:'fredu', taxi:'cikku',
              salvu:'fredu', hanut:'rita', kunjata:'roza', ghannej:'toninu', kuntrattur:'cikku',
              vat:'rita', tifel:'kyle', nanna:'roza' };
var NAME = { cikku:'Ċikku', roza:'Nanna Roża', kyle:'Kyle', fredu:'Fredu', rita:'Rita', toninu:'Toninu' };
/* real-time games: nobody reads a bubble while dodging a bomb */
var FAST = { serp:1, bomba:1, briks:1, tankijiet:1, ballun:1, ritmu:1, lewwel:1, kanun:1 };
var KEY = 'karti_banter', GAP = 7500, HIT_GAP = 4000, SHOW = 2700, SLOW = 17000;

var on = null;          /* {game, who, face, name, story, said:{}, last, slowN} */
var lastTap = 0, lastAct = 0, box = null, hideT = 0, tick = 0;
function now(){ return Date.now(); }
function enabled(){ try { return localStorage.getItem(KEY) !== '0'; } catch (e){ return true; } }
function setOn(v){ try { localStorage.setItem(KEY, v ? '1' : '0'); } catch (e){} if (!v) hide(); }
function mt(){ try { return JSON.parse(localStorage.getItem('karti_prefs') || '{}').lang === 'mt'; } catch (e){ return false; } }
function online(){
  try { var m = window.KARTI_MP && KARTI_MP.MP; return !!(m && (m.live || m.boardLive || m.code || m.joined)); }
  catch (e){ return false; }
}
function playing(){          /* is a game, rather than the shelf or a card, on screen? */
  if (document.hidden) return false;
  var kr = document.getElementById('kr-root');
  if (kr && kr.getClientRects().length) return false;
  var m = document.getElementById('modal');
  if (m && m.classList.contains('on')) return false;
  return !!(document.querySelector('#scr-party.on .pt-wrap') || document.querySelector('.kr-table,#scr-kiri'));
}

function css(){
  if (document.getElementById('kb-css')) return;
  var s = document.createElement('style'); s.id = 'kb-css';
  s.textContent =
    '#kb{position:fixed;z-index:11600;left:64px;right:10px;top:calc(env(safe-area-inset-top,0px) + 6px);' +
      'display:flex;align-items:center;gap:8px;pointer-events:none;opacity:0;' +
      'transform:translateY(-10px) scale(.94);transform-origin:0 50%;transition:opacity .16s,transform .22s cubic-bezier(.2,1.5,.4,1)}' +
    '#kb.on{opacity:1;transform:none;pointer-events:auto}' +
    '#kb .kb-f{flex:0 0 44px;width:44px;height:44px;border-radius:50%;overflow:hidden;background:#2A1B45;' +
      'border:2px solid #FFC542;box-shadow:0 4px 12px rgba(0,0,0,.5)}' +
    '#kb .kb-f img{width:100%;height:100%;object-fit:cover;display:block}' +
    '#kb .kb-b{position:relative;min-width:0;max-width:100%;background:#FFF6E0;color:#22143A;border-radius:14px;' +
      'padding:6px 12px 7px;box-shadow:0 6px 18px rgba(0,0,0,.45);font-size:14px;line-height:1.2;font-weight:700}' +
    '#kb .kb-b:before{content:"";position:absolute;left:-6px;top:50%;margin-top:-6px;border:6px solid transparent;' +
      'border-left:0;border-right-color:#FFF6E0}' +
    '#kb .kb-b i{display:block;font-style:normal;font-size:10px;letter-spacing:.06em;color:#8A2A45;margin-bottom:1px}' +
    '#kb.hurt .kb-f{border-color:#E63950}' +
    '#kb.on .kb-f{animation:kb-nod .5s ease-out 1}' +
    '@keyframes kb-nod{0%{transform:rotate(0)}30%{transform:rotate(-9deg)}65%{transform:rotate(7deg)}100%{transform:rotate(0)}}' +
    '.reduced #kb,.reduced #kb .kb-f{transition:none;animation:none}' +
    '@media (prefers-reduced-motion:reduce){#kb{transition:none}#kb.on .kb-f{animation:none}}';
  document.head.appendChild(s);
}
function hide(){ clearTimeout(hideT); if (box) box.classList.remove('on'); }
function bubble(text, hurt){
  css();
  if (!box){
    box = document.createElement('div'); box.id = 'kb'; box.setAttribute('role', 'status');
    box.onclick = function (){ say('tap', { poke:true }); };
    document.body.appendChild(box);
  }
  box.innerHTML = '<span class="kb-f"><img alt="" src="art/ui/thumb/boss-' + on.face + '.webp" onerror="this.remove()"></span>' +
                  '<span class="kb-b"><i></i><span></span></span>';
  box.querySelector('i').textContent = on.name;
  box.querySelector('.kb-b span').textContent = text;
  box.classList.toggle('hurt', !!hurt);
  box.classList.remove('on'); void box.offsetWidth; box.classList.add('on');
  try { if (window.KARTI_SFX) KARTI_SFX.play('ui.note', { gain:0.35 }); } catch (e){}
  clearTimeout(hideT); hideT = setTimeout(hide, SHOW);
}

/* a line this bot has not used yet this game; the pool refills when it is dry */
function pick(kind){
  var set = (L[on.who] || L.cikku)[kind] || [], used = on.said[kind] || (on.said[kind] = []);
  if (!set.length) return '';
  if (used.length >= set.length) used.length = 0;
  var left = set.map(function (x, n){ return n; }).filter(function (n){ return used.indexOf(n) < 0; });
  var i = left[Math.floor(Math.random() * left.length)];
  used.push(i);
  return set[i][mt() ? 1 : 0];
}
function say(kind, o){
  try {
    o = o || {};
    if (!on || !enabled() || online()) return false;
    if (!o.end && !playing()) return false;
    var gap = o.poke ? 700 : o.hit ? HIT_GAP : o.end ? 0 : GAP;
    if (now() - on.last < gap) return false;
    var t = pick(kind); if (!t) return false;
    on.last = now();
    bubble(t, kind === 'good_you' || kind === 'lose' || kind === 'near_lose');
    return true;
  } catch (e){ return false; }
}

/* begin(game, {boss:{id,n}}) — boss is a Story Mode character */
function begin(game, o){
  try {
    o = o || {};
    if (online()) return;
    var who, face, name;
    if (o.boss){ who = VOICE[o.boss.id] || 'cikku'; face = o.boss.id; name = o.boss.n; }
    else { var k = Object.keys(L); who = k[Math.floor(Math.random() * k.length)]; face = FACE[who]; name = NAME[who]; }
    on = { game:game, who:who, face:face, name:name, story:!!o.boss, said:{}, last:0, slowN:0 };
    lastAct = now(); hide();
    var me = on;
    setTimeout(function (){ if (on === me) say(o.mood || 'hello'); }, 900);
    if (!tick) tick = setInterval(beat, 1000);
  } catch (e){}
}
function end(){ on = null; hide(); if (tick){ clearInterval(tick); tick = 0; } }
var gone = 0;
function beat(){
  if (!on) return;
  if (!playing()){ if (++gone > 5) end(); return; }
  gone = 0;
  if (!FAST[on.game] && on.slowN < 2 && now() - Math.max(lastAct, lastTap) > SLOW){
    if (say('slow')) on.slowN++;
    lastAct = now();
  }
}
/* the bot has just moved. `game` starts a conversation if there is not one. */
function moved(game){
  if (online()) return;
  lastAct = now();
  if (!on || (on.game !== game && !on.story)) return begin(game);
  if (!FAST[game] && Math.random() < 0.45) say('think');
}
function hit(byMe, game){
  if (online()) return;
  /* only if a bot is already known to be at this table: LUDU round one phone
     has captures and no machine at all */
  if (!on || (on.game !== game && !on.story)) return;
  if (Math.random() < 0.8) say(byMe ? 'good_you' : 'good_me', { hit:true });
}

function wire(){
  addEventListener('pointerdown', function (){ lastTap = now(); }, true);
  try { if (window.KARTI_SFX && KARTI_SFX._tap) KARTI_SFX._tap(function (id, ev){
    if (ev === 'call' && id === 'move.illegal' && on) setTimeout(function (){ say('bad_you'); }, 200);
  }); } catch (e){}
  try { if (window.KARTI_XP && KARTI_XP.onAward) KARTI_XP.onAward(function (a){
    if (!on || !a || a.game !== on.game) return;
    var me = on;
    if (a.result !== 'd') setTimeout(function (){ if (on === me) say(a.result === 'w' ? 'lose' : 'win', { end:true }); }, 700);
    setTimeout(function (){ if (on === me && !me.story) end(); }, 700 + SHOW);
  }); } catch (e){}
  /* the games that publish their moves */
  try {
    var P = window.KARTI_PARTY; if (!P) return;
    P.games().forEach(function (g){
      var h = P.online && P.online[g.id] && P.online[g.id].hooks;
      if (!h || typeof h.onMove !== 'function' || FAST[g.id]) return;
      try { h.onMove(function (mv, info){
        var src = info && info.src;
        /* Story Mode seats you at 0 and drives the rest through the ONLINE door,
           so there a bot's move is labelled 'local' like yours. Ask the seat. */
        if (on && on.story){ if (info && info.seat > 0) moved(g.id); return; }
        if (src === 'net' || src === 'local') return;
        if (src === 'ai' || now() - lastTap > 450) moved(g.id);
      }); } catch (e){}
    });
  } catch (e){}
  /* the four club games share one engine and one feed */
  try {
    var KB = window.KARTI_KLABB && KARTI_KLABB.hooks;
    if (KB && KB.onMove) KB.onMove(function (i){ if (i && i.src === 'ai') moved(KB.gameId ? KB.gameId() : 'klabb'); });
  } catch (e){}
}
window.KARTI_BANTER = { begin:begin, end:end, moved:moved, hit:hit, say:say, enabled:enabled, setOn:setOn,
                        _state:function (){ return on; }, _lines:L };
if (window.KARTI_LOADED) wire(); else addEventListener('karti:loaded', wire, { once:true });
})();
