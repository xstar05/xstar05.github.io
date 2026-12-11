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

## 年代・属性フィルタをページ全体に効かせる（2026-12-12 JST 決定）
ユーザー指示：年代・属性のチェック欄を各セクションごとではなく、ページ全体に効かせる。範囲は**全セクション**。
（それまでは `GroupFilters` が 05 Ranking（scope="ranking"）と 08 All Data（scope="table"）に1つずつあり、それぞれ自分のセクションだけを絞り込んでいた）
方式は上記ステップ2と同じ（データを埋め込み、ビルド時とブラウザで同じ描画関数を使う）。1段階ずつ報告して OK をもらってから次へ。

1. ✅ **チェック欄を1つにまとめる**（2026-12-12 JST）：ページ見出しの直下に `GroupFilters scope="page"` を1つ置き、05・08 の欄は削除。05 Ranking と 08 All Data がこの欄で絞り込まれるようにする
   - スクリプトは `groupFilter("page", …)` を Ranking と Table から1回ずつ呼ぶ（同じチェック欄に両方の listener が付く）。「すべて解除」も両方に届く
   - 欄の下に「05 Ranking と 08 All Data に反映」と注記。手順2以降で対象が増えたら文言を更新する
   - 確認：`npm run build` 成功、`data-filters` は "page" の1つだけ
   - **追加指示（2026-12-12）：適用ボタン**。チェックを変えただけでは反映せず、「適用」を押したときに全セクションへ反映する。未適用の変更があるときは「未適用の変更があります」と出す。「すべて解除」もチェックを外すだけで、反映は適用ボタンを押したとき
2. ✅ **01 Summary・02 Distribution**（2026-12-12 JST）
   - 新規 `src/utils/statsSections.ts`：`matchGroups(p, sel)`（年代・属性の判定）、`summaryKpisHtml` / `metricRowsHtml` / `coverageHtml` / `histogramsHtml` / `boxPlotsHtml`（HTML 文字列を返す）。ページは `data-render="…"` の枠に `set:html` で入れ、ブラウザでは適用時に同じ関数で innerHTML を差し替える
   - スクリプト：`createGroupFilter()` がチェック欄と適用ボタンを管理し、`onApply` で登録した関数（initSections / initRanking / initTable）を呼ぶ。`initFilters()` を astro:page-load で1回呼ぶ。ブラウザがチェック状態を復元していたら読み込み時に一度適用する
   - クライアントは `PROFILES` を import している（profile.json がバンドルに入る。JS 約280KB）
   - ツールチップをイベント委譲に変更（document の mouseover で `[data-tip]` を探す。astro:before-swap で解除）
   - KPI の人数は、絞り込み中は「該当人数 75 / 867人」の表示
   - 確認：全件表示は変更前と同じ出力（包みの div を除いて差分ゼロ）。ブラウザで 30代のみ→288人（01・02・05・08 で一致）、属性すべて解除→0件で「該当するデータがありません」、適用前は表示が変わらないこと、ツールチップが描き直し後も出ること、コンソールエラーなし
   - 箱ひげ図の説明「背景の薄い点は全データです」は、手順3で「一人ひとりの値です（絞り込み中は該当する人だけ）」に変更
3. ✅ **03 By Generation・04 By Attribute**（2026-12-12 JST）
   - `statsCharts.ts` に `barChartSvg(opts)` を追加し、`BarChart.astro` は薄いラッパーに（07 Birth Month も同じ部品）
   - `statsSections.ts` に `GROUP_METRICS`（体重以外）、`generationParts(list)` / `attributeParts(list)` を追加。返り値は `known`（誕生日あり人数と割合）または `unclassified`、`bar`、`means`（平均表の tbody）、`box`（項目キー → 箱ひげ図）
   - ページは `data-render="era-bar" / "era-means" / "era-box-<項目>" / "era-known"`、`attr-…` の枠。タブの panel 要素自体に `data-render` を付けているので、描き直してもタブの選択状態は残る
   - 確認：全件表示は変更前と同じ出力（素の span・div と注記の文言を除いて差分ゼロ）。ブラウザで属性を俳優だけ→誕生日あり 407人、年代別の棒・平均・箱ひげ図が変わる、バストのタブを選んだまま適用してもタブが残る、元に戻すと全件の値に戻る
4. ✅ **06 Correlation・07 Birth Month**（2026-12-12 JST）
   - `statsCharts.ts` に `scatterSvg({ xAxis, yAxis, list })` を追加し、`Scatter.astro` は薄いラッパーに。0件なら「該当するデータがありません」、n が `SMALL_N` 未満なら「少人数のため参考値」（全件表示では出ない）
   - `statsSections.ts` に `scatterParts(list)`（キーは "x-y"）と `birthMonthHtml(list)` を追加
   - ページは `data-render="scatter-<x>-<y>"`（タブの panel 自体）と `"birth-months"`。注記は「すべてのセクションに反映されます」に
   - 確認：全件表示は変更前と同じ出力。ブラウザで 60代のみ→身長×体重 n=7 で少人数注記、20代×歌手→n=1 でも r は「—（判定できない）」で NaN なし、0件で「該当するデータがありません」、コンソールエラーなし

→ これで年代・属性フィルタは 01〜08 の全セクションに反映される。残りの論点は下の「未解決・注意点」を参照

5. ✅ **URL クエリへの保存（年代・属性）**（2026-12-12 JST）
   - 形式：`?age=30s,40s&attr=俳優,歌手`。全部チェックされている欄はパラメータなし、全部外した欄は空の値（`age=`）。知らない値は無視する
   - 「適用」で `history.replaceState` を使って URL を更新する。読み込み時は URL にどちらかのパラメータがあればそれをチェック欄に反映し（ないほうの欄は全員）、なければ従来どおりブラウザが復元したチェック状態を使う
   - 変更は `stats.astro` の `createGroupFilter()`（`writeUrl` / `readUrl`）と `applyIfRestored()` だけ
   - 確認：`npm run build` 成功。ブラウザで 30代→`?age=30s`（288人）、俳優・歌手を追加→188人、その URL を開き直すとチェック欄・KPI・一覧表の行数（188）が同じになり「未適用」も出ない、`?age=40s,zzz&attr=` で 40代だけ・属性なし（0件）になる、全部チェックして適用するとパラメータが消える
   - 注意：dev サーバーを起動した直後の初回の読み込みで、Vite の依存関係の最適化と重なってスクリプトが動かないことがある（再読み込みで直る）

6. ✅ **B−W 区分フィルタ**（2026-12-12 JST、ユーザー指示で追加）
   - チェック欄の並び：年代 → B−W（cm）→ 属性。区分は `〜19 / 20〜24 / 25〜29 / 30〜 / 不明`（値は BW_GROUPS のキーと "unknown"）
   - B−W の欄の下に「推定指標」の注記（`GroupFilters.astro` の `note`、CSS `.stats-filter-note`）
   - `GroupSelection` に `bw` を追加し、`matchGroups` で判定。`RankedRow` に `bwGroup` を追加し、05 Ranking と 08 All Data の行に `data-bw` を付けた
   - URL は `bw=`（例 `?age=30s&bw=30-`）
   - 確認：`npm run build` 成功、`data-bw` の件数は `data-age-group` と同じ（5553）。ブラウザで 30〜 のみ→113人（一覧表 113行・Ranking もすべて 30〜）、30代×30〜→50人、不明のみ→234人。`?age=30s&bw=30-,zzz` を開くと 30代・30〜 が復元され、知らない値は無視される（適用後の URL から消える）。コンソールエラーなし

→ 年代・B−W・属性の絞り込みと URL への保存はここまでで完了。未コミット（変更：`stats.astro` / `GroupFilters.astro` / `RankingTable.astro` / `profileStats.ts` / `statsSections.ts` / `global.css`）

## 公式サイトのリンク（2026-12-12 JST 完了）
- `profile.json` の各レコードの `youtube` の直後に `official`（URL または null）を追加した。`use: false` の人は null
- Wikipedia／Wikidata（P856）から取得した。採用：生年月日が一致した人、誕生日なしで記事名が名前と完全一致した人、生年月日の食い違いが精度の問題だけだった人。web.archive.org の URL もそのまま入れている
- All Data 表で、`official` がある人の名前を `target="_blank"` のリンクにした

## 属性「AV女優」の廃止（2026-12-12 JST）
- ユーザー指示：AV女優の人は俳優に変更し、AV女優という属性は廃止
- `profile.json`：「AV女優」を持つ 13人（use: false 5人を含む）を「俳優」に置き換えた。すでに俳優を持つ 9人は AV女優を消しただけ（重複させない・並び順は維持）。ほかの値は変更なし（前後比較で確認）
- `profileStats.ts` の `ATTRIBUTES` から削除 → 絞り込み欄・04 By Attribute から消えた。ビルド結果（HTML・JS）に「AV女優」の文字列が残っていないことを確認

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
