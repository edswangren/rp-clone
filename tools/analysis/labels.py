"""Test what drives RP's per-set progressiveOverload label (increase/maintain/decrease)."""
import sys, os, io, contextlib, collections
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
sys.argv = sys.argv[:1]
with contextlib.redirect_stdout(io.StringIO()):
    import fit
from common import MESO
SRC = {'New workout plan (copy)': 'New workout plan', 'Meso 3': 'New workout plan (copy)'}
SEEDWK = {'New workout plan (copy)': 6, 'Meso 3': 4}
res = collections.Counter(); miss = []
for (meso, day, ex, wk), sets in fit.by.items():
    m = MESO[meso]
    labeled = [s for s in sets if s['overload'] and s['status'] == 'complete']
    if not labeled: continue
    src = None
    for pw in range(wk - 1, 0, -1):
        d = fit.done(fit.by.get((meso, day, ex, pw), []))
        if d: src = fit.order(d); break
    if src is None and meso in SRC and wk == 1:
        d = fit.done(fit.by.get((SRC[meso], day, ex, SEEDWK[meso]), []))
        if d: src = fit.order(d)
    ts = sorted(sets, key=lambda s: s['setPos'])
    for s in labeled:
        i = [x['setPos'] for x in ts].index(s['setPos'])
        lab = s['overload']
        # H1: vs previous week's matched set, in rep-equivalents
        if src and i < len(src):
            p = src[i]
            d = s['reps'] + (s['weight'] / p['weight'] - 1) / fit.PCT - p['reps']
            h1 = 'increase' if d > 1e-9 else 'maintain' if abs(d) <= 1e-9 else 'decrease'
            res[(m, 'H1 prev-week', h1 == lab)] += 1
            if h1 != lab: miss.append((m, wk, day, ex, s['setPos'], lab, f"{s['weight']}x{s['reps']} vs prev {p['weight']}x{p['reps']} d={d:.2f} rT={s['repsTarget']}"))
        else:
            res[(m, 'no prev (wk1/new/extra)', lab)] += 1
        # H2: vs target reps (at logged weight)
        if s['repsTarget'] is not None:
            d2 = s['reps'] - s['repsTarget']
            h2 = 'increase' if d2 >= 0 else 'decrease'
            res[(m, 'H2 vs target', h2 == lab)] += 1
for k, v in sorted(res.items(), key=str): print(k, v)
for x in miss: print(*x)
