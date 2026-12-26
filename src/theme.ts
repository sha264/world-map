/** 地図の色。CSS側の色は style.css にある */
export const theme = {
  ocean: "#b5dcea",
  /** 隣り合う国が同じ色にならない番号(1〜7)に対応する */
  land: ["#f2d58a", "#a9d08e", "#f0b49a", "#c9b8e0", "#9fd0bd", "#eec0cf", "#d9cf9c"],
  ice: "#f6f8f8",
  unclaimed: "#dcd8cd",
  selected: "#f0803c",
  border: "#ffffff",
  /** 州・都道府県。国境や都市より目立たせない */
  regionLine: "rgba(43,52,64,0.16)",
  regionText: "#59616c",
  regionHalo: "rgba(255,255,255,0.55)",
  countryText: "#2b3440",
  cityText: "#48525e",
  capital: "#d1293d",
  city: "#48525e",
  halo: "rgba(255,255,255,0.9)",
};
/** 端末にある日本語フォントで描く(フォントの配信は不要) */
export const mapFont = '"Hiragino Sans", "Noto Sans JP", "Yu Gothic", "Meiryo", sans-serif';
