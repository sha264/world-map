/** 生成データの抜け・食い違いを見つける。npm run check / npm run build で走る */
import { existsSync, readFileSync } from "node:fs";
import worldCountries from "world-countries";
import { landHoles } from "./holes";
import { searchEntries } from "../src/search-match";
import type { Country, SearchEntry } from "../src/types";

const json = (path: string) => JSON.parse(readFileSync(path, "utf8"));
const countries: Country[] = json("src/generated/countries.json");
const ids = new Set(countries.map((c) => c.id));
/** 国の形(国境の線は除く) */
const landOf = (file: string): any[] => json(`public/data/${file}.geojson`).features.filter((f: any) => f.geometry?.type.includes("Polygon"));
const shapeIds = new Set<string>(landOf("countries").map((f) => f.properties.id));
const labels = json("public/data/country-labels.geojson").features;
const places = json("public/data/places.geojson").features;
const errors: string[] = [];
const expect = (ok: unknown, message: string) => { if (!ok) errors.push(message); };

const noCapital = new Set(["aq", "tf", "hm", "io", "gs", "hk", "mo"]);
expect(ids.size === countries.length, "国コードが重複している");
for (const c of countries) {
  expect(shapeIds.has(c.id), `${c.name}: 地図の形がない`);
  expect(existsSync(`public/flags/${c.id}.svg`), `${c.name}: 国旗がない`);
  expect(c.capitals.length > 0 || noCapital.has(c.id), `${c.name}: 首都がない`);
  expect(c.population === null || c.population > 0, `${c.name}: 人口がおかしい`);
  expect(c.center?.every(Number.isFinite) && c.radius >= 0 && c.radius < 60, `${c.name}: 中心か広がりがおかしい(${c.center} / ${c.radius})`);
}
for (const id of shapeIds) expect(id === "" || ids.has(id), `${id}: 形はあるが国の情報がない`);
for (const w of worldCountries) if (w.unMember) expect(ids.has(w.cca2.toLowerCase()), `国連加盟国 ${w.name.common} がない`);
expect(labels.length === countries.length, "国名ラベルの数が国の数と合わない");
for (const p of [...labels, ...places]) {
  expect(/[\u3040-\u30ff\u4e00-\u9fff]/.test(p.properties.name), `${p.properties.name}: 日本語名でない`);
}

// ラベルの拡大率は style.ts の層と一致していないと表示されない
const style = readFileSync("src/style.ts", "utf8");
const zooms = (name: string) => JSON.parse(style.match(new RegExp(`${name}_ZOOMS = (\\[.*?\\])`))![1]) as number[];
const covers = (list: number[], z: number) => list.some((v) => Math.abs(v - z) < 0.01);
for (const { properties: p } of labels) expect(covers(zooms("COUNTRY"), p.zoom), `${p.name}: 拡大率 ${p.zoom} の層がない`);
for (const { properties: p } of places) expect(covers(zooms(p.capital ? "CAPITAL" : "CITY"), p.zoom), `${p.name}: 拡大率 ${p.zoom} の層がない`);

for (const file of ["countries", "countries-far"]) {
  const holes = await landHoles(JSON.stringify({ type: "FeatureCollection", features: landOf(file) }));
  expect(holes.length === 0, `${file}: 陸地に穴がある: ${holes.map((h) => h[0]).join(" / ")}`);
}
const farIds = new Set<string>(landOf("countries-far").map((f) => f.properties.id));
for (const id of shapeIds) expect(farIds.has(id), `${id}: 引いて見る用の形がない`);

// 州・都道府県
const regionNames = new Set<string>(json("public/data/regions.geojson").features.filter((f: any) => f.geometry.type === "Point").map((f: any) => f.properties.name));
for (const name of ["北海道", "東京都", "沖縄県", "カリフォルニア州", "バイエルン自由州", "イングランド"]) expect(regionNames.has(name), `州・都道府県: ${name}がない`);

const seen = new Set<string>();
for (const { properties: p } of places) {
  expect(!/[ァ-ヶー](県|郡|地区|州)$/.test(p.name), `${p.name}: 都市名でなく行政区画の名前になっている`);
  expect(!seen.has(p.id + p.name), `${p.name}: 同じ国に2つある`);
  seen.add(p.id + p.name);
}

// 検索: 代表的な入力で、期待する候補が先頭に来るか
const entries: SearchEntry[] = json("src/generated/search.json");
// カードの首都名は、この一覧の位置へ移動する
for (const c of countries) for (const { name } of c.capitals) {
  expect(entries.some((e) => e.kind === "capital" && e.id === c.id && e.name === name), `${c.name}: 首都${name}の位置がない`);
}
expect(entries.length === labels.length + places.length, "検索の候補数が地図の名前の数と合わない");
for (const [query, name] of [
  ["日本", "日本"], ["にほん", "日本"], ["japan", "日本"], ["ふらんす", "フランス"], ["べとなむ", "ベトナム"], 
  ["とうきょう", "東京"], ["TOKYO", "東京"], ["sao paulo", "サンパウロ"], ["ニューヨーク", "ニューヨーク"], ["うぃーん", "ウィーン"],
  ["べねつぃあ", "ヴェネツィア"], ["イギリス", "イギリス"], ["べにす", "ヴェネツィア"], ["osaka", "大阪"], ["ギニア", "ギニア"],
] as const) {
  const top = searchEntries(entries, query)[0]?.name;
  expect(top === name, `検索「${query}」の先頭が ${top}(期待: ${name})`);
}

if (errors.length) { console.error(errors.join("\n")); process.exit(1); }
console.log(`データ確認OK(国・地域 ${countries.length}、都市 ${places.length})`);
