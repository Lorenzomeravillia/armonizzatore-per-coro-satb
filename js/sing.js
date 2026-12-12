/* Il canto con le parole: una voce a formanti che canta il testo sotto le note.
   Non è una voce vera (servirebbe un modello di centinaia di MB): è un sintetizzatore a formanti, come le voci
   sintetiche di una volta, che articola vocali e consonanti. Serve a sentire quale sillaba va su quale nota.
   - Dal testo ai suoni: l'italiano con le regole dell'ortografia; l'inglese con le regole di lettura di
     Elovitz e altri (NRL, 1976) e un elenco di parole frequenti scritte a mano.
   - I tempi come li canta un coro: le consonanti iniziali partono un attimo prima della nota, così la vocale
     cade sul tempo; le consonanti finali stanno in fondo alla nota; nei melismi la vocale resta.
   - La voce: una sorgente glottale (armoniche fino a 7 kHz) con vibrato, cinque formanti in cascata che si
     muovono da un suono all'altro, rumore filtrato per s, f, sc e piccoli scoppi per p, t, k. */
(function (S) {
  'use strict';
  const RATE = 16000, FT = 32, FS = FT / RATE;   // un fotogramma di parametri ogni 2 ms

  // ---------- i suoni ----------
  // vocali: F1, F2, F3 di una voce maschile (le altre voci le alzano)
  const VF = {
    a: [700, 1220, 2600], e: [440, 1900, 2550], E: [560, 1760, 2550], i: [290, 2250, 2950], o: [460, 880, 2450],
    O: [580, 950, 2450], u: [320, 750, 2350], I: [400, 1950, 2600], U: [440, 1050, 2350], '@': [500, 1450, 2500],
    V: [620, 1200, 2550], '{': [660, 1700, 2450], A: [700, 1100, 2500], '3': [480, 1350, 2200],
  };
  // dittonghi: si tiene la prima vocale e si chiude sulla seconda alla fine della nota, come si canta
  const DIPH = { aI: ['a', 'I'], eI: ['e', 'I'], oU: ['o', 'U'], aU: ['a', 'U'], OI: ['O', 'I'], 'I@': ['I', '@'], 'E@': ['E', '@'], 'U@': ['U', '@'] };
  const isVow = p => p in VF || p in DIPH;
  // consonanti (b: scoppio, f: fruscio = centro, larghezza, livello rispetto alla vocale)
  // k: s occlusiva, a affricata, f fricativa, n nasale, l laterale, r vibrante, g approssimante, h aspirata
  const C = {
    p: { k: 's', pl: 'lab', vd: 0, b: [900, 1800, 0.35] }, b: { k: 's', pl: 'lab', vd: 1, b: [900, 1800, 0.25] },
    t: { k: 's', pl: 'alv', vd: 0, b: [4200, 3000, 0.6] }, d: { k: 's', pl: 'alv', vd: 1, b: [3600, 2500, 0.4] },
    k: { k: 's', pl: 'vel', vd: 0, b: [2400, 1400, 0.5] }, g: { k: 's', pl: 'vel', vd: 1, b: [2100, 1300, 0.35] },
    f: { k: 'f', pl: 'lab', vd: 0, f: [4500, 5000, 0.11] }, v: { k: 'f', pl: 'lab', vd: 1, f: [4500, 5000, 0.08] },
    T: { k: 'f', pl: 'den', vd: 0, f: [5000, 5000, 0.09] }, D: { k: 'f', pl: 'den', vd: 1, f: [5000, 5000, 0.063] },
    s: { k: 'f', pl: 'alv', vd: 0, f: [5800, 2600, 0.355] }, z: { k: 'f', pl: 'alv', vd: 1, f: [5800, 2600, 0.22] },
    S: { k: 'f', pl: 'pal', vd: 0, f: [3100, 2000, 0.355] }, Z: { k: 'f', pl: 'pal', vd: 1, f: [3100, 2000, 0.22] },
    tS: { k: 'a', pl: 'pal', vd: 0, fr: 'S', st: 't' }, dZ: { k: 'a', pl: 'pal', vd: 1, fr: 'Z', st: 'd' },
    ts: { k: 'a', pl: 'alv', vd: 0, fr: 's', st: 't' }, dz: { k: 'a', pl: 'alv', vd: 1, fr: 'z', st: 'd' },
    m: { k: 'n', F: [270, 1000, 2200] }, n: { k: 'n', F: [270, 1500, 2600] }, J: { k: 'n', F: [270, 2000, 2800] }, N: { k: 'n', F: [270, 1900, 2500] },
    l: { k: 'l', F: [360, 1350, 2700] }, L: { k: 'l', F: [300, 2050, 2900] },
    r: { k: 'r', F: [420, 1500, 2500] }, R: { k: 'g', F: [420, 1150, 1650] },
    j: { k: 'g', F: [260, 2200, 3000] }, w: { k: 'g', F: [300, 650, 2300] },
    h: { k: 'h' },
  };
  // suoni che tra due vocali sono sempre doppi in italiano
  const LONG = new Set(['J', 'L', 'S', 'ts', 'dz']);
  const LOCUS = { lab: [250, 800, 2200], den: [300, 1500, 2600], alv: [250, 1750, 2650], pal: [250, 2050, 2800] };
  // la lunghezza dell'apparato vocale: le donne hanno formanti più alte
  const FSC = [1.17, 1.1, 1, 0.94], F4 = [3900, 3700, 3400, 3250], F5 = [4950, 4700, 4400, 4200];

  // ---------- italiano: le regole dell'ortografia ----------
  const IT_V = 'aeiouàèéìíòóùú', isItV = ch => !!ch && IT_V.includes(ch), front = ch => !!ch && 'eiéèìí'.includes(ch);
  const IT_BASE = { à: 'a', è: 'E', é: 'e', ì: 'i', í: 'i', ò: 'O', ó: 'o', ù: 'u', ú: 'u' };
  // w: lettere minuscole (spazi tra le parole unite da ~); syl[i]: la sillaba della lettera i
  // i e u davanti a un'altra vocale nella stessa sillaba sono semivocali (piano, uomo), salvo nelle parole di una
  // sillaba con due sole vocali e senza accento scritto, dove la i o la u è la vocale tonica: mio, Dio, io, lui, due
  function tonicIU(w, syl, i) {
    let a = i, z = i;
    while (a > 0 && w[a - 1] !== ' ') a--;
    while (z < w.length - 1 && w[z + 1] !== ' ') z++;
    let nv = 0;
    for (let k = a; k <= z; k++) { if (syl[k] !== syl[i] || /[àèéìíòóùú]/.test(w[k])) return false; if (isItV(w[k])) nv++; }
    return nv === 2 && isItV(w[i + 1]) && !(i > a && 'cgq'.includes(w[i - 1]));
  }
  function g2pIt(w, syl) {
    const out = [], same = (i, j) => syl[i] === syl[j], push = (p, li) => out.push({ p, li });
    for (let i = 0; i < w.length; i++) {
      const c = w[i], nx = w[i + 1] || '', nx2 = w[i + 2] || '', start = i === 0 || w[i - 1] === ' ';
      if (c === ' ') continue;
      if (isItV(c)) {
        const b = IT_BASE[c] || c;
        // i e u non accentate davanti a un'altra vocale della stessa sillaba: semivocali (piano, uomo, guerra)
        if ((c === 'i' || c === 'u') && isItV(nx) && same(i, i + 1) && !tonicIU(w, syl, i)) { push(c === 'i' ? 'j' : 'w', i); continue; }
        push(b, i); continue;
      }
      switch (c) {
        case 'h': break;
        case 'c': case 'g': {
          const vd = c === 'g';
          if (nx === 'h') { push(vd ? 'g' : 'k', i); i++; break; }
          if (vd && nx === 'n') { push('J', i); i++; break; }
          if (vd && nx === 'l' && nx2 === 'i') { push('L', i); i++; if (isItV(w[i + 2]) && same(i + 1, i + 2)) i++; break; }
          if (front(nx)) { push(vd ? 'dZ' : 'tS', i); if (nx === 'i' && isItV(nx2) && same(i + 1, i + 2)) i++; break; }
          if (nx === c && front(nx2)) { push(vd ? 'dZ' : 'tS', i); break; }   // doppia: faccia, oggi
          push(vd ? 'g' : 'k', i); break;
        }
        case 's': {
          if (nx === 'c' && front(nx2)) { push('S', i); i++; if (w[i + 1] === 'i' && isItV(w[i + 2]) && same(i + 1, i + 2)) i++; break; }
          if (nx && 'bdglmnrv'.includes(nx)) { push('z', i); break; }
          if (!start && isItV(w[i - 1]) && isItV(nx)) { push('z', i); break; }
          push('s', i); break;
        }
        case 'z': push(start ? 'dz' : 'ts', i); break;
        case 'q': push('k', i); if (nx === 'u') { push('w', i + 1); i++; } break;
        case 'x': push('k', i); push('s', i); break;
        case 'j': push('j', i); break;
        case 'y': push('i', i); break;
        case 'w': push('w', i); break;
        case 'k': push('k', i); break;
        default: if ('bdflmnprtv'.includes(c)) push(c, i);
      }
    }
    return out;
  }

  // ---------- inglese: regole di lettura (NRL) ----------
  // Ogni regola: contesto a sinistra / lettere / contesto a destra = suoni. Nei contesti: _ confine di parola,
  // # una o più vocali, : zero o più consonanti, ^ una consonante, . una consonante sonora, + e i y,
  // % un suffisso (er e es ed ing ely), @ t s r d l z n j th ch sh, & s c g z x j ch sh. Suoni in codice NRL.
  const NRL_RULES = {
    a: '/a/_=AX;_/are/_=AAr;_/ar/o=AXr;/ar/#=EHr;^/as/#=EYs;/a/wa=AX;/aw/=AO;_:/any/=EHnIY;/a/^+#=EY;#:/ally/=AXlIY;_/al/#=AXl;/again/=AXgEHn;#:/ag/e=IHj;/a/^+:#=AE;_:/a/^+_=EY;/a/^%=EY;_/arr/=AXr;/arr/=AEr;_:/ar/_=AAr;/ar/_=ER;/ar/=AAr;/air/=EHr;/ai/=EY;/ay/=EY;/au/=AO;#:/al/_=AXl;#:/als/_=AXlz;/alk/=AOk;/al/^=AOl;_:/able/=EYbAXl;/able/=AXbAXl;/ang/+=EYnj;/a/=AE',
    b: '_/be/^#=bIH;/being/=bIYIHNG;_/both/_=bOWTH;_/bus/#=bIHz;/buil/=bIHl;/b/=b',
    c: '_/ch/^=k;^e/ch/=k;/ch/=CH;_s/ci/#=sAY;/ci/a=SH;/ci/o=SH;/ci/en=SH;/c/+=s;/ck/=k;/com/%=kAHm;/c/=k',
    d: '#:/ded/_=dIHd;.e/d/_=d;#:^e/d/_=t;_/de/^#=dIH;_/do/_=dUW;_/does/=dAHz;_/doing/=dUWIHNG;_/dow/=dAW;/du/a=jUW;/d/=d',
    e: '#:/e/_=;_:/e/_=IY;#/ed/_=d;#:/e/d_=;/ev/er=EHv;/e/^%=IY;/eri/#=IYrIY;/eri/=EHrIH;#:/er/#=ER;/er/#=EHr;/er/=ER;_/even/=IYvEHn;#:/e/w=;@/ew/=UW;/ew/=yUW;/e/o=IY;#:&/es/_=IHz;#:/e/s_=;#:/ely/_=lIY;#:/ement/=mEHnt;/eful/=fUHl;/ee/=IY;/earn/=ERn;_/ear/^=ER;/ead/=EHd;#:/ea/_=IYAX;/ea/su=EH;/ea/=IY;/eigh/=EY;/ei/=IY;_/eye/=AY;/ey/=IY;/eu/=yUW;/e/=EH',
    f: '/ful/=fUHl;/f/=f',
    g: '/giv/=gIHv;_/g/i^=g;/ge/t=gEH;su/gges/=gjEHs;/gg/=g;_b#/g/=g;/g/+=j;/great/=grEYt;#/gh/=;/g/=g',
    h: '_/hav/=hAEv;_/here/=hIYr;_/hour/=AWER;/how/=hAW;/h/#=h;/h/=',
    i: '_/in/=IHn;_/i/_=AY;/in/d=AYn;/ier/=IYER;#:r/ied/=IYd;/ied/_=AYd;/ien/=IYEHn;/ie/t=AYEH;_:/i/%=AY;/i/%=IY;/ie/=IY;/i/^+:#=IH;/ir/#=AYr;/iz/%=AYz;/is/%=AYz;/i/d%=AY;+^/i/^+=IH;/i/t%=AY;#:^/i/^+=IH;/i/^+=AY;/ir/=ER;/igh/=AY;/ild/=AYld;/ign/_=AYn;/ign/^=AYn;/ign/%=AYn;/ique/=IYk;/i/=IH',
    j: '/j/=j',
    k: '_/k/n=;/k/=k',
    l: '/lo/c#=lOW;l/l/=;#:^/l/%=AXl;/lead/=lIYd;/l/=l',
    m: '/mov/=mUWv;/m/=m',
    n: 'e/ng/+=nj;/ng/ing=NG;/ng/r=NGg;/ng/#=NGg;/ngl/%=NGgAXl;/ng/=NG;/nk/=NGk;_/now/_=nAW;/n/=n',
    o: '/of/_=AXv;/orough/=EROW;#:/or/_=ER;#:/ors/_=ERz;/or/=AOr;_/one/=wAHn;/ow/=OW;_/over/=OWvER;/ov/=AHv;/o/^%=OW;/o/^en=OW;/o/^i#=OW;/ol/d=OWl;/ought/=AOt;/ough/=AHf;_/ou/=AW;h/ou/s#=AW;/ous/=AXs;/our/=AOr;/ould/=UHd;^/ou/^l=AH;/oup/=UWp;/ou/=AW;/oy/=OY;/oing/=OWIHNG;/oi/=OY;/oor/=AOr;/ook/=UHk;/ood/=UHd;/oo/=UW;/o/e=OW;/o/_=OW;/oa/=OW;_/only/=OWnlIY;_/once/=wAHns;c/o/n=AA;/o/ng=AO;_:^/o/n=AH;i/on/=AXn;#:/on/_=AXn;#^/on/=AXn;/o/st_=OW;/of/^=AOf;/other/=AHDHER;/oss/_=AOs;#:^/om/=AHm;/o/=AA',
    p: '/ph/=f;/peop/=pIYp;/pow/=pAW;/put/_=pUHt;/p/=p',
    q: '/quar/=kwAOr;/qu/=kw;/q/=k',
    r: '_/re/^#=rIY;/r/=r',
    s: '/sh/=SH;#/sion/=ZHAXn;/some/=sAHm;#/sur/#=ZHER;/sur/#=SHER;#/su/#=ZHUW;#/ssu/#=SHUW;#/sed/_=zd;#/s/#=z;/said/=sEHd;^/sion/=SHAXn;/s/s=;./s/_=z;#:.e/s/_=z;#:^#/s/_=s;u/s/_=s;_:#/s/_=z;_/sch/=sk;/s/c+=;#/sm/=zm;/s/=s',
    t: '_/the/_=DHAX;/to/_=tUW;/that/_=DHAEt;_/this/_=DHIHs;_/they/=DHEY;_/there/=DHEHr;/ther/=DHER;/their/=DHEHr;_/than/_=DHAEn;_/them/_=DHEHm;/these/_=DHIYz;_/then/=DHEHn;/through/=THrUW;/those/=DHOWz;/though/_=DHOW;_/thus/=DHAHs;/th/=TH;#:/ted/_=tIHd;s/ti/#n=CH;/ti/o=SH;/ti/a=SH;/tien/=SHAXn;/tur/#=CHER;/tu/a=CHUW;_/two/=tUW;/t/=t',
    u: '_/un/i=yUWn;_/un/=AHn;_/upon/=AXpAOn;@/ur/#=UHr;/ur/#=yUHr;/ur/=ER;/u/^_=AH;/u/^^=AH;/uy/=AY;_g/u/#=;g/u/%=;g/u/#=w;#n/u/=yUW;@/u/=UW;/u/=yUW',
    v: '/view/=vyUW;/v/=v',
    w: '_/were/=wER;/wa/s=wAA;/wa/t=wAA;/where/=WHEHr;/what/=WHAAt;/whol/=hOWl;/who/=hUW;/wh/=WH;/war/=wAOr;/wor/^=wER;/wr/=r;/w/=w',
    x: '/x/=ks',
    y: '/young/=yAHNG;_/you/=yUW;_/yes/=yEHs;_/y/=y;#:^/y/_=IY;#:^/y/i=IY;_:/y/_=AY;_:/y/#=AY;_:/y/^+:#=IH;_:/y/^#=AY;/y/=IH',
    z: '/z/=z',
  };
  // parole frequenti che le regole sbagliano (o che si cantano in un modo preciso), sempre in codice NRL
  const EN_WORDS = 'the=DHAX;a=AX;an=AEn;and=AEnd;of=AHv;to=tUW;in=IHn;is=IHz;it=IHt;you=yUW;your=yAOr;that=DHAEt;he=hIY;she=SHIY;we=wIY;me=mIY;be=bIY;was=wAHz;for=fAOr;on=AAn;are=AAr;with=wIHDH;as=AEz;i=AY;his=hIHz;they=DHEY;at=AEt;one=wAHn;have=hAEv;this=DHIHs;from=frAHm;or=AOr;had=hAEd;by=bAY;word=wERd;but=bAHt;what=wAHt;some=sAHm;can=kAEn;out=AWt;other=AHDHER;were=wER;all=AOl;there=DHEHr;when=wEHn;up=AHp;use=yUWz;how=hAW;said=sEHd;says=sEHz;each=IYCH;which=wIHCH;do=dUW;does=dAHz;done=dAHn;their=DHEHr;time=tAYm;if=IHf;will=wIHl;way=wEY;about=AXbAWt;many=mEHnIY;then=DHEHn;them=DHEHm;would=wUHd;like=lAYk;so=sOW;these=DHIYz;her=hER;see=sIY;him=hIHm;has=hAEz;two=tUW;more=mAOr;day=dEY;could=kUHd;should=SHUHd;go=gOW;come=kAHm;did=dIHd;my=mAY;no=nOW;not=nAAt;most=mOWst;who=hUW;whom=hUWm;whose=hUWz;over=OWvER;know=nOW;knew=nUW;than=DHAEn;down=dAWn;been=bIHn;now=nAW;find=fAYnd;long=lAONG;little=lIHtAXl;very=vEHrIY;after=AEftER;where=wEHr;through=THrUW;back=bAEk;only=OWnlIY;just=jAHst;good=gUHd;give=gIHv;live=lIHv;love=lAHv;loved=lAHvd;heart=hAArt;god=gAAd;lord=lAOrd;sweet=swIYt;grace=grEYs;amazing=AXmEYzIHNG;sound=sAWnd;saved=sEYvd;wretch=rEHCH;lost=lAOst;found=fAWnd;blind=blAYnd;world=wERld;shall=SHAEl;oh=OW;o=OW;yeah=yEH;baby=bEYbIY;girl=gERl;every=EHvrIY;ever=EHvER;never=nEHvER;forever=fAOrEHvER;together=tAXgEHDHER;home=hOWm;alone=AXlOWn;gone=gAOn;none=nAHn;move=mUWv;above=AXbAHv;mother=mAHDHER;brother=brAHDHER;father=fAADHER;friend=frEHnd;people=pIYpAXl;women=wIHmIHn;woman=wUHmAXn;young=yAHNG;country=kAHntrIY;touch=tAHCH;enough=IHnAHf;though=DHOW;thought=THAOt;eye=AY;eyes=AYz;sky=skAY;why=wAY;fire=fAYER;hour=AWER;our=AWER;sure=SHUHr;beautiful=byUWtIHfUHl;jesus=jIYzAXs;christ=krAYst;christmas=krIHsmAXs;holy=hOWlIY;glory=glAOrIY;hallelujah=hAElAXlUWyAX;alleluia=AAlEHlUWyAA;amen=AAmEHn;peace=pIYs;angel=EYnjAXl;angels=EYnjAXlz;heaven=hEHvAXn;earth=ERTH;sing=sIHNG;song=sAONG;joy=jOY;king=kIHNG;born=bAOrn;child=CHAYld;silent=sAYlAXnt;night=nAYt;calm=kAAm;bright=brAYt;sleep=slIYp;dream=drIYm;sun=sAHn;moon=mUWn;star=stAAr;wonder=wAHndER;wonderful=wAHndERfUHl;soul=sOWl;free=frIY;light=lAYt;life=lAYf;die=dAY;mine=mAYn;thine=DHAYn;thee=DHIY;thy=DHAY;thou=DHAW;hath=hAETH;art=AArt;nothing=nAHTHIHNG;something=sAHmTHIHNG;everything=EHvrIYTHIHNG;walk=wAOk;talk=tAOk;water=wAOtER;war=wAOr;warm=wAOrm;want=wAAnt;watch=wAACH;again=AXgEHn;any=EHnIY;put=pUHt;full=fUHl;pull=pUHl;push=pUHSH;book=bUHk;look=lUHk;took=tUHk;door=dAOr;floor=flAOr;blood=blAHd;flood=flAHd;wind=wIHnd;great=grEYt;break=brEYk;head=hEHd;dead=dEHd;bread=brEHd;ready=rEHdIY;read=rIYd;dear=dIHr;hear=hIHr;near=nIHr;here=hIHr;year=yIHr;fear=fIHr;clear=klIHr;ear=IHr;wear=wEHr;bear=bEHr;heard=hERd;learn=lERn;early=ERlIY;eternal=IYtERnAXl;listen=lIHsAXn;often=AOfAXn;answer=AEnsER;once=wAHns;work=wERk;worth=wERTH;worship=wERSHIHp;whole=hOWl;honest=AAnAXst;honor=AAnER;knee=nIY;knight=nAYt;write=rAYt;wrong=rAONG;wrote=rOWt;lamb=lAEm;climb=klAYm;tomb=tUWm;doubt=dAWt;sign=sAYn;sword=sAOrd;castle=kAEsAXl;mary=mEHrIY;joseph=jOWzAXf;david=dEYvIHd;israel=IHzrIYAXl;bethlehem=bEHTHlAXhEHm;noel=nOWEHl;own=OWn;show=SHOW;grow=grOW;low=lOW;slow=slOW;snow=snOW;flow=flOW;blow=blOW;town=tAWn;crown=krAWn;power=pAWER;flower=flAWER;brown=brAWn;allow=AXlAW;gonna=gAAnAX;wanna=wAAnAX;im=AYm;youre=yAOr;dont=dOWnt;cant=kAEnt;wont=wOWnt;its=IHts;thats=DHAEts;lets=lEHts;ive=AYv;well=wEHl;feel=fIYl;hand=hAEnd;hands=hAEndz;land=lAEnd;stand=stAEnd;mind=mAYnd;kind=kAYnd;behind=bIHhAYnd;high=hAY;cross=krAOs;tree=trIY;field=fIYld;road=rOWd;sea=sIY;rise=rAYz;arise=AXrAYz;wise=wAYz;tonight=tUWnAYt;today=tUWdEY;tomorrow=tUWmAArOW;rejoice=rIHjOYs;merry=mEHrIY;happy=hAEpIY;sorrow=sAArOW;shadow=SHAEdOW;mercy=mERsIY;faith=fEYTH;hope=hOWp;truth=trUWTH;spirit=spIHrIHt;savior=sEYvyER;saviour=sEYvyER;forgive=fAOrgIHv;pray=prEY;prayer=prEHr;smile=smAYl;cry=krAY;tears=tIHrz;goodbye=gUHdbAY;hello=hEHlOW;certain=sERtAXn;mountain=mAWntAXn;fountain=fAWntAXn;captain=kAEptAXn;garden=gAArdAXn;open=OWpAXn;given=gIHvAXn;children=CHIHldrAXn;morning=mAOrnIHNG;evening=IYvnIHNG;living=lIHvIHNG;heavenly=hEHvAXnlIY;lovely=lAHvlIY;welcome=wEHlkAXm;become=bIHkAHm;ah=AA;uh=AH;oo=UW;ooh=UW;la=lAA'
  const NRL_CODES = { AX: '@', AH: 'V', AA: 'A', AE: '{', AO: 'O', AW: 'aU', AY: 'aI', EH: 'E', ER: '3', EY: 'eI', IH: 'I', IY: 'i', OW: 'oU', OY: 'OI', UH: 'U', UW: 'u', CH: 'tS', SH: 'S', ZH: 'Z', TH: 'T', DH: 'D', NG: 'N', WH: 'w', y: 'j', j: 'dZ', r: 'R' };
  function nrl(s) {
    const out = [];
    for (let i = 0; i < s.length;) {
      const two = s.substr(i, 2);
      if (NRL_CODES[two] && /^[A-Z]{2}$/.test(two)) { out.push(NRL_CODES[two]); i += 2; } else { out.push(NRL_CODES[s[i]] || s[i]); i++; }
    }
    return out;
  }
  const RULES = {};
  for (const ch in NRL_RULES) RULES[ch] = NRL_RULES[ch].split(';').map(r => { const [ctx, out] = r.split('='); const [l, m, rr] = ctx.split('/'); return { l, m, r: rr, out: nrl(out) }; });
  const DICT = new Map(EN_WORDS.split(';').map(e => { const [w, p] = e.split('='); return [w, nrl(p)]; }));
  const isL = c => !!c && c >= 'a' && c <= 'z', isEV = c => !!c && 'aeiou'.includes(c), isEC = c => isL(c) && !isEV(c);
  const SIB2 = ['th', 'ch', 'sh'];
  function rightOk(pat, w, k) {
    for (const c of pat) {
      if (c === '_') { if (isL(w[k])) return false; k++; } else if (c === '#') { if (!isEV(w[k])) return false; while (isEV(w[k])) k++; } else if (c === ':') { while (isEC(w[k])) k++; } else if (c === '^') { if (!isEC(w[k])) return false; k++; } else if (c === '.') { if (!w[k] || !'bdvgjlmnrwz'.includes(w[k])) return false; k++; } else if (c === '+') { if (!w[k] || !'eiy'.includes(w[k])) return false; k++; } else if (c === '%') {
        const m = ['ing', 'ely', 'er', 'es', 'ed', 'e'].find(x => w.startsWith(x, k));
        if (!m) return false; k += m.length;
      } else if (c === '@' || c === '&') {
        if (SIB2.includes(w.substr(k, 2))) k += 2; else if (w[k] && (c === '@' ? 'tsrdlznj' : 'scgzxj').includes(w[k])) k++; else return false;
      } else { if (w[k] !== c) return false; k++; }
    }
    return true;
  }
  function leftOk(pat, w, k) {
    for (let p = pat.length - 1; p >= 0; p--) {
      const c = pat[p];
      if (c === '_') { if (isL(w[k])) return false; k--; } else if (c === '#') { if (!isEV(w[k])) return false; while (isEV(w[k])) k--; } else if (c === ':') { while (isEC(w[k])) k--; } else if (c === '^') { if (!isEC(w[k])) return false; k--; } else if (c === '.') { if (!w[k] || !'bdvgjlmnrwz'.includes(w[k])) return false; k--; } else if (c === '+') { if (!w[k] || !'eiy'.includes(w[k])) return false; k--; } else if (c === '@' || c === '&') {
        if (k > 0 && SIB2.includes(w.substr(k - 1, 2))) k -= 2; else if (w[k] && (c === '@' ? 'tsrdlznj' : 'scgzxj').includes(w[k])) k--; else return false;
      } else { if (w[k] !== c) return false; k--; }
    }
    return true;
  }
  // una parola con le regole: ogni suono sa da che lettera viene (per dividerlo tra le sillabe)
  function enRules(word) {
    const W = ' ' + word + ' ', out = [];
    for (let i = 1; i < W.length - 1;) {
      const rs = RULES[W[i]];
      let hit = null;
      if (rs) for (const r of rs) if (W.startsWith(r.m, i) && leftOk(r.l, W, i - 1) && rightOk(r.r, W, i + r.m.length)) { hit = r; break; }
      if (!hit) { i++; continue; }
      const L = hit.m.length, P = hit.out.length;
      hit.out.forEach((p, j) => out.push({ p, li: i - 1 + Math.min(L - 1, Math.floor(j * L / P)) }));
      i += L;
    }
    return out;
  }
  // i suoni di una parola del dizionario divisi tra n sillabe: una vocale per sillaba, una consonante tra due
  // vocali va con la seconda, di più se ne dividono
  function splitNuclei(ph, n) {
    const nuc = []; ph.forEach((p, i) => { if (isVow(p)) nuc.push(i); });
    const parts = Array.from({ length: n }, () => []);
    if (nuc.length !== n) { ph.forEach((p, i) => parts[Math.min(n - 1, Math.floor(i * n / ph.length))].push(p)); return parts; }
    let k = 0;
    ph.forEach((p, i) => {
      if (k < n - 1 && i > nuc[k]) {
        const between = nuc[k + 1] - nuc[k] - 1, pos = i - nuc[k] - 1;
        if (i === nuc[k + 1] || pos >= (between >= 2 ? 1 : 0)) k++;
      }
      parts[k].push(p);
    });
    return parts;
  }

  // ---------- lingua del testo ----------
  const EN_MARK = new Set('the and you your of to is it that my be are was for with this all not love heart we he she they his her what when where who will can lord god sweet there our oh yeah baby night day light'.split(' '));
  const IT_MARK = new Set('il lo le gli di che non per un una ti si ci del della nel nella con sono io tu lui lei noi voi è ma più amore cuore mio mia tuo tua al alla dei delle questo quella sei ho hai'.split(' '));
  function detect(texts) {
    let en = 0, it = 0;
    const words = texts.join(' ').toLowerCase().replace(/[^a-zàèéìíòóùú' ]+/g, ' ').split(/[\s']+/).filter(Boolean);
    for (const w of words) {
      if (EN_MARK.has(w)) en++;
      if (IT_MARK.has(w)) it++;
      if (/th|w|k|y|sh|ee|oo/.test(w)) en += 0.4;
      if (/[aiouàìòù]$/.test(w) || /zz|gn|gli|cch|ggi|zione/.test(w)) it += 0.3;
      if (/[bcdfgkpstvwxz]$/.test(w)) en += 0.3;
    }
    return en > it ? 'en' : 'it';
  }

  // le sillabe di una parola (testi come scritti sotto le note) → i suoni di ogni sillaba
  // ‿ (due sillabe sulla stessa nota, che‿il) separa le parole come uno spazio
  const clean = t => String(t).toLowerCase().normalize('NFC').replace(/[‿~_]/g, ' ').replace(/[^a-zàèéìíòóùú ]+/g, '').replace(/\s+/g, ' ');
  function word(texts, lang) {
    let str = '', syl = [];
    texts.forEach((t, k) => { for (const ch of clean(t)) { str += ch; syl.push(k); } });
    const parts = texts.map(() => []);
    if (lang === 'en') {
      // ogni pezzo tra spazi è una parola inglese
      const re = /[a-z]+/g; let m;
      const plain = str.normalize('NFD').replace(/[̀-ͯ]/g, '');
      while ((m = re.exec(plain))) {
        const w = m[0], a = m.index, d = DICT.get(w);
        if (d) {
          const s0 = syl[a], s1 = syl[a + w.length - 1];
          splitNuclei(d, s1 - s0 + 1).forEach((ps, j) => parts[s0 + j].push(...ps));
        } else for (const t of enRules(w)) parts[syl[a + t.li]].push(t.p);
      }
    } else for (const t of g2pIt(str, syl)) parts[syl[t.li]].push(t.p);
    return parts;
  }

  // ---------- il piano: suoni e tempi di una voce ----------
  // le doppie durano circa il triplo delle scempie (nel canto si «appoggiano»); la r si conta in battiti della lingua
  const TAP = 0.022, OPEN = 0.018;
  const rDur = n => n * TAP + (n - 1) * OPEN + 0.012;
  function dur(p, gem, lang, onset, nextIsV, taps) {
    const c = C[p];
    switch (c.k) {
      case 's': return (gem ? 0.15 : 0.05) + 0.012 + (lang === 'en' && !c.vd && onset && nextIsV ? 0.035 : 0);
      case 'a': return gem ? 0.19 : 0.1;
      case 'f': return gem ? 0.17 : 0.075;
      case 'n': return gem ? 0.16 : 0.06;
      case 'l': return gem ? 0.15 : 0.055;
      case 'r': return rDur(taps || (gem ? 3 : 1));
      case 'g': return p === 'R' ? 0.06 : 0.045;
      default: return 0.05;
    }
  }
  // quanti battiti ha una r: 3 se doppia (terra), 2 in fondo alla sillaba (partì, amor) e a inizio di parola, 1 tra
  // due vocali (amore) e dopo un'altra consonante (prima, tre)
  const rTaps = (gem, onset, k, initial) => gem ? 3 : !onset ? 2 : k > 0 ? 1 : initial ? 2 : 1;
  function plan(v, evs, spu, lang) {
    // 1. le sillabe: una nota con testo ne comincia una; le note senza testo che seguono senza pause sono melismi
    const syls = [];
    let cur = null, afterRest = true;
    for (const e of evs) {
      if (e.midi == null) { cur = null; afterRest = true; continue; }
      const t0 = e.start * spu, t1 = (e.start + e.dur) * spu;
      const txt = e.lyric && e.lyric.text != null ? String(e.lyric.text).trim() : '';
      if (txt && clean(txt).trim()) { cur = { notes: [], text: txt, syl: e.lyric.syl || 'single' }; syls.push(cur); }
      else if (!cur || afterRest || Math.abs(cur.t1 - t0) > 1e-6) { cur = { notes: [], text: null, syl: 'single' }; syls.push(cur); }
      cur.notes.push({ t0, t1, midi: e.midi });
      cur.t0 = cur.notes[0].t0; cur.t1 = t1;
      afterRest = false;
    }
    // 2. le parole (begin … end) e i loro suoni
    let w = null;
    const words = [];
    for (const s of syls) {
      if (!s.text) continue;
      if (!w || s.syl === 'single' || s.syl === 'begin') { w = []; words.push(w); }
      w.push(s);
      if (s.syl === 'single' || s.syl === 'end') w = null;
    }
    for (const ws of words) word(ws.map(s => s.text), lang).forEach((ph, k) => { ws[k].ph = ph; });
    // 3. attacco, vocale e coda di ogni sillaba
    for (const s of syls) {
      const ph = (s.ph || ['u']).filter(p => p in C || isVow(p));
      const vi = ph.findIndex(isVow);
      let vj = -1; for (let i = ph.length - 1; i >= 0; i--) if (isVow(ph[i])) { vj = i; break; }
      if (vi < 0) {
        // niente vocali: "Mm" si canta a bocca chiusa; altrimenti una vocale neutra
        if (ph.length && ph.every(p => C[p].k === 'n' || C[p].k === 'l')) { s.on = []; s.nuc = [ph[0]]; s.hum = true; s.co = []; } else { s.on = ph; s.nuc = ['@']; s.co = []; }
      } else { s.on = ph.slice(0, vi); s.nuc = ph.slice(vi, vj + 1).filter(isVow); s.co = ph.slice(vj + 1); }
      if (lang === 'en') s.co = s.co.filter(p => p !== 'R');   // le r in fondo alla sillaba non si cantano
      if (!s.hum) s.nuc = s.nuc.flatMap(p => DIPH[p] || [p]);
    }
    // 4. legato, doppie, anticipo dell'attacco
    syls.forEach((s, i) => {
      const pr = syls[i - 1], nx = syls[i + 1];
      s.legP = !!pr && pr.t1 >= s.t0 - 1e-4;
      s.legN = !!nx && nx.t0 <= s.t1 + 1e-4;
      if (s.legP && pr.co.length && s.on.length && pr.co[pr.co.length - 1] === s.on[0]) { pr.co.pop(); s.gem = true; }
      // tra due vocali gn, gli, sc e z sono sempre doppie (o-gni si dice ogn-gni, pe-sce pesc-sce)
      else if (s.legP && !pr.co.length && !pr.hum && s.on.length && LONG.has(s.on[0])) s.gem = true;
    });
    syls.forEach((s, i) => {
      const pr = syls[i - 1], initial = s.syl === 'begin' || s.syl === 'single';
      s.taps = s.on.map((p, k) => C[p].k === 'r' ? rTaps(k === 0 && s.gem, true, k, initial) : 0);
      s.dOn = s.on.map((p, k) => dur(p, k === 0 && s.gem, lang, true, k === s.on.length - 1, s.taps[k]));
      const Don = s.dOn.reduce((a, b) => a + b, 0);
      // la consonante (anche doppia) si canta prima del tempo, presa dalla fine della nota di prima
      const capL = s.gem ? Math.min(0.22, 0.45 * (pr ? pr.t1 - pr.t0 : 0)) : Math.min(0.12, 0.35 * (pr ? pr.t1 - pr.t0 : 0));
      s.ant = Math.min(Don, s.legP ? capL : Math.min(0.15, s.t0 - (pr ? pr.t1 : 0)));
      s.ant = Math.max(0, s.ant);
    });
    // 5. i segmenti: ognuno con i suoi bersagli (sonorità, rumore, formanti)
    const segs = [], sc = FSC[v];
    const vt = (p, extra) => Object.assign({ av: 1, ah: 0.025, F: VF[p].map(x => x * sc), lp: 7000 }, extra);
    const locus = (c, vow) => {
      if (c.pl === 'vel') { const f = VF[vow || '@']; return [250 * sc, Math.max(1300, Math.min(2300, f[1] + 250)) * sc, f[2] * sc]; }
      return LOCUS[c.pl].map(x => x * sc);
    };
    const cons = (p, t0, d, vow, onset, nextV, taps, cluster, last) => {
      const c = C[p], F = c.F ? c.F.map(x => x * sc) : null;
      switch (c.k) {
        case 's': case 'a': {
          const L = locus(c, vow), st = c.k === 'a' ? C[c.st] : c;
          const cl = c.k === 'a' ? Math.max(0.4 * d, d - 0.065) : d - 0.012 - (lang === 'en' && !c.vd && onset && nextV ? 0.035 : 0);
          segs.push({ t0, t1: t0 + cl, tg: { av: c.vd ? 0.12 : 0, F: L, lp: c.vd ? 500 : 7000 } });
          if (c.k === 'a') { const fr = C[c.fr]; segs.push({ t0: t0 + cl, t1: t0 + d, tg: { av: c.vd ? 0.4 : 0, af: fr.f[2], fc: fr.f[0], fbw: fr.f[1], F: L, lp: c.vd ? 2500 : 7000 } }); return; }
          segs.push({ t0: t0 + cl, t1: t0 + cl + 0.012, tg: { av: c.vd ? 0.35 : 0, af: st.b[2], fc: st.b[0], fbw: st.b[1], F: L, lp: 7000 } });
          if (t0 + cl + 0.012 < t0 + d - 1e-4) segs.push({ t0: t0 + cl + 0.012, t1: t0 + d, tg: { av: 0, ah: 0.3, F: null, lp: 7000 } });
          return;
        }
        case 'f': segs.push({ t0, t1: t0 + d, tg: { av: c.vd ? 0.3 : 0, af: c.f[2], fc: c.f[0], fbw: c.f[1], F: locus(c, vow), lp: c.vd ? 2500 : 7000 } }); return;
        case 'n': case 'l': {
          // gn e gli escono verso la vocale passando per una i breve (la lingua si stacca dal palato)
          const pal = (p === 'J' || p === 'L') && onset && nextV, gl = pal ? Math.min(0.04, 0.3 * d) : 0;
          segs.push({ t0, t1: t0 + d - gl, tg: c.k === 'n' ? { av: 0.55, F, B: [100, 280, 380], lp: p === 'J' ? 1400 : 1000 } : { av: 0.7, F, B: [90, 160, 220], lp: 4000 } });
          if (gl) segs.push({ t0: t0 + d - gl, t1: t0 + d, tg: { av: 0.8, F: C.j.F.map(x => x * sc), lp: 6000 } });
          return;
        }
        case 'g': segs.push({ t0, t1: t0 + d, tg: { av: p === 'R' ? 0.75 : 0.85, F, lp: 6000 } }); return;
        case 'r': {
          // vibrante: la lingua batte contro gli alveoli e chiude quasi del tutto per ~22 ms (resta solo un ronzio
          // grave), poi si riapre su una vocale brevissima; tre battiti nella doppia, due in fondo alla sillaba.
          // Se il tempo non basta i battiti diminuiscono invece di accorciarsi troppo
          let n = taps || 1;
          const pre = cluster ? 0.012 : 0, tail = 0.012;
          while (n > 1 && n * 0.016 + (n - 1) * 0.012 + pre + tail > d) n--;
          const sp = Math.max(0.6, Math.min(1, (d - pre - tail) / (n * TAP + (n - 1) * OPEN)));
          const tc = TAP * sp, to = OPEN * sp, Fc = [300 * sc, F[1], F[2]];
          let a = t0;
          if (pre) { segs.push({ t0: a, t1: a + pre, tg: { av: 0.7, F, lp: 5000 } }); a += pre; }
          for (let k = 0; k < n; k++) {
            segs.push({ t0: a, t1: a + tc, tg: { av: 0.02, F: Fc, lp: 600 } }); a += tc;
            const op = k < n - 1 ? to : Math.max(0.006, t0 + d - a);
            segs.push({ t0: a, t1: a + op, tg: { av: 0.75, F, lp: 5000, rel: last && k === n - 1 ? 1 : 0 } }); a += op;
          }
          return;
        }
        default: segs.push({ t0, t1: t0 + d, tg: { av: 0, ah: 0.35, F: null, lp: 7000 } });
      }
    };
    const notes = [];
    syls.forEach((s, i) => {
      const nx = syls[i + 1];
      const start = s.t0 - s.ant, B = s.legN ? s.t1 - nx.ant : s.t1;
      const vow0 = s.hum ? '@' : s.nuc[0], vowL = s.hum ? '@' : s.nuc[s.nuc.length - 1];
      let dOn = s.dOn.slice(), dCo = s.co.map(p => dur(p, false, lang, false, false, C[p].k === 'r' ? rTaps(false, false) : 0));
      const Don = dOn.reduce((a, b) => a + b, 0), Dco = dCo.reduce((a, b) => a + b, 0);
      const minV = Math.max(0.035, 0.3 * (B - s.t0));
      let k = 1;
      if (Don + Dco > 0 && (B - start) - (Don + Dco) < minV) k = Math.max(0.3, ((B - start) - minV) / (Don + Dco));
      dOn = dOn.map(x => x * k); dCo = dCo.map(x => x * k);
      let t = start;
      s.on.forEach((p, j) => { cons(p, t, dOn[j], vow0, true, j === s.on.length - 1, s.taps[j], j > 0); t += dOn[j]; });
      const V0 = t, V1 = Math.max(V0 + 0.02, B - dCo.reduce((a, b) => a + b, 0));
      s.v0 = V0; s.v1 = V1;
      // la vocale (o il mormorio a bocca chiusa); i dittonghi chiudono sull'ultima vocale alla fine
      if (s.hum) segs.push({ t0: V0, t1: V1, tg: { av: 0.85, F: C[s.nuc[0]].F.map(x => x * sc), B: [100, 280, 380], lp: 900, vib: 1 } });
      else {
        const n = s.nuc.length, L = V1 - V0, tail = n > 1 ? Math.min(0.13, 0.35 * L) : 0;
        const main = V1 - tail;
        // vibrato solo sulle vocali lunghe, dopo un attimo
        if (L > 0.45) { segs.push({ t0: V0, t1: V0 + 0.25, tg: vt(s.nuc[0]) }); segs.push({ t0: V0 + 0.25, t1: main, tg: vt(s.nuc[0], { vib: 1 }) }); } else segs.push({ t0: V0, t1: main, tg: vt(s.nuc[0]) });
        for (let j = 1; j < n; j++) segs.push({ t0: main + (j - 1) * tail / (n - 1), t1: main + j * tail / (n - 1), tg: vt(s.nuc[j]) });
        // vocale dopo vocale senza consonanti: un piccolo stacco per sentire la sillaba nuova
        if (!s.on.length && s.legP) segs.push({ t0: s.t0 - 0.012, t1: s.t0 + 0.012, tg: vt(s.nuc[0], { av: 0.55 }) });
      }
      t = V1;
      s.co.forEach((p, j) => { cons(p, t, dCo[j], vowL, false, false, C[p].k === 'r' ? rTaps(false, false) : 0, j > 0, !s.legN && j === s.co.length - 1); t += dCo[j]; });
      // prima di una pausa la voce si spegne piano (sulla vocale o sulla consonante sonora finale)
      if (!s.legN) {
        const last = s.co.length ? s.co[s.co.length - 1] : null, lc = last && C[last];
        if (!last) segs.push({ t0: B, t1: B + 0.07, tg: s.hum ? { av: 0.85, F: C[s.nuc[0]].F.map(x => x * sc), B: [100, 280, 380], lp: 900, rel: 1 } : vt(vowL, { rel: 1 }) });
        else if ('nlg'.includes(lc.k)) segs.push({ t0: B, t1: B + 0.05, tg: { av: 0.6, F: lc.F.map(x => x * sc), lp: 1500, rel: 1 } });
      }
      s.notes.forEach((nt, j) => notes.push({ t0: j === 0 ? start : nt.t0, t1: nt.t1, midi: nt.midi }));
    });
    return { syls, segs, notes };
  }

  // ---------- la voce ----------
  // sorgente glottale: dente di sega con armoniche fino a 7,2 kHz (una tabella per ottava)
  const GLOT = [];
  function glot(b) {
    if (GLOT[b]) return GLOT[b];
    const N = 2048, t = new Float32Array(N + 1), K = Math.max(1, Math.floor(7200 / (55 * Math.pow(2, b + 1))));
    let pk = 0;
    for (let i = 0; i < N; i++) { let x = 0; for (let k = 1; k <= K; k++) x += Math.sin(2 * Math.PI * k * i / N) / k; t[i] = x; pk = Math.max(pk, Math.abs(x)); }
    for (let i = 0; i < N; i++) t[i] /= pk;
    t[N] = t[0];
    return (GLOT[b] = t);
  }
  function smooth(a, w) {
    const n = a.length, c = new Float64Array(n + 1), o = new Float32Array(n);
    for (let i = 0; i < n; i++) c[i + 1] = c[i] + a[i];
    for (let i = 0; i < n; i++) { const lo = Math.max(0, i - w), hi = Math.min(n, i + w + 1); o[i] = (c[hi] - c[lo]) / (hi - lo); }
    return o;
  }
  function fillGaps(a, def) {
    let last = -1;
    for (let i = 0; i <= a.length; i++) {
      if (i < a.length && isNaN(a[i])) continue;
      const v1 = i < a.length ? a[i] : NaN, v0 = last >= 0 ? a[last] : NaN;
      for (let j = last + 1; j < i; j++) a[j] = isNaN(v0) ? (isNaN(v1) ? def : v1) : isNaN(v1) ? v0 : v0 + (v1 - v0) * (j - last) / (i - last);
      last = i;
    }
  }
  // livelli: una vocale ha l'RMS del timbro «Voce»; consonanti e soffi sono tarati rispetto a lei
  const VREF = 0.035;
  // passa-banda con guadagno 1 al centro (per il rumore di s, f, sc e degli scoppi)
  function bp(fc, bw) {
    const w = 2 * Math.PI * Math.min(7600, fc) / RATE, Q = Math.max(0.4, fc / bw), al = Math.sin(w) / (2 * Q), a0 = 1 + al;
    return [al / a0, -2 * Math.cos(w) / a0, (1 - al) / a0];
  }
  // quanto rumore esce da quel filtro: serve a dare a ogni consonante il suo livello giusto, qualunque filtro abbia
  const NR = new Map();
  function noiseRms(fc, bw) {
    const key = Math.round(fc / 50) + '|' + Math.round(bw / 50);
    let r = NR.get(key);
    if (r) return r;
    const [b0, a1, a2] = bp(fc, bw);
    let x1 = 0, x2 = 0, y1 = 0, y2 = 0, sd = 12345, e = 0;
    for (let n = 0; n < 6000; n++) {
      sd ^= sd << 13; sd ^= sd >>> 17; sd ^= sd << 5;
      const x = (sd | 0) / 2147483648, y = b0 * (x - x2) - a1 * y1 - a2 * y2;
      x2 = x1; x1 = x; y2 = y1; y1 = y;
      if (n >= 1000) e += y * y;
    }
    r = Math.sqrt(e / 5000);
    NR.set(key, r);
    return r;
  }
  // canta una voce (eventi della parte: {start, dur, midi, lyric}) nella traccia buf; si ferma a pezzi (yield)
  // o: vib = profondità del vibrato in centesimi, hz = sua velocità, coro = tre cantori invece di uno
  function* render(buf, v, evs, spu, lang, o) {
    o = o || {};
    const P = plan(v, evs, spu, lang || 'it');
    const N = buf.length, NF = Math.ceil(N / FT) + 2, sc = FSC[v];
    const av = new Float32Array(NF), af = new Float32Array(NF), ah = new Float32Array(NF), vib = new Float32Array(NF);
    const fc = new Float32Array(NF).fill(NaN), fbw = new Float32Array(NF).fill(NaN), lp = new Float32Array(NF).fill(7000);
    const F = [0, 1, 2].map(() => new Float32Array(NF).fill(NaN)), B = [0, 1, 2].map(() => new Float32Array(NF).fill(NaN));
    const st = new Float32Array(NF).fill(NaN);
    const BV = v < 2 ? [120, 140, 190] : [90, 110, 160];
    for (const g of P.segs) {
      const a = Math.max(0, Math.round(g.t0 / FS)), b = Math.min(NF, Math.round(g.t1 / FS)), T = g.tg;
      for (let j = a; j < b; j++) {
        av[j] = T.rel ? T.av * (1 - (j - a) / Math.max(1, b - a)) : T.av;
        af[j] = T.af || 0; ah[j] = T.ah || 0; lp[j] = T.lp || 7000; vib[j] = T.vib || 0;
        if (T.af) { fc[j] = T.fc; fbw[j] = T.fbw; }
        if (T.F) for (let q = 0; q < 3; q++) F[q][j] = T.F[q];
        const bb = T.B || BV;
        for (let q = 0; q < 3; q++) B[q][j] = bb[q];
      }
    }
    for (const nt of P.notes) {
      const a = Math.max(0, Math.round(nt.t0 / FS)), b = Math.min(NF, Math.round(nt.t1 / FS));
      for (let j = a; j < b; j++) st[j] = nt.midi;
    }
    const dF = [500 * sc, 1450 * sc, 2500 * sc];
    F.forEach((x, q) => fillGaps(x, dF[q])); B.forEach((x, q) => fillGaps(x, BV[q]));
    fillGaps(fc, 4000); fillGaps(fbw, 3000); fillGaps(st, 60);
    // movimenti: formanti morbide (~30 ms), sonorità rapida a salire e un po' meno a scendere
    const Fs = F.map(x => smooth(smooth(x, 7), 7)), Bs = B.map(x => smooth(x, 3));
    const up = 1 - Math.exp(-FS / 0.004), dn = 1 - Math.exp(-FS / 0.008);
    let y = 0;
    for (let j = 0; j < NF; j++) { const x = av[j]; y += (x > y ? up : dn) * (x - y); av[j] = y; }
    const afs = smooth(af, 2), ahs = smooth(ah, 3), lps = smooth(lp, 5), sts = smooth(smooth(st, 10), 10), vibs = smooth(vib, 50);
    yield;
    // sintesi: la parte sonora (vb) e i rumori (nb) a parte, perché la sonora si porta poi al livello giusto
    const vb = new Float32Array(N), nb = new Float32Array(N);
    const F4v = F4[v], F5v = F5[v], vibRate = 2 * Math.PI * ((o.hz || 5.2) + 0.15 * v), vibDepth = o.vib == null ? 0.22 : o.vib / 100;
    // il coro: tre cantori un poco scordati tra loro (± 5 centesimi, con una lenta deriva), ognuno col suo vibrato
    const K = o.coro ? 3 : 1, det = K > 1 ? [-0.05, 0, 0.05] : [0], vr = K > 1 ? [0.96, 1, 1.04] : [1], vp = K > 1 ? [0, 2.1, 4.2] : [0];
    const phs = new Float64Array(K), dps = new Float64Array(K), drs = new Float64Array(K);
    for (let k = 0; k < K; k++) phs[k] = k * 0.37;
    const kt = 1 - Math.exp(-2 * Math.PI * (v < 2 ? 3200 : 2600) / RATE);   // voce morbida: meno acuti nella sorgente
    let seed = 0x9e3779b9 ^ (v * 7919), jit = 0, tl = 0;
    const s1 = new Float64Array(5), s2 = new Float64Array(5), h1 = new Float64Array(5), h2 = new Float64Array(5);
    const ra = new Float64Array(5), rb = new Float64Array(5), rc = new Float64Array(5);
    let lpS = 0, x1 = 0, x2 = 0, y1 = 0, y2 = 0;
    const res = (q, f, bw) => { const r = Math.exp(-Math.PI * bw / RATE); rc[q] = -r * r; rb[q] = 2 * r * Math.cos(2 * Math.PI * f / RATE); ra[q] = 1 - rb[q] - rc[q]; };
    const AH = 0.5;   // il soffio passa per le stesse formanti della voce
    for (let j = 0; j < NF - 1; j++) {
      const n0 = j * FT;
      if (n0 >= N) break;
      if ((j & 255) === 255) yield;
      if (av[j] + av[j + 1] + ahs[j] + ahs[j + 1] + afs[j] + afs[j + 1] < 1e-4 && Math.abs(s1[4]) + Math.abs(h1[4]) + Math.abs(lpS) + Math.abs(y1) < 1e-7) {
        s1.fill(0); s2.fill(0); h1.fill(0); h2.fill(0); lpS = tl = x1 = x2 = y1 = y2 = 0; continue;
      }
      // altezza: la nota, il vibrato e una piccola incertezza
      seed ^= seed << 13; seed ^= seed >>> 17; seed ^= seed << 5;
      jit = 0.98 * jit + 0.02 * ((seed >>> 0) / 4294967296 - 0.5) * 0.6;
      const tt = n0 / RATE, semi = sts[j] + vibDepth * vibs[j] * Math.sin(vibRate * tt) + jit;
      const hz = 440 * Math.pow(2, (semi - 69) / 12);
      for (let k = 0; k < K; k++) {
        if (K > 1) { seed ^= seed << 13; seed ^= seed >>> 17; seed ^= seed << 5; drs[k] = 0.995 * drs[k] + 0.005 * 0.1 * ((seed >>> 0) / 4294967296 - 0.5); }
        const sk = K > 1 ? sts[j] + det[k] + drs[k] + vibDepth * vibs[j] * Math.sin(vibRate * vr[k] * tt + vp[k]) + jit : semi;
        dps[k] = 440 * Math.pow(2, (sk - 69) / 12) / RATE;
      }
      const tab = glot(Math.max(0, Math.min(7, Math.floor(Math.log2(hz / 55)))));
      // formanti di questo fotogramma (la prima non sotto la nota: i soprani acuti la alzano, come fanno i cantanti)
      res(0, av[j] > 0.3 ? Math.max(Fs[0][j], 1.1 * hz) : Fs[0][j], Bs[0][j]); res(1, Fs[1][j], Bs[1][j]); res(2, Fs[2][j], Bs[2][j]);
      res(3, F4v, 250); res(4, F5v, 300);
      const [b0, a1, a2] = bp(fc[j], fbw[j]), fg = VREF / noiseRms(fc[j], fbw[j]);
      const lk = 1 - Math.exp(-2 * Math.PI * lps[j] / RATE);
      const a0 = av[j], d0 = av[j + 1] - a0, hh0 = ahs[j], dh = ahs[j + 1] - hh0, q0 = afs[j] * fg, dq = afs[j + 1] * fg - q0;
      for (let s = 0, n = n0; s < FT && n < N; s++, n++) {
        const u = s / FT, a = a0 + d0 * u, h = hh0 + dh * u, fq = q0 + dq * u;
        let src = 0;
        for (let k = 0; k < K; k++) {
          let ph = phs[k] + dps[k]; if (ph >= 1) ph -= 1; phs[k] = ph;
          const pi = ph * 2048, i0 = pi | 0;
          src += tab[i0] + (tab[i0 + 1] - tab[i0]) * (pi - i0);
        }
        tl += kt * (src / K - tl);
        seed ^= seed << 13; seed ^= seed >>> 17; seed ^= seed << 5;
        const nz = (seed | 0) / 2147483648;
        let x = a * tl, w = h * nz;
        for (let q = 0; q < 5; q++) {
          const yq = ra[q] * x + rb[q] * s1[q] + rc[q] * s2[q]; s2[q] = s1[q]; s1[q] = yq; x = yq;
          const wq = ra[q] * w + rb[q] * h1[q] + rc[q] * h2[q]; h2[q] = h1[q]; h1[q] = wq; w = wq;
        }
        lpS += lk * (x - lpS);
        const yf = b0 * (nz - x2) - a1 * y1 - a2 * y2; x2 = x1; x1 = nz; y2 = y1; y1 = yf;
        vb[n] = 0.016 * lpS;   // circa al livello giusto già prima della taratura
        nb[n] = fq * yf + AH * VREF * w;
      }
    }
    yield;
    // la parte sonora al suo livello: si confronta l'energia di ogni tratto con quella voluta (sonorità × VREF),
    // così una nota non esplode quando un'armonica cade su una formante
    const E = new Float64Array(NF + 1), T = new Float64Array(NF + 1);
    for (let j = 0; j < NF; j++) {
      let e = 0; const a = j * FT, z = Math.min(N, a + FT);
      for (let n = a; n < z; n++) e += vb[n] * vb[n];
      E[j + 1] = E[j] + e; T[j + 1] = T[j] + av[j] * av[j] * VREF * VREF * (z - a);
    }
    const gn = new Float32Array(NF), W = 8;
    for (let j = 0; j < NF; j++) {
      const lo = Math.max(0, j - W), hi = Math.min(NF, j + W + 1), e = E[hi] - E[lo], t = T[hi] - T[lo];
      gn[j] = t < 1e-9 * (hi - lo) * FT || e < 1e-14 ? NaN : Math.min(30, Math.max(0.05, Math.sqrt(t / e)));
    }
    fillGaps(gn, 1);
    const gs = smooth(gn, 5);
    for (let n = 0; n < N; n++) {
      const jf = n / FT, j = jf | 0, g = gs[j] + ((gs[j + 1] ?? gs[j]) - gs[j]) * (jf - j);
      buf[n] += g * vb[n] + nb[n];
    }
    return P.notes.length;
  }

  S.sing = { render, detect, word, _plan: plan, _g2pIt: g2pIt, _enRules: enRules };
})(globalThis.SATB = globalThis.SATB || {});
