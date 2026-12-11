# girls/stats 動的表示 作業メモ

このスレッドの作業記録。続きはこのファイルを読んでから再開する（`nextstep_claude.md` は使わない）。

## 目的
`/girls/stats/` のグラフを、閲覧者が条件を選んで集計し直せるようにする。
- 年齢層（20代など）で絞り込む
- B − W（バスト − ウエスト）の区分で絞り込む（カップの代わりの推定指標）

## 決定事項（2026-12-11 JST）
- **方式：ブラウザで集計し直す（B 案）**。`profile.json` をページに埋め込み、フィルタを変えるたびに JS で集計・SVG 描画をやり直す。条件ごとのページを事前生成する方式（A 案）は採らない。
- **カップ：B − W の差で区分する（案2）**。アンダーバストのデータがないため JIS カップには換算しない。ページには「推定指標」と注記する。
  - 区分：`〜19` / `20〜24` / `25〜29` / `30〜`
- **年齢：現在の年齢層で指定**（20代 / 30代 / 40代 / 50代 / 60代以上）。閲覧日（JST）を基準にブラウザで計算する（再ビルドしなくても年齢が古くならない）。

## 進み具合
### ステップ1：集計関数の追加 ✅ 完了
`src/utils/profileStats.ts` の `ageAt` の直後に追加した（画面は未変更）。
- `AGE_GROUPS` / `ageGroup(p, today)`：年齢層キー（`20s`〜`60s`）。誕生日がなければ `null`
- `BW_GROUPS` / `bwGroup(p)`：B−W 区分キー（`-19` / `20-24` / `25-29` / `30-`）。B か W がなければ `null`
- `ProfileFilter` / `filterProfiles(list, { ages, bw, completeOnly }, today)`：指定した条件だけで絞り込む。条件が空なら絞り込まない
- 確認：`npm run build` 成功。件数は年齢層 20代42 / 30代152 / 40代103 / 50代54 / 60代以上19（計370）、B−W 〜19:47 / 20〜24:178 / 25〜29:167 / 30〜:53（計445）。30代×30〜 は 12人

### ステップ2：フィルタ UI ＋ Summary・Distribution のクライアント描画 🔄 進行中（計画は承認済み）
方針：SVG 組み立てを純粋関数に切り出し、ビルド時（Astro）とブラウザ（JS）の両方で同じ関数を使う。手順ごとに報告して OK をもらってから次へ進む。

1. ✅ **描画関数の切り出し**（2026-12-12 JST）
   - 新規 `src/utils/statsCharts.ts`：`histogramSvg(opts)` / `boxPlotSvg(opts)`（SVG 文字列を返す）
   - `Histogram.astro` / `BoxPlot.astro` は `<Fragment set:html={...}>` だけの薄いラッパーに変更（Props は従来どおり）
   - 確認：同じデータで旧コンポーネントと新コンポーネントのビルド結果を比較し、正規化後（空白・エンティティ表記を揃える）の差分ゼロ
2. ✅ **0件・少人数のガード**（2026-12-12 JST）
   - `summarize`：0件なら数値をすべて NaN、`outliers: []` で返す（`fmt` / `pct` が「—」を出す）
   - `pct`：NaN のとき「—」（以前は "NaN%"）
   - `histogramSvg`：0件ならグラフの代わりに「該当するデータがありません」（`.stats-empty`）。`SMALL_N`（=10）未満ならキャプションに「少人数のため参考値」（`.stats-small-n`）
   - `boxPlotSvg`：0件の行に「該当なし」
   - CSS：`.stats-empty` / `.stats-small-n` を `global.css` に追加
   - 確認：全件表示は変更前後で差分ゼロ（同じデータで比較）。0件・少人数（20代×30〜 の身長 n=5）で NaN が出ないこと、注記が出ることを確認
3. ⏳ **フィルタ UI**：ページ見出し直下。年齢層・B−W 区分のチェックボックス（未選択＝全員）、「身長・B・W・H がすべて揃う人だけ」、該当人数（例 `12 / 995人`）、全解除ボタン。B−W に「推定指標」の注記。「この条件は 01・02 に反映」と明記
4. ⏳ **01 Summary・02 Distribution の再描画**：KPI・項目別統計表・入力率・ヒストグラム・箱ひげ図。初期表示はビルド時 HTML のまま（JS なしでも全件表示が見られる）
5. ⏳ **ツールチップをイベント委譲に変更**（今は読み込み時の要素にだけ listener を付けているため、再描画した要素で出ない）
6. ⏳ **CSS**：フィルタ UI のスタイルを `global.css` に追加（`.astro` に `<style>` は書かない）
7. ⏳ `npm run build` ＋ `npm run dev` で動作確認

### ステップ3：残りのセクションの移行 ⏳ 未着手
By Generation（03）、Ranking（04）、Correlation（05）、Birth Month（06）。Data Check（07）と All Data（08）は絞り込みの対象にするか要相談。

## 未解決・注意点
- **決定（2026-12-12）**：フィルタ条件は URL クエリにも残す（例 `?age=30s&bw=30-&complete=1`）。読み込み時に URL から復元し、変更時は `history.replaceState` で更新する想定。手順3で実装する。
- `data/profile.json` はユーザーが並行して編集中（件数が変わる）。ビルド結果を前後比較するときは、同じデータで両方ビルドすること（比較前後で `md5 -q data/profile.json` が同じか確認）。
- `summarize(pts, total)` の `total` の初期値は全件数（`PROFILES.length`）。絞り込み後は呼び出し側で絞り込み後の件数を渡すこと。
- `summarize` と `histogram` は 0 件を想定していない（NaN になる）。絞り込みで 0 件になりうるので、ステップ2で「該当なし」表示などのガードが必要。
- 年齢層 × B−W を掛け合わせると 1 区分の人数が少ない（例：30代×30〜 で12人）。少人数の時に注意書きを出すか要検討。
- 既存の `eras()`（生まれた年代別）と新しい年齢層（現在の年齢）は別物。03 セクションをどちらで見せるかは要相談。
- 動作確認で `profileStats.ts` を node で直接読むと JSON import で失敗する（import 属性が必要）。確認するときは scratchpad にコピーして `with { type: "json" }` を付けて実行した。

## 関連ファイル
- `src/utils/profileStats.ts`：集計ロジック（ステップ1で追記）
- `src/pages/girls/stats.astro`：ページ本体（既存の `<script>` にツールチップ・タブ・一覧表の処理あり）
- `src/utils/statsCharts.ts`：ヒストグラム・箱ひげ図の SVG 文字列生成（ステップ2-1で新規）
- `src/components/stats/`：`Histogram` / `BoxPlot`（`statsCharts.ts` のラッパー）、`BarChart` / `RankingTable` / `Scatter`（ビルド時 SVG 描画のまま）
- `data/profile.json`：元データ（995件）
