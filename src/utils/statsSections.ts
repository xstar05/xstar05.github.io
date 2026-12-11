/**
 * stats ページの各セクションの中身を HTML 文字列で組み立てる。
 * ビルド時（Astro の set:html）とブラウザ（絞り込みの適用時）の両方から使う。
 */
import {
    METRICS,
    points,
    summarize,
    fmt,
    pct,
    ageGroup,
    bwGroup,
    eras,
    attributeGroups,
    unclassified,
    birthMonths,
    AXES,
    SCATTER_PAIRS,
    type Era,
    type MetricKey,
    type Profile,
} from "./profileStats";
import { histogramSvg, boxPlotSvg, barChartSvg, scatterSvg } from "./statsCharts";

/* ---------- 絞り込み（年代・B−W・属性） ---------- */

/** 年代・B−W・属性のチェック欄で選ばれている値 */
export interface GroupSelection {
    /** AGE_GROUPS のキーと "unknown" */
    ages: string[];
    /** BW_GROUPS のキーと "unknown" */
    bw: string[];
    /** ATTRIBUTES の値と "未判定" */
    attrs: string[];
}

/** 欄の中はどれかに当てはまれば OK、欄どうしはすべてに当てはまる人だけ */
export function matchGroups(p: Profile, sel: GroupSelection, today = new Date()): boolean {
    const age = ageGroup(p, today) ?? "unknown";
    const bw = bwGroup(p) ?? "unknown";
    const attrs = p.attributes?.length ? p.attributes : ["未判定"];
    return sel.ages.includes(age) && sel.bw.includes(bw) && attrs.some((a) => sel.attrs.includes(a));
}

/* ---------- 01 Summary ---------- */

const metricStats = (list: Profile[]) =>
    METRICS.map((m) => {
        const pts = points(m.key, list);
        return { ...m, pts, s: summarize(pts, list.length) };
    });

const isComplete = (p: Profile) => p.bust != null && p.waist != null && p.hip != null && p.height != null;

const kpi = (value: string, label: string) =>
    `<div class="stats-kpi"><span class="stats-kpi-value">${value}</span><span class="body-xs">${label}</span></div>`;

/** KPI の4枚。all は絞り込み前の人数（絞り込んでいるときだけ「/ 全体」を出す） */
export function summaryKpisHtml(list: Profile[], all: number): string {
    const ms = metricStats(list);
    const n = list.length;
    const height = ms[0].s;
    const bwh = ms.slice(1, 4).map((m) => fmt(m.s.median, 0));
    return (
        kpi(n < all ? `${n}<small>/ ${all}人</small>` : `${n}`, n < all ? "該当人数" : "登録人数") +
        kpi(`${list.filter(isComplete).length}`, "身長・B・W・H がすべて揃う人数") +
        kpi(`${fmt(height.mean)}<small>cm</small>`, `平均身長（n=${height.n}）`) +
        kpi(bwh.every((v) => v === "—") ? "—" : bwh.join("-"), "B-W-H の中央値")
    );
}

/** 項目別の統計表の tbody の中身 */
export function metricRowsHtml(list: Profile[]): string {
    return metricStats(list)
        .map(
            (m) =>
                `<tr><th>${m.label}<span class="body-xs">（${m.unit}）</span></th>` +
                [m.s.n, fmt(m.s.mean), fmt(m.s.median), fmt(m.s.sd), pct(m.s.cv), fmt(m.s.min), fmt(m.s.q1), fmt(m.s.q3), fmt(m.s.max), m.s.outliers.length]
                    .map((v) => `<td>${v}</td>`)
                    .join("") +
                `</tr>`,
        )
        .join("");
}

/** データの入力率のメーター */
export function coverageHtml(list: Profile[]): string {
    const total = list.length;
    const items = [
        ...metricStats(list).map((m) => ({ label: m.label, n: m.s.n })),
        { label: "誕生日", n: list.filter((p) => p.birthday).length },
        { label: "Instagram", n: list.filter((p) => p.instagram).length },
        { label: "X", n: list.filter((p) => p.x).length },
        { label: "YouTube", n: list.filter((p) => p.youtube).length },
    ];
    return items
        .map((c) => {
            const r = total ? c.n / total : NaN;
            return (
                `<li class="stats-meter stats-hit" data-tip="${c.label}&lt;br&gt;&lt;b&gt;${c.n} / ${total}人（${pct(r)}）&lt;/b&gt;">` +
                `<span class="stats-meter-label">${c.label}</span>` +
                `<span class="stats-meter-track"><span class="stats-meter-fill" style="width:${total ? r * 100 : 0}%"></span></span>` +
                `<span class="stats-meter-value">${pct(r)}</span></li>`
            );
        })
        .join("");
}

/* ---------- 02 Distribution ---------- */

/** 項目ごとのヒストグラム */
export function histogramsHtml(list: Profile[]): string {
    return metricStats(list)
        .map((m) => histogramSvg({ title: m.label, unit: m.unit, points: m.pts, bin: m.bin }))
        .join("");
}

/** バラツキの比較（箱ひげ図3枚） */
export function boxPlotsHtml(list: Profile[]): string {
    const ms = metricStats(list);
    const rowsOf = (keys: MetricKey[]) =>
        ms.filter((m) => keys.includes(m.key)).map((m) => ({ label: m.label, points: m.pts }));
    return (
        boxPlotSvg({ title: "スリーサイズ", unit: "cm", rows: rowsOf(["bust", "waist", "hip"]) }) +
        boxPlotSvg({ title: "身長", unit: "cm", rows: rowsOf(["height"]), tickStep: 5 }) +
        boxPlotSvg({ title: "体重", unit: "kg", rows: rowsOf(["weight"]) })
    );
}

/* ---------- 03 By Generation・04 By Attribute ---------- */

/** 年代別・属性別の箱ひげ図のタブに出す項目（体重は除く） */
export const GROUP_METRICS = METRICS.filter((m) => m.key !== "weight");

/** グループごとの人数の棒グラフ */
function groupBarHtml(groups: Era[], title: string, note: string): string {
    return barChartSvg({ title, note, bars: groups.map((g) => ({ label: g.label, value: g.members.length })) });
}

/** グループごとの平均の表（tbody の中身） */
function groupMeanRowsHtml(groups: Era[]): string {
    return groups
        .map(
            (g) =>
                `<tr><th>${g.label}</th>` +
                METRICS.map((m) => {
                    const pts = points(m.key, g.members);
                    const n = pts.length;
                    return `<td>${n ? fmt(summarize(pts).mean) : "—"}<span class="stats-n">${n ? `n=${n}` : ""}</span></td>`;
                }).join("") +
                `</tr>`,
        )
        .join("");
}

/** グループ別の箱ひげ図（1項目分） */
function groupBoxHtml(groups: Era[], key: MetricKey): string {
    const m = METRICS.find((d) => d.key === key)!;
    return boxPlotSvg({
        title: "",
        unit: m.unit,
        showN: true,
        tickStep: key === "height" ? 5 : 10,
        rows: groups.map((g) => ({ label: g.label, points: points(key, g.members) })),
    });
}

/** 生まれた年代別。誕生日が分かっている人数と割合も返す */
export function generationParts(list: Profile[]) {
    const groups = eras(list);
    const known = groups.reduce((s, e) => s + e.members.length, 0);
    return {
        known: `${known}人（${pct(list.length ? known / list.length : NaN)}）`,
        bar: groupBarHtml(groups, "年代別の人数", `誕生日あり ${known}人`),
        means: groupMeanRowsHtml(groups),
        box: Object.fromEntries(GROUP_METRICS.map((m) => [m.key, groupBoxHtml(groups, m.key)])) as Record<string, string>,
    };
}

/** 属性別（複数の属性を持つ人はそれぞれに数える）。未判定の人数も返す */
export function attributeParts(list: Profile[]) {
    const groups = attributeGroups(list);
    const none = unclassified(list).length;
    return {
        unclassified: `${none}`,
        bar: groupBarHtml(groups, "属性別の人数", `未判定 ${none}人`),
        means: groupMeanRowsHtml(groups),
        box: Object.fromEntries(GROUP_METRICS.map((m) => [m.key, groupBoxHtml(groups, m.key)])) as Record<string, string>,
    };
}

/* ---------- 06 Correlation・07 Birth Month ---------- */

/** 散布図。キーは "x-y"（タブの data-panel と同じ） */
export function scatterParts(list: Profile[]): Record<string, string> {
    return Object.fromEntries(
        SCATTER_PAIRS.map(([xk, yk]) => [`${xk}-${yk}`, scatterSvg({ xAxis: AXES[xk], yAxis: AXES[yk], list })]),
    );
}

/** 誕生月別の人数 */
export function birthMonthHtml(list: Profile[]): string {
    const months = birthMonths(list);
    const known = months.reduce((a, b) => a + b, 0);
    return barChartSvg({
        title: "誕生月別の人数",
        note: `月日が分かる ${known}人`,
        bars: months.map((n, i) => ({ label: `${i + 1}月`, value: n })),
    });
}
