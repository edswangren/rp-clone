"""Test formulas for weightTargetMin / weightTargetMax (weeks 2..last accumulation)."""
import sys, os, io, contextlib, collections, math
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
sys.argv = sys.argv[:1]
with contextlib.redirect_stdout(io.StringIO()):
    import fit
from common import MESO
q = lambda x: math.floor(x * 4 + 0.5 + 1e-6) / 4   # nearest 0.25
c = collections.Counter(); miss = []
for (meso, day, ex, wk), sets in fit.by.items():
    if wk == 1 or wk == fit.nweeks[meso] or fit.kind(ex) == 'bw': continue
    src, gap = None, 0
    for pw in range(wk - 1, 0, -1):
        d = fit.done(fit.by.get((meso, day, ex, pw), []))
        if d: src = fit.order(d); break
        gap += 1
    if not src: continue
    ts = [s for s in sets if s['weightTarget'] is not None and s['weightTargetMin'] is not None]
    for i, s in enumerate(ts):
        p = src[min(i, len(src) - 1)]; w0, r0 = p['weight'], p['reps']
        b = r0 + (0 if gap else 1)
        mn = q(w0 * 0.875); mx = q(w0 * (1 + fit.PCT * min(5, b - 5)))
        okn = abs(mn - s['weightTargetMin']) <= 0.25 + 1e-9; okx = abs(mx - s['weightTargetMax']) <= 0.25 + 1e-9
        c[(MESO[meso], 'min', okn)] += 1; c[(MESO[meso], 'max', okx)] += 1
        if not (okn and okx): miss.append((MESO[meso], wk, day, ex, s['setPos'], f'src {w0}x{r0} pred [{mn},{mx}] rp [{s["weightTargetMin"]},{s["weightTargetMax"]}]'))
for k, v in sorted(c.items(), key=str): print(k, v)
for m in miss: print(*m)
