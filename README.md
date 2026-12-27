# 世界地図

回して拡大できるシンプルな地球儀。Vite + TypeScript + MapLibre GL JS。

| コマンド | すること |
| --- | --- |
| `npm install` | 準備(最初の1回) |
| `npm run dev` | 開発用に起動 |
| `npm run build` | 型とデータを確認し、公開用の `dist/` を作る |
| `npm run data -- --refresh` | 地図・人口を取り直して作り直す |

## 直す場所

- 国名・首都・都市名・帰属の誤り: `scripts/overrides.ts` を直して `npm run data`
- 主要都市は、世界的に主要な都市に加えて、どの国も人口10万人以上の都市を多い順に5つまで載せる(`scripts/build-data.ts` の `CITIES_PER_COUNTRY`)。載せない都市は `scripts/overrides.ts` の `DROP_CITIES`
- 州・都道府県(`regions.geojson`)は大きいので起動時には読まず、初めて拡大したときに取り寄せる(`src/style.ts` の `REGION_LOAD_ZOOM`)。属する国は、今の地図の国の形で決める
- 国名は国の重心に置き、都市と重なる国だけその都市の真上に置く(`scripts/build-data.ts` が自動で判定)
- 形の細かさ、都市の数、ラベルが出る拡大率: `scripts/build-data.ts`(拡大率を増減したら `src/style.ts` の `*_ZOOMS` も合わせる)
- 色: `src/theme.ts`(地図)、`src/style.css`(カードとボタン)
- 操作: `src/main.ts`、検索: `src/search.ts`(表記ゆれは `src/search-match.ts`、読み・別名は `scripts/overrides.ts` の `ALIASES`)

`public/data` `public/flags` `src/generated` は自動生成。手で直さない。

## データの出どころ

- 国の形・都市: Natural Earth(パブリックドメイン)。国境は日本政府の立場に沿った版
- 人口: 世界銀行の最新値。ない地域は Natural Earth の推計値(年はカードに表示)
- 国旗: flag-icons(MIT)

## 端末への保存

https://sha264.github.io/ をアプリとして開くと、このサイトも丸ごと端末に保存され、圏外でも開ける。仕組みは [sha264.github.io](https://github.com/sha264/sha264.github.io) の README にある。公開のとき `dist/` の全ファイルが自動で対象になるので、ファイルを足しても作業はない。

- 地図に渡す GeoJSON は `src/style.ts` の `data` を通す。地図の別スレッドに読ませると、iPhone の圏外で出ない

## 公開

`main` に入ると `.github/workflows/pages.yml` が確認・ビルドし、GitHub Pages に公開する。確認に落ちたら公開されない。プルリクエストでは確認とビルドだけを行う。
最初の1回だけ、リポジトリの Settings → Pages → Source を「GitHub Actions」にする。

## 重さを測る

`npm run perf` で、スマホ相当の条件(処理速度1/4、画素3倍、指の操作)の滑らかさを測る。Chrome が必要。

- `WEAK_GPU=1 npm run perf` は描画チップの弱い端末の再現。描く図形が多いほどコマが長くなる
- `npm run perf -- 前のビルドのフォルダ` で前後を比べる
- 見るのは「1コマの三角形」(全体表示で約25万)と「描画プログラムの準備」(操作中は0個)。増えていたら重くなっている
- 軽くするために描く細かさ(`pixelRatio`)は下げない。3倍の画面で文字がぼやける。描く図形や命令を減らして軽くする
