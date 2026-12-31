"""World lines for the globes, from Natural Earth 1:50m (public domain). python scripts/build_world.py <folder with the four geojson files>"""
import json, math, sys
src, out = sys.argv[1], "public/geo/world.json"

def simplify(p, tol):
    if len(p) < 3: return p
    keep, stack = {0, len(p) - 1}, [(0, len(p) - 1)]
    while stack:
        a, b = stack.pop(); (x0, y0), (x1, y1) = p[a][:2], p[b][:2]; L = math.hypot(x1 - x0, y1 - y0); far, at = tol, -1
        for i in range(a + 1, b):
            x, y = p[i][:2]; d = abs((x1 - x0) * (y0 - y) - (x0 - x) * (y1 - y0)) / L if L else math.hypot(x - x0, y - y0)
            if d > far: far, at = d, i
        if at > 0: keep.add(at); stack += [(a, at), (at, b)]
    return [p[i] for i in sorted(keep)]

def lines(name, ok=lambda p: True):
    for f in json.load(open(f"{src}/{name}.json"))["features"]:
        g = f["geometry"]
        if not g or not ok(f["properties"]): continue
        c = g["coordinates"]
        yield from {"LineString": [c], "MultiLineString": c, "Polygon": c[:1]}.get(g["type"], [r for q in c for r in q[:1]] if g["type"] == "MultiPolygon" else [])

def pack(ls, tol, least):
    # Tenths of a hundredth of a degree would be wasted: whole twentieths, each point as a step from the last.
    res = []
    for l in ls:
        p = simplify(l, tol)
        if len(p) < 2 or max(abs(p[0][0] - q[0]) + abs(p[0][1] - q[1]) for q in p) < least: continue
        q = [(round(x[0] * 20), round(x[1] * 20)) for x in p]; row = [*q[0]]
        for a, b in zip(q, q[1:]):
            if a != b: row += [b[0] - a[0], b[1] - a[1]]
        if len(row) > 2: res.append(row)
    return res

world = {"coast": pack(lines("ne_50m_coastline"), 0.05, 0.5), "lakes": pack(lines("ne_50m_lakes", lambda p: p.get("scalerank", 9) <= 1), 0.05, 0.6),
         "borders": pack(lines("ne_50m_admin_0_boundary_lines_land"), 0.05, 0.2), "states": pack(lines("ne_50m_admin_1_states_provinces_lines", lambda p: (p.get("adm0_a3") or p.get("ADM0_A3")) in ("USA", "CAN", "MEX")), 0.04, 0.2)}
json.dump(world, open(out, "w"), separators=(",", ":"))
print({k: len(v) for k, v in world.items()})
