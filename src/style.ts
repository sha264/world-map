import type { ExpressionSpecification, LayerSpecification, StyleSpecification } from "maplibre-gl";
import { theme } from "./theme";

const COUNTRY_ZOOMS = [2.3, 2.8, 3.3, 3.9, 4.6];
const CAPITAL_ZOOMS = [3.6, 3.8, 4.4, 5.1];
const CITY_ZOOMS = [4.2, 4.8, 5.4, 5.9];

export const countryLabelLayers = COUNTRY_ZOOMS.map((z) => `country-${z}`);
export const placeLayers = [...CITY_ZOOMS.map((z) => `city-${z}`), ...CAPITAL_ZOOMS.map((z) => `capital-${z}`)];
/** 先頭の名前に含まれる Bold から太さが決まり、実際の書体は後ろの候補から選ばれる */
const boldFont = ["Label Bold", "Hiragino Sans", "Noto Sans JP", "Yu Gothic", "Meiryo", "sans-serif"];

/** 文字の層と、それが出始める拡大率 */
export const labelLayerZooms = [...countryLabelLayers, ...placeLayers].map((id) => [id, Number(id.split("-")[1])] as const);

const near = (z: number): ExpressionSpecification => ["<", ["abs", ["-", ["get", "zoom"], z]], 0.01];
const compact = <T>(yes: T, no: T) => ["case", ["get", "compact"], yes, no] as unknown as ExpressionSpecification;

function placeLayer(kind: "capital" | "city", z: number): LayerSpecification {
  const isCapital = kind === "capital";
  return {
    id: `${kind}-${z}`,
    type: "symbol",
    source: "places",
    minzoom: z,
    filter: ["all", ["==", ["get", "capital"], isCapital], near(z)],
    layout: {
      "icon-image": kind,
      "icon-padding": 0,
      "text-field": ["get", "name"],
      "text-font": ["sans-serif"],
      "text-size": ["interpolate", ["linear"], ["zoom"], 4, isCapital ? 11.5 : 11, 7, isCapital ? 14 : 13],
      // 国名が真上にある首都は下に、それ以外は空いている側に名前を置く
      "text-variable-anchor-offset": compact(
        ["literal", ["top", [0, 0.5]]],
        ["literal", ["left", [0.6, 0], "right", [-0.6, 0], "top", [0, 0.5], "bottom", [0, -0.5]]],
      ),
      "text-justify": "auto",
      "text-max-width": 20,
      "text-padding": 2,
      "symbol-sort-key": ["get", "order"],
    },
    paint: {
      "text-color": isCapital ? theme.capital : theme.cityText,
      "text-halo-color": theme.halo,
      "text-halo-width": 1.4,
    },
  };
}

function countryLayer(z: number): LayerSpecification {
  return {
    id: `country-${z}`,
    type: "symbol",
    source: "country-labels",
    minzoom: z,
    filter: near(z),
    layout: {
      "text-field": ["get", "name"],
      "text-font": boldFont,
      "text-size": ["interpolate", ["linear"], ["zoom"], 2, 12, 4, z < 3 ? 16 : 13, 7, z < 3 ? 22 : 17],
      "text-anchor": compact("bottom", "center"),
      "text-offset": compact(["literal", [0, -0.45]], ["literal", [0, 0]]),
      "text-max-width": 8,
      "text-padding": 3,
      "symbol-sort-key": ["get", "order"],
    },
    paint: { "text-color": theme.countryText, "text-halo-color": theme.halo, "text-halo-width": 1.6 },
  };
}

/** 検索で選んだ都市。混んでいても必ず出す */
const foundLayer: LayerSpecification = {
  id: "found",
  type: "symbol",
  source: "found",
  layout: {
    "icon-image": ["get", "icon"],
    "icon-size": 1.35,
    "icon-allow-overlap": true,
    "text-allow-overlap": true,
    "text-field": ["get", "name"],
    "text-font": boldFont,
    "text-size": 16,
    "text-anchor": "top",
    "text-offset": [0, 0.6],
    "text-max-width": 20,
  },
  paint: {
    "text-color": ["match", ["get", "icon"], "capital", theme.capital, theme.countryText],
    "text-halo-color": theme.halo,
    "text-halo-width": 1.8,
  },
};

/** 公開先がサブフォルダでも、読み込み役の別スレッドから正しく届く形にする */
const data = (name: string) => new URL(`${import.meta.env.BASE_URL}data/${name}.geojson`, document.baseURI).href;

export const mapStyle: StyleSpecification = {
  version: 8,
  projection: { type: "globe" },
  sources: {
    countries: { type: "geojson", data: data("countries"), promoteId: "id", tolerance: 0.2, attribution: "Natural Earth / World Bank" },
    borders: { type: "geojson", data: data("borders"), tolerance: 0.2 },
    "country-labels": { type: "geojson", data: data("country-labels") },
    places: { type: "geojson", data: data("places") },
    found: { type: "geojson", data: { type: "FeatureCollection", features: [] } },
  },
  layers: [
    { id: "ocean", type: "background", paint: { "background-color": theme.ocean } },
    {
      id: "land",
      type: "fill",
      source: "countries",
      paint: {
        "fill-color": [
          "case",
          ["boolean", ["feature-state", "selected"], false], theme.selected,
          ["==", ["get", "id"], "aq"], theme.ice,
          ["==", ["get", "id"], ""], theme.unclaimed,
          ["match", ["get", "color"], ...theme.land.flatMap((c, i) => [i + 1, c]), theme.unclaimed],
        ] as unknown as ExpressionSpecification,
      },
    },
    {
      id: "borders",
      type: "line",
      source: "borders",
      layout: { "line-join": "round", "line-cap": "round" },
      paint: { "line-color": theme.border, "line-width": ["interpolate", ["linear"], ["zoom"], 1, 0.6, 4, 1.4, 7, 2.4] },
    },
    // 後ろの層ほど場所取りで優先される: 都市 < 首都 < 国名、小さい国 < 大きい国
    ...CITY_ZOOMS.toReversed().map((z) => placeLayer("city", z)),
    ...CAPITAL_ZOOMS.toReversed().map((z) => placeLayer("capital", z)),
    ...COUNTRY_ZOOMS.toReversed().map(countryLayer),
    foundLayer,
  ],
};
