import { addProtocol, AttributionControl, Map as GlobeMap, setWorkerUrl, type GeoJSONSource, type MapMouseEvent, type PointLike } from "maplibre-gl";
import workerUrl from "maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url";
import "maplibre-gl/dist/maplibre-gl.css";
import "./style.css";
import { renderCard } from "./card";
import { setupSearch } from "./search";
import countryList from "./generated/countries.json";
import searchList from "./generated/search.json";
import { countryLabelLayers, dataUrl, labelLayerZooms, landLayerIds, landSources, mapStyle, placeLayers, REGION_LOAD_ZOOM, regionLayers, regionSource, selectedLayers, WARMUP } from "./style";
import { mapFont, theme } from "./theme";
import type { Country, SearchEntry } from "./types";

setWorkerUrl(workerUrl);
addProtocol("page", async ({ url }, { signal }) => {
  const res = await fetch(dataUrl(url.slice("page://".length)), { signal });
  if (!res.ok) throw new Error(`${url}: ${res.status}`);
  return { data: await res.json() };
});

const countries = new Map((countryList as Country[]).map((c) => [c.id, c]));
/** その国の首都と都市(都市は人口の多い順) */
const placesOf = (id: string) => (searchList as SearchEntry[]).filter((e) => e.kind !== "country" && e.id === id);
const container = document.querySelector<HTMLElement>("#map")!;
const card = document.querySelector<HTMLElement>("#card")!;

const HOME: [number, number] = [135, 24];

/** 地球の半径を画面上で radius px にする拡大率 */
const zoomForRadius = (radius: number, latitude: number) =>
  Math.log2((radius * 2 * Math.PI * Math.cos((latitude * Math.PI) / 180)) / 512);
/** カメラから地表までの距離(px)。視野角は既定の36.87度なので高さの1.5倍 */
const cameraDistance = () => container.clientHeight * 1.5;

/** 地球儀全体が画面に収まる拡大率 */
function fitZoom(latitude = 0) {
  const visible = Math.min(container.clientWidth, container.clientHeight) * 0.44;
  // 遠近があるため、見える輪郭は実際の半径より小さい。見える大きさから逆算する
  const sin = visible / Math.hypot(visible, cameraDistance());
  return zoomForRadius((sin * cameraDistance()) / (1 - sin), latitude);
}

/** 画面の下をふさいでいるカードの高さ。隅にあるだけなら 0 */
const coveredHeight = () => (!card.hidden && card.offsetWidth > container.clientWidth * 0.6 ? card.offsetHeight + 24 : 0);

/** 国の全体が画面に収まる拡大率 */
function countryFitZoom({ center, radius }: Country) {
  const half = Math.min(container.clientWidth, container.clientHeight - coveredHeight()) * 0.42;
  const angle = (Math.min(Math.max(radius, 0.05), 60) * Math.PI) / 180;
  // 中心から angle 離れた地表は、R·sin(angle) 横にずれ、R·(1−cos(angle)) 奥に下がって見える
  const denominator = Math.sin(angle) - (half / cameraDistance()) * (1 - Math.cos(angle));
  return zoomForRadius(half / denominator, center[1]);
}

/** 縮小の限界と文字の出始めを画面の大きさに合わせる。どの画面でも、全体表示では文字を出さない */
function fitToScreen() {
  map.setMinZoom(fitZoom() - 0.6);
  for (const [id, zoom] of labelLayerZooms) map.setLayerZoomRange(id, Math.max(zoom, fitZoom(HOME[1]) + 0.4), 24);
}

const map = new GlobeMap({
  container,
  style: mapStyle,
  center: HOME,
  zoom: fitZoom(HOME[1]),
  minZoom: fitZoom() - 0.6,
  maxZoom: 9,
  localIdeographFontFamily: mapFont,
  dragRotate: false,
  pitchWithRotate: false,
  touchPitch: false,
  fadeDuration: 200,
  attributionControl: false,
});
map.addControl(new AttributionControl({ compact: true }), "bottom-right");
map.touchZoomRotate.disableRotation();
map.keyboard.disableRotation();

// 2本指スクロール(ホイール)は地球儀を回す。拡大縮小はピンチ(ブラウザは Ctrl 付きホイールとして届ける)か Ctrl/⌘+ホイール
const scroll = { x: 0, y: 0, frame: 0 };
container.addEventListener("wheel", (e) => {
  if (e.ctrlKey || e.metaKey) return;
  e.preventDefault();
  e.stopPropagation();
  const unit = e.deltaMode === WheelEvent.DOM_DELTA_LINE ? 20 : 1;
  scroll.x += e.deltaX * unit;
  scroll.y += e.deltaY * unit;
  // 1コマの間に何度届いても、動かすのは1回にまとめる
  scroll.frame ||= requestAnimationFrame(() => {
    map.panBy([scroll.x, scroll.y], { animate: false });
    scroll.x = scroll.y = scroll.frame = 0;
  });
}, { capture: true, passive: false });

/** 都市の点。首都は赤い二重丸、それ以外は灰色の点 */
function dot(color: string, isCapital: boolean) {
  const scale = 3;
  const size = (isCapital ? 12 : 8) * scale;
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = size;
  const g = canvas.getContext("2d")!;
  const disc = (radius: number, fill: string) => {
    g.beginPath();
    g.arc(size / 2, size / 2, radius * scale, 0, Math.PI * 2);
    g.fillStyle = fill;
    g.fill();
  };
  disc(isCapital ? 6 : 4, "#fff");
  disc(isCapital ? 4.8 : 2.8, color);
  if (isCapital) disc(1.8, "#fff");
  return { image: g.getImageData(0, 0, size, size), options: { pixelRatio: scale } };
}
map.on("style.load", () => {
  fitToScreen();
  for (const [name, color] of [["capital", theme.capital], ["city", theme.city]] as const) {
    const { image, options } = dot(color, name === "capital");
    map.addImage(name, image, options);
  }
  map.addImage(WARMUP, new ImageData(1, 1)); // 透明
});

// 州・都道府県は、初めて拡大したときに取り寄せる
const loadRegions = () => {
  if (map.getZoom() < REGION_LOAD_ZOOM || !map.getLayer("land")) return;
  map.off("zoom", loadRegions);
  map.addSource("regions", regionSource);
  for (const { layer, before } of regionLayers) map.addLayer(layer, before);
};
map.on("zoom", loadRegions);

// --- 国の選択 ---
let selected: string | null = null;

function highlight(id: string, on: boolean) {
  for (const source of landSources) if (map.getSource(source)) map.setFeatureState({ source, id }, { selected: on });
}

function select(id: string | null) {
  markCity(null);
  if (id === selected) return;
  if (selected) highlight(selected, false);
  selected = id;
  const places = id ? placesOf(id) : [];
  showPoints("selected", places.map((p, order) => [p, { id: p.id, name: p.name, capital: p.kind === "capital", compact: p.compact ?? false, order }]));
  if (!id) {
    card.hidden = true;
    // カードが空けていた分を戻し、地球儀を画面全体の真ん中へ
    if (map.getPadding().bottom) map.easeTo({ padding: { bottom: 0 }, duration: 400 });
    return;
  }
  highlight(id, true);
  renderCard(card, countries.get(id)!, places, { onClose: () => select(null), onPlace: visit });
}

/** 地図に重ねる点を入れ替える */
const shown = new Map<string, number>();
function showPoints(source: "selected" | "found", points: [SearchEntry, Record<string, unknown>][]) {
  if (!points.length && !shown.get(source)) return; // 空のままなら描き直さない
  shown.set(source, points.length);
  map.getSource<GeoJSONSource>(source)?.setData({
    type: "FeatureCollection",
    features: points.map(([p, properties]) => ({ type: "Feature", properties, geometry: { type: "Point", coordinates: p.at } })),
  });
}

/** 検索で選んだ都市を目立たせる */
const markCity = (entry: SearchEntry | null) =>
  showPoints("found", entry ? [[entry, { id: entry.id, name: entry.name, icon: entry.kind }]] : []);

// 文字と点の描画の準備は、初めて描くときに画面を止める。最初のタップや拡大で止まらないよう、
// 地球儀が出たあとの空き時間に、見えない文字を1つ描いて済ませておく
map.once("idle", () => {
  if (selected || shown.get("found")) return;
  const { lng, lat } = map.getCenter();
  showPoints("found", [[{ at: [lng, lat] } as SearchEntry, { id: "", name: "ア", icon: WARMUP }]]);
  map.once("idle", () => { if (!selected) markCity(null); });
});

/** 検索の候補やカードの都市名から、その場所へ飛ぶ */
function visit(entry: SearchEntry) {
  select(entry.id || null);
  if (entry.kind !== "country") markCity(entry);
  cancelCentering();
  const country = countries.get(entry.id);
  const visible = Math.max(entry.zoom, fitZoom(HOME[1]) + 0.4) + 0.1; // 名前が出る拡大率
  const isCountry = entry.kind === "country" && country;
  map.flyTo({
    center: isCountry ? country.center : entry.at,
    zoom: isCountry ? Math.min(Math.max(countryFitZoom(country), visible), visible + 1.5) : visible + 0.4,
    padding: { bottom: coveredHeight() },
    duration: 1600,
  });
}
setupSearch(countries, visit);

interface Hit { id: string; /** 都市や首都をタップしたときの位置 */ city?: [number, number] }

/** 文字や点を優先し、次に国の形、最後に指先の近くにある小さな島や国を探す */
function hitAt({ x, y }: { x: number; y: number }): Hit | null {
  if (!map.getLayer("land")) return null; // 読み込み中
  const around = (r: number): [PointLike, PointLike] => [[x - r, y - r], [x + r, y + r]];
  const pick = (area: PointLike | [PointLike, PointLike], layers: string[]): Hit | undefined => {
    const f = map.queryRenderedFeatures(area, { layers }).find((f) => countries.has(f.properties.id));
    if (!f) return undefined;
    const isCity = !landSources.includes(f.source) && f.source !== "country-labels";
    return { id: f.properties.id, city: isCity && f.geometry.type === "Point" ? (f.geometry.coordinates as [number, number]) : undefined };
  };
  return pick(around(4), ["found", ...selectedLayers, ...countryLabelLayers, ...placeLayers]) ?? pick([x, y], landLayerIds) ?? pick(around(10), landLayerIds) ?? null;
}

map.on("click", (e: MapMouseEvent) => {
  // 地球の外側のタップは「閉じる」
  const back = map.project(map.unproject(e.point));
  const onGlobe = Math.hypot(back.x - e.point.x, back.y - e.point.y) < 2;
  const hit = onGlobe ? hitAt(e.point) : null;
  select(hit?.id ?? null);
  cancelCentering();
  // ダブルタップの拡大や、続けてのドラッグとぶつからないよう、一呼吸おいてから動かす
  if (hit) centering = window.setTimeout(() => centerOn(hit), 220);
});

let centering = 0;
const cancelCentering = () => window.clearTimeout(centering);
map.on("movestart", cancelCentering);

/** 国を真ん中へ。はみ出すほど拡大しているときは全体が見えるまで引く。都市なら拡大率はそのまま */
function centerOn({ id, city }: Hit) {
  const country = countries.get(id)!;
  const center = city ?? country.center;
  const cos = (lat: number) => Math.cos((lat * Math.PI) / 180);
  // 見た目の大きさを保ったまま緯度が変わると、拡大率の数値は変わる
  const sameSize = map.getZoom() + Math.log2(cos(center[1]) / cos(map.getCenter().lat));
  const zoom = city ? sameSize : Math.min(sameSize, countryFitZoom(country));
  map.easeTo({ center, zoom, padding: { bottom: coveredHeight() }, duration: 700 });
}

// 指の操作でもタップのたびに mousemove が届くので、マウスのある端末だけで調べる
if (matchMedia("(hover: hover)").matches) {
  map.on("mousemove", (e) => {
    if (!map.isMoving()) map.getCanvas().style.cursor = hitAt(e.point) ? "pointer" : "";
  });
}

// --- ボタンとキー ---
const on = (id: string, action: () => void) => document.getElementById(id)!.addEventListener("click", action);
on("zoom-in", () => map.easeTo({ zoom: map.getZoom() + 1, duration: 450 }));
on("zoom-out", () => map.easeTo({ zoom: map.getZoom() - 1, duration: 450 }));
on("home", () => map.flyTo({ center: HOME, zoom: fitZoom(HOME[1]), padding: { bottom: coveredHeight() }, duration: 1200 }));
addEventListener("keydown", (e) => e.key === "Escape" && select(null));
map.on("resize", () => map.getLayer("land") && fitToScreen());

if (import.meta.env.DEV) Object.assign(window, { map });
