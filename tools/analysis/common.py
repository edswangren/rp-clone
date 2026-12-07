"""Shared loader for progression analysis (stdlib only)."""
import csv, os
HERE = os.path.dirname(os.path.abspath(__file__))
CSV = os.path.join(HERE, '..', '..', 'data', 'raw', 'sets.csv')

def num(x):
    if x in ('', 'None', None): return None
    f = float(x)
    return int(f) if f == int(f) else f

def load(include_nosets=False):
    """Rows of sets.csv with numeric fields converted. Zero-set exercise rows (status 'nosets',
    see tools/flatten.py) are dropped unless include_nosets is True."""
    rows = [r for r in csv.DictReader(open(CSV)) if include_nosets or r['status'] != 'nosets']
    for r in rows:
        for k in ('week','day','exPos','setPos','bodyweight','weightTarget','weightTargetMin','weightTargetMax','repsTarget','weight','reps','jointPain'):
            r[k] = num(r[k])
        r['rir'] = num(r['rir'])
    return rows

def equip(name):
    # Older heuristic used during the analysis. It differs from model/progression.js equipmentFromName
    # (pulldown, thrusters, bulgarian, 'other'); the model is the source of truth.
    n = name.lower()
    if 'pullup' in n or 'pushup' in n or 'hanging' in n or 'v-up' in n: return 'bodyweight'
    if 'dumbbell' in n or 'thruster' in n: return 'dumbbell'
    if 'cable' in n or 'pulldown' in n: return 'cable'
    if 'barbell' in n or 'bench press' in n or 'deadlift' in n or 'jm press' in n or 'bulgarian' in n: return 'barbell'
    return 'other'

MESO = {'New workout plan': 'M1', 'New workout plan (copy)': 'M2', 'Meso 3': 'M3'}
