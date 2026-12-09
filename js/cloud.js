/* Archivio condiviso delle armonizzazioni su Supabase (progetto Lorenzo Hub, schema satb).
   Solo fetch verso l'API REST, senza librerie. La chiave è quella pubblicabile: i permessi
   stanno nel database (lettura, nuove e modifiche per tutti, niente cancellazioni). */
{
  const S = globalThis.SATB = globalThis.SATB || {};
  const BASE = 'https://jvcvxzampxopvihahwbh.supabase.co/rest/v1/armonizzazioni';
  const KEY = 'sb_publishable_lL3AptihbW3bQT8Ve8_cTA_CvKlQbxD';
  const LIST = 'id,titolo,autore,modificato_da,tonalita,versione,created_at,updated_at';

  class CloudError extends Error {
    constructor(kind, message, status) { super(message); this.kind = kind; this.status = status || 0; }
  }

  async function req(method, query, body, prefer) {
    const h = { apikey: KEY };
    if (body) { h['Content-Type'] = 'application/json'; h['Content-Profile'] = 'satb'; } else h['Accept-Profile'] = 'satb';
    if (prefer) h.Prefer = prefer;
    let r;
    try {
      r = await fetch(BASE + (query ? '?' + query : ''), { method, headers: h, body: body ? JSON.stringify(body) : undefined, cache: 'no-store' });
    } catch (e) {
      // dentro claude.ai la pagina non può collegarsi ad altri siti
      const inClaude = !!(globalThis.window && window.claude && window.claude.use);
      throw new CloudError('rete', inClaude ? 'Da qui l\'archivio condiviso non si raggiunge: usalo dalla versione web, armonizzatore-per-coro-satb.vercel.app.' : 'Archivio non raggiungibile: controlla la connessione e riprova.');
    }
    if (!r.ok) {
      let m = '';
      try { const j = await r.json(); m = j.message || j.hint || ''; } catch (e) { /* risposta vuota */ }
      throw new CloudError('http', 'L\'archivio ha risposto con un errore (' + r.status + (m ? ': ' + m : '') + ').', r.status);
    }
    if (r.status === 204) return null;
    return r.json();
  }
  const q = (o) => Object.entries(o).map(([k, v]) => k + '=' + encodeURIComponent(v)).join('&');

  S.cloud = {
    CloudError,
    // elenco, le più recenti prima (senza i dati, che sono grandi)
    list: () => req('GET', q({ select: LIST, order: 'updated_at.desc', limit: 500 })),
    // un'armonizzazione intera; null se non c'è (più)
    get: async (id) => (await req('GET', q({ select: '*', id: 'eq.' + id })))[0] || null,
    // solo le informazioni (per spiegare un conflitto)
    info: async (id) => (await req('GET', q({ select: LIST, id: 'eq.' + id })))[0] || null,
    // nuova: torna la riga salvata (id, versione, date decise dal server)
    create: async (rec) => (await req('POST', q({ select: LIST }), rec, 'return=representation'))[0],
    // salva sopra: solo se nel frattempo nessuno l'ha cambiata (versione uguale), a meno di force.
    // null: qualcuno l'ha salvata dopo (o non c'è più)
    update: async (id, rec, versione, force) => {
      const f = { select: LIST, id: 'eq.' + id };
      if (!force) f.versione = 'eq.' + versione;
      return (await req('PATCH', q(f), rec, 'return=representation'))[0] || null;
    },
  };
}
