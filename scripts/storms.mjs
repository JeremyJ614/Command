// Hurricane seasons from NHC's best tracks (their server doesn't let a phone read it directly).
// node scripts/storms.mjs --out <folder> [--years 2004-2026]   Without years: this season and last, for the scheduled job.
import { mkdirSync, writeFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";

const arg = (k, d) => { const i = process.argv.indexOf(`--${k}`); return i < 0 ? d : process.argv[i + 1]; };
const ATCF = "https://ftp.nhc.noaa.gov/atcf", out = arg("out", "site/storms"), now = new Date().getUTCFullYear();
const [from, to = from] = arg("years", `${now - 1}-${now}`).split("-").map(Number);
const TROPICAL = new Set(["TD", "TS", "HU", "TY", "ST", "TC", "SD", "SS"]), ACE = new Set(["TS", "HU", "TY", "SS"]);
const NUMBER = /^(NO-?NAME|UNNAMED|(TWENTY|THIRTY|FORTY)?-?(ONE|TWO|THREE|FOUR|FIVE|SIX|SEVEN|EIGHT|NINE|TEN|ELEVEN|TWELVE|THIRTEEN|FOURTEEN|FIFTEEN|SIXTEEN|SEVENTEEN|EIGHTEEN|NINETEEN)|TWENTY|THIRTY|FORTY)$/;
// The 2004 files carry no names; these are NHC's own for that season.
const N2004 = { al01: "Alex", al02: "Bonnie", al03: "Charley", al04: "Danielle", al05: "Earl", al06: "Frances", al07: "Gaston", al08: "Hermine", al09: "Ivan", al11: "Jeanne", al12: "Karl", al13: "Lisa", al14: "Matthew", al15: "Nicole", al16: "Otto", ep01: "Agatha", ep03: "Blas", ep04: "Celia", ep05: "Darby", ep07: "Estelle", ep08: "Frank", ep10: "Georgette", ep11: "Howard", ep12: "Isis", ep13: "Javier", ep14: "Kay", ep15: "Lester" };
const coord = (s) => { const m = /^(\d+)([NSEW])$/.exec(s ?? ""); return m ? (m[1] / 10) * (m[2] === "S" || m[2] === "W" ? -1 : 1) : null; };
async function get(url) {
  for (let i = 0; i < 3; i++) {
    const r = await fetch(url, { headers: { "User-Agent": "Mozilla/5.0 (weather graphics)" } }).catch(() => null);
    if (r?.ok) return Buffer.from(await r.arrayBuffer());
    if (r?.status === 404) return null;
    await new Promise((k) => setTimeout(k, 1500 * (i + 1)));
  }
  throw new Error(`No answer: ${url}`);
}

function storm(id, text) {
  const seen = new Set(), fixes = [];
  let name = "";
  for (const line of text.split("\n")) {
    const c = line.split(",").map((x) => x.trim());
    if (c.length < 11 || c[4] !== "BEST") continue;
    if (c[27] && !/^(INVEST|GENESIS\d*)$/.test(c[27])) name = c[27];
    const lat = coord(c[6]), lon = coord(c[7]);
    if (seen.has(c[2]) || lat === null || lon === null || (Math.abs(lat) < 0.05 && Math.abs(lon) < 0.05)) continue;
    seen.add(c[2]);
    const mb = Number(c[9]), d = c[2];
    fixes.push({ d, h: Date.UTC(+d.slice(0, 4), +d.slice(4, 6) - 1, +d.slice(6, 8), +d.slice(8, 10)) / 3.6e6, lat, lon, kt: Number(c[8]) || 0, mb: mb > 800 && mb < 1100 ? mb : 0, type: c[10] });
  }
  fixes.sort((a, b) => a.h - b.h);
  const life = fixes.filter((p) => TROPICAL.has(p.type));
  if (!life.length) return null;
  const named = N2004[id.slice(0, 4)], mbs = life.map((p) => p.mb).filter(Boolean);
  return {
    id, name: id.endsWith("2004") && named ? named : name && !NUMBER.test(name) ? name[0] + name.slice(1).toLowerCase() : "",
    peak: Math.max(...life.map((p) => p.kt)), mb: mbs.length ? Math.min(...mbs) : null, first: life[0].h, last: life.at(-1).h,
    ace: Math.round(fixes.filter((p) => ACE.has(p.type) && p.kt >= 35 && /(00|06|12|18)$/.test(p.d)).reduce((a, p) => a + p.kt * p.kt, 0) / 100) / 100,
    // hour, latitude, longitude, knots, millibars, 1 while tropical
    track: fixes.map((p) => [p.h, p.lat, p.lon, p.kt, p.mb, TROPICAL.has(p.type) ? 1 : 0]),
  };
}

mkdirSync(out, { recursive: true });
for (let year = from; year <= to; year++) {
  let ids = [], dir = "", zip = "";
  for (const [d, z] of [[`${ATCF}/archive/${year}/`, ".gz"], [`${ATCF}/btk/`, ""]]) {
    const list = (await get(d))?.toString() ?? "", re = new RegExp(`b((?:al|ep|cp)(\\d{2})${year})\\.dat`, "g");
    ids = [...new Set([...list.matchAll(re)].filter((m) => +m[2] >= 1 && +m[2] <= 49).map((m) => m[1]))].sort();
    if (ids.length) { dir = d; zip = z; break; }
  }
  const storms = [];
  for (let i = 0; i < ids.length; i += 6) storms.push(...(await Promise.all(ids.slice(i, i + 6).map(async (id) => {
    const raw = await get(`${dir}b${id}.dat${zip}`);
    return raw && storm(id, (zip ? gunzipSync(raw) : raw).toString());
  }))).filter(Boolean));
  writeFileSync(`${out}/${year}.json`, JSON.stringify({ year, made: Date.now(), storms }));
  console.log(year, storms.length, "storms", storms.filter((s) => s.id.startsWith("al") && s.peak >= 34).length, "named Atlantic");
}
