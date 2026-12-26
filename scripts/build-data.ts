/**
 * 公開データを取得し、アプリが読む形(public/data, public/flags, src/generated)に整える。
 * 使い方: npm run data        取得済みのファイルがあれば再利用
 *         npm run data -- --refresh   取り直す(人口の更新など)
 */
import { existsSync } from "node:fs";
import { cp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import mapshaper from "mapshaper";
import { landHoles } from "./holes";
import type { Capital, Country, SearchEntry } from "../src/types";
import {
  ALIASES, BELONGS_TO, CAPITALS, CITY_NAME, COUNTRY_NAME, DROP, DROP_CITIES, FAMOUS, MERGE_INTO, NO_CAPITAL, NO_REGIONS, UK_NATIONS, UNCLAIMED, UNINHABITED,
} from "./overrides";

const CACHE = ".data-src";
const NE = "https://raw.githubusercontent.com/nvkelso/natural-earth-vector/master/geojson";
const SOURCES = {
  // 日本政府の立場に沿った国境版(北方領土・竹島など)
  "ne_10m_admin_0_countries_jpn.geojson": `${NE}/ne_10m_admin_0_countries_jpn.geojson`,
  "ne_10m_populated_places.geojson": `${NE}/ne_10m_populated_places.geojson`,
  "ne_10m_admin_1_states_provinces.geojson": `${NE}/ne_10m_admin_1_states_provinces.geojson`,
  "worldbank_population.json":
    "https://api.worldbank.org/v2/country/all/indicator/SP.POP.TOTL?format=json&mrnev=1&per_page=400",
};
/** 残す頂点の割合。小さいほど形が単純になる */
const DETAIL = "8%";
/** 引いて見る用の形で残す細かさ(m)。この用途で最も拡大したときの、画面の約1px */
const FAR_DETAIL = 16000;

type Props = Record<string, any>;
interface Feature { type: "Feature"; properties: Props; geometry: { type: string; coordinates: any } }
interface Collection { type: "FeatureCollection"; features: Feature[] }

async function source(name: keyof typeof SOURCES) {
  const path = join(CACHE, name);
  if (!existsSync(path) || process.argv.includes("--refresh")) {
    console.log("取得:", name);
    const res = await fetch(SOURCES[name]);
    if (!res.ok) throw new Error(`${name}: HTTP ${res.status}`);
    await mkdir(CACHE, { recursive: true });
    await writeFile(path, Buffer.from(await res.arrayBuffer()));
  }
  return JSON.parse(await readFile(path, "utf8"));
}

const point = (coordinates: [number, number], properties: Props): Feature => ({
  type: "Feature", properties, geometry: { type: "Point", coordinates },
});
const collection = (features: Feature[]): Collection => ({ type: "FeatureCollection", features });

const world: Collection = await source("ne_10m_admin_0_countries_jpn.geojson");
const cities: Props[] = (await source("ne_10m_populated_places.geojson") as Collection).features.map((f) => f.properties);
const population = new Map<string, { value: number; date: string }>(
  (await source("worldbank_population.json"))[1].map((r: any) => [r.countryiso3code, r]),
);

// --- 国の形 ---
const byCode = new Map(world.features.map((f) => [f.properties.ADM0_A3 as string, f.properties]));
const idOf = (a3: string) => (UNCLAIMED.has(a3) ? "" : (byCode.get(a3)!.ISO_A2_EH as string).toLowerCase());
const shapes = collection(
  world.features.filter((f) => !DROP.has(f.properties.ADM0_A3)).map((f) => {
    const a3 = MERGE_INTO[f.properties.ADM0_A3] ?? f.properties.ADM0_A3;
    return { ...f, properties: { id: idOf(a3), color: byCode.get(a3)!.MAPCOLOR7 } };
  }),
);
// 領有が争われ、どの国にも入っていない陸地。放っておくと海に見える
for (const ring of await landHoles(JSON.stringify(shapes))) {
  shapes.features.push({ type: "Feature", properties: { id: "", color: 0 }, geometry: { type: "Polygon", coordinates: [ring.toReversed()] } });
}
const out: Record<string, Uint8Array> = await mapshaper.applyCommands(
  [
    "-i world.json",
    "-dissolve id copy-fields=color",
    `-simplify weighted ${DETAIL} keep-shapes`,
    "-clean",
    "-o countries.geojson precision=0.001",
    "-innerlines",
    "-o borders.geojson precision=0.001",
  ].join(" "),
  { "world.json": JSON.stringify(shapes) },
);
// 引いて見る用。塗りと国境を同じ形から作るので、簡略にしても互いにずれない
Object.assign(out, await mapshaper.applyCommands(
  [
    "-i countries.json",
    `-simplify weighted interval=${FAR_DETAIL} keep-shapes`,
    "-clean",
    "-o countries-far.geojson precision=0.001",
    "-innerlines",
    "-o borders-far.geojson precision=0.001",
  ].join(" "),
  { "countries.json": Buffer.from(out["countries.geojson"]).toString() },
));

// --- 国の中心と広がり(球面上で計算するので、日付変更線をまたぐ国でもずれない) ---
type Vec = [number, number, number];
type LngLat = [number, number];
const RAD = Math.PI / 180;
const toVec = ([lng, lat]: number[]): Vec => [Math.cos(lat * RAD) * Math.cos(lng * RAD), Math.cos(lat * RAD) * Math.sin(lng * RAD), Math.sin(lat * RAD)];

/** 多角形の面積と重心。縦を sin(緯度) にすると面積が正しくなり、高緯度の国でも重心が北へずれない */
function measure(ring: number[][]) {
  let area = 0, x = 0, y = 0;
  for (let i = 0; i < ring.length - 1; i++) {
    const [x1, y1] = [ring[i][0] * RAD, Math.sin(ring[i][1] * RAD)];
    const [x2, y2] = [ring[i + 1][0] * RAD, Math.sin(ring[i + 1][1] * RAD)];
    const cross = x1 * y2 - x2 * y1;
    area += cross; x += (x1 + x2) * cross; y += (y1 + y2) * cross;
  }
  const centroid: LngLat = [x / (3 * area) / RAD, Math.asin(y / (3 * area)) / RAD];
  return { ring, area: Math.abs(area / 2), centroid };
}
type Part = ReturnType<typeof measure>;
const partsOf = (g: Feature["geometry"]): Part[] =>
  ((g.type === "Polygon" ? [g.coordinates] : g.coordinates) as number[][][][]).map((p) => measure(p[0])).filter((p) => p.area > 0);

function extentOf(parts: Part[]): Pick<Country, "center" | "radius"> {
  const largest = Math.max(...parts.map((p) => p.area));
  const main = parts.filter((p) => p.area >= largest * 0.25);
  const sum: Vec = [0, 0, 0];
  for (const p of main) toVec(p.centroid).forEach((v, i) => (sum[i] += v * p.area));
  const length = Math.hypot(...sum);
  const c = sum.map((v) => v / length) as Vec;
  const angles = main.flatMap((p) => p.ring.map((q) => { const v = toVec(q); return Math.acos(Math.min(1, v[0] * c[0] + v[1] * c[1] + v[2] * c[2])) / RAD; }));
  const round = (v: number) => Math.round(v * 100) / 100;
  return { center: [round(Math.atan2(c[1], c[0]) / RAD), round(Math.asin(c[2]) / RAD)], radius: round(Math.max(...angles)) };
}
const partsById = new Map(
  (JSON.parse(Buffer.from(out["countries.geojson"]).toString()) as Collection).features.map((f) => [f.properties.id as string, partsOf(f.geometry)]),
);

// --- 国名を置く位置 ---
/** 近い2点の距離(度)。横は緯度による縮みを直す */
const offset = (a: LngLat, b: LngLat): LngLat => [(a[0] - b[0]) * Math.cos(b[1] * RAD), a[1] - b[1]];
const distance = (a: LngLat, b: LngLat) => Math.hypot(...offset(a, b));

/** 海岸や国境までの距離。外側なら負 */
function clearance(at: LngLat, ring: number[][]) {
  let inside = false, nearest = Infinity;
  for (let i = 0; i < ring.length - 1; i++) {
    const [ax, ay] = offset(ring[i] as LngLat, at), [bx, by] = offset(ring[i + 1] as LngLat, at);
    if (ay > 0 !== by > 0 && ax + ((bx - ax) * -ay) / (by - ay) > 0) inside = !inside;
    const t = Math.min(1, Math.max(0, -(ax * (bx - ax) + ay * (by - ay)) / ((bx - ax) ** 2 + (by - ay) ** 2 || 1)));
    nearest = Math.min(nearest, Math.hypot(ax + t * (bx - ax), ay + t * (by - ay)));
  }
  return inside ? nearest : -nearest;
}

/** 重心。三日月形などで重心が国の外に出るときは、国境からいちばん遠い内側の点 */
function middleOf({ ring, centroid }: Part): LngLat {
  if (clearance(centroid, ring) > 0) return centroid;
  const xs = ring.map((p) => p[0]), ys = ring.map((p) => p[1]);
  const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  let best = centroid, depth = -Infinity;
  for (let i = 1; i < 60; i++) for (let j = 1; j < 60; j++) {
    const at: LngLat = [x0 + ((x1 - x0) * i) / 60, y0 + ((y1 - y0) * j) / 60];
    const d = clearance(at, ring);
    if (d > depth) [best, depth] = [at, d];
  }
  return best;
}

/** いちばん大きな陸地の真ん中。小さな島ばかりの国は、首都のある島を選ぶ */
function labelPoint(parts: Part[], capital?: LngLat): LngLat {
  const largest = parts.reduce((a, b) => (b.area > a.area ? b : a));
  const isTiny = largest.area < 0.0001; // 約4,000km²
  if (!capital || !isTiny) return middleOf(largest);
  return middleOf(parts.reduce((a, b) => (distance(b.centroid, capital) < distance(a.centroid, capital) ? b : a)));
}

/** 国名を真ん中に置くと、都市の点と文字が重なるか。両方が見え始める拡大率で比べる */
function overlaps(name: string, at: LngLat, zoom: number, city: Feature): boolean {
  const spot = city.geometry.coordinates as LngLat;
  const z = Math.max(zoom, city.properties.zoom) + 0.3;
  const pxPerDegree = (512 * 2 ** z) / 360 / Math.cos(at[1] * RAD);
  const [dx, dy] = offset(spot, at).map((d) => Math.abs(d) * pxPerDegree);
  const lines = Math.ceil(name.length / 8);
  return dx < (Math.min(name.length, 8) * 14) / 2 + 6 && dy < (lines * 17) / 2 + 6;
}

// --- 都市の名前 ---
const cityKey = (c: Props) => `${c.NAME}/${c.ADM0_A3}`;
function cityName(c: Props): string {
  const name: string = CITY_NAME[cityKey(c)] ?? c.NAME_JA ?? c.NAME;
  return ["CHN", "JPN", "KOR", "PRK", "TWN"].includes(c.ADM0_A3) ? name.replace(/(特別|広域)?市$/, "") : name;
}

/** 日本語名のほかに検索で当たる言葉 */
const cityWords = (c: Props): string[] => [...new Set([c.NAME, c.NAMEASCII, c.NAME_EN, ...(ALIASES[cityKey(c)] ?? [])])].filter(Boolean);

// --- 国の情報・首都・ラベル ---
const displayNames = new Intl.DisplayNames("ja", { type: "region", style: "short" });
const countries: Country[] = [];
const countryLabels: Feature[] = [];
const places: Feature[] = [];
const usedCities = new Set<Props>();
const search: SearchEntry[] = [];

for (const p of byCode.values()) {
  if (p.ADM0_A3 in MERGE_INTO || DROP.has(p.ADM0_A3) || UNCLAIMED.has(p.ADM0_A3)) continue;
  const iso: string = p.ISO_A2_EH;
  const inCountry = cities.filter((c) => c.ADM0_A3 === p.ADM0_A3 || c.ISO_A2 === iso);

  const found: { capital: Capital; at: [number, number]; words: string[] }[] = [];
  const add = (c: Props, note?: string) => {
    usedCities.add(c);
    found.push({ capital: { name: cityName(c), note }, at: [c.LONGITUDE, c.LATITUDE], words: cityWords(c) });
  };
  if (CAPITALS[iso]) {
    for (const o of CAPITALS[iso]) {
      if (o.at) { found.push({ capital: { name: o.name!, note: o.note }, at: o.at, words: [] }); continue; }
      const pool = inCountry.filter((c) => c.NAME === o.source);
      const c = (pool.length ? pool : cities.filter((x) => x.NAME === o.source && iso === "EH"))[0];
      if (!c) throw new Error(`${iso}: 首都 ${o.source} が元データにない`);
      add(c, o.note);
    }
  } else if (!NO_CAPITAL.has(iso)) {
    const national = inCountry.filter((c) => c.FEATURECLA === "Admin-0 capital");
    (national.length ? national : inCountry.filter((c) => c.FEATURECLA === "Admin-0 region capital")).forEach((c) => add(c));
  }

  const wb = population.get(p.ISO_A3_EH);
  const id = iso.toLowerCase();
  const name = COUNTRY_NAME[iso] ?? displayNames.of(iso)!;
  countries.push({
    id, name, nameEn: p.NAME_LONG, belongsTo: BELONGS_TO[iso],
    population: UNINHABITED.has(iso) ? null : wb?.value ?? p.POP_EST,
    populationYear: UNINHABITED.has(iso) ? undefined : Number(wb?.date ?? p.POP_YEAR),
    capitals: found.map((f) => f.capital),
    ...extentOf(partsById.get(id)!),
  });

  // ラベルが出る拡大率: 大きな国から順に出す
  const zoom = p.MIN_LABEL <= 1.7 ? 2.3 : p.MIN_LABEL <= 2.5 ? 2.8 : p.MIN_LABEL <= 3 ? 3.3 : p.MIN_LABEL <= 4 ? 3.9 : 4.6;
  countryLabels.push(point(labelPoint(partsById.get(id)!, found[0]?.at), { id, name, zoom, order: p.LABELRANK, compact: false }));
  search.push({ kind: "country", id, name, at: [0, 0], zoom, words: [p.NAME_LONG, p.NAME_JA, ...(ALIASES[iso] ?? [])] });
  for (const f of found) {
    search.push({ kind: "capital", id, name: f.capital.name, at: f.at, zoom: Math.max(3.6, zoom + 0.5), words: f.words });
    places.push(point(f.at, { id, name: f.capital.name, capital: true, zoom: Math.max(3.6, zoom + 0.5), order: p.LABELRANK, compact: false }));
  }
}

// --- 首都以外の代表的な都市 ---
/** 世界的に主要な都市に加え、どの国にもこの数までは人口の多い順に載せる */
const CITIES_PER_COUNTRY = 5;
const MIN_POPULATION = 100_000;
const isMajor = (c: Props) =>
  FAMOUS.has(cityKey(c)) || c.SCALERANK <= 2 || (c.SCALERANK === 3 && c.POP_MAX > 100_000) || (c.SCALERANK === 4 && c.POP_MAX > 400_000);
const countryIds = new Set(countries.map((c) => c.id));
const isoToId = (iso: string) => (countryIds.has(iso.toLowerCase()) ? iso.toLowerCase() : "");
const cityCountry = (c: Props): string => {
  const a3 = MERGE_INTO[c.ADM0_A3] ?? c.ADM0_A3;
  return byCode.has(a3) ? idOf(a3) : isoToId(c.ISO_A2 ?? "");
};
// 首都や国そのものと同じ名前の点(元データの重複や、香港・マカオなど)は載せない
const taken = new Set(countries.flatMap((c) => [c.name, ...c.capitals.map((x) => x.name)].map((n) => c.id + n)));
const candidates = cities
  .filter((c) => !usedCities.has(c) && !DROP_CITIES.has(cityKey(c)) && !taken.has(cityCountry(c) + cityName(c)))
 .toSorted((a, b) => b.POP_MAX - a.POP_MAX);
const chosen = new Set(candidates.filter(isMajor));
const perCountry = new Map<string, number>();
for (const c of chosen) perCountry.set(cityCountry(c), (perCountry.get(cityCountry(c)) ?? 0) + 1);
for (const c of candidates) {
  const id = cityCountry(c), count = perCountry.get(id) ?? 0;
  if (chosen.has(c) || !id || !c.NAME_JA || c.POP_MAX < MIN_POPULATION || count >= CITIES_PER_COUNTRY) continue;
  chosen.add(c);
  perCountry.set(id, count + 1);
}
for (const c of candidates.filter((c) => chosen.has(c))) {
  const at: LngLat = [c.LONGITUDE, c.LATITUDE];
  const id = cityCountry(c), name = cityName(c), rank: number = c.SCALERANK;
  const zoom = rank <= 1 ? 4.2 : rank <= 2 ? 4.8 : rank <= 3 ? 5.4 : 5.9;
  search.push({ kind: "city", id, name, at, zoom, words: cityWords(c) });
  places.push(point(at, { id, name, capital: false, zoom, order: 100 - Math.log10(c.POP_MAX + 1), compact: false }));
}

// --- 国名が都市と重なる国だけ、国名をその都市の真上へ逃がす ---
for (const label of countryLabels) {
  const { id, name, zoom } = label.properties;
  const city = places // 首都が先、次に大きい都市の順に並んでいる
    .filter((c) => c.properties.id === id)
    .find((c) => overlaps(name, label.geometry.coordinates, zoom, c));
  if (city) {
    label.geometry.coordinates = city.geometry.coordinates;
    label.properties.compact = city.properties.compact = true;
    search.find((e) => e.kind !== "country" && e.id === id && e.name === city.properties.name)!.compact = true;
  }
  search.find((e) => e.kind === "country" && e.id === id)!.at = label.geometry.coordinates;
}

// 候補は 国 → 首都 → 都市(人口の多い順)に並べる
const kinds = ["country", "capital", "city"];
search.sort((a, b) => kinds.indexOf(a.kind) - kinds.indexOf(b.kind));

// --- 州・都道府県 ---
const regionShapes = collection(
  (await source("ne_10m_admin_1_states_provinces.geojson") as Collection).features.flatMap(({ properties: p, geometry }): Feature[] => {
    if (!geometry || NO_REGIONS.has(p.adm0_a3)) return [];
    const nation = p.adm0_a3 === "GBR" ? UK_NATIONS[p.geonunit] : undefined;
    return [{ type: "Feature", properties: { region: nation ?? p.adm1_code, name: nation ?? p.name_ja ?? "" }, geometry }];
  }),
);
// どの国に属すかは元データの記載でなく、今の地図の国の形で決める(国境の立場をそろえるため)。
// 国境や海岸からはみ出さないよう国の形で切り取り、同じ国の中の境目だけを線にする
const regionOut: Record<string, Uint8Array> = await mapshaper.applyCommands(
  [
    "-i regions.json",
    "-dissolve region copy-fields=name",
    `-simplify weighted ${DETAIL} keep-shapes`,
    "-clean",
    "-o whole.geojson precision=0.001",
    "-i countries.json name=countries",
    "-filter Boolean(id)",
    "-target regions",
    "-join countries largest-overlap fields=id",
    "-clip countries",
    "-innerlines where='A.id === B.id'",
    "-o lines.geojson precision=0.001",
  ].join(" "),
  { "regions.json": JSON.stringify(regionShapes), "countries.json": Buffer.from(out["countries.geojson"]).toString() },
);
const regionLines: Feature[] = JSON.parse(Buffer.from(regionOut["lines.geojson"]).toString()).geometries.map((geometry: Feature["geometry"]) => ({ type: "Feature", properties: {}, geometry }));
const regionLabels = (JSON.parse(Buffer.from(regionOut["whole.geojson"]).toString()) as Collection).features.flatMap(({ properties: p, geometry }) => {
  if (!p.name || !geometry) return [];
  const part = partsOf(geometry).toSorted((a, b) => b.area - a.area)[0];
  if (!part) return [];
  // 区画の幅が名前と同じくらいになる拡大率から出す。拡大率 z では 1度が 512 * 2^z / 360 px
  const width = Math.sqrt(part.area) / RAD;
  const zoom = Math.min(8, Math.max(4, Math.log2((p.name.length * 11 * 360) / (512 * width))));
  const at = middleOf(part).map((v) => Math.round(v * 1000) / 1000) as LngLat;
  return [point(at, { name: p.name, zoom: Math.round(zoom * 10) / 10, order: Math.round(zoom * 100) })];
});

// --- 書き出し ---
for (const dir of ["public/data", "public/flags", "src/generated"]) {
  await rm(dir, { recursive: true, force: true });
  await mkdir(dir, { recursive: true });
}
// 国の形と国境は1つのファイルにする。地図はデータの数だけ下準備を描くので、分けるとその分重くなる
for (const suffix of ["", "-far"]) {
  const land: Collection = JSON.parse(Buffer.from(out[`countries${suffix}.geojson`]).toString());
  const lines: { geometries: Feature["geometry"][] } = JSON.parse(Buffer.from(out[`borders${suffix}.geojson`]).toString());
  const borders = lines.geometries.map((geometry): Feature => ({ type: "Feature", properties: {}, geometry }));
  await writeFile(`public/data/countries${suffix}.geojson`, JSON.stringify(collection([...land.features, ...borders])));
}
await writeFile("public/data/regions.geojson", JSON.stringify(collection([...regionLines, ...regionLabels])));
await writeFile("public/data/country-labels.geojson", JSON.stringify(collection(countryLabels)));
await writeFile("public/data/places.geojson", JSON.stringify(collection(places)));
await writeFile("src/generated/countries.json", JSON.stringify(countries, null, 1));
await writeFile("src/generated/search.json", JSON.stringify(search));
await Promise.all(countries.map((c) => cp(`node_modules/flag-icons/flags/4x3/${c.id}.svg`, `public/flags/${c.id}.svg`)));
console.log(`国・地域 ${countries.length} / 首都 ${places.filter((p) => p.properties.capital).length} / 都市 ${places.filter((p) => !p.properties.capital).length}`);
