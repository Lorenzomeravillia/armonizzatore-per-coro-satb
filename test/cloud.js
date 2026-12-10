// Archivio condiviso: Salva, Salva con nome, Apri, conflitti, ricarica della pagina, rete assente.
// L'API REST di Supabase è finta (page.route), con le stesse regole del database:
// versione decisa dal server, autore e data di creazione che non cambiano, niente cancellazioni.
const { chromium } = require('playwright');
const path = require('path');
const assert = require('assert');
const sleep = ms => new Promise(r => setTimeout(r, ms));

const HOST = 'https://jvcvxzampxopvihahwbh.supabase.co/rest/v1/armonizzazioni';
const LIST = 'id,titolo,autore,modificato_da,tonalita,versione,created_at,updated_at'.split(',');

function fakeDb() {
  const db = { rows: [], calls: [], offline: false, n: 0 };
  const pick = (r, sel) => sel === '*' ? JSON.parse(JSON.stringify(r)) : Object.fromEntries(sel.split(',').map(k => [k, r[k]]));
  db.handler = async (route) => {
    const req = route.request(), u = new URL(req.url()), h = req.headers(), m = req.method();
    if (db.offline) return route.abort('internetdisconnected');
    const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': 'GET,POST,PATCH,OPTIONS' };
    if (m === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
    db.calls.push({ m, q: u.search, h });
    assert.strictEqual(h.apikey, 'sb_publishable_lL3AptihbW3bQT8Ve8_cTA_CvKlQbxD', 'chiave pubblicabile nell\'header apikey');
    assert.ok(!h.authorization, 'niente Authorization con la chiave pubblicabile');
    if (m === 'GET') assert.strictEqual(h['accept-profile'], 'satb');
    else assert.strictEqual(h['content-profile'], 'satb');
    const p = u.searchParams, sel = p.get('select') || '*';
    const eq = (k) => p.get(k) && p.get(k).replace(/^eq\./, '');
    let out;
    if (m === 'GET') {
      let rows = db.rows.slice();
      if (eq('id')) rows = rows.filter(r => r.id === eq('id'));
      if (p.get('order') === 'updated_at.desc') rows.sort((a, b) => b.updated_at.localeCompare(a.updated_at));
      out = rows.slice(0, +(p.get('limit') || 1e9)).map(r => pick(r, sel));
    } else if (m === 'POST') {
      const b = JSON.parse(req.postData()), now = new Date(Date.now() + db.n++).toISOString();
      const r = Object.assign({}, b, { id: 'id-' + (db.rows.length + 1), versione: 1, created_at: now, updated_at: now, titolo: b.titolo.trim() });
      if (r.modificato_da == null) r.modificato_da = r.autore || null;
      db.rows.push(r); out = [pick(r, sel)];
      return route.fulfill({ status: 201, headers: Object.assign({ 'content-type': 'application/json' }, cors), body: JSON.stringify(out) });
    } else if (m === 'PATCH') {
      const b = JSON.parse(req.postData());
      const r = db.rows.find(x => x.id === eq('id') && (!eq('versione') || x.versione === +eq('versione')));
      out = [];
      if (r) {
        Object.assign(r, b, { id: r.id, autore: r.autore, created_at: r.created_at, versione: r.versione + 1, updated_at: new Date(Date.now() + db.n++).toISOString() });
        out = [pick(r, sel)];
      }
    } else return route.fulfill({ status: 405, headers: cors });
    route.fulfill({ status: 200, headers: Object.assign({ 'content-type': 'application/json' }, cors), body: JSON.stringify(out) });
  };
  return db;
}

async function run(label, ctxOpts, tap) {
  const browser = await chromium.launch();
  const ctx = await browser.newContext(ctxOpts);
  const page = await ctx.newPage();
  const errs = [];
  page.on('pageerror', e => errs.push('pageerror: ' + e.message));
  page.on('console', m => { if (m.type() === 'error' && !/Failed to load resource|ERR_INTERNET_DISCONNECTED/.test(m.text())) errs.push(m.text()); });
  await page.route(/fonts\.(googleapis|gstatic)\.com/, r => r.abort());
  const db = fakeDb();
  await page.route(HOST + '**', db.handler);
  await page.goto('file://' + path.resolve(__dirname, '../index.html'));
  await page.evaluate(() => localStorage.clear());
  await page.reload(); await sleep(900);
  const click = (sel) => tap ? page.tap(sel) : page.click(sel);
  const strip = () => page.evaluate(() => ({ name: document.getElementById('storeName').textContent, state: document.getElementById('storeState').textContent, cls: document.getElementById('storeState').className, primary: document.getElementById('cloudSave').classList.contains('primary') }));
  const transpose = async (v) => { await page.click('#tbCoro'); await page.selectOption('#transpose', v); };
  const open = (id) => page.evaluate(id => document.getElementById(id).open, id);

  // 1. "Salva" su una armonizzazione mai salvata chiede il nome; la riga mostra il titolo del brano
  let s = await strip();
  assert.strictEqual(s.name, 'Amazing Grace'); assert.strictEqual(s.state, 'non ancora nell\'archivio'); assert.ok(!s.primary, 'Salva non in evidenza');
  await click('#cloudSave'); await sleep(200);
  assert.ok(await open('dlgSave'), 'Salva senza nome apre Salva con nome');
  assert.strictEqual(await page.inputValue('#saveName'), 'Amazing Grace');
  await page.fill('#saveWho', 'Lorenzo');
  await click('#saveGo'); await sleep(500);
  assert.ok(!(await open('dlgSave')));
  assert.strictEqual(db.rows.length, 1);
  const r1 = db.rows[0];
  assert.strictEqual(r1.titolo, 'Amazing Grace'); assert.strictEqual(r1.autore, 'Lorenzo'); assert.strictEqual(r1.tonalita, 'Sol maggiore');
  assert.ok(/V:/.test(r1.abc) && r1.dati.abc.startsWith('X:1') && r1.dati.v === 1 && !r1.dati.view, 'dati per rifarla + ABC a 4 voci, senza la vista');
  s = await strip();
  assert.strictEqual(s.name, 'Amazing Grace'); assert.ok(/salvata oggi alle .* da Lorenzo/.test(s.state), s.state); assert.ok(/saved/.test(s.cls));

  // 2. una modifica: "modifiche non salvate"; Salva scrive sopra con il controllo di versione
  await transpose('-2'); await sleep(900);
  s = await strip();
  assert.strictEqual(s.state, 'modifiche non salvate'); assert.ok(/dirty/.test(s.cls)); assert.ok(s.primary, 'Salva in evidenza con modifiche da salvare');
  if (tap) await click('#cloudSave'); else await page.keyboard.press('Control+s');
  await sleep(500);
  const patch1 = db.calls.filter(c => c.m === 'PATCH').pop();
  assert.ok(/versione=eq\.1/.test(patch1.q), 'Salva controlla la versione');
  assert.strictEqual(r1.versione, 2); assert.strictEqual(r1.dati.opts.transpose, -2); assert.strictEqual(r1.tonalita, 'Fa maggiore');
  assert.strictEqual(r1.modificato_da, 'Lorenzo');
  s = await strip(); assert.ok(/^salvata/.test(s.state), s.state); assert.ok(!s.primary);

  // 3. qualcun altro salva nel frattempo: avviso, poi "Sovrascrivi"
  Object.assign(r1, { versione: 3, modificato_da: 'Marta', updated_at: new Date().toISOString() });
  await click('#variant'); await sleep(900);
  await click('#cloudSave'); await sleep(600);
  assert.ok(await open('dlgAsk'), 'conflitto: domanda');
  const askTxt = await page.textContent('#askTxt');
  assert.ok(/Marta/.test(askTxt), askTxt);
  assert.strictEqual(r1.versione, 3, 'non ha scritto sopra');
  await page.click('#askActs button:has-text("Sovrascrivi")'); await sleep(600);
  assert.strictEqual(r1.versione, 4); assert.strictEqual(r1.dati.seed, 1); assert.strictEqual(r1.autore, 'Lorenzo');
  s = await strip(); assert.ok(/^salvata/.test(s.state), s.state);

  // 4. Salva con nome: stesso nome -> avviso; nome nuovo -> seconda armonizzazione, "Salva" ora va lì
  await click('#cloudSaveAs'); await sleep(300);
  assert.ok(/nome di quella aperta/.test(await page.textContent('#saveNote')));
  await page.fill('#saveName', 'Amazing Grace in Fa');
  assert.strictEqual(await page.textContent('#saveNote'), '');
  await page.fill('#saveName', 'amazing  grace');
  assert.ok(/nome di quella aperta/.test(await page.textContent('#saveNote')), 'nome uguale a meno di maiuscole e spazi');
  await page.fill('#saveName', 'Amazing Grace in Fa');
  await click('#saveGo'); await sleep(500);
  assert.strictEqual(db.rows.length, 2);
  assert.strictEqual((await strip()).name, 'Amazing Grace in Fa');

  // 5. ricaricando la pagina resta collegata e non risulta modificata
  await page.reload(); await sleep(1200);
  s = await strip();
  assert.strictEqual(s.name, 'Amazing Grace in Fa'); assert.ok(/^salvata/.test(s.state), 'dopo la ricarica: ' + s.state);

  // 6. Apri: elenco, ricerca, apertura di un'altra
  db.rows[0].dati.opts.transpose = 0; db.rows[0].dati.seed = 0; db.rows[0].tonalita = 'Sol maggiore';
  db.rows[0].updated_at = new Date(Date.now() - 864e5 * 3).toISOString(); // l'originale, di tre giorni fa
  await click('#cloudOpen'); await sleep(500);
  assert.ok(await open('dlgOpen'));
  let items = await page.$$eval('#openList button', bs => bs.map(b => b.textContent));
  assert.strictEqual(items.length, 2);
  assert.ok(/^Amazing Grace in Fa/.test(items[0]) && /aperta ora/.test(items[0]), items[0]);
  assert.ok(/Sol maggiore · Lorenzo, modificata da Marta|Sol maggiore · Lorenzo/.test(items[1]), items[1]);
  await page.fill('#openFind', 'in fa'); await sleep(100);
  assert.strictEqual(await page.$$eval('#openList button', bs => bs.length), 1);
  await page.fill('#openFind', 'zzz'); await sleep(100);
  assert.ok(/Nessuna/.test(await page.textContent('#openNote')));
  await page.fill('#openFind', ''); await sleep(100);
  await page.click('#openList li:nth-child(2) button'); await sleep(1200);
  assert.ok(!(await open('dlgOpen')), 'aperta senza domande: niente da perdere');
  assert.strictEqual(await page.inputValue('#transpose'), '0');
  assert.ok(/Sol maggiore/.test(await page.textContent('#facts')));
  s = await strip(); assert.strictEqual(s.name, 'Amazing Grace'); assert.ok(/^salvata/.test(s.state), s.state);

  // 7. con modifiche non salvate, aprire un'altra chiede conferma
  await transpose('1'); await sleep(900);
  await click('#cloudOpen'); await sleep(500);
  await page.click('#openList li:nth-child(1) button'); await sleep(300);
  assert.ok(await open('dlgAsk'));
  assert.ok(/non sono salvate/.test(await page.textContent('#askTxt')));
  await page.click('#askActs button:has-text("Annulla")'); await sleep(200);
  assert.strictEqual(await page.inputValue('#transpose'), '1', 'Annulla: resta com\'era');
  await page.click('#openList li:nth-child(1) button'); await sleep(300);
  await page.click('#askActs button:has-text("Apri lo stesso")'); await sleep(1200);
  assert.strictEqual(await page.inputValue('#transpose'), '-2');
  assert.strictEqual((await strip()).name, 'Amazing Grace in Fa');

  // 8. un brano nuovo (l'esempio ricaricato) non è più quello dell'archivio
  await page.click('#tbMel');
  await click('#example'); await sleep(900);
  s = await strip();
  assert.strictEqual(s.name, 'Amazing Grace'); assert.strictEqual(s.state, 'non ancora nell\'archivio');
  assert.ok(await page.isVisible('#start'), 'di nuovo l\'esempio: il riquadro per cominciare');

  // 9. rete assente: avviso, niente errori
  db.offline = true;
  await click('#cloudOpen'); await sleep(500);
  assert.ok(/non raggiungibile/.test(await page.textContent('#openNote')));
  await page.click('#openClose');
  db.offline = false;

  if (label === 'telefono') await page.screenshot({ path: path.join(__dirname, 'shot-phone-store.png') });
  await click('#cloudOpen'); await sleep(500);
  if (label === 'telefono') await page.screenshot({ path: path.join(__dirname, 'shot-phone-archive.png') });
  await page.click('#openClose');

  assert.deepStrictEqual(errs, []);
  await browser.close();
  console.log('archivio ' + label + ' ok (' + db.calls.length + ' richieste)');
}

(async () => {
  await run('desktop', { viewport: { width: 1280, height: 860 } }, false);
  await run('telefono', { viewport: { width: 390, height: 674 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 }, true);
})().catch(e => { console.error(e); process.exit(1); });
