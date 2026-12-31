"""Builds public/geo/towns.json: every incorporated U.S. place with its newest Census population.
Run once a year with the Census gazetteer (places) zip and the city population estimates csv:
python scripts/build_towns.py 2024_Gaz_place_national.zip sub-est2024.csv"""
import csv, io, json, re, sys, zipfile

z = zipfile.ZipFile(sys.argv[1])
rows = csv.DictReader(io.StringIO(z.read(z.namelist()[0]).decode("utf-8")), delimiter="\t")
where = {}
for r in rows:
    r = {k.strip(): (v or "").strip() for k, v in r.items() if k}
    where[r["GEOID"]] = (r["USPS"], round(float(r["INTPTLONG"]), 3), round(float(r["INTPTLAT"]), 3))
out = []
for r in csv.DictReader(open(sys.argv[2], encoding="latin-1")):
    at = where.get(r["STATE"] + r["PLACE"])
    if r["SUMLEV"] != "162" or not at:
        continue
    pop = int(r["POPESTIMATE2024"] or 0)
    name = re.sub(r"\s+(city|town|village|borough|municipality|city and borough|\(balance\)|(metropolitan|metro|consolidated|unified|urban county|urban) .*)$", "", r["NAME"].replace(" (balance)", "")).strip()
    name = re.sub(r"^(Nashville)-Davidson.*|^(Louisville)/.*|^(Lexington)-Fayette.*|^(Athens)-Clarke.*|^(Augusta)-Richmond.*|^(Macon)-Bibb.*", lambda m: next(g for g in m.groups() if g), name)
    if pop >= 100:
        out.append([name, at[0], at[1], at[2], pop])
out.sort(key=lambda c: -c[4])
json.dump(out, open("public/geo/towns.json", "w"), separators=(",", ":"), ensure_ascii=False)
print(len(out), out[:3])
