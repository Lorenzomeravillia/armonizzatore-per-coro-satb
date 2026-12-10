/* Sillabazione automatica dell'italiano, per il testo sotto le note: dal testo scritto normalmente al testo
   diviso in sillabe nel formato del testo sillabato (A-mo-re, che_il). Regole, non un dizionario: fa la gran
   parte del lavoro, i casi dubbi (mi-o o mio, pa-u-ra) li sistema chi scrive. Le parole che hanno già un
   trattino, un _ o un * restano come sono: si può ridividere un testo già corretto a metà. */
(function (S) {
  const VOW = 'aeiouyàèéìíòóùúâêîôûäëïöü';
  const isV = c => !!c && VOW.includes(c);
  // i, u senza accento: si appoggiano alla vocale vicina (dittongo); a, e, o e le vocali accentate sono forti
  const weak = c => c === 'i' || c === 'u' || c === 'y';
  const DIER = 'äëïöü';
  const ACC = 'àèéìíòóùú';
  // sempre una sillaba sola, anche se le regole direbbero altro
  const UNA = new Set(['ciao']);
  const LETTER = /[a-zà-öø-ÿ]/i;
  const APO = /['’]/;

  // gruppi di consonanti con cui può cominciare una sillaba (dentro la parola)
  const ONSET = new Set(('b c d f g h j k l m n p q r s t v w x z bl br cl cr dr fl fr gl gr pl pr tr vr ch gh gn ' +
    'sb sc sd sf sg sl sm sn sp st sv sbr scr sdr sfr sgr spr str spl scl sch sgh chr').split(' '));
  // quante consonanti del gruppo restano alla sillaba prima
  function cut(cl) {
    const n = cl.length;
    if (n < 2) return 0;
    // doppie e cq si dividono: ter-ra, mac-chi-ne, ac-qua
    for (let i = 0; i + 1 < n; i++) if (cl[i] === cl[i + 1] || (cl[i] === 'c' && cl[i + 1] === 'q')) return i + 1;
    for (let k = 0; k < n; k++) if (ONSET.has(cl.slice(k))) return k;
    return n - 1;
  }
  // parole con la i (o la u) accentata prima dell'ultima vocale: due sillabe dove le regole ne vedrebbero una
  const HIATO = new Set(('paura luigi maria lucia poesia fantasia allegria malinconia follia armonia melodia nostalgia ' +
    'gelosia magia bugia compagnia simpatia energia sinfonia pazzia osteria galleria polizia eresia frenesia ' +
    'cortesia borghesia agonia ironia utopia scia spia addio oblio pendio brusio mormorio fruscio leggio restio ' +
    'natio desio luccichio scintillio gorgoglio fantasie poesie bugie follie magie gelosie melodie armonie').split(' '));
  const HIATO_END = ['grafia', 'logia', 'sofia', 'fonia', 'patia', 'nomia', 'mania', 'crazia', 'terapia'];
  const plain = w => w.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');

  // una parola (lettere ed eventuali apostrofi interni) → le sue sillabe.
  // fine: la parola chiude una frase (prima di una virgola, di un punto o di un a capo): mio, via, Dio vanno in due
  function parola(word, fine) {
    const idx = [], low = [];
    for (let i = 0; i < word.length; i++) {
      if (APO.test(word[i])) continue;
      idx.push(i); low.push(word[i].toLowerCase());
    }
    const s = low.join(''), n = s.length;
    // dove una vocale si stacca dalla vocale prima (iato)
    const split = new Set();
    let runs = [];
    for (let i = 0; i < n;) {
      if (!isV(s[i])) { i++; continue; }
      let j = i;
      while (j + 1 < n && isV(s[j + 1])) j++;
      runs.push([i, j]);
      for (let k = i; k < j; k++) {
        const x = s[k], y = s[k + 1];
        let sp;
        if (DIER.includes(x) || DIER.includes(y)) sp = true;
        else if (weak(x)) sp = false; // pia-no, que-sto, suo-no, lui
        else if (weak(y)) sp = isV(s[k + 2]); // mai, poi, pau-sa; ma a-iu-to, no-ia
        else sp = true; // po-e-ta, le-o-ne, fan-ta-sì-a
        if (sp) split.add(k + 1);
      }
      i = j + 1;
    }
    const pw = plain(word.replace(/['’]/g, ''));
    if (UNA.has(pw)) return [word];
    const lastPair = () => { for (let r = runs.length - 1; r >= 0; r--) if (runs[r][1] > runs[r][0]) return runs[r]; return null; };
    if (HIATO.has(pw) || HIATO_END.some(e => pw.endsWith(e) && pw.length > e.length + 1)) {
      const r = lastPair();
      if (r) split.add(r[1]);
    } else if (fine && runs.length === 1 && runs[0][1] === runs[0][0] + 1) {
      // mio, mia, tuo, via, Dio, sia, io in fondo alla frase: la i (u) porta l'accento
      const [a, b] = runs[0], pre = s.slice(0, a);
      // (non più, può: l'accento scritto dice che la i fa da appoggio)
      if (weak(s[a]) && s[a] !== 'y' && !weak(s[b]) && !ACC.includes(s[b]) && !/(c|g|sc|gl|q)$/.test(pre)) split.add(b);
    }
    // i nuclei (vocali della stessa sillaba) e le consonanti tra un nucleo e l'altro
    const nuclei = [];
    for (const [a, b] of runs) {
      let st = a;
      for (let k = a + 1; k <= b; k++) if (split.has(k)) { nuclei.push([st, k - 1]); st = k; }
      nuclei.push([st, b]);
    }
    if (nuclei.length < 2) return [word];
    const starts = [0];
    for (let q = 1; q < nuclei.length; q++) {
      const from = nuclei[q - 1][1] + 1, to = nuclei[q][0];
      starts.push(from + cut(s.slice(from, to)));
    }
    // dalle posizioni nelle lettere a quelle nella parola (gli apostrofi restano dove sono: l'a-mo-re, del-l'uo-mo)
    const out = [];
    for (let q = 0; q < starts.length; q++) {
      const a = q === 0 ? 0 : idx[starts[q]], b = q + 1 < starts.length ? idx[starts[q + 1]] : word.length;
      out.push(word.slice(a, b));
    }
    return out;
  }

  // il testo intero: le parole senza segni diventano A-mo-re; sinalefe: la vocale in fondo a una parola e quella
  // all'inizio della seguente (anche con l'h: ci_ho) vanno sulla stessa nota (gli_ul-ti-mi, che_il), non oltre
  // la punteggiatura o l'a capo
  function testo(text, opt) {
    const sinalefe = !(opt && opt.sinalefe === false);
    const parts = String(text || '').split(/(\s+)/);
    const toks = [];
    for (let i = 0; i < parts.length; i++) {
      const p = parts[i];
      if (i % 2 === 1 || p === '') { toks.push({ sep: p }); continue; }
      // già diviso a mano, o non una parola: resta com'è
      const m = /^([^a-zà-öø-ÿ]*?)((?:[a-zà-öø-ÿ]+['’])*[a-zà-öø-ÿ]+)([^a-zà-öø-ÿ]*)$/i.exec(p);
      if (/[-_*~‿|\\]/.test(p) || !m || /\d/.test(p)) { toks.push({ raw: p }); continue; }
      toks.push({ lead: m[1], core: m[2], trail: m[3] });
    }
    // fine frase: punteggiatura dopo la parola, a capo, fine del testo
    for (let i = 0; i < toks.length; i++) {
      const t = toks[i];
      if (!t.core) continue;
      let fine = /[,.;:!?…»”"]/.test(t.trail);
      if (!fine) {
        const nx = toks.slice(i + 1).find(x => !('sep' in x) || /\n/.test(x.sep));
        fine = !nx || ('sep' in nx);
      }
      t.syl = parola(t.core, fine);
    }
    let out = '';
    for (let i = 0; i < toks.length; i++) {
      const t = toks[i];
      if ('sep' in t) { out += t.sep; continue; }
      if (t.raw != null) { out += t.raw; continue; }
      out += t.lead + t.syl.join('-') + t.trail;
      const sp = toks[i + 1], nx = toks[i + 2];
      if (sinalefe && sp && 'sep' in sp && sp.sep && !/\n/.test(sp.sep) && nx && nx.core && !t.trail && !nx.lead) {
        const last = plain(t.core.slice(-1)), first = plain(nx.core).replace(/^h(?=[aeiou])/, '')[0];
        if (isV(last) && isV(first)) { out += '_'; i++; }
      }
    }
    return out;
  }

  S.sillabe = { parola, testo };
})(globalThis.SATB = globalThis.SATB || {});
