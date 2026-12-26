/** 国カードに出す情報。scripts/build-data.ts が作り、画面が読む */
export interface Country {
  /** 国旗のファイル名を兼ねる ISO 3166-1 alpha-2(小文字) */
  id: string;
  name: string;
  nameEn: string;
  /** 「フランス領」など。独立国は空 */
  belongsTo?: string;
  /** null は定住者なし */
  population: number | null;
  populationYear?: number;
  capitals: Capital[];
  /** 国土の中心。離れた小さな領土は含めない */
  center: [number, number];
  /** 中心から国土の端までの角度(度)。全体が収まる拡大率の計算に使う */
  radius: number;
}

export interface Capital {
  name: string;
  /** 「行政」「国際的には未承認」など、名前だけでは誤解されるときの補足 */
  note?: string;
}

/** 検索の候補になる国・首都・都市 */
export interface SearchEntry {
  kind: "country" | "capital" | "city";
  /** 国の id。どの国にも属さないときは空 */
  id: string;
  name: string;
  at: [number, number];
  /** 地図に名前が出始める拡大率 */
  zoom: number;
  /** 国名が真上にあるので、名前を点の下に置く */
  compact?: true;
  /** 英名・読み・別名 */
  words: string[];
}
