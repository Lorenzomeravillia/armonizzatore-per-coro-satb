"""Intervalli stretti nel grave e seconde tra le voci: quanto sono rari nei corali (dà la misura a
tools/corali/ruvidezza-app.js). Nel modello di Harrison e Pearce (2020) la ruvidezza dell'accordo è il criterio
che pesa di più nella scelta di una disposizione.
Uso: python3 tools/corali/ruvidezza.py CARTELLA_DEL_CORPUS"""
import glob, os, sys
sys.path.insert(0, os.path.dirname(__file__))
import finali as Fm

def stats(sl):
    n = low3 = low2 = sec = minsec = 0
    for x in sl:
        m = x['midi']
        if len(m) < 4 or x['d'] < 1: continue
        n += 1
        g = m[1] - m[0]
        if m[0] < 48 and g in (3, 4): low3 += 1          # terza sopra un basso sotto il Do2
        if m[1] < 55 and g in (1, 2): low2 += 1
        ivs = [b - a for a, b in zip(m, m[1:])]
        if any(i in (1, 2) for i in ivs): sec += 1       # due voci vicine a distanza di seconda
        if any(i == 1 for i in ivs) or any((b - a) % 12 == 1 and b - a > 1 and False for a in m for b in m): minsec += 1
    return n, low3, low2, sec, minsec

if __name__ == '__main__':
    for name, (sub, flt) in Fm.CORPORA.items():
        T = [0] * 5
        for p in sorted(glob.glob(os.path.join(sys.argv[1], sub, '*.notes.tsv'))):
            if flt and not flt(os.path.basename(p)): continue
            for i, v in enumerate(stats(Fm.slices(p))): T[i] += v
        if T[0]: print(f'{name}: accordi {T[0]} | terza sopra un basso grave {100*T[1]/T[0]:.1f}% | seconda nel grave {100*T[2]/T[0]:.2f}% | due voci vicine a una seconda {100*T[3]/T[0]:.1f}% | a un semitono {100*T[4]/T[0]:.2f}%')
