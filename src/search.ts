import searchList from "./generated/search.json";
import { searchEntries } from "./search-match";
import type { Country, SearchEntry } from "./types";

const entries = searchList as SearchEntry[];

/** 検索欄。候補を選ぶと onPick を呼ぶ */
export function setupSearch(countries: Map<string, Country>, onPick: (entry: SearchEntry) => void) {
  const input = document.querySelector<HTMLInputElement>("#search")!;
  const list = document.querySelector<HTMLUListElement>("#search-results")!;
  const clear = document.querySelector<HTMLButtonElement>("#search-clear")!;
  let results: SearchEntry[] = [];
  let active = 0;

  function option(entry: SearchEntry, index: number) {
    const li = document.createElement("li");
    li.id = `search-option-${index}`;
    li.role = "option";
    const mark = document.createElement(entry.kind === "country" ? "img" : "span");
    mark.className = `mark mark-${entry.kind}`;
    if (mark instanceof HTMLImageElement) {
      mark.src = `${import.meta.env.BASE_URL}flags/${entry.id}.svg`;
      mark.alt = "";
    }
    const name = document.createElement("span");
    name.textContent = entry.name;
    const note = document.createElement("small");
    const country = countries.get(entry.id);
    note.textContent = entry.kind === "country" ? (country?.nameEn ?? "") : (country?.name ?? "");
    li.append(mark, name, note);
    li.addEventListener("click", () => pick(index));
    return li;
  }

  function highlight(index: number) {
    active = index;
    [...list.children].forEach((li, i) => (li.ariaSelected = String(i === index)));
    if (results[index]) input.setAttribute("aria-activedescendant", `search-option-${index}`);
    else input.removeAttribute("aria-activedescendant");
  }

  function show(open: boolean) {
    list.hidden = !open;
    input.ariaExpanded = String(open);
  }

  function update() {
    results = searchEntries(entries, input.value);
    clear.hidden = !input.value;
    if (results.length) list.replaceChildren(...results.map(option));
    else {
      const empty = document.createElement("li");
      empty.className = "empty";
      empty.textContent = "見つかりません";
      list.replaceChildren(empty);
    }
    highlight(0);
    show(input.value.trim() !== "");
  }

  function pick(index: number) {
    const entry = results[index];
    if (!entry) return;
    input.value = entry.name;
    clear.hidden = false;
    show(false);
    input.blur(); // スマホのキーボードを閉じる
    onPick(entry);
  }

  input.addEventListener("input", update);
  input.addEventListener("focus", () => { input.select(); if (input.value) update(); });
  input.addEventListener("blur", () => show(false));
  // 候補を押したとき、先に入力欄から離れて候補が消えるのを防ぐ
  list.addEventListener("pointerdown", (e) => e.preventDefault());
  list.addEventListener("mousedown", (e) => e.preventDefault());
  clear.addEventListener("click", () => { input.value = ""; update(); input.focus(); });
  input.addEventListener("keydown", (e) => {
    if (e.isComposing || e.keyCode === 229) return; // 日本語の変換中(Safariは確定のEnterを229で届ける)
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      if (list.hidden || !results.length) return;
      e.preventDefault();
      highlight((active + (e.key === "ArrowDown" ? 1 : results.length - 1)) % results.length);
    } else if (e.key === "Enter") {
      if (list.hidden) update();
      pick(active);
    } else if (e.key === "Escape") {
      e.stopPropagation(); // 国カードは閉じない
      if (list.hidden) input.blur();
      else show(false);
    }
  });
}
