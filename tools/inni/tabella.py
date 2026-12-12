# Confronto affiancato di più risultati di analisi.py. Uso: python tabella.py nome1=a.json nome2=b.json ...
import json, sys
cols = [(a.split('=')[0], json.load(open(a.split('=')[1]))) for a in sys.argv[1:]]


def g(d, path):
    for p in path:
        if isinstance(d, list):
            d = dict((str(k), v) for k, v in d).get(p)
        elif isinstance(d, dict):
            d = d.get(p)
        if d is None: return '-'
    return d


ROWS = [
    ('cambi accordo/tempo', ['cambi_accordo_per_tempo']), ('omoritmia %', ['omoritmia']),
    ('fondamentale %', ['rivolti', 'fondamentale']), ('primo rivolto %', ['rivolti', 'primo rivolto']),
    ('secondo rivolto %', ['rivolti', 'secondo rivolto']), ('terzo rivolto %', ['rivolti', 'terzo rivolto']),
    ('settime sui tempi %', ['settime']), ('6/4 cadenzali', ['rivolti_64', '6/4 cadenzale']), ('6/4 altri', ['rivolti_64', '6/4 altro']),
    ('fond.: raddoppio fond. %', ['raddoppi_triadi_complete', 'fondamentale: R']), ('fond.: raddoppio 3a %', ['raddoppi_triadi_complete', 'fondamentale: 3']),
    ('fond.: raddoppio 5a %', ['raddoppi_triadi_complete', 'fondamentale: 5']),
    ('1° riv.: raddoppio fond. %', ['raddoppi_triadi_complete', 'primo rivolto: R']), ('1° riv.: raddoppio 3a %', ['raddoppi_triadi_complete', 'primo rivolto: 3']),
    ('1° riv.: raddoppio 5a %', ['raddoppi_triadi_complete', 'primo rivolto: 5']),
    ('triadi incomplete %', ['triadi_incomplete']), ('basso fond. in battere %', ['basso_fondamentale_in_battere']),
    ('posizione stretta %', ['posizione_stretta']), ('S-A oltre ottava %', ['S_A_oltre_ottava']), ('A-T oltre ottava %', ['A_T_oltre_ottava']),
    ('incroci %', ['incroci']),
    ('S-A unisono %', ['S_A', '0']), ('S-A 3-5 st %', None), ('A-T 3-5 st %', None), ('T-B ≥ 12 st %', None),
    ('A ribattute %', ['moto', 'A', 'ribattuta']), ('T ribattute %', ['moto', 'T', 'ribattuta']),
    ('A per grado %', ['moto', 'A', 'grado']), ('T per grado %', ['moto', 'T', 'grado']),
    ('A salti (>3a) %', ['moto', 'A', 'salto']), ('T salti (>3a) %', ['moto', 'T', 'salto']),
    ('B per grado %', ['moto', 'B', 'grado']), ('B salti %', ['moto', 'B', 'salto']),
    ('voci interne tengono nota comune %', ['voci_interne_tengono_nota_comune']),
    ('ottave parallele /1000', ['parallele_ogni_1000_coppie', 'ottave']), ('quinte parallele /1000', ['parallele_ogni_1000_coppie', 'quinte']),
    ('nascoste esterne %', ['nascoste_esterne']),
    ('sensibile sale alla tonica', ['sensibile', 'sale alla tonica']), ('sensibile scende', ['sensibile', 'scende']),
    ('settima scende di grado', ['settima', 'scende di grado']), ('settima sale', ['settima', 'sale']),
    ('note estranee A /100', ['note_estranee_ogni_100', 'A']), ('note estranee T /100', ['note_estranee_ogni_100', 'T']),
    ('note estranee B /100', ['note_estranee_ogni_100', 'B']),
    ('6/4 cadenzale su autentiche', ['sesta_quarta_cadenzale_su_autentiche']),
    ('estensione A (2/50/98)', ['estensioni', 'A']), ('estensione T', ['estensioni', 'T']), ('estensione B', ['estensioni', 'B']),
]


def special(name, d):
    sp = lambda k, a, b: round(sum(v for x, v in d[k] if a <= int(x) <= b), 1)
    if name == 'S-A 3-5 st %': return sp('S_A', 3, 5)
    if name == 'A-T 3-5 st %': return sp('A_T', 3, 5)
    if name == 'T-B ≥ 12 st %': return sp('T_B', 12, 40)


w = max(len(r[0]) for r in ROWS) + 2
print(''.join(['voce'.ljust(w)] + [c[0].rjust(16) for c in cols]))
for name, path in ROWS:
    vals = [special(name, d) if path is None else g(d, path) for _, d in cols]
    print(''.join([name.ljust(w)] + [str(v).rjust(16) for v in vals]))
for _, d in cols[:1]: pass
