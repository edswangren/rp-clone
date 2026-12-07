"""Week-1 seeding of a copied meso from the source meso's last accumulation week.
Rule tested: same day slot + exercise name; if that week has completed sets ->
  weight = same as source set (matched like fit.order), reps = R0 - 2 (unrounded R = R0 + 1 - 3 RIR).
  If R < 5 -> reps blank. If source week not performed -> no targets."""
import sys, os, io, contextlib, collections
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
sys.argv = sys.argv[:1]
with contextlib.redirect_stdout(io.StringIO()):
    import fit
from common import MESO
# (source meso, source week, rep delta). M3<-M2 wk4 is the user's normal flow; M2<-M1 wk6 fits best (see report).
SRC = {'New workout plan (copy)': ('New workout plan', 6, -3), 'Meso 3': ('New workout plan (copy)', 4, -2)}
c = collections.Counter()
for (meso, day, ex, wk), sets in sorted(fit.by.items(), key=lambda kv: (MESO[kv[0][0]], kv[0][1], kv[0][2])):
    if wk != 1 or meso not in SRC: continue
    sm, lw, delta = SRC[meso]
    src = fit.done(fit.by.get((sm, day, ex, lw), []))
    has_t = any(s['weightTarget'] is not None for s in sets)
    anysrc = any(fit.by.get((sm, day, ex, w)) for w in range(1, lw + 1))
    if not src:
        c[(MESO[meso], 'nosrc_' + ('targets' if has_t else 'blank'))] += 1
        print(MESO[meso], day, ex, 'no completed source in last week;', 'in source meso' if anysrc else 'new exercise', '-> RP targets?', has_t,
              [(s['weightTarget'], s['repsTarget']) for s in sets])
        continue
    src = fit.order(src)
    tsets = [s for s in sets if s['weightTarget'] is not None]
    for i, s in enumerate(tsets):
        p = src[min(i, len(src) - 1)]
        w0, r0 = p['weight'], p['reps']
        pw = s['bodyweight'] if fit.kind(ex) == 'bw' else w0
        wd = s['weight'] if s['status'] == 'complete' else s['weightTarget']
        pr = fit.rhalf(r0 + delta + (1 - wd / w0) / fit.PCT)   # bodyweight: W = bodyweight
        lo, hi = s['weightTargetMin'], s['weightTargetMax']
        if pr < 5: pr = None
        elif lo is not None and not (lo - 1e-6 <= wd <= hi + 1e-6): pr = None
        if i >= len(src): pr = None
        okw = abs(pw - s['weightTarget']) < 1e-6
        okr = pr == s['repsTarget']
        c[(MESO[meso], 'w_ok' if okw else 'w_bad')] += 1; c[(MESO[meso], 'r_ok' if okr else 'r_bad')] += 1
        if not (okw and okr):
            print(MESO[meso], day, ex, s['setPos'], f'src {w0}x{r0} pred {pw}x{pr} rp {s["weightTarget"]}x{s["repsTarget"]} (logged {wd})')
print(c)
