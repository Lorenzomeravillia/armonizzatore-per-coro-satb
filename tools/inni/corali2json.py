# Corali di Bach (corpus music21) nello stesso JSON degli inni: voci S A T B con start/dur in sedicesimi, midi,
# sillabe; corone; tonica e modo dall'ultima nota del basso. Uso: python corali2json.py uscita.json
import json, sys
from music21 import corpus, expressions, meter, key as m21key

out = []
skip = 0
files = list(corpus.chorales.Iterator(numberingSystem='riemenschneider', returnType='filename'))
for f in files:
    try:
        s = corpus.parse(f)
        if len(s.parts) != 4: skip += 1; continue
        s = s.stripTies()
        voices, ferm = [], []
        for pi, p in enumerate(s.parts):
            v = []
            for n in p.recurse().notes:
                if n.isChord: n = n.notes[-1] if pi == 0 else n.notes[0]
                st = float(n.getOffsetInHierarchy(s)) * 4
                d = float(n.duration.quarterLength) * 4
                if d <= 0: continue
                e = {'start': round(st, 3), 'dur': round(d, 3), 'midi': n.pitch.midi}
                if pi == 0:
                    if n.lyric: e['syl'] = n.lyric
                    if any(isinstance(x, expressions.Fermata) for x in n.expressions): ferm.append(e['start'])
                v.append(e)
            voices.append(v)
        ends = [v[-1]['start'] + v[-1]['dur'] for v in voices if v]
        if len(ends) != 4 or max(ends) - min(ends) > 0.01: skip += 1; continue
        ts = s.recurse().getElementsByClass(meter.TimeSignature)
        ts = ts[0] if ts else None
        ks = s.recurse().getElementsByClass(m21key.KeySignature)
        fifths = ks[0].sharps if ks else 0
        m0 = s.parts[0].getElementsByClass('Measure')
        bars = sorted({round(float(m.getOffsetInHierarchy(s)) * 4, 3) for m in m0})
        bl = voices[3][-1]['midi'] % 12
        maj = (fifths * 7) % 12
        mode = 'major' if bl == maj else 'minor' if bl == (maj + 9) % 12 else 'other'
        out.append({'x': len(out) + 1, 'title': f.split('/')[-1], 'setting': 'J. S. Bach',
                    'key': {'fifths': fifths, 'mode': mode, 'tonic': bl},
                    'meter': {'num': ts.numerator if ts else 4, 'den': ts.denominator if ts else 4},
                    'bars': bars, 'end': max(ends), 'fermatas': ferm, 'voices': voices})
    except Exception as e:
        skip += 1
        print('salto', f, e, file=sys.stderr)
json.dump(out, open(sys.argv[1], 'w'))
import collections
print('corali', len(out), '| scartati', skip, '| modi', dict(collections.Counter(h['key']['mode'] for h in out)),
      '| con corone', sum(1 for h in out if h['fermatas']))
