#!/usr/bin/env python3
"""Wind grids for the app, from NOAA's open data: HRRR (3 km, 48 h) and GFS (5 days).

Each forecast hour becomes one PNG: red = gust in mph, green/blue = 10 m u/v wind
(value = m/s * 2 + 128). A second gray PNG holds the 2 m dew point: °F = value / 2 - 30. meta.json lists the hours, the peak and the pressure centres.
"""
import argparse, json, math, sys, time, urllib.request
from datetime import datetime, timedelta, timezone
from pathlib import Path

import numpy as np
import pygrib
from PIL import Image

HRRR = "https://noaa-hrrr-bdp-pds.s3.amazonaws.com/hrrr.{d:%Y%m%d}/conus/hrrr.t{d:%H}z.wrfsfcf{f:02d}.grib2"
GFS = "https://noaa-gfs-bdp-pds.s3.amazonaws.com/gfs.{d:%Y%m%d}/{d:%H}/atmos/gfs.t{d:%H}z.pgrb2.0p25.f{f:03d}"
FIELDS = {
    "gust": (":GUST:surface:",),
    "u": (":UGRD:10 m above ground:",),
    "v": (":VGRD:10 m above ground:",),
    "msl": (":MSLMA:mean sea level:", ":PRMSL:mean sea level:"),
    "dew": (":DPT:2 m above ground:",),
}


def get(url, rng=None, tries=4):
    req = urllib.request.Request(url, headers={"Range": f"bytes={rng}"} if rng else {})
    for i in range(tries):
        try:
            with urllib.request.urlopen(req, timeout=90) as r:
                return r.read()
        except Exception:
            if i == tries - 1:
                raise
            time.sleep(3 * (i + 1))


def messages(url):
    """The fields of one forecast hour, fetched by byte range."""
    lines = get(url + ".idx").decode().splitlines()
    starts = [int(x.split(":")[1]) for x in lines]
    out = {}
    for name, keys in FIELDS.items():
        i = next(i for i, x in enumerate(lines) if any(k in x for k in keys))
        end = starts[i + 1] - 1 if i + 1 < len(starts) else ""
        out[name] = pygrib.fromstring(get(url, f"{starts[i]}-{end}"))
    return out


def latest(template, hours, last):
    """The newest run whose final forecast hour is already posted."""
    now = datetime.now(timezone.utc).replace(minute=0, second=0, microsecond=0)
    for back in range(2, 40):
        d = now - timedelta(hours=back)
        if d.hour not in hours:
            continue
        try:
            get(template.format(d=d, f=last) + ".idx", tries=1)
            return d
        except Exception:
            continue
    sys.exit("no model run found")


class Sampler:
    """Bilinear sampling of a model grid at the output points, set up once per grid."""

    def __init__(self, msg, lats, lons):
        k = msg
        if k.gridType == "lambert":
            r = 6371229.0
            lat1, lat2 = math.radians(k["Latin1InDegrees"]), math.radians(k["Latin2InDegrees"])
            lat0, lon0 = math.radians(k["LaDInDegrees"]), math.radians(k["LoVInDegrees"])
            n = math.sin(lat1) if abs(lat1 - lat2) < 1e-9 else math.log(math.cos(lat1) / math.cos(lat2)) / math.log(
                math.tan(math.pi / 4 + lat2 / 2) / math.tan(math.pi / 4 + lat1 / 2))
            f = math.cos(lat1) * math.tan(math.pi / 4 + lat1 / 2) ** n / n

            def project(lat, lon):
                rho = r * f / np.tan(math.pi / 4 + np.radians(lat) / 2) ** n
                th = n * ((np.radians(lon) - lon0 + math.pi) % (2 * math.pi) - math.pi)
                rho0 = r * f / math.tan(math.pi / 4 + lat0 / 2) ** n
                return rho * np.sin(th), rho0 - rho * np.cos(th)

            x0, y0 = project(k["latitudeOfFirstGridPointInDegrees"], k["longitudeOfFirstGridPointInDegrees"])
            x, y = project(lats, lons)
            self.i = (x - x0) / k["DxInMetres"]
            self.j = (y - y0) / k["DyInMetres"]
            self.rot = n * ((np.radians(lons) - lon0 + math.pi) % (2 * math.pi) - math.pi)
            self.shape = (k["Ny"], k["Nx"])
            self.wrap = False
        else:  # regular lat/lon
            ni, nj = k["Ni"], k["Nj"]
            self.i = ((lons - k["longitudeOfFirstGridPointInDegrees"]) % 360) / k["iDirectionIncrementInDegrees"]
            self.j = (k["latitudeOfFirstGridPointInDegrees"] - lats) / k["jDirectionIncrementInDegrees"]
            self.rot = None
            self.shape = (nj, ni)
            self.wrap = True

    def __call__(self, msg):
        data = np.asarray(msg.values, dtype=np.float32).reshape(self.shape)
        ny, nx = self.shape
        i = self.i % nx if self.wrap else np.clip(self.i, 0, nx - 1.001)
        j = np.clip(self.j, 0, ny - 1.001)
        i0, j0 = np.floor(i).astype(int), np.floor(j).astype(int)
        i1, j1 = (i0 + 1) % nx, j0 + 1
        fx, fy = i - i0, j - j0
        return ((data[j0, i0] * (1 - fx) + data[j0, i1] * fx) * (1 - fy)
                + (data[j1, i0] * (1 - fx) + data[j1, i1] * fx) * fy)


def centres(p, lats, lons, step):
    """Lows and highs: extremes within about 6 degrees of a smoothed pressure field."""
    s = max(1, int(round(0.5 / step)))
    q = p[::s, ::s]
    for _ in range(3):
        q = (q + np.roll(q, 1, 0) + np.roll(q, -1, 0) + np.roll(q, 1, 1) + np.roll(q, -1, 1)) / 5
    w = 12
    found = []
    for kind, better, worse in (("L", np.argmin, lambda v: v > 1013), ("H", np.argmax, lambda v: v < 1018)):
        for y in range(4, q.shape[0] - 4):
            for x in range(4, q.shape[1] - 4):
                win = q[max(0, y - w):y + w + 1, max(0, x - w):x + w + 1]
                v = q[y, x]
                if worse(v) or v != (win.min() if kind == "L" else win.max()):
                    continue
                found.append([round(float(lons[y * s, x * s]), 2), round(float(lats[y * s, x * s]), 2), int(round(float(v))), kind])
    return found


def build(name, template, run, hours, bbox, step, out):
    w, s, e, n = bbox
    lon1 = np.arange(w, e + step / 2, step)
    lat1 = np.arange(n, s - step / 2, -step)  # north first, like the image rows
    lons, lats = np.meshgrid(lon1, lat1)
    folder = out / name
    folder.mkdir(parents=True, exist_ok=True)
    sample, frames = None, []
    for f in hours:
        m = messages(template.format(d=run, f=f))
        sample = sample or Sampler(m["gust"], lats, lons)
        gust, u, v, msl = (sample(m[k]) for k in ("gust", "u", "v", "msl"))
        if sample.rot is not None:  # HRRR winds are relative to the grid, not to north
            c, sn = np.cos(sample.rot), np.sin(sample.rot)
            u, v = u * c + v * sn, -u * sn + v * c
        mph = np.clip(gust * 2.236936, 0, 255)
        rgb = np.dstack([mph, np.clip(u * 2 + 128, 0, 255), np.clip(v * 2 + 128, 0, 255)])
        file = f"f{f:03d}.png"
        Image.fromarray(np.round(rgb).astype(np.uint8), "RGB").save(folder / file, optimize=True)
        dew = (sample(m["dew"]) - 273.15) * 1.8 + 32
        Image.fromarray(np.round(np.clip((dew + 30) * 2, 0, 255)).astype(np.uint8), "L").save(folder / f"d{f:03d}.png", optimize=True)
        frames.append({
            "f": f, "valid": (run + timedelta(hours=f)).strftime("%Y-%m-%dT%H:00:00Z"), "file": file,
            "max": int(round(float(mph.max()))), "centres": centres(msl / 100, lats, lons, step),
        })
        print(name, f, frames[-1]["max"], flush=True)
    meta = {
        "model": name.upper(), "run": run.strftime("%Y-%m-%dT%H:00:00Z"),
        "bbox": [float(lon1[0]), float(lat1[-1]), float(lon1[-1]), float(lat1[0])],
        "cols": len(lon1), "rows": len(lat1), "dew": True, "frames": frames,
    }
    (folder / "meta.json").write_text(json.dumps(meta, separators=(",", ":")))


AIR = {
    "refc": ":REFC:entire atmosphere", "t850": ":TMP:850 mb:", "rh700": ":RH:700 mb:",
    "absv500": ":ABSV:500 mb:", "u250": ":UGRD:250 mb:", "v250": ":VGRD:250 mb:",
}


def build_air(run, hours, out):
    """Five heights of the air over the country. Each hour is two small PNGs:
    a = radar dBZ x 3, 850 mb temperature (C + 50) x 2.5, 700 mb humidity x 2.5;
    b = 500 mb spin (1e-5/s) x 5, 250 mb wind u and v (m/s + 128)."""
    lon1, lat1 = np.arange(-130, -59.9, 0.25), np.arange(55, 19.9, -0.25)
    lons, lats = np.meshgrid(lon1, lat1)
    folder = out / "air"
    folder.mkdir(parents=True, exist_ok=True)
    sample, frames = None, []
    for f in hours:
        url = GFS.format(d=run, f=f)
        lines = get(url + ".idx").decode().splitlines()
        starts, m = [int(x.split(":")[1]) for x in lines], {}
        for name, key in AIR.items():
            i = next(i for i, x in enumerate(lines) if key in x)
            msg = pygrib.fromstring(get(url, f"{starts[i]}-{starts[i + 1] - 1 if i + 1 < len(starts) else ''}"))
            sample = sample or Sampler(msg, lats, lons)
            m[name] = sample(msg)
        pack = lambda *c: np.round(np.clip(np.dstack(c), 0, 255)).astype(np.uint8)
        Image.fromarray(pack(m["refc"] * 3, (m["t850"] - 273.15 + 50) * 2.5, m["rh700"] * 2.5), "RGB").save(folder / f"a{f:03d}.png", optimize=True)
        Image.fromarray(pack(m["absv500"] * 5e5, m["u250"] + 128, m["v250"] + 128), "RGB").save(folder / f"b{f:03d}.png", optimize=True)
        frames.append({"f": f, "valid": (run + timedelta(hours=f)).strftime("%Y-%m-%dT%H:00:00Z")})
        print("air", f, flush=True)
    (folder / "meta.json").write_text(json.dumps({"run": run.strftime("%Y-%m-%dT%H:00:00Z"), "bbox": [-130, 20, -60, 55], "cols": len(lon1), "rows": len(lat1), "frames": frames}, separators=(",", ":")))


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--out", default="site/wind", type=Path)
    ap.add_argument("--only", choices=["hrrr", "gfs", "air"])
    a = ap.parse_args()
    hrrr_hours = list(range(0, 19)) + list(range(21, 49, 3))
    if a.only in (None, "hrrr"):
        build("hrrr", HRRR, latest(HRRR, {0, 6, 12, 18}, 48), hrrr_hours, (-128, 21, -65, 52), 0.06, a.out)
    if a.only in (None, "gfs"):
        build("gfs", GFS, latest(GFS, {0, 6, 12, 18}, 120), range(0, 121, 3), (-170, 12, -50, 62), 0.25, a.out)
    if a.only in (None, "air"):
        build_air(latest(GFS, {0, 6, 12, 18}, 72), (6, 12, 18, 24, 36, 48, 60, 72), a.out)


if __name__ == "__main__":
    main()
