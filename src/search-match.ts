import type { SearchEntry } from "./types";

const V_SOUNDS: Record<string, string> = { ヴァ: "バ", ヴィ: "ビ", ヴェ: "ベ", ヴォ: "ボ", ヴ: "ブ" };

/** 表記の違い(ひらがな・全角・大文字・アクセント記号・中黒・ヴ)をならす */
export function normalize(text: string): string {
  return text
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[ぁ-ゖ]/g, (c) => String.fromCharCode(c.charCodeAt(0) + 0x60))
    .replace(/ヴ[ァィェォ]?/g, (v) => V_SOUNDS[v])
    .normalize("NFD").replace(/[\u0300-\u036f]/g, "").normalize("NFC")
    .replace(/[\s・=＝\-‐.,'’`]/g, "");
}

const keys = new WeakMap<SearchEntry, string[]>();
function keysOf(entry: SearchEntry) {
  let list = keys.get(entry);
  if (!list) keys.set(entry, (list = [entry.name, ...entry.words].map(normalize)));
  return list;
}

/** 完全一致 → 前方一致 → 途中一致の順。同じ段の中は元の並び(国 → 首都 → 都市)を保つ */
export function searchEntries(entries: SearchEntry[], input: string, limit = 7): SearchEntry[] {
  const query = normalize(input);
  if (!query) return [];
  const tiers: SearchEntry[][] = [[], [], []];
  for (const entry of entries) {
    const list = keysOf(entry);
    if (list.includes(query)) tiers[0].push(entry);
    else if (list.some((k) => k.startsWith(query))) tiers[1].push(entry);
    else if (list.some((k) => k.includes(query))) tiers[2].push(entry);
  }
  return tiers.flat().slice(0, limit);
}
