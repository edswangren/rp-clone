"""Print per-exercise progression tables grouped by (meso, day, exercise).
Usage: python3 -I tools/analysis/dump.py [M1|M2|M3] [exercise-substring]"""
import sys, os
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from common import load, MESO

rows = load()
ms = sys.argv[1] if len(sys.argv) > 1 else ''
es = sys.argv[2].lower() if len(sys.argv) > 2 else ''
order = {'M1': 0, 'M2': 1, 'M3': 2}
rows = [r for r in rows if MESO[r['meso']].startswith(ms) and es in r['exercise'].lower()]
rows.sort(key=lambda r: (order[MESO[r['meso']]], r['day'], r['exercise'], r['week'], r['setPos']))
prev = None
for r in rows:
    k = (r['meso'], r['day'], r['exercise'])
    if k != prev:
        print(); prev = k
    print(f"{MESO[r['meso']]} w{r['week']} d{r['day']} {r['exercise'][:28]:28} s{r['setPos']} {r['status'][:4]} "
          f"{r['overload'][:4]:4} T {str(r['weightTarget']):>6} [{str(r['weightTargetMin']):>7},{str(r['weightTargetMax']):>7}] "
          f"x{str(r['repsTarget']):>4} | A {str(r['weight']):>6} x{str(r['reps']):>4} bw{r['bodyweight']} jp{r['jointPain']}")
