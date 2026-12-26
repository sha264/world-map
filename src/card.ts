import type { Country, SearchEntry } from "./types";

const number = new Intl.NumberFormat("ja-JP");

/** 123366734 → 約1億2,337万人 */
export function formatPopulation(value: number): string {
  if (value < 10_000) return `${number.format(value)}人`;
  if (value < 100_000) return `約${number.format(Math.round(value / 1000) / 10)}万人`;
  const man = Math.round(value / 10_000);
  const oku = Math.floor(man / 10_000);
  const rest = man % 10_000;
  return `約${oku ? `${number.format(oku)}億` : ""}${rest ? `${number.format(rest)}万` : ""}人`;
}

function el<K extends keyof HTMLElementTagNameMap>(tag: K, className = "", ...children: (Node | string)[]) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  node.append(...children);
  return node;
}

function row(label: string, ...value: (Node | string)[]) {
  return el("div", "card-row", el("dt", "", label), el("dd", "", ...value));
}

interface Actions { onClose: () => void; /** 首都・都市の名前をタップしたとき */ onPlace: (place: SearchEntry) => void }

export function renderCard(card: HTMLElement, country: Country, places: SearchEntry[], { onClose, onPlace }: Actions) {
  const flag = el("img", "card-flag");
  flag.src = `${import.meta.env.BASE_URL}flags/${country.id}.svg`;
  flag.alt = `${country.name}の旗`;

  const close = el("button", "card-close", "×");
  close.type = "button";
  close.ariaLabel = "閉じる";
  close.addEventListener("click", onClose);

  const placeButton = (place: SearchEntry, note?: string) => {
    const button = el("button", "", place.name, ...(note ? [el("small", "", note)] : []));
    button.type = "button";
    button.addEventListener("click", () => onPlace(place));
    return el("li", "", button);
  };

  const facts = el("dl", "card-facts");
  if (country.population === null) facts.append(row("人口", "定住者なし"));
  else facts.append(row("人口", formatPopulation(country.population), el("small", "", `${country.populationYear}年`)));
  if (country.capitals.length) {
    const capitals = places.filter((p) => p.kind === "capital");
    facts.append(row(country.belongsTo ? "主都" : "首都", el("ul", "card-places card-capitals",
      ...country.capitals.map((c) => placeButton(capitals.find((p) => p.name === c.name)!, c.note)))));
  }

  const cities = places.filter((p) => p.kind === "city");
  if (cities.length) {
    const list = el("ul", "card-places card-cities", ...cities.map((c) => placeButton(c)));
    list.tabIndex = 0; // 多い国ではスクロールするので、キーボードでも届くようにする
    list.ariaLabel = `${country.name}の主要都市`;
    facts.append(row("主要都市", list));
  }

  card.replaceChildren(
    flag,
    el("div", "card-title", el("h1", "", country.name), el("p", "", [country.nameEn, country.belongsTo].filter(Boolean).join(" ・ "))),
    facts,
    close,
  );
  card.hidden = false;
}
