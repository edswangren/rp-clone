"""Flatten RP Hypertrophy export JSON into one row per set (CSV).

An exercise with zero sets in a day (RP can prescribe 0 sets, e.g. in a deload) gets ONE row with
status "nosets" and the set fields (setPos .. setFinished) blank, so set counts can be read from the CSV.
Analysis code that wants performed/prescribed sets must drop those rows (tools/analysis/common.py does).
"""
import csv, json, sys

src, dst = sys.argv[1], sys.argv[2]
mesos = sorted(json.load(open(src)), key=lambda m: m["createdAt"])
cols = ["meso", "microRirs", "week", "rir", "day", "dayLabel", "dayFinished", "bodyweight",
        "exPos", "exercise", "muscleGroupId", "jointPain", "setPos", "setType", "status",
        "overload", "weightTarget", "weightTargetMin", "weightTargetMax", "repsTarget",
        "weight", "reps", "unit", "setFinished"]
with open(dst, "w", newline="") as f:
    w = csv.writer(f); w.writerow(cols)
    for m in mesos:
        rirs = str(m["microRirs"])
        for wk in m.get("weeks") or []:
            for d in wk.get("days") or []:
                for e in d.get("exercises") or []:
                    wi = d["week"]
                    head = [m["name"], rirs, wi + 1, rirs[wi] if wi < len(rirs) else "",
                            d["position"] + 1, d.get("label"), (d.get("finishedAt") or "")[:10], d.get("bodyweight"),
                            e["position"] + 1, e["name"], e.get("muscleGroupId"), e.get("jointPain")]
                    for s in e.get("sets") or [None]:
                        if s is None:
                            w.writerow(head + ["", "", "nosets"] + [""] * 9)
                            continue
                        w.writerow(head + [s["position"] + 1, s.get("setType"), s.get("status"), s.get("progressiveOverload"),
                                           s.get("weightTarget"), s.get("weightTargetMin"), s.get("weightTargetMax"), s.get("repsTarget"),
                                           s.get("weight"), s.get("reps"), s.get("unit"), (s.get("finishedAt") or "")[:16]])
