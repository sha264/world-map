/** 元データのままでは正しくない・分かりにくい箇所の手直し。直すときはここだけを変える */

/** 独立した「国」として出さず、別の国の一部として描く領域(値は合流先) */
export const MERGE_INTO: Record<string, string> = {
  ESB: "GBR", WSB: "GBR", USG: "CUB", BRI: "BRA", UMI: "USA",
  SOL: "SOM", IOA: "AUS", CSI: "AUS", ATC: "AUS", CLP: "FRA",
};

/** 描かない領域(領有が定まらない岩礁) */
export const DROP = new Set(["PGA", "SCR"]);

/** どの国にも属さない陸地。色だけ塗り、タップには反応しない */
export const UNCLAIMED = new Set(["BRT"]);

export const COUNTRY_NAME: Record<string, string> = {
  GB: "イギリス", CG: "コンゴ共和国", CD: "コンゴ民主共和国", MM: "ミャンマー", AQ: "南極大陸",
  VC: "セントビンセント・グレナディーン", KN: "セントクリストファー・ネービス",
  PF: "フランス領ポリネシア", TF: "フランス領南方・南極地域", IO: "イギリス領インド洋地域",
  VI: "アメリカ領ヴァージン諸島", VG: "イギリス領ヴァージン諸島", AS: "アメリカ領サモア",
};

const FR = "フランス領", GB = "イギリス領", US = "アメリカ領", NL = "オランダ王国の構成国", CN = "中国の特別行政区";
export const BELONGS_TO: Record<string, string> = {
  MF: FR, NC: FR, PM: FR, PF: FR, TF: FR, BL: FR, WF: FR,
  GI: GB, TC: GB, PN: GB, MS: GB, AI: GB, VG: GB, KY: GB, BM: GB, SH: GB, IO: GB, GS: GB, FK: GB,
  JE: "イギリス王室属領", GG: "イギリス王室属領", IM: "イギリス王室属領",
  VI: US, PR: US, AS: US, GU: US, MP: US,
  SX: NL, CW: NL, AW: NL, GL: "デンマーク王国の自治領", FO: "デンマーク王国の自治領", AX: "フィンランドの自治領",
  HK: CN, MO: CN, HM: "オーストラリア領", NF: "オーストラリア領",
  NU: "ニュージーランドと自由連合", CK: "ニュージーランドと自由連合",
};

/** 定住者がいない(基地の駐在者のみの)地域 */
export const UNINHABITED = new Set(["AQ", "TF", "HM", "IO", "GS"]);

/** 首都という区分がない地域 */
export const NO_CAPITAL = new Set([...UNINHABITED, "HK", "MO"]);

export interface CapitalOverride {
  /** 元データ(Natural Earth)の都市名。ない都市は at で位置を与える */
  source?: string;
  name?: string;
  at?: [number, number];
  note?: string;
}

/** 元データの首都が複数・古い・欠けている国 */
export const CAPITALS: Record<string, CapitalOverride[]> = {
  ZA: [{ source: "Pretoria", note: "行政" }, { source: "Cape Town", note: "立法" }, { source: "Bloemfontein", note: "司法" }],
  BO: [{ source: "Sucre", note: "憲法上" }, { source: "La Paz", note: "政府所在地" }],
  SZ: [{ source: "Mbabane", note: "行政" }, { source: "Lobamba", note: "立法・王宮" }],
  TZ: [{ source: "Dodoma" }],
  CI: [{ source: "Yamoussoukro" }],
  MM: [{ source: "Naypyidaw" }],
  LK: [{ source: "Sri Jayawardenepura Kotte" }],
  BJ: [{ source: "Porto-Novo" }],
  BI: [{ source: "Gitega" }],
  EH: [{ source: "Laayoune" }],
  IL: [{ source: "Jerusalem", note: "国際的には未承認" }],
  PS: [{ source: "Ramallah", note: "政府所在地" }],
  SS: [{ source: "Juba" }],
  PR: [{ source: "San Juan" }],
  // 2026年1月の大統領令でマラボから移転
  GQ: [{ name: "シウダー・デ・ラ・パス", at: [10.823, 1.589] }],
  NR: [{ name: "ヤレン", at: [166.92, -0.547] }],
  MF: [{ name: "マリゴ", at: [-63.08, 18.07] }],
  SX: [{ name: "フィリップスブルフ", at: [-63.046, 18.026] }],
  PM: [{ name: "サンピエール", at: [-56.18, 46.78] }],
  PN: [{ name: "アダムスタウン", at: [-130.1, -25.066] }],
  MS: [{ name: "ブレイズ", at: [-62.21, 16.79], note: "事実上" }],
  VI: [{ name: "シャーロット・アマリー", at: [-64.931, 18.342] }],
  BL: [{ name: "グスタビア", at: [-62.85, 17.896] }],
  AI: [{ name: "バレー", at: [-63.058, 18.217] }],
  VG: [{ name: "ロードタウン", at: [-64.62, 18.427] }],
  SH: [{ name: "ジェームズタウン", at: [-5.718, -15.925] }],
  JE: [{ name: "セント・ヘリア", at: [-2.107, 49.187] }],
  GG: [{ name: "セント・ピーター・ポート", at: [-2.536, 49.456] }],
  FO: [{ name: "トースハウン", at: [-6.77, 62.01] }],
  NF: [{ name: "キングストン", at: [167.96, -29.056] }],
  CK: [{ name: "アバルア", at: [-159.775, -21.207] }],
  WF: [{ name: "マタウトゥ", at: [-176.176, -13.282] }],
  NU: [{ name: "アロフィ", at: [-169.919, -19.053] }],
  MP: [{ name: "サイパン", at: [145.75, 15.21] }],
};

/** 都市の和名の手直し。キーは「英名/国コード(ADM0_A3)」 */
export const CITY_NAME: Record<string, string> = {
  "Tokyo/JPN": "東京", "Kyiv/UKR": "キーウ", "Odessa/UKR": "オデーサ", "Nur-Sultan/KAZ": "アスタナ",
  "Brussels/BEL": "ブリュッセル", "Sanaa/YEM": "サナア", "Frankfurt/DEU": "フランクフルト",
  "Cali/COL": "カリ", "Pasto/COL": "パスト", "Tucumán/ARG": "トゥクマン", "Bose/CHN": "百色",
  "Hami/CHN": "ハミ", "Hailar/CHN": "ハイラル", "Allahabad/IND": "プラヤーグラージ",
  "Chiang Mai/THA": "チェンマイ", "Las Palmas/ESP": "ラス・パルマス", "Santiago/DOM": "サンティアゴ",
  "Santa Cruz/BOL": "サンタ・クルス", "Melekeok/PLW": "マルキョク", "Funafuti/TUV": "フナフティ",
  "Vatican City/VAT": "バチカン", "Tarawa/KIR": "タラワ", "Denver/USA": "デンバー",
  "Laayoune/MAR": "ラーユーン", "Panama City/PAN": "パナマシティ", "Kuwait City/KWT": "クウェートシティ",
  "Luxembourg/LUX": "ルクセンブルク", "Djibouti/DJI": "ジブチ", "San Marino/SMR": "サンマリノ",
  "Niamey/NER": "ニアメ", "Shache/CHN": "ヤルカンド", "Zanzibar/TZA": "ザンジバル",
  "Zhongli/TWN": "中壢", "Ras al Khaymah/ARE": "ラアス・アル＝ハイマ", "Sonsonate/SLV": "ソンソナテ", "Hawalli/KWT": "ハワリ",
  "Louangphrabang/LAO": "ルアンパバーン", "Pakxe/LAO": "パクセー", "Pedro Juan Caballero/PRY": "ペドロ・フアン・カバリェロ",
  "Ubon Ratchathani/THA": "ウボンラーチャターニー", "Dubbo/AUS": "ダボ",
  "Bir Lehlou/SAH": "ビル・ラルフー", "Honiara/SLB": "ホニアラ", "Tarakan/IDN": "タラカン",
};

/** 人口規模にかかわらず載せる、よく知られた都市 */
export const FAMOUS = new Set(["Venice/ITA", "Florence/ITA", "Geneva/CHE", "Cusco/PER", "Edinburgh/GBR", "Bergen/NOR", "Honolulu/USA", "Anchorage/USA", "Cairns/AUS", "Darwin/AUS", "Hobart/AUS", "Naha/JPN", "Nagasaki/JPN", "Kōbe/JPN", "Yokohama/JPN", "Nagano/JPN", "Siem Reap/KHM", "Zanzibar/TZA", "Marrakesh/MAR", "Timbuktu/MLI", "Lhasa/CHN", "Luxor/EGY", "Salzburg/AUT", "Reykjavík/ISL"]);

/** 載せない都市。別の市に合併した・元データの位置や国が誤っている・人口が実際より大きすぎるもの */
export const DROP_CITIES = new Set([
  "Manukau/NZL", "Waitakere/NZL", "North Shore/NZL", "Bærum/NOR", "Saint-Louis/MRT", "Santa Ana/BOL",
]);

/** 検索用の読み・別名。国は ISO コード、都市は「英名/国コード」 */
export const ALIASES: Record<string, string[]> = {
  JP: ["にほん", "にっぽん"], CN: ["ちゅうごく", "中華人民共和国"], KR: ["かんこく", "大韓民国"], KP: ["きたちょうせん"],
  TW: ["たいわん"], HK: ["ほんこん"], AQ: ["なんきょく"], US: ["米国", "べいこく", "アメリカ合衆国", "USA"],
  GB: ["英国", "えいこく", "UK", "England"], ZA: ["みなみアフリカ"], SS: ["みなみスーダン"], EH: ["にしサハラ"],
  TL: ["ひがしティモール"], MK: ["きたマケドニア"], CF: ["ちゅうおうアフリカ"], GQ: ["せきどうギニア"],
  AE: ["アラブしゅちょうこくれんぽう", "UAE"], VN: ["ヴィエトナム"], GE: ["グルジア"], SZ: ["スワジランド"], MM: ["ビルマ"],
  "Tokyo/JPN": ["とうきょう"], "Kyoto/JPN": ["きょうと"], "Ōsaka/JPN": ["おおさか"], "Nagoya/JPN": ["なごや"],
  "Yokohama/JPN": ["よこはま"], "Kōbe/JPN": ["こうべ"], "Hiroshima/JPN": ["ひろしま"], "Fukuoka/JPN": ["ふくおか"],
  "Sapporo/JPN": ["さっぽろ"], "Sendai/JPN": ["せんだい"], "Naha/JPN": ["なは"], "Nagasaki/JPN": ["ながさき"], "Nagano/JPN": ["ながの"],
  "Beijing/CHN": ["ペキン"], "Shanghai/CHN": ["シャンハイ"], "Guangzhou/CHN": ["こうしゅう"], "Shenzhen/CHN": ["シンセン"],
  "Nanjing/CHN": ["ナンキン"], "Chongqing/CHN": ["じゅうけい"], "Tianjin/CHN": ["てんしん"], "Xian/CHN": ["せいあん"],
  "Wuhan/CHN": ["ぶかん"], "Dalian/CHN": ["だいれん"], "Qingdao/CHN": ["チンタオ"], "Chengdu/CHN": ["せいと"],
  "Pyongyang/PRK": ["ピョンヤン"], "Busan/KOR": ["プサン"], "Incheon/KOR": ["インチョン"],
  "Taipei/TWN": ["たいぺい"], "Kaohsiung/TWN": ["たかお"], "Taichung/TWN": ["たいちゅう"],
  "Venice/ITA": ["ベニス", "ヴェネチア"], "Florence/ITA": ["フローレンス"], "Kyiv/UKR": ["キエフ"], "New York/USA": ["NYC"], "Los Angeles/USA": ["LA"], "Ho Chi Minh City/VNM": ["サイゴン"],
};

/** 元データの区分が市町村で、州や県にあたるものがない国。区画の線も名前も出さない */
export const NO_REGIONS = new Set(["SVN", "LVA", "MKD", "MLT"]);

/** イギリスは200以上の自治体に分かれているので、4つの国にまとめる */
export const UK_NATIONS: Record<string, string> = {
  England: "イングランド", Scotland: "スコットランド", Wales: "ウェールズ", "Northern Ireland": "北アイルランド",
};
