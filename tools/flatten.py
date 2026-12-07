"""Flatten RP Hypertrophy export JSON into one row per set (CSV)."""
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
        for wk in m["weeks"]:
            for d in wk["days"]:
                for e in d["exercises"]:
                    for s in e["sets"]:
                        wi = d["week"]
                        w.writerow([m["name"], rirs, wi + 1, rirs[wi] if wi < len(rirs) else "",
                                    d["position"] + 1, d["label"], (d["finishedAt"] or "")[:10], d["bodyweight"],
                                    e["position"] + 1, e["name"], e["muscleGroupId"], e["jointPain"],
                                    s["position"] + 1, s.get("setType"), s.get("status"), s.get("progressiveOverload"),
                                    s.get("weightTarget"), s.get("weightTargetMin"), s.get("weightTargetMax"), s.get("repsTarget"),
                                    s.get("weight"), s.get("reps"), s.get("unit"), (s.get("finishedAt") or "")[:16]])
