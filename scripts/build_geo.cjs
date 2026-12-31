// Builds the small map files in public/geo from npm datasets (run once after updating them).
const fs = require("node:fs");
const { feature } = require("topojson-client");
const cities = require("all-the-cities");

const USPS = "01AL 02AK 04AZ 05AR 06CA 08CO 09CT 10DE 11DC 12FL 13GA 15HI 16ID 17IL 18IN 19IA 20KS 21KY 22LA 23ME 24MD 25MA 26MI 27MN 28MS 29MO 30MT 31NE 32NV 33NH 34NJ 35NM 36NY 37NC 38ND 39OH 40OK 41OR 42PA 44RI 45SC 46SD 47TN 48TX 49UT 50VT 51VA 53WA 54WV 55WI 56WY";
const code = Object.fromEntries(USPS.split(" ").map((x) => [x.slice(0, 2), x.slice(2)]));
const r = (n) => Math.round(n * 100) / 100;
const rings = (g) => (g.type === "Polygon" ? g.coordinates : g.coordinates.flat()).map((ring) => {
  const out = [];
  for (const [x, y] of ring) {
    const last = out[out.length - 1];
    if (!last || Math.abs(x - last[0]) > 0.02 || Math.abs(y - last[1]) > 0.02) out.push([r(x), r(y)]);
  }
  return out;
}).filter((ring) => ring.length > 3);

const states = feature(require("us-atlas/states-10m.json"), require("us-atlas/states-10m.json").objects.states).features
  .filter((f) => code[f.id])
  .map((f) => ({ id: code[f.id], name: f.properties.name, rings: rings(f.geometry) }))
  .sort((a, b) => a.name.localeCompare(b.name));
fs.writeFileSync("public/geo/states.json", JSON.stringify(states));

const world = require("world-atlas/countries-50m.json");
const near = ["Canada", "Mexico", "Cuba", "Bahamas", "Guatemala", "Belize"];
const outlines = feature(world, world.objects.countries).features.filter((f) => near.includes(f.properties.name)).flatMap((f) => rings(f.geometry));
fs.writeFileSync("public/geo/outlines.json", JSON.stringify(outlines));

const list = cities
  .filter((c) => ["US", "CA", "MX"].includes(c.country) && c.population >= 8000)
  .sort((a, b) => b.population - a.population)
  .map((c) => [c.name.replace(/(-(Davidson|Fayette)|\/.*| \(balance\)| (metropolitan|consolidated|urban) .*)/gi, ""), c.country === "US" ? c.adminCode : c.country === "CA" ? "CAN" : c.country, // "CA" is California r(c.loc.coordinates[0]), r(c.loc.coordinates[1]), c.population]);
fs.writeFileSync("public/geo/cities.json", JSON.stringify(list));
console.log(states.length, "states", outlines.length, "outlines", list.length, "cities");
