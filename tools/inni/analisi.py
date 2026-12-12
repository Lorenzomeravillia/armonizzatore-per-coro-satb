# Armonia a 4 voci di una raccolta (JSON: voci S A T B con start/dur in sedicesimi, midi): stessi conteggi per
# inni, corali e armonizzazioni dell'app. Uso: python3 analisi.py dati.json [nome] [major|minor|-] [accordi.json] > risultato.json
# (con accordi.json scrive anche l'accordo riconosciuto su ogni tempo di ogni brano, per confronto.js)
import json, sys, collections

TEMPL = [  # (nome, intervalli dalla fondamentale, settima?)
    ('', (0, 4, 7)), ('m', (0, 3, 7)), ('dim', (0, 3, 6)), ('aug', (0, 4, 8)),
    ('7', (0, 4, 7, 10)), ('m7', (0, 3, 7, 10)), ('maj7', (0, 4, 7, 11)), ('m7b5', (0, 3, 6, 10)), ('dim7', (0, 3, 6, 9)),
]
ROLE = {0: 'R', 3: '3', 4: '3', 6: '5', 7: '5', 8: '5', 9: '7', 10: '7', 11: '7'}
NUM = {0: 'I', 1: 'bII', 2: 'II', 3: 'bIII', 4: 'III', 5: 'IV', 6: '#IV', 7: 'V', 8: 'bVI', 9: 'VI', 10: 'bVII', 11: 'VII'}
NUM_MIN = {0: 'I', 1: 'bII', 2: 'II', 3: 'III', 4: '#III', 5: 'IV', 6: '#IV', 7: 'V', 8: 'VI', 9: '#VI', 10: 'VII', 11: '#VII'}


def beat_len(m):
    num, den = m['num'], m['den']
    return 6 if (den == 8 and num % 3 == 0 and num > 3) else 16 // den


def label(pcs_w, bass_pc):
    """accordo che copre meglio le note (pesate per durata), con il basso favorito come fondamentale"""
    best = None
    for root in range(12):
        for name, iv in TEMPL:
            tones = {(root + i) % 12 for i in iv}
            cov = sum(w for pc, w in pcs_w.items() if pc in tones)
            out = sum(w for pc, w in pcs_w.items() if pc not in tones)
            miss = [i for i in iv if (root + i) % 12 not in pcs_w]
            if 0 in miss: continue
            sc = cov - 1.5 * out - 0.6 * len(miss) - (0.25 if len(iv) == 4 else 0) + (0.35 if bass_pc == root else 0)
            if name in ('aug', 'dim7') : sc -= 0.3
            if (3 in miss or 4 in miss) and name in ('', 'm'): sc -= 0.4
            if best is None or sc > best[0]: best = (sc, root, name, iv)
    return best[1], best[2], best[3]


def numeral(root, name, tonic, mode):
    d = (root - tonic) % 12
    n = (NUM_MIN if mode == 'minor' else NUM)[d]
    low = name in ('m', 'm7', 'dim', 'm7b5', 'dim7')
    if low: n = n.lower()
    suf = {'dim': '°', 'aug': '+', '7': '7', 'm7': '7', 'maj7': 'maj7', 'm7b5': 'ø7', 'dim7': '°7'}.get(name, '')
    return n + suf


def sounding(v, t):
    for n in v:
        if n['start'] <= t < n['start'] + n['dur']: return n
    return None


DUMP = None


def analyse(songs):
    C = collections.Counter
    S = dict(hymns=0, beats=0, changes=0, bars=0, voc=C(), inv=C(), sev=0, dbl=C(), omit=C(), slices=0, complete=0,
             sp_SA=C(), sp_AT=C(), sp_TB=C(), wide_SA=0, wide_AT=0, cross=0, close=0, rng=[[], [], [], []],
             mot=[C(), C(), C(), C()], par=C(), par_pairs=0, hid=0, outer_moves=0, lt=C(), sev_res=C(), sev_prep=C(),
             nct=[C(), C(), C(), C()], notes=[0, 0, 0, 0], homo=0, onsets=0, cad=C(), cad_n=0, cad64=0, sus43=0,
             final=C(), picardy=0, minor_end=0, deg=collections.defaultdict(C), sec_dom=0, inv_ctx=C(), bass_on_root_down=0, downs=0,
             hold_common=0, common_opp=0, per_bar=C())
    for h in songs:
        V = h['voices']
        if len(V) != 4 or any(len(v) < 4 for v in V): continue
        S['hymns'] += 1
        tonic, mode = h['key'].get('tonic'), h['key'].get('mode')
        if tonic is None:
            tonic = V[3][-1]['midi'] % 12
        bl = beat_len(h['meter'])
        bars = h['bars'] or [0]
        end = h['end']
        barset = set(bars)
        # fine frase: corona, sillaba con punteggiatura, ultima nota
        ends = set(h.get('fermatas') or [])
        for n in V[0]:
            if n.get('syl') and n['syl'][-1:] in ',;:.!?' : ends.add(n['start'])
        ends.add(V[0][-1]['start'])
        # griglia dei tempi (ripartendo da ogni stanghetta)
        grid = []
        for k, b0 in enumerate(bars):
            b1 = bars[k + 1] if k + 1 < len(bars) else max(end, b0 + bl)
            t = b0
            while t < b1 - 1e-6:
                grid.append(t); t += bl
        grid = [t for t in grid if t < end]
        # accordo per tempo
        labs = []
        for t in grid:
            w = collections.Counter()
            for v in V:
                for n in v:
                    a, b = max(n['start'], t), min(n['start'] + n['dur'], t + bl)
                    if b > a: w[n['midi'] % 12] += (b - a) / bl * (1.4 if n['start'] <= t else 1)
            bn = sounding(V[3], t)
            if not w or not bn: labs.append(None); continue
            labs.append(label(w, bn['midi'] % 12))
        if DUMP is not None:
            DUMP[str(h.get('i', h['x']))] = [[t, lb[0], lb[1], sounding(V[3], t)['midi'] % 12] if lb else [t, None, None, None] for t, lb in zip(grid, labs)]
        prev = None; nb = 0
        for t, lb in zip(grid, labs):
            if lb is None: prev = None; continue
            S['beats'] += 1
            key = (lb[0], lb[1])
            if prev is not None and key != prev: S['changes'] += 1
            prev = key
            S['voc'][numeral(lb[0], lb[1], tonic, mode)] += 1
            if lb[1] == '7' and (lb[0] - tonic) % 12 not in (7,) : S['sec_dom'] += 1
        for k, b0 in enumerate(bars):
            b1 = bars[k + 1] if k + 1 < len(bars) else end
            ks = {(lb[0], lb[1]) for t, lb in zip(grid, labs) if lb and b0 <= t < b1}
            if ks: S['per_bar'][len(ks)] += 1
        import bisect
        def lab_at(t):
            k = bisect.bisect_right(grid, t + 1e-9) - 1
            while k >= 0 and not labs[k]: k -= 1
            return labs[k] if k >= 0 else None
        # fette verticali a ogni attacco
        ts = sorted({n['start'] for v in V for n in v})
        sl = []
        for t in ts:
            ns = [sounding(v, t) for v in V]
            if any(n is None for n in ns): sl.append(None); continue
            sl.append((t, ns))
        for x in sl:
            if not x: continue
            t, ns = x
            S['onsets'] += 1
            if all(n['start'] == t for n in ns): S['homo'] += 1
        for x in sl:
            if not x: continue
            t, ns = x
            on_beat = any(abs(t - g) < 1e-9 for g in grid)
            if not on_beat: continue
            lb = lab_at(t)
            if not lb: continue
            root, name, iv = lb
            m = [n['midi'] for n in ns]
            S['slices'] += 1
            for i in range(4): S['rng'][i].append(m[i])
            sa, at, tb = m[0] - m[1], m[1] - m[2], m[2] - m[3]
            S['sp_SA'][min(sa, 13)] += 1; S['sp_AT'][min(at, 13)] += 1; S['sp_TB'][min(tb // 2 * 2, 24)] += 1
            if sa > 12: S['wide_SA'] += 1
            if at > 12: S['wide_AT'] += 1
            if sa < 0 or at < 0 or tb < 0: S['cross'] += 1
            if m[0] - m[2] <= 12: S['close'] += 1
            tones = {(root + i) % 12 for i in iv}
            pcs = [x % 12 for x in m]
            if all(p in tones for p in pcs):
                bi = (pcs[3] - root) % 12
                inv = {0: 'fondamentale', 3: 'primo rivolto', 4: 'primo rivolto', 6: 'secondo rivolto', 7: 'secondo rivolto', 8: 'secondo rivolto'}.get(bi, 'terzo rivolto')
                S['inv'][inv] += 1
                if len(iv) == 4: S['sev'] += 1
                if t in barset:
                    S['downs'] += 1
                    if bi == 0: S['bass_on_root_down'] += 1
                if len(iv) == 3:
                    cnt = C(ROLE[(p - root) % 12] for p in pcs)
                    if len(cnt) == 3:
                        S['complete'] += 1
                        S['dbl'][inv + ': ' + [r for r, c in cnt.items() if c == 2][0]] += 1
                    else:
                        S['omit'][inv + ': senza ' + ('quinta' if '5' not in cnt else 'terza' if '3' not in cnt else 'fond.')] += 1
                if inv == 'secondo rivolto':
                    # cadenzale (I64 → V), di passaggio, di volta
                    nxt = lab_at(t + bl)
                    ctx = 'cadenzale' if nxt and (nxt[0] - tonic) % 12 == 7 and (root - tonic) % 12 == 0 else 'altro'
                    S['inv_ctx']['6/4 ' + ctx] += 1
            # grado della melodia → accordo (sui tempi)
            deg = (m[0] - tonic) % 12
            S['deg'][deg][numeral(root, name, tonic, mode)] += 1
        # moto melodico, note estranee
        for i, v in enumerate(V):
            for k in range(1, len(v)):
                a, b = v[k - 1], v[k]
                if b['start'] - (a['start'] + a['dur']) > 1e-6: continue
                d = abs(b['midi'] - a['midi'])
                S['mot'][i]['ribattuta' if d == 0 else 'grado' if d <= 2 else 'terza' if d <= 4 else 'salto'] += 1
            for k, n in enumerate(v):
                S['notes'][i] += 1
                lb = lab_at(n['start'])
                if not lb: continue
                tones = {(lb[0] + x) % 12 for x in lb[2]}
                if n['midi'] % 12 in tones: continue
                p = v[k - 1] if k else None; q = v[k + 1] if k + 1 < len(v) else None
                din = n['midi'] - p['midi'] if p else None; dout = q['midi'] - n['midi'] if q else None
                on_b = any(abs(n['start'] - g) < 1e-9 for g in grid)
                if din == 0 and dout is not None and -2 <= dout < 0: kind = 'ritardo'
                elif din and dout and abs(din) <= 2 and abs(dout) <= 2 and (din > 0) == (dout > 0): kind = 'passaggio'
                elif din and dout and abs(din) <= 2 and abs(dout) <= 2: kind = 'volta'
                elif dout == 0: kind = 'anticipazione'
                elif din and abs(din) > 2 and dout and abs(dout) <= 2: kind = 'appoggiatura'
                else: kind = 'altra'
                S['nct'][i][kind + (' (in battere)' if on_b and kind in ('passaggio', 'volta') else '')] += 1
        # parallele, nascoste, sensibile, settime, note comuni (tra fette consecutive sui tempi e fuori)
        lt = (tonic - 1) % 12
        good = [x for x in sl if x]
        for (t0, a), (t1, b) in zip(good, good[1:]):
            ma, mb = [n['midi'] for n in a], [n['midi'] for n in b]
            if ma == mb: continue
            for i in range(4):
                for j in range(i + 1, 4):
                    S['par_pairs'] += 1
                    ia, ib = (ma[i] - ma[j]) % 12, (mb[i] - mb[j]) % 12
                    if ma[i] != mb[i] and ma[j] != mb[j] and ia == ib and ia in (0, 7) and (mb[i] - ma[i]) * (mb[j] - ma[j]) > 0:
                        S['par']['ottave' if ia == 0 else 'quinte'] += 1
            if ma[0] != mb[0] and ma[3] != mb[3]:
                S['outer_moves'] += 1
                if (mb[0] - ma[0]) * (mb[3] - ma[3]) > 0 and (mb[0] - mb[3]) % 12 in (0, 7) and abs(mb[0] - ma[0]) > 2: S['hid'] += 1
            la, lbb = lab_at(t0), lab_at(t1)
            for i in range(4):
                if ma[i] % 12 == lt and la and (la[0] - tonic) % 12 in (7, 11) and lbb and lbb[0] == tonic and ma[i] != mb[i]:
                    S['lt']['sale alla tonica' if mb[i] - ma[i] == 1 else 'scende' if mb[i] < ma[i] else 'altro'] += 1
                    if i in (1, 2) and mb[i] - ma[i] != 1: S['lt']['voce interna non sale'] += 1
                if la and len(la[2]) == 4 and (ma[i] - la[0]) % 12 in (9, 10, 11) and la[0] != (lbb[0] if lbb else None):
                    d = mb[i] - ma[i]
                    S['sev_res']['scende di grado' if -2 <= d < 0 else 'resta' if d == 0 else 'sale' if d > 0 else 'salta giù'] += 1
            if la and lbb and (la[0], la[1]) != (lbb[0], lbb[1]):
                common = {(la[0] + x) % 12 for x in la[2]} & {(lbb[0] + x) % 12 for x in lbb[2]}
                for i in (1, 2):
                    if ma[i] % 12 in common:
                        S['common_opp'] += 1
                        if mb[i] == ma[i]: S['hold_common'] += 1
        # cadenze
        for e in sorted(ends):
            lb = lab_at(e)
            pg = [g for g in grid if g < e - 1e-9]
            pre = None
            for g in reversed(pg):
                l2 = lab_at(g)
                if l2 and (l2[0], l2[1]) != (lb[0], lb[1]) if lb else False: pre = l2; break
            if not lb: continue
            S['cad_n'] += 1
            fn = numeral(lb[0], lb[1], tonic, mode); pn = numeral(pre[0], pre[1], tonic, mode) if pre else '-'
            d = (lb[0] - tonic) % 12
            if d == 0: kind = 'autentica' if pre and (pre[0] - tonic) % 12 in (7, 11) else 'plagale' if pre and (pre[0] - tonic) % 12 == 5 else 'su I da ' + pn
            elif d == 7: kind = 'sospesa (su V)'
            elif pre and (pre[0] - tonic) % 12 == 7 and d == (9 if mode != 'minor' else 8): kind = "d'inganno"
            else: kind = 'su ' + fn
            S['cad'][kind] += 1
            # 6/4 cadenzale e ritardo 4-3 sulla dominante prima della fine
            if d == 0 and pre and (pre[0] - tonic) % 12 == 7:
                g0 = max([g for g in grid if g < e - 1e-9 and lab_at(g) and lab_at(g)[0] == pre[0]] or [None], key=lambda z: -1 if z is None else z)
                bnote = sounding(V[3], e - bl)
                ns = [sounding(v, e - bl) for v in V]
                if ns and all(ns) and bnote and (bnote['midi'] - tonic) % 12 == 7 and any((n['midi'] - tonic) % 12 == 0 for n in ns[:3]) and any((n['midi'] - tonic) % 12 in (3, 4) for n in ns[:3]):
                    S['cad64'] += 1
        fl = labs[-1] if labs and labs[-1] else None
        if fl:
            S['final'][numeral(fl[0], fl[1], tonic, mode) + (' (fondamentale)' if V[3][-1]['midi'] % 12 == fl[0] else '')] += 1
            if mode == 'minor':
                S['minor_end'] += 1
                if fl[1] in ('', '7'): S['picardy'] += 1
    return S


def pct(c, tot=None, n=20):
    tot = tot or sum(c.values()) or 1
    return [(k, round(v * 100 / tot, 1)) for k, v in c.most_common(n)]


def summary(S):
    import statistics as st
    q = lambda a, p: sorted(a)[int(len(a) * p)] if a else None
    nm = ['S', 'A', 'T', 'B']
    out = dict(
        brani=S['hymns'], tempi=S['beats'], cambi_accordo_per_tempo=round(S['changes'] / max(1, S['beats']), 2),
        accordi_per_battuta=pct(S['per_bar']),
        omoritmia=round(S['homo'] * 100 / max(1, S['onsets']), 1),
        accordi=pct(S['voc'], n=22), rivolti=pct(S['inv']), settime=round(S['sev'] * 100 / max(1, S['slices']), 1),
        rivolti_64=dict(S['inv_ctx']),
        raddoppi_triadi_complete=pct(S['dbl']), triadi_incomplete=round(sum(S['omit'].values()) * 100 / max(1, S['complete'] + sum(S['omit'].values())), 1), incomplete=pct(S['omit']),
        basso_fondamentale_in_battere=round(S['bass_on_root_down'] * 100 / max(1, S['downs']), 1),
        S_A=pct(S['sp_SA'], n=14), A_T=pct(S['sp_AT'], n=14), T_B=pct(S['sp_TB'], n=14),
        S_A_oltre_ottava=round(S['wide_SA'] * 100 / max(1, S['slices']), 1), A_T_oltre_ottava=round(S['wide_AT'] * 100 / max(1, S['slices']), 1),
        incroci=round(S['cross'] * 100 / max(1, S['slices']), 2), posizione_stretta=round(S['close'] * 100 / max(1, S['slices']), 1),
        estensioni={nm[i]: [q(S['rng'][i], .02), q(S['rng'][i], .5), q(S['rng'][i], .98)] for i in range(4)},
        moto={nm[i]: pct(S['mot'][i]) for i in range(4)},
        parallele_ogni_1000_coppie={k: round(v * 1000 / max(1, S['par_pairs']), 2) for k, v in S['par'].items()},
        nascoste_esterne=round(S['hid'] * 100 / max(1, S['outer_moves']), 1),
        sensibile=dict(S['lt']), settima=dict(S['sev_res']),
        voci_interne_tengono_nota_comune=round(S['hold_common'] * 100 / max(1, S['common_opp']), 1),
        note_estranee_ogni_100={nm[i]: round(sum(S['nct'][i].values()) * 100 / max(1, S['notes'][i]), 1) for i in range(4)},
        tipi_note_estranee={nm[i]: pct(S['nct'][i], n=6) for i in range(4)},
        cadenze=pct(S['cad'], n=10), cadenze_n=S['cad_n'], sesta_quarta_cadenzale_su_autentiche=S['cad64'],
        finale=pct(S['final'], n=6), piccarda=f"{S['picardy']}/{S['minor_end']}",
        dominanti_secondarie_per_100_tempi=round(S['sec_dom'] * 100 / max(1, S['beats']), 1),
        grado_melodia_accordo={str(d): pct(c, n=4) for d, c in sorted(S['deg'].items()) if sum(c.values()) > 50},
    )
    return out


if __name__ == '__main__':
    data = json.load(open(sys.argv[1]))
    if len(sys.argv) > 3 and sys.argv[3] != '-': data = [h for h in data if h['key'].get('mode') == sys.argv[3]]
    for k, h in enumerate(data): h['i'] = k
    if len(sys.argv) > 4: DUMP = {}
    S = analyse(data)
    if DUMP is not None: json.dump(DUMP, open(sys.argv[4], 'w'))
    print(json.dumps(summary(S), ensure_ascii=False, indent=1))
