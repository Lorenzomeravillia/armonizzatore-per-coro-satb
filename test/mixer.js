// Prova del Mixer e delle basi per provare a casa, con la pagina servita via HTTP (così gli MP3 si
// codificano nei worker, come sul sito): volumi e timbri che arrivano al sintetizzatore e restano dopo
// un ricaricamento, una base sola e tutte e 12, lo ZIP scaricato e ogni MP3 controllato con ffprobe
// (16 kHz, mono, 64 kbit/s, durata, titolo), il clic d'attacco, l'ascolto di prova, le basi vecchie
// dopo un cambio del brano, Annulla; al telefono la disposizione. Esce con 1 se qualcosa non va.
const { chromium, devices } = require('playwright');
const http = require('http');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');
const sleep = ms => new Promise(r => setTimeout(r, ms));
const ROOT = path.resolve(__dirname, '..');
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.json': 'application/json', '.txt': 'text/plain', '.webmanifest': 'application/manifest+json' };
let bad = 0;
const check = (ok, what) => { if (!ok) { bad++; console.log('ERRORE', what); } };

function serve() {
  const srv = http.createServer((req, res) => {
    const u = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    const f = path.join(ROOT, u === '/' ? 'index.html' : u);
    if (!f.startsWith(ROOT) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); res.end(); return; }
    res.writeHead(200, { 'Content-Type': TYPES[path.extname(f)] || 'application/octet-stream' });
    fs.createReadStream(f).pipe(res);
  });
  return new Promise(r => srv.listen(0, '127.0.0.1', () => r(srv)));
}
async function open(browser, url, ctxOpts, errs) {
  const ctx = await browser.newContext(Object.assign({ acceptDownloads: true }, ctxOpts));
  const page = await ctx.newPage();
  page.on('pageerror', e => errs.push('pageerror: ' + e.message));
  page.on('console', m => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errs.push(m.text()); });
  await page.route(/fonts\.(googleapis|gstatic)\.com/, r => r.abort());
  await page.goto(url);
  await page.evaluate(() => localStorage.clear());
  await page.reload(); await sleep(1300);
  return { ctx, page };
}
const mixState = page => page.evaluate(() => ({
  vol: SATB._synth.vol.map(x => +x.toFixed(4)), tim: SATB._synth.tim.slice(),
  sel: [0, 1, 2, 3].map(i => +document.getElementById('mxt' + i).value),
  pct: [0, 1, 2, 3].map(i => +document.getElementById('mxv' + i).value),
  out: [...document.querySelectorAll('#mixer output')].map(o => o.textContent),
}));
const slide = (page, i, v) => page.evaluate(([i, v]) => { const r = document.getElementById('mxv' + i); r.value = String(v); r.dispatchEvent(new Event('input', { bubbles: true })); }, [i, v]);
const setChecks = (page, types, voices) => page.evaluate(([types, voices]) => {
  const set = (id, on) => { const c = document.getElementById(id); if (c.checked !== on) c.click(); };
  types.forEach((on, k) => set('bt' + k, on)); voices.forEach((on, v) => set('bv' + v, on));
}, [types, voices]);
async function make(page) {
  const t0 = Date.now();
  await page.click('#bGo');
  await page.waitForSelector('#bOut:not([hidden])', { timeout: 120000 });
  return Date.now() - t0;
}
const probe = f => JSON.parse(execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'stream=sample_rate,channels,bit_rate,codec_name:format=duration:format_tags=title,artist,album', '-of', 'json', f]).toString());

(async () => {
  const srv = await serve();
  const URL0 = 'http://127.0.0.1:' + srv.address().port + '/index.html';
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'basi-'));
  const browser = await chromium.launch();
  try {
    // ---------- computer ----------
    {
      const errs = [];
      const { ctx, page } = await open(browser, URL0, { viewport: { width: 1360, height: 900 } }, errs);
      await page.click('#tbMix'); await sleep(400);
      check(await page.isVisible('#pnMix'), 'la scheda Mixer non si apre');
      check(await page.evaluate(() => document.querySelectorAll('#mixer .mxrow').length) === 4, 'righe del mixer');
      check(await page.evaluate(() => [...document.querySelectorAll('#mixer select')].every(s => s.options.length === 7)), 'timbri nella tendina');
      let m = await mixState(page);
      check(m.vol.join() === '0.9,0.75,0.75,0.85' && m.tim.join() === '0,0,0,0' && m.out.join() === '100%,100%,100%,100%', 'mixer all\'inizio ' + JSON.stringify(m));
      // volume: arriva al sintetizzatore
      await slide(page, 1, 50); await sleep(300);
      m = await mixState(page);
      check(m.vol[1] === 0.375 && m.out[1] === '50%', 'volume dei contralti al 50% ' + JSON.stringify(m));
      // timbro di una voce
      await page.selectOption('#mxt2', '4'); await sleep(200);
      m = await mixState(page);
      check(m.tim.join() === '0,0,4,0', 'timbro dei tenori ' + m.tim);
      // un timbro diverso per voce, poi l'ascolto (con i timbri) parte senza errori
      await page.click('#mixDistinct'); await sleep(200);
      m = await mixState(page);
      check(m.tim.join() === '2,3,4,1' && m.sel.join() === '2,3,4,1', 'un timbro diverso per voce ' + JSON.stringify(m));
      await page.click('#play'); await sleep(1200);
      check(await page.evaluate(() => SATB._synth.playing), 'l\'ascolto con i timbri non parte');
      // cambiare timbro mentre si ascolta: riprende da lì
      await page.selectOption('#mxt0', '5'); await sleep(800);
      check(await page.evaluate(() => SATB._synth.playing && SATB._synth.tim[0] === 5), 'cambio di timbro durante l\'ascolto');
      await page.click('#play'); await sleep(300);
      // dopo un ricaricamento il mixer è com'era
      await slide(page, 0, 120); await sleep(900);
      await page.reload(); await sleep(1300);
      await page.click('#tbMix'); await sleep(300);
      m = await mixState(page);
      check(m.pct.join() === '120,50,100,100' && m.tim.join() === '5,3,4,1' && m.sel.join() === '5,3,4,1' && Math.abs(m.vol[0] - 1.08) < 1e-6, 'mixer dopo il ricaricamento ' + JSON.stringify(m));
      // come all'inizio
      await page.click('#mixReset'); await sleep(200);
      m = await mixState(page);
      check(m.pct.join() === '100,100,100,100' && m.tim.join() === '0,0,0,0' && m.vol.join() === '0.9,0.75,0.75,0.85', 'come all\'inizio ' + JSON.stringify(m));

      // ---------- il suono: riverbero, ambiente, vibrato, vocale, coro ----------
      const fxState = () => page.evaluate(() => ({
        fx: Object.assign({}, SATB.Synth.FX),
        ui: { rev: +document.getElementById('fxRev').value, revO: document.getElementById('fxRevO').textContent, room: +document.getElementById('fxRoom').value, vib: +document.getElementById('fxVib').value, vibO: document.getElementById('fxVibO').textContent, hz: +document.getElementById('fxVibHz').value, vowel: document.getElementById('fxVowel').value, coro: document.getElementById('fxCoro').checked },
      }));
      let f = await fxState();
      check(JSON.stringify(f.fx) === JSON.stringify({ rev: 30, room: 1, vib: 40, vibHz: 5.5, coro: true, vowel: 'o' }) && f.ui.rev === 30 && f.ui.revO === '30%' && f.ui.room === 1 && f.ui.vib === 40 && f.ui.hz === 5.5 && f.ui.vowel === 'o' && f.ui.coro, 'suono all\'inizio ' + JSON.stringify(f));
      const range = (id, v, ev) => page.evaluate(([id, v, ev]) => { const r = document.getElementById(id); r.value = String(v); for (const e of ev) r.dispatchEvent(new Event(e, { bubbles: true })); }, [id, v, ev]);
      // riverbero durante l'ascolto: si rimescola senza ricalcolare le voci e continua a suonare, in stereo
      await page.click('#play'); await sleep(1500);
      const tr0 = await page.evaluate(() => { window._tr = SATB._synth.track; return SATB._synth.playing; });
      await range('fxRev', 70, ['input']); await sleep(600);
      await page.selectOption('#fxRoom', '2'); await sleep(500);
      f = await fxState();
      const st1 = await page.evaluate(() => ({ playing: SATB._synth.playing, same: SATB._synth.track === window._tr }));
      check(tr0 && st1.playing && st1.same && f.fx.rev === 70 && f.fx.room === 2 && f.ui.revO === '70%', 'riverbero e ambiente durante l\'ascolto ' + JSON.stringify([st1, f]));
      const head = await page.evaluate(async () => { const ab = await (await fetch(SATB._synth.el.src)).arrayBuffer(), d = new DataView(ab); return { ch: d.getUint16(22, true), rate: d.getUint32(24, true) }; });
      check(head.ch === 2 && head.rate === 16000, 'l\'ascolto non è in stereo ' + JSON.stringify(head));
      // il vibrato ricalcola le voci (quando il dito si ferma) e riprende dallo stesso punto
      await range('fxVib', 70, ['input']); await sleep(300);
      check((await fxState()).fx.vib === 40 && (await fxState()).ui.vibO === '70%', 'il vibrato cambia prima che il dito si fermi');
      await range('fxVib', 70, ['change']); await sleep(1500);
      const st2 = await page.evaluate(() => ({ playing: SATB._synth.playing, same: SATB._synth.track === window._tr, vib: SATB.Synth.FX.vib }));
      check(st2.playing && !st2.same && st2.vib === 70, 'vibrato durante l\'ascolto ' + JSON.stringify(st2));
      await page.click('#play'); await sleep(300);
      await page.selectOption('#fxVibHz', '6.5'); await page.selectOption('#fxVowel', 'a'); await page.click('#fxCoro'); await sleep(400);
      f = await fxState();
      check(f.fx.vibHz === 6.5 && f.fx.vowel === 'a' && f.fx.coro === false, 'velocità, vocale e coro ' + JSON.stringify(f.fx));
      // dopo un ricaricamento il suono è com'era, poi «Come all'inizio» lo riporta all'inizio
      await sleep(400); await page.reload(); await sleep(1300); await page.click('#tbMix'); await sleep(300);
      f = await fxState();
      check(JSON.stringify(f.fx) === JSON.stringify({ rev: 70, room: 2, vib: 70, vibHz: 6.5, coro: false, vowel: 'a' }) && f.ui.rev === 70 && f.ui.room === 2 && f.ui.vib === 70 && f.ui.hz === 6.5 && f.ui.vowel === 'a' && !f.ui.coro, 'suono dopo il ricaricamento ' + JSON.stringify(f));
      if (process.env.SHOT) { await page.evaluate(() => document.getElementById('mxFx').scrollIntoView({ block: 'center' })); await page.screenshot({ path: path.join(__dirname, 'shot-mixer-suono.png') }); }
      await page.click('#mixReset'); await sleep(300);
      f = await fxState();
      check(JSON.stringify(f.fx) === JSON.stringify({ rev: 30, room: 1, vib: 40, vibHz: 5.5, coro: true, vowel: 'o' }) && f.ui.rev === 30 && f.ui.coro, 'suono come all\'inizio ' + JSON.stringify(f));

      // ---------- basi: una sola ----------
      check(/Crea 12 basi MP3/.test(await page.textContent('#bGo')), 'pulsante con 12 basi: ' + await page.textContent('#bGo'));
      check(/Circa \d+,\d MB per file, \d+ secondi/.test(await page.textContent('#bNote')), 'stima del peso: ' + await page.textContent('#bNote'));
      await setChecks(page, [true, false, false], [false, false, false, true]);
      check(/Crea 1 base MP3/.test(await page.textContent('#bGo')), 'pulsante con 1 base: ' + await page.textContent('#bGo'));
      await setChecks(page, [false, false, false], [false, false, false, true]);
      check(await page.evaluate(() => document.getElementById('bGo').disabled) && /almeno un tipo/.test(await page.textContent('#bNote')), 'nessun tipo scelto');
      await setChecks(page, [true, false, false], [false, false, false, true]);
      let ms = await make(page);
      check(await page.evaluate(() => SATB.mp3._mode()) === 'worker', 'gli MP3 non si codificano nei worker: ' + await page.evaluate(() => SATB.mp3._mode()));
      check(/^1 base pronta \(\d+,\d MB in tutto, 64 kbit\/s\)\.$/.test(await page.textContent('#bOut .hint')), 'riepilogo di una base: ' + await page.textContent('#bOut .hint'));
      check(await page.evaluate(() => document.querySelectorAll('#bOut .bfile').length) === 1, 'una riga per una base');
      console.log('una base in ' + ms + ' ms');

      // ---------- basi: tutte e 12 ----------
      await setChecks(page, [true, true, true], [true, true, true, true]);
      const secs = +(await page.textContent('#bNote')).match(/(\d+) secondi/)[1];
      ms = await make(page);
      const out = await page.evaluate(() => ({
        hint: document.querySelector('#bOut .hint').textContent,
        rows: [...document.querySelectorAll('#bOut .bfile span')].map(s => s.firstChild.textContent),
        groups: [...document.querySelectorAll('#bOut h4')].map(h => h.textContent),
        btns: [...document.querySelectorAll('#bOut .bacts button')].map(b => b.textContent),
        go: document.getElementById('bGo').textContent, toast: document.getElementById('toast') && document.getElementById('toast').textContent,
      }));
      check(/^12 basi pronte/.test(out.hint), 'riepilogo di 12 basi: ' + out.hint);
      check(out.groups.join() === 'Soprani,Contralti,Tenori,Bassi', 'gruppi per voce: ' + out.groups);
      check(out.rows.length === 12 && out.rows.slice(0, 3).join('|') === '1 · Impara la parte|2 · Prova con la guida|3 · Prova senza guida', 'righe delle basi: ' + out.rows.slice(0, 3));
      check(out.btns.includes('Scarica tutte (ZIP)'), 'pulsante ZIP: ' + out.btns);
      check(/Crea 12 basi MP3/.test(out.go), 'il pulsante non torna com\'era: ' + out.go);
      console.log('12 basi in ' + ms + ' ms, ' + out.hint);

      // ascolto di prova: parte e si ferma, e ferma l'ascolto del brano
      await page.click('#bOut .bfile .bp'); await sleep(600);
      check(await page.evaluate(() => document.querySelector('#bOut .bp').getAttribute('aria-pressed')) === 'true', 'l\'ascolto di prova non parte');
      await page.click('#bOut .bfile .bp'); await sleep(200);
      check(await page.evaluate(() => document.querySelector('#bOut .bp').getAttribute('aria-pressed')) === 'false', 'l\'ascolto di prova non si ferma');

      // lo ZIP: 12 MP3 con il nome giusto, ognuno controllato
      const dlP = page.waitForEvent('download', { timeout: 15000 });
      await page.click('#bOut .bacts button:has-text("ZIP")');
      const dl = await dlP;
      const zip = path.join(tmp, dl.suggestedFilename());
      await dl.saveAs(zip);
      check(/-basi\.zip$/.test(dl.suggestedFilename()), 'nome dello ZIP: ' + dl.suggestedFilename());
      const dir = path.join(tmp, 'zip'); fs.mkdirSync(dir);
      execFileSync('unzip', ['-q', zip, '-d', dir]);
      const files = fs.readdirSync(dir).sort();
      check(files.length === 12, 'file nello ZIP: ' + files.length);
      const durs = [];
      for (const f of files) {
        const m2 = f.match(/^(.+) - (Soprani|Contralti|Tenori|Bassi) - ([123]) (Impara la parte|Prova con la guida|Prova senza guida)\.mp3$/);
        check(m2, 'nome del file: ' + f);
        const p = probe(path.join(dir, f)), s = p.streams[0], tags = p.format.tags || {};
        check(s.codec_name === 'mp3' && +s.sample_rate === 16000 && s.channels === 1 && +s.bit_rate === 64000, 'formato di ' + f + ': ' + JSON.stringify(s));
        const d = +p.format.duration; durs.push(d);
        check(Math.abs(d - secs) <= 1.5, 'durata di ' + f + ': ' + d + ' invece di ~' + secs);
        if (m2) check(tags.title === m2[1] + ' – ' + m2[2] + ' – ' + m2[3] + ' ' + m2[4] && tags.artist === m2[2] && tags.album === m2[1], 'titolo ID3 di ' + f + ': ' + JSON.stringify(tags));
      }
      check(Math.max(...durs) - Math.min(...durs) < 0.1, 'durate diverse tra le basi');
      // il clic d'attacco: silenzio, poi un colpo verso 0,25 s, prima della musica
      const one = files.find(f => /Bassi - 3/.test(f));
      const raw = execFileSync('ffmpeg', ['-v', 'error', '-i', path.join(dir, one), '-t', '2', '-f', 's16le', '-ac', '1', '-ar', '16000', '-']);
      const pcm = new Int16Array(raw.buffer, raw.byteOffset, raw.length >> 1);
      let pre = 0, clk = 0;
      for (let i = 0; i < 3000; i++) pre = Math.max(pre, Math.abs(pcm[i]));
      for (let i = 3600; i < 5600; i++) clk = Math.max(clk, Math.abs(pcm[i]));
      check(pre < 600 && clk > 5000, 'clic d\'attacco: prima ' + pre + ', clic ' + clk);
      console.log('ZIP: ' + files.length + ' MP3, ' + durs[0].toFixed(1) + ' s ciascuno, ' + (fs.statSync(zip).size / 1e6).toFixed(1) + ' MB');

      // un file solo: Scarica (qui il browser non ha la condivisione)
      const shareBtn = await page.textContent('#bOut .bfile .btn');
      if (shareBtn === 'Scarica') {
        const d1P = page.waitForEvent('download', { timeout: 15000 });
        await page.click('#bOut .bfile .btn');
        const d1 = await d1P;
        check(/ - Soprani - 1 Impara la parte\.mp3$/.test(d1.suggestedFilename()), 'nome del file scaricato: ' + d1.suggestedFilename());
      } else check(shareBtn === 'Condividi', 'pulsante del file: ' + shareBtn);

      // il brano cambia: le basi restano ma si dice che sono vecchie
      await page.evaluate(() => { const t = document.getElementById('tempo'); t.value = String(+t.value + 8); t.dispatchEvent(new Event('change', { bubbles: true })); });
      await sleep(500);
      check(/Il brano è cambiato/.test(await page.textContent('#bNote')) && await page.evaluate(() => document.getElementById('bOut').classList.contains('stale')), 'basi vecchie non segnalate: ' + await page.textContent('#bNote'));

      // Annulla: niente basi, il pulsante torna, si può rifare
      await page.click('#bGo'); await sleep(250);
      check(await page.isVisible('#bProg'), 'barra di avanzamento');
      await page.click('#bStop');
      await page.waitForSelector('#bProg', { state: 'hidden', timeout: 20000 });
      check(await page.evaluate(() => document.getElementById('bOut').hidden) && /Annullato/.test(await page.textContent('#bNote')) && /Crea 12 basi/.test(await page.textContent('#bGo')), 'dopo Annulla: ' + await page.textContent('#bNote'));
      await setChecks(page, [false, false, true], [true, false, false, false]);
      await make(page);
      check(await page.evaluate(() => document.querySelectorAll('#bOut .bfile').length) === 1 && !(await page.evaluate(() => document.getElementById('bOut').classList.contains('stale'))), 'una base dopo Annulla');

      // ---------- le parole cantate ----------
      check(await page.evaluate(() => document.getElementById('mxSing').hidden), 'la lingua si vede senza voci che cantano');
      await page.selectOption('#mxt0', '6'); await sleep(300);
      check(await page.isVisible('#mxSing') && await page.textContent('#mixLang option') === 'Automatica (inglese)', 'lingua riconosciuta: ' + await page.textContent('#mixLang option'));
      check(/Cantano le parole: soprani\./.test(await page.textContent('#mxSingNote')), 'nota sul canto: ' + await page.textContent('#mxSingNote'));
      const sung = () => page.evaluate(() => { const s = SATB._synth, tr = s.ready(SATB._synth.track.voices, SATB._synth.track.tempo); return { tim: tr.tim.join(), lang: tr.lang, stem: !!tr.stems[0] }; });
      let sg = await sung();
      check(sg.tim === '6,0,0,0' && sg.lang === 'en' && sg.stem, 'soprani che cantano in inglese ' + JSON.stringify(sg));
      await page.click('#play'); await sleep(1500);
      check(await page.evaluate(() => SATB._synth.playing), 'l\'ascolto con le parole non parte');
      await page.selectOption('#mixLang', 'it'); await sleep(900);
      check(await page.evaluate(() => SATB._synth.playing && SATB._synth.lang === 'it'), 'cambio di lingua durante l\'ascolto');
      await page.click('#play'); await sleep(300);
      sg = await sung();
      check(sg.lang === 'it', 'lingua scelta a mano ' + JSON.stringify(sg));
      await page.click('#mixSing'); await sleep(300);
      m = await mixState(page);
      check(m.tim.join() === '6,6,6,6' && m.sel.join() === '6,6,6,6', 'tutte cantano le parole ' + JSON.stringify(m));
      check(/soprani, contralti, tenori, bassi/.test(await page.textContent('#mxSingNote')), 'nota con tutte le voci: ' + await page.textContent('#mxSingNote'));
      await sleep(700);   // le preferenze si salvano poco dopo
      await page.reload(); await sleep(1300);
      await page.click('#tbMix'); await sleep(300);
      check(await page.inputValue('#mixLang') === 'it' && (await mixState(page)).tim.join() === '6,6,6,6', 'parole e lingua dopo il ricaricamento');
      // una base con le parole cantate
      await setChecks(page, [true, false, false], [false, true, false, false]);
      ms = await make(page);
      check(await page.evaluate(() => document.querySelectorAll('#bOut .bfile').length) === 1, 'una base con le parole');
      console.log('base con le parole in ' + ms + ' ms');
      await page.click('#mixReset'); await sleep(300);
      check(await page.evaluate(() => document.getElementById('mxSing').hidden && SATB._synth.tim.join() === '0,0,0,0'), 'come all\'inizio, senza parole');
      check(!errs.length, 'errori nella pagina (computer): ' + errs.join(' | '));
      await ctx.close();
    }
    // ---------- telefono ----------
    {
      const errs = [];
      const { ctx, page } = await open(browser, URL0, devices['iPhone 13'], errs);
      await page.click('#tbMix'); await sleep(600);
      const lay = await page.evaluate(() => {
        const p = document.getElementById('pnMix');
        const rows = [...document.querySelectorAll('#mixer .mxrow')].map(r => Math.round(r.getBoundingClientRect().height));
        const chips = [...document.querySelectorAll('#bVoices input')].map(c => Math.round(c.getBoundingClientRect().width));
        const sel = document.getElementById('mxt0').getBoundingClientRect(), rr = document.getElementById('mxv0').getBoundingClientRect();
        return { over: p.scrollWidth - p.clientWidth, rows, chips, oneRow: Math.abs((sel.top + sel.bottom) / 2 - (rr.top + rr.bottom) / 2) < 6, font: parseFloat(getComputedStyle(document.getElementById('mxt0')).fontSize) };
      });
      check(lay.over <= 1, 'il pannello esce di lato al telefono: ' + lay.over);
      check(lay.rows.every(h => h <= 56) && lay.oneRow, 'righe del mixer su una riga al telefono: ' + lay.rows);
      check(lay.chips.every(w => w >= 16), 'caselle delle voci schiacciate: ' + lay.chips);
      check(lay.font >= 16, 'tendina del timbro sotto i 16 px (lo zoom di iOS): ' + lay.font);
      // il suono al telefono: righe su una riga, tendine a 16 px, niente che esce di lato (anche a 320 px)
      for (const w of [390, 320]) {
        await page.setViewportSize({ width: w, height: 760 }); await sleep(300);
        const fl = await page.evaluate(() => {
          const p = document.getElementById('pnMix'), box = document.getElementById('mxFx');
          const rows = [...box.querySelectorAll('.mxrow')].map(r => Math.round(r.getBoundingClientRect().height));
          const fonts = [...box.querySelectorAll('select')].map(x => parseFloat(getComputedStyle(x).fontSize));
          const wide = [...box.querySelectorAll('*')].some(e => e.getBoundingClientRect().right > p.getBoundingClientRect().right + 1);
          return { over: p.scrollWidth - p.clientWidth, rows, fonts, wide };
        });
        check(fl.over <= 1 && !fl.wide, 'il suono esce di lato a ' + w + ' px: ' + JSON.stringify(fl));
        check(fl.rows.every(h => h <= (w < 360 ? 90 : 56)), 'righe del suono a ' + w + ' px: ' + fl.rows);
        check(fl.fonts.every(x => x >= 16), 'tendine del suono sotto i 16 px: ' + fl.fonts);
        if (process.env.SHOT) { await page.evaluate(() => document.getElementById('mxFx').scrollIntoView({ block: 'center' })); await page.screenshot({ path: path.join(__dirname, 'shot-phone-suono-' + w + '.png') }); }
      }
      await page.setViewportSize(devices['iPhone 13'].viewport); await sleep(300);
      await page.click('#mixSing'); await sleep(400);
      const ls = await page.evaluate(() => ({ over: document.getElementById('pnMix').scrollWidth - document.getElementById('pnMix').clientWidth, font: parseFloat(getComputedStyle(document.getElementById('mixLang')).fontSize) }));
      check(ls.over <= 1 && ls.font >= 16, 'lingua del testo al telefono ' + JSON.stringify(ls));
      if (process.env.SHOT) await page.screenshot({ path: path.join(__dirname, 'shot-phone-parole.png') });
      await page.click('#mixReset'); await sleep(300);
      await setChecks(page, [true, false, false], [true, false, false, false]);
      await page.evaluate(() => document.getElementById('bGo').scrollIntoView({ block: 'center' }));
      await make(page);
      check(await page.evaluate(() => document.querySelectorAll('#bOut .bfile').length) === 1, 'una base al telefono');
      check(!errs.length, 'errori nella pagina (telefono): ' + errs.join(' | '));
      await ctx.close();
    }
  } finally {
    await browser.close();
    srv.close();
    fs.rmSync(tmp, { recursive: true, force: true });
  }
  console.log(bad ? bad + ' errori' : 'mixer ok');
  process.exit(bad ? 1 : 0);
})().catch(e => { console.log('ERRORE', e); process.exit(1); });
