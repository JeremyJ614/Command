"""Builds public/geo/people.bin: where every American lives, from the 2020 Census centers of population of all block groups.
Run once a decade: python scripts/build_people.py CenPop2020_Mean_BG.txt
Layout: four little-endian uint16 columns after a uint32 count, sorted by latitude so it zips small:
latitude step from the row before, longitude, people (0..65535). lat = 17 + sum / 1000, lon = -180 + v / 500."""
import csv, sys
import numpy as np

rows = [(round((float(r["LATITUDE"]) - 17) * 1000), round((float(r["LONGITUDE"]) + 180) * 500), int(r["POPULATION"])) for r in csv.DictReader(open(sys.argv[1], encoding="utf-8-sig")) if int(r["POPULATION"]) > 0 and float(r["LONGITUDE"]) < 0 and r["STATEFP"] != "72"]
rows.sort()
a = np.array(rows, dtype=np.int64)
step = np.diff(a[:, 0], prepend=0)
assert step.max() < 65536 and a[:, 1].max() < 65536 and a[:, 2].max() < 65536
with open("public/geo/people.bin", "wb") as f:
    f.write(np.uint32(len(a)).tobytes())
    for col in (step, a[:, 1], a[:, 2]):
        f.write(col.astype("<u2").tobytes())
print(len(a), a[:, 2].sum())
