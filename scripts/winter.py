"""Snow and ice chances and amounts from the Weather Prediction Center, as small JSON.

WPC's server doesn't let a phone read these files, so the data job does. Each file becomes
{"valid": "...", "bands": [[value, [polygon, ...]], ...]} with polygons as [ring, ...] of [lon, lat].
"""
import argparse, io, json, os, re, sys, time, urllib.request, zipfile
from concurrent.futures import ThreadPoolExecutor

ROOT = "https://www.wpc.ncep.noaa.gov/pwpf/latest_kml/"
WINDOWS = [(24, 24), (24, 48), (24, 72), (48, 48), (72, 72)]
SNOW = {24: ["01", "02", "04", "06", "08", "12", "18"], 48: ["02", "04", "06", "08", "12", "18", "24", "30"]}
ICE = {24: [".01", ".10", ".25", ".50"], 48: [".10", ".25", ".50", "1.0"]}


def jobs():
    for span, end in WINDOWS:
        for x in SNOW[min(span, 48)]:
            yield f"snow/p{int(x)}-{span}-{end}", f"prb_{span}hsnow_ge{x}_f{end:03d}_60pct_latest.kmz"
        for x in ICE[min(span, 48)]:
            yield f"ice/p{round(float(x) * 100)}-{span}-{end}", f"prb_{span}hicez_ge{x}_f{end:03d}_60pct_latest.kmz"
        for q in (10, 50, 90):
            yield f"snow/q{q}-{span}-{end}", f"percentile_{span}hsnow{q}_f{end:03d}_60pct_latest.kmz"
            yield f"ice/q{q}-{span}-{end}", f"percentile_{span}hicez{q}_f{end:03d}_60pct_latest.kmz"


def thin(points, tol):
    """Douglas-Peucker, without recursion."""
    keep, stack = {0, len(points) - 1}, [(0, len(points) - 1)]
    while stack:
        a, b = stack.pop()
        (ax, ay), (bx, by) = points[a], points[b]
        dx, dy = bx - ax, by - ay
        size = (dx * dx + dy * dy) ** 0.5
        far, at = 0, -1
        for i in range(a + 1, b):
            px, py = points[i]
            d = abs(dy * (px - ax) - dx * (py - ay)) / size if size else ((px - ax) ** 2 + (py - ay) ** 2) ** 0.5
            if d > far:
                far, at = d, i
        if far > tol:
            keep.add(at)
            stack += [(a, at), (at, b)]
    return [points[i] for i in sorted(keep)]


def ring(text):
    pts = [tuple(float(v) for v in p.split(",")[:2]) for p in text.split()]
    # The far point first, so a closed ring doesn't collapse onto its shared end.
    if len(pts) < 4:
        return None
    half = len(pts) // 2
    out = thin(pts[: half + 1], 0.012)[:-1] + thin(pts[half:], 0.012)
    out = [[round(x, 2), round(y, 2)] for x, y in out]
    out = [p for i, p in enumerate(out) if i == 0 or p != out[i - 1]]
    return out if len(out) > 3 else None


def convert(kml):
    bands = {}
    for mark in re.findall(r"<Placemark>.*?</Placemark>", kml, re.S):
        value = float(re.sub(r"[^0-9.]", "", re.search(r"<name>(.*?)</name>", mark, re.S)[1]) or 0)
        for poly in re.findall(r"<Polygon>.*?</Polygon>", mark, re.S):
            rings = [ring(c) for c in re.findall(r"<coordinates>(.*?)</coordinates>", poly, re.S)]
            if rings and rings[0]:
                bands.setdefault(value, []).append([r for r in rings if r])
    snippet = re.search(r"<snippet[^>]*>(.*?)</snippet>", kml, re.S | re.I)
    return {"valid": snippet[1].replace("Valid", "").strip() if snippet else "", "bands": sorted(bands.items())}


def fetch(job):
    name, file = job
    for wait in (0, 4, 12):
        time.sleep(wait)
        try:
            with urllib.request.urlopen(urllib.request.Request(ROOT + file, headers={"User-Agent": "wx-command-data"}), timeout=40) as r:
                z = zipfile.ZipFile(io.BytesIO(r.read()))
            return name, convert(z.read(next(n for n in z.namelist() if n.endswith(".kml"))).decode("utf-8", "replace"))
        except Exception as e:
            why = e
    print("missed", file, why)
    return name, None


if __name__ == "__main__":
    a = argparse.ArgumentParser()
    a.add_argument("--out", required=True)
    out, got = a.parse_args().out, {}
    with ThreadPoolExecutor(6) as pool:
        for name, data in pool.map(fetch, jobs()):
            if not data:
                continue
            path = os.path.join(out, name + ".json")
            os.makedirs(os.path.dirname(path), exist_ok=True)
            with open(path, "w") as f:
                json.dump(data, f, separators=(",", ":"))
            got[name] = [data["valid"], len(data["bands"])]
    if len(got) < 40:
        sys.exit(f"only {len(got)} files arrived")
    with open(os.path.join(out, "meta.json"), "w") as f:
        json.dump({"made": int(time.time() * 1000), "files": got}, f)
    print(len(got), "files")
