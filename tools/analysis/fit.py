"""Fit/evaluate the inferred RP progression rule against RP's stored targets.

Usage: python3 -I tools/analysis/fit.py [--show-miss] [--meso M2] [--slow 3:0.019]
Reads data/raw/sets.csv (local only). Prints accuracy per meso and per component.
"""
import sys, os, collections, math
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from common import load, MESO

PCT = 0.025          # load progression per week, and load-per-rep conversion
# Optional: slower load step for given muscle groups, e.g. --slow 3:0.019 (triceps)
SLOW = {}
if '--slow' in sys.argv:
    for kv in sys.argv[sys.argv.index('--slow') + 1].split(','):
        g, v = kv.split(':'); SLOW[g] = float(v)
SHOW = '--show-miss' in sys.argv
ONLY = sys.argv[sys.argv.index('--meso') + 1] if '--meso' in sys.argv else None


def kind(name):
    n = name.lower()
    if 'pullup' in n or 'pushup' in n or 'hanging' in n: return 'bw'
    if 'pulldown' in n or 'cable' in n: return 'machine'
    if 'dumbbell' in n or 'bulgarian' in n: return 'db'
    return 'barbell'   # barbell lifts, bench variants, deadlift, JM press, thrusters


def inc(name, w):
    k = kind(name)
    if k == 'machine':
        if 'cable' in name.lower(): return 5
        return 2.5 if w < 150 else 5
    if k == 'db': return 2.5 if w < 25 else 5
    return 5


def mround(x, step):  # spreadsheet MROUND (half away from zero)
    return math.floor(x / step + 0.5 + 1e-9) * step


def rhalf(x):          # ROUND half up
    return math.floor(x + 0.5 + 1e-9)


def reps_at(w, w0, r0, bump):
    """Reps RP expects at weight w given last performance w0 x r0 (+bump reps of progression)."""
    return r0 + bump + (1 - w / w0) / PCT


rows = load()
by = collections.defaultdict(list)
for r in rows:
    by[(r['meso'], r['day'], r['exercise'], r['week'])].append(r)
for v in by.values(): v.sort(key=lambda r: r['setPos'])
nweeks = {r['meso']: len(r['microRirs']) for r in rows}


def done(sets):
    return [s for s in sets if s['status'] == 'complete' and s['reps'] and s['reps'] > 0 and s['weight']]


def order(sets):
    """Keep set order (and each position's weight); within sets of equal weight, sort reps high->low."""
    sets = sorted(sets, key=lambda s: s['setPos'])
    out = [dict(s) for s in sets]
    groups = collections.defaultdict(list)
    for i, s in enumerate(sets): groups[s['weight']].append(i)
    for w, idx in groups.items():
        reps = sorted((sets[i]['reps'] for i in idx), reverse=True)
        for i, r in zip(idx, reps): out[i]['reps'] = r
    return out


stats = collections.defaultdict(lambda: collections.Counter())
misses = []
for (meso, day, ex, wk), sets in sorted(by.items(), key=lambda kv: (MESO[kv[0][0]], kv[0][1], kv[0][2], kv[0][3])):
    m = MESO[meso]
    if ONLY and m != ONLY: continue
    if wk == 1 or wk == nweeks[meso]: continue  # week1 seeding & deload handled elsewhere
    tsets = [s for s in sets if s['weightTarget'] is not None]
    if not tsets: continue
    # source = most recent earlier week with completed sets
    src, gap = None, 0
    for pw in range(wk - 1, 0, -1):
        d = done(by.get((meso, day, ex, pw), []))
        if d: src = order(d); break
        gap += 1
    if not src: continue
    after_skip = gap > 0
    prev_sets = by.get((meso, day, ex, wk - 1), [])
    partial = (not after_skip) and any(x['status'] == 'skipped' for x in prev_sets)
    for i, s in enumerate(tsets):
        extra = i >= len(src)
        p = src[min(i, len(src) - 1)]
        w0, r0 = p['weight'], p['reps']
        k = kind(ex)
        cat = 'extra' if extra else 'skip' if after_skip else ('bw' if k == 'bw' else ('low' if r0 < 5 else 'r5' if r0 == 5 else 'norm'))
        if partial: cat = 'P-' + cat
        # --- weight
        if k == 'bw':
            pw_ = s['bodyweight']
        elif after_skip:
            pw_ = w0
        elif r0 < 5:
            pw_ = mround(w0 * 0.95, inc(ex, w0))
        elif SLOW.get(s['muscleGroupId']) and r0 > 5:
            pw_ = mround(w0 * (1 + SLOW[s['muscleGroupId']]), inc(ex, w0))
        elif r0 == 5:   # capped by max (weight where reps would fall to 5) -> round DOWN
            pw_ = math.floor(w0 * (1 + PCT) / inc(ex, w0) + 1e-9) * inc(ex, w0)
        else:
            pw_ = mround(w0 * (1 + PCT), inc(ex, w0))
        st = stats[(m, 'weight', cat)]
        st['n'] += 1
        if abs(pw_ - s['weightTarget']) < 1e-6: st['exact'] += 1
        elif abs(pw_ - s['weightTarget']) <= inc(ex, w0) + 1e-6: st['one_inc'] += 1
        else: st['off'] += 1
        if abs(pw_ - s['weightTarget']) > 1e-6:
            misses.append((m, wk, day, ex, s['setPos'], 'W', f'src {w0}x{r0} pred {pw_} rp {s["weightTarget"]}'))
        # --- reps (RP recomputes repsTarget for the weight the user actually logged)
        wd = s['weight'] if s['weight'] else s['weightTarget']
        if k == 'bw':
            pr = None if extra else r0 + (0 if after_skip else 1)
        else:
            pr = rhalf(reps_at(wd, w0, r0, 0 if after_skip else 1))
            lo, hi = s['weightTargetMin'], s['weightTargetMax']
            if r0 < 5 and not after_skip: pr = None
            elif extra: pr = None
            elif lo is not None and not (lo - 1e-6 <= wd <= hi + 1e-6): pr = None
        rt = s['repsTarget']
        st = stats[(m, 'reps', cat)]
        st['n'] += 1
        if pr == rt: st['exact'] += 1
        elif pr is not None and rt is not None and abs(pr - rt) <= 1: st['one_inc'] += 1
        else: st['off'] += 1
        if pr != rt:
            misses.append((m, wk, day, ex, s['setPos'], 'R', f'src {w0}x{r0} wd {wd} wT {s["weightTarget"]} pred {pr} rp {rt} [{s["weightTargetMin"]},{s["weightTargetMax"]}]'))

tot = collections.defaultdict(collections.Counter)
for (m, what, cat), c in sorted(stats.items()):
    print(f'{m} {what:6} {cat:5} n={c["n"]:3} exact={c["exact"]:3} ({100*c["exact"]/c["n"]:.0f}%) +-1={c["one_inc"]:2} off={c["off"]:2}')
    tot[(m, what)].update(c)
print()
for (m, what), c in sorted(tot.items()):
    print(f'{m} {what:6} ALL   n={c["n"]:3} exact {100*c["exact"]/c["n"]:.1f}%  within1 {100*(c["exact"]+c["one_inc"])/c["n"]:.1f}%')
if SHOW:
    for x in misses: print(*x)
