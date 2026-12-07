"""Deload-week targets vs last completed accumulation performance."""
import sys, os, io, contextlib, collections, math
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
sys.argv = sys.argv[:1]
with contextlib.redirect_stdout(io.StringIO()):
    import fit
from common import MESO
for (meso, day, ex, wk), sets in sorted(fit.by.items(), key=lambda kv: (MESO[kv[0][0]], kv[0][1], kv[0][2])):
    if wk != fit.nweeks[meso]: continue
    src, sw = None, None
    for pw in range(wk - 1, 0, -1):
        d = fit.done(fit.by.get((meso, day, ex, pw), []))
        if d: src, sw = fit.order(d), pw; break
    prevn = sum(1 for s in fit.by.get((meso, day, ex, wk - 1), []) if s['weightTarget'] is not None or s['status'] == 'complete')
    ts = [s for s in sets if s['weightTarget'] is not None]
    if not src or not ts: continue
    top = src[0]
    out = []
    for i, s in enumerate(ts):
        p = src[min(i, len(src) - 1)]
        out.append(f"{s['weightTarget']}x{s['repsTarget']}(r={s['weightTarget']/p['weight']:.3f}, src {p['weight']}x{p['reps']}, logged {s['weight'] if s['status']=='complete' else '-'})")
    print(MESO[meso], 'd%d' % day, f"{ex[:26]:26}", f"srcwk{sw} prevSets={prevn} deloadSets={len(ts)}", ' | '.join(out))
