"""Come chiudono e dove mettono le dissonanze i corali a quattro voci del meta-corpus «Beyond Ba(t)ch»
(https://doi.org/10.5281/zenodo.17229783, CC BY-NC-SA 4.0: i dati non stanno nel repository, vanno scaricati).
Uso: python3 tools/corali/finali.py CARTELLA_DEL_CORPUS
Legge le tabelle delle note (cartelle notes/*.tsv) e taglia ogni brano in «fette»: ogni volta che una voce
cambia nota comincia una fetta nuova. Di ogni fetta guarda le note rispetto al basso."""
import csv, glob, os, sys, collections
from fractions import Fraction as F

CORPORA = {
    'Goudimel 1564': ('Goudimel_C/notes', None),
    'Bach': ('Bach_JS/notes', None),
    'Kittel 1803': ('Kittel_JC/notes', lambda n: 'KI1803' in n),
    'Schiørring': ('Schiorring/notes', None),
    'Apel 1832': ('Apel_GC/notes', None),
}

def kind(pcs, bass):
    """Che accordo è l'insieme di note `pcs` (classi di altezza) sul basso `bass`."""
    rel = frozenset((p - bass) % 12 for p in pcs)
    T = {
        frozenset([0]): 'vuoto', frozenset([0, 7]): 'vuoto',
        frozenset([0, 4, 7]): 'triade', frozenset([0, 3, 7]): 'triade', frozenset([0, 4]): 'triade', frozenset([0, 3]): 'triade',
        frozenset([0, 3, 8]): 'sesta (primo rivolto)', frozenset([0, 4, 9]): 'sesta (primo rivolto)', frozenset([0, 3, 9]): 'sesta (primo rivolto)',
        frozenset([0, 5, 9]): 'quarta e sesta', frozenset([0, 5, 8]): 'quarta e sesta',
        frozenset([0, 4, 7, 10]): 'settima di dominante', frozenset([0, 4, 10]): 'settima di dominante',
        frozenset([0, 3, 7, 10]): 'settima minore', frozenset([0, 3, 10]): 'settima minore',
        frozenset([0, 4, 7, 11]): 'settima maggiore', frozenset([0, 4, 11]): 'settima maggiore',
        frozenset([0, 4, 7, 9]): 'sesta aggiunta', frozenset([0, 3, 7, 9]): 'sesta aggiunta',
        frozenset([0, 2, 4, 7]): 'nona aggiunta', frozenset([0, 2, 3, 7]): 'nona aggiunta',
        frozenset([0, 5, 7]): 'ritardo 4', frozenset([0, 5, 7, 10]): 'ritardo 4',
    }
    if rel in T: return T[rel]
    # rivolti delle settime
    for r in pcs:
        rr = frozenset((p - r) % 12 for p in pcs)
        if rr in (frozenset([0, 4, 7, 10]), frozenset([0, 3, 7, 10]), frozenset([0, 3, 6, 10]), frozenset([0, 3, 6, 9]), frozenset([0, 4, 7, 11])): return 'settima in rivolto'
        if rr == frozenset([0, 3, 6]): return 'diminuita'
    return 'altro (note di passaggio, ritardi)'

def slices(path):
    notes = []
    with open(path, encoding='utf8') as f:
        for r in csv.DictReader(f, delimiter='\t'):
            if not r.get('midi') or not r.get('quarterbeats'): continue
            s = F(r['quarterbeats']); d = F(r['duration_qb']).limit_denominator(96) if '/' in r['duration_qb'] else F(float(r['duration_qb'])).limit_denominator(96)
            if d <= 0: continue
            on = F(r['mc_onset']) if r.get('mc_onset') else F(0)
            notes.append((s, s + d, int(r['midi']), on, r.get('timesig') or '4/4'))
    if not notes: return []
    cuts = sorted({n[0] for n in notes} | {n[1] for n in notes})
    out = []
    for a, b in zip(cuts, cuts[1:]):
        snd = [n for n in notes if n[0] <= a and n[1] >= b]
        if len(snd) < 3: continue
        ms = sorted(n[2] for n in snd)
        st = [n for n in snd if n[0] == a]
        ref = st[0] if st else snd[0]
        num, den = ref[4].split('/')
        beat = F(1, int(den)) * (3 if int(num) in (6, 9, 12) else 1)
        pos = (ref[3] + (a - ref[0]) / 4) if st else None
        strong = pos is not None and (pos % (beat * (2 if int(num) == 4 else int(num) if int(num) in (2, 3) else 1))) == 0
        out.append(dict(s=a, d=b - a, midi=ms, pcs={m % 12 for m in ms}, bass=ms[0] % 12, top=ms[-1] % 12, strong=strong, onbeat=pos is not None and pos % beat == 0))
    return out

def main(root):
    rows = []
    for name, (sub, flt) in CORPORA.items():
        fin = collections.Counter(); top = collections.Counter(); alld = collections.Counter(); pen = collections.Counter()
        long_ = collections.Counter(); n = 0; diss_strong = [0, 0]; res = collections.Counter()
        for p in sorted(glob.glob(os.path.join(root, sub, '*.notes.tsv'))):
            if flt and not flt(os.path.basename(p)): continue
            sl = slices(p)
            if len(sl) < 8: continue
            n += 1
            for x in sl: x['k'] = kind(x['pcs'], x['bass'])
            last = sl[-1]; fin[last['k']] += 1
            if last['k'] in ('triade', 'vuoto'): top[{0: 'fondamentale', 3: 'terza', 4: 'terza', 7: 'quinta'}.get((last['top'] - last['bass']) % 12, 'altro')] += 1
            # l'ultimo accordo diverso prima del finale
            j = len(sl) - 2
            while j > 0 and sl[j]['pcs'] == last['pcs']: j -= 1
            iv = (sl[j]['bass'] - last['bass']) % 12
            pen[('V' if iv == 7 else 'IV' if iv == 5 else 'altro') + (' con settima' if 'settima' in sl[j]['k'] else '')] += 1
            for i, x in enumerate(sl):
                alld[x['k']] += float(x['d'])
                if x['d'] >= 2: long_[x['k']] += 1
                if x['k'] in ('settima di dominante', 'settima minore', 'settima maggiore', 'sesta aggiunta', 'nona aggiunta', 'settima in rivolto') and i + 1 < len(sl) and x['onbeat']:
                    diss_strong[0 if x['strong'] else 1] += 1
                    nb = sl[i + 1]
                    res['basso sale di quarta' if (nb['bass'] - x['bass']) % 12 == 5 else 'basso fermo' if nb['bass'] == x['bass'] else 'basso per grado' if (nb['bass'] - x['bass']) % 12 in (1, 2, 10, 11) else 'altro'] += 1
        tot = sum(alld.values()) or 1; L = sum(long_.values()) or 1
        print(f'\n== {name}: {n} brani')
        print('  accordo finale:', ', '.join(f'{k} {v}' for k, v in fin.most_common()))
        print('  soprano sul finale:', ', '.join(f'{k} {v}' for k, v in top.most_common()))
        print('  prima del finale:', ', '.join(f'{k} {v}' for k, v in pen.most_common()))
        print('  tempo passato su:', ', '.join(f'{k} {100 * v / tot:.1f}%' for k, v in alld.most_common()))
        print('  accordi tenuti almeno due quarti:', ', '.join(f'{k} {100 * v / L:.1f}%' for k, v in long_.most_common()))
        print('  settime e note aggiunte sul tempo: forte', diss_strong[0], 'debole', diss_strong[1], '| poi:', ', '.join(f'{k} {v}' for k, v in res.most_common()))

if __name__ == '__main__':
    main(sys.argv[1])
