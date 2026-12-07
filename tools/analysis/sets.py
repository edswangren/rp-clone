"""Set-count changes per (day, muscle group) vs feedback. Usage: python3 -I tools/analysis/sets.py"""
import json, os, collections
HERE = os.path.dirname(os.path.abspath(__file__))
ms = json.load(open(os.path.join(HERE, '..', '..', 'data', 'raw', 'export', 'rp-training-data.json')))
name = {'New workout plan': 'M1', 'New workout plan (copy)': 'M2', 'Meso 3': 'M3'}
tab = collections.defaultdict(collections.Counter); cmp = collections.Counter()
for m in ms:
    M = name[m['name']]; L = len(str(m['microRirs']))
    pres, fb = {}, {}
    for wk in m['weeks']:
        for d in wk['days']:
            for g in d['muscleGroups']:
                fb[(d['week'] + 1, d['position'] + 1, g['muscleGroupId'])] = g
            for e in d['exercises']:
                k = (d['week'] + 1, d['position'] + 1, e['muscleGroupId'])
                a = pres.setdefault(k, [0, 0])
                a[0] += sum(1 for s in e['sets'] if s.get('weightTarget') is not None or d['week'] == 0)
                a[1] += sum(1 for s in e['sets'] if s['status'] == 'complete')
    for (w, dy, g), f in fb.items():
        if w + 1 >= L: continue  # skip transition into deload
        nxt, cur = pres.get((w + 1, dy, g)), pres.get((w, dy, g))
        if not nxt or not cur: continue
        if cur[1] == 0:
            cmp['all_skipped: next==prescribed' if nxt[0] == cur[0] else 'all_skipped: other'] += 1; continue
        cmp['next==done' if nxt[0] == cur[1] else 'next!=done'] += 1
        cmp['next==recSets' if nxt[0] == f['recommendedSets'] else 'next!=recSets'] += 1
        tab[M + ' pump/sore/work'][(f['pump'], f['soreness'], f['workload'], nxt[0] - cur[1])] += 1
        tab['ALL delta by pump'][(f['pump'], nxt[0] - cur[1])] += 1
        tab['ALL delta by workload'][(f['workload'], nxt[0] - cur[1])] += 1
        tab['ALL delta by soreness'][(f['soreness'], nxt[0] - cur[1])] += 1
print(dict(cmp))
for t, c in tab.items():
    print(t); [print('  ', k, v) for k, v in sorted(c.items(), key=lambda kv: tuple(-9 if x is None else x for x in kv[0]))]
