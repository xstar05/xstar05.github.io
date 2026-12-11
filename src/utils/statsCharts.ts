/**
 * 統計グラフの SVG を文字列で組み立てる。
 * ビルド時（Astro コンポーネント）とブラウザ（フィルタ後の再描画）の両方から使う。
 */
import { histogram, summarize, fmt, esc, type Point } from "./profileStats";

/** 属性値のエスケープ（data-tip の <br> などの HTML はそのまま残す） */
const attr = (s: string) => s.replace(/&/g, "&amp;").replace(/"/g, "&quot;");

/** この人数未満なら「少人数のため参考値」と注記する */
export const SMALL_N = 10;

/* ---------- ヒストグラム ---------- */

export interface HistogramOptions {
    title: string;
    unit: string;
    points: Point[];
    bin: number;
}

/** 上端だけ角丸（4px）で、ベースラインに接する棒 */
function barPath(x0: number, x1: number, y0: number, yBase: number) {
    const r = Math.min(4, (x1 - x0) / 2, yBase - y0);
    return `M${x0},${yBase} V${y0 + r} Q${x0},${y0} ${x0 + r},${y0} H${x1 - r} Q${x1},${y0} ${x1},${y0 + r} V${yBase} Z`;
}

export function histogramSvg({ title, unit, points, bin }: HistogramOptions): string {
    if (points.length === 0) {
        return (
            `<figure class="stats-figure">` +
            `<figcaption class="stats-figcaption"><span class="stats-figtitle">${esc(title)}</span>` +
            `<span class="body-xs">n=0</span></figcaption>` +
            `<p class="stats-empty body-sm">該当するデータがありません</p></figure>`
        );
    }
    const bins = histogram(points, bin);
    const s = summarize(points);

    const W = 480;
    const H = 240;
    const pad = { top: 28, right: 12, bottom: 40, left: 36 };
    const plotW = W - pad.left - pad.right;
    const plotH = H - pad.top - pad.bottom;

    const maxCount = Math.max(...bins.map((b) => b.count));
    const step = maxCount > 120 ? 50 : maxCount > 60 ? 20 : maxCount > 30 ? 10 : 5;
    const yMax = Math.ceil(maxCount / step) * step;
    const yTicks = Array.from({ length: yMax / step + 1 }, (_, i) => i * step);

    const lo = bins[0].from;
    const hi = bins[bins.length - 1].to;
    const x = (v: number) => pad.left + ((v - lo) / (hi - lo)) * plotW;
    const y = (c: number) => pad.top + plotH - (c / yMax) * plotH;
    const bw = plotW / bins.length;
    const gap = 2;

    // 横軸の目盛りは 10 単位
    const xTicks: number[] = [];
    for (let t = Math.ceil(lo / 10) * 10; t <= hi; t += 10) xTicks.push(t);

    const label = (b: (typeof bins)[number]) =>
        b.edge === "low"
            ? `${b.to}${unit}未満`
            : b.edge === "high"
              ? `${b.from}${unit}以上`
              : `${b.from}〜${b.to}${unit}`;

    const grid = yTicks
        .map(
            (t) =>
                `<g><line x1="${pad.left}" x2="${W - pad.right}" y1="${y(t)}" y2="${y(t)}" class="stats-grid"></line>` +
                `<text x="${pad.left - 6}" y="${y(t)}" class="stats-tick" text-anchor="end" dominant-baseline="middle">${t}</text></g>`,
        )
        .join("");

    const bars = bins
        .map((b, i) => {
            const x0 = pad.left + i * bw + gap / 2;
            const x1 = pad.left + (i + 1) * bw - gap / 2;
            const bar =
                b.count > 0
                    ? `<path d="${barPath(x0, x1, y(b.count), y(0))}" class="${b.edge ? "stats-bar stats-bar-edge" : "stats-bar"}"></path>`
                    : "";
            return (
                `<g class="stats-hit" data-tip="${attr(`${label(b)}<br><b>${b.count}人</b>`)}">` +
                `<rect x="${pad.left + i * bw}" y="${pad.top}" width="${bw}" height="${plotH}" fill="transparent"></rect>${bar}</g>`
            );
        })
        .join("");

    const xLabels = xTicks
        .map((t) => `<text x="${x(t)}" y="${y(0) + 16}" class="stats-tick" text-anchor="middle">${t}</text>`)
        .join("");

    return (
        `<figure class="stats-figure">` +
        `<figcaption class="stats-figcaption"><span class="stats-figtitle">${esc(title)}</span>` +
        `<span class="body-xs">n=${s.n} ・ 中央値 ${fmt(s.median)}${esc(unit)} ・ SD ${fmt(s.sd)}</span>` +
        (s.n < SMALL_N ? `<span class="body-xs stats-small-n">少人数のため参考値</span>` : "") +
        `</figcaption>` +
        `<svg viewBox="0 0 ${W} ${H}" class="stats-svg" role="img" aria-label="${attr(`${title}のヒストグラム`)}">` +
        grid +
        bars +
        `<line x1="${x(s.median)}" x2="${x(s.median)}" y1="${pad.top - 10}" y2="${y(0)}" class="stats-median"></line>` +
        `<text x="${x(s.median)}" y="${pad.top - 14}" class="stats-tick" text-anchor="middle">中央値 ${fmt(s.median)}</text>` +
        `<line x1="${pad.left}" x2="${W - pad.right}" y1="${y(0)}" y2="${y(0)}" class="stats-axis"></line>` +
        xLabels +
        `<text x="${W - pad.right}" y="${H - 4}" class="stats-tick" text-anchor="end">${esc(unit)}</text>` +
        `<text x="${pad.left - 6}" y="${pad.top - 14}" class="stats-tick" text-anchor="end">人</text>` +
        `</svg></figure>`
    );
}

/* ---------- 箱ひげ図 ---------- */

export interface BoxPlotRow {
    label: string;
    points: Point[];
}

export interface BoxPlotOptions {
    title: string;
    unit: string;
    rows: BoxPlotRow[];
    /** 横軸の範囲。省略時はデータの最小〜最大を tickStep 単位で丸める */
    domain?: [number, number];
    tickStep?: number;
    /** 行ラベルの下に人数を出す */
    showN?: boolean;
}

/** これ未満の人数の行は箱ひげを描かず、点だけを出す */
const MIN_N_FOR_BOX = 5;

// ジッター用の決定的な擬似乱数（ビルドごとに点が動かないように）
const jitter = (i: number) => {
    const s = Math.sin(i * 12.9898) * 43758.5453;
    return s - Math.floor(s) - 0.5;
};

function groupByValue(pts: Point[]) {
    const m = new Map<number, string[]>();
    for (const p of pts) m.set(p.value, [...(m.get(p.value) ?? []), p.name]);
    return [...m].map(([value, names]) => ({ value, names }));
}

export function boxPlotSvg({ title, unit, rows, domain, tickStep = 10, showN = false }: BoxPlotOptions): string {
    const W = 960;
    const rowH = 64;
    const pad = { top: 12, right: 16, bottom: 36, left: 88 };
    const H = pad.top + rows.length * rowH + pad.bottom;
    const plotW = W - pad.left - pad.right;
    const allValues = rows.flatMap((r) => r.points.map((p) => p.value));
    const lo = allValues.length ? Math.floor(Math.min(...allValues) / tickStep) * tickStep : 0;
    const hi = allValues.length ? Math.ceil(Math.max(...allValues) / tickStep) * tickStep : tickStep;
    const [d0, d1] = domain ?? [lo, hi > lo ? hi : lo + tickStep];
    const x = (v: number) => pad.left + ((v - d0) / (d1 - d0)) * plotW;

    const ticks: number[] = [];
    for (let t = Math.ceil(d0 / tickStep) * tickStep; t <= d1; t += tickStep) ticks.push(t);

    const data = rows.map((r) => ({ ...r, s: summarize(r.points) }));

    const dot = (value: number, names: string[], rowLabel: string, cy: number, cls: string) =>
        `<g class="stats-hit" data-tip="${attr(`<b>${names.map(esc).join("、")}</b><br>${rowLabel} ${fmt(value)}${unit}`)}">` +
        `<circle cx="${x(value)}" cy="${cy}" r="10" fill="transparent"></circle>` +
        `<circle cx="${x(value)}" cy="${cy}" r="4" class="${cls}"></circle></g>`;

    const grid =
        ticks
            .map(
                (t) =>
                    `<g><line x1="${x(t)}" x2="${x(t)}" y1="${pad.top}" y2="${H - pad.bottom}" class="stats-grid"></line>` +
                    `<text x="${x(t)}" y="${H - pad.bottom + 18}" class="stats-tick" text-anchor="middle">${t}</text></g>`,
            )
            .join("") + `<text x="${W - pad.right}" y="${H - 4}" class="stats-tick" text-anchor="end">${esc(unit)}</text>`;

    const body = data
        .map((r, i) => {
            const cy = pad.top + i * rowH + rowH / 2;
            const bh = 22;
            const s = r.s;
            const small = s.n < MIN_N_FOR_BOX;
            const head =
                `<text x="${pad.left - 14}" y="${showN ? cy - 7 : cy}" class="stats-rowlabel" text-anchor="end" dominant-baseline="middle">${esc(r.label)}</text>` +
                (showN
                    ? `<text x="${pad.left - 14}" y="${cy + 10}" class="stats-tick" text-anchor="end" dominant-baseline="middle">n=${s.n}</text>`
                    : "");
            if (s.n === 0) {
                return `<g>${head}<text x="${pad.left}" y="${cy}" class="stats-tick" dominant-baseline="middle">該当なし</text></g>`;
            }
            if (small) {
                return `<g>${head}${groupByValue(r.points)
                    .map((o) => dot(o.value, o.names, r.label, cy, "stats-few"))
                    .join("")}</g>`;
            }
            const strip = r.points
                .map(
                    (p, j) =>
                        `<circle cx="${x(p.value)}" cy="${cy + jitter(j + i * 1000) * (rowH - 16)}" r="2.5" class="stats-strip"></circle>`,
                )
                .join("");
            const tip = `<b>${r.label}</b>（n=${s.n}）<br>第1四分位 ${fmt(s.q1)} ／ 中央値 ${fmt(s.median)} ／ 第3四分位 ${fmt(s.q3)}<br>平均 ${fmt(s.mean)} ・ SD ${fmt(s.sd)}<br>ひげ ${fmt(s.whiskerLow)}〜${fmt(s.whiskerHigh)}${unit}`;
            const box =
                `<line x1="${x(s.whiskerLow)}" x2="${x(s.q1)}" y1="${cy}" y2="${cy}" class="stats-whisker"></line>` +
                `<line x1="${x(s.q3)}" x2="${x(s.whiskerHigh)}" y1="${cy}" y2="${cy}" class="stats-whisker"></line>` +
                `<line x1="${x(s.whiskerLow)}" x2="${x(s.whiskerLow)}" y1="${cy - 7}" y2="${cy + 7}" class="stats-whisker"></line>` +
                `<line x1="${x(s.whiskerHigh)}" x2="${x(s.whiskerHigh)}" y1="${cy - 7}" y2="${cy + 7}" class="stats-whisker"></line>` +
                `<g class="stats-hit" data-tip="${attr(tip)}">` +
                `<rect x="${x(s.q1)}" y="${cy - bh / 2}" width="${Math.max(1, x(s.q3) - x(s.q1))}" height="${bh}" rx="4" class="stats-box"></rect>` +
                `<line x1="${x(s.median)}" x2="${x(s.median)}" y1="${cy - bh / 2}" y2="${cy + bh / 2}" class="stats-box-median"></line>` +
                `<path d="M${x(s.mean)},${cy - 5} L${x(s.mean) + 5},${cy} L${x(s.mean)},${cy + 5} L${x(s.mean) - 5},${cy} Z" class="stats-mean"></path>` +
                `</g>` +
                groupByValue(s.outliers)
                    .map((o) => dot(o.value, o.names, r.label, cy, "stats-outlier"))
                    .join("");
            return `<g>${head}<g>${strip}${box}</g></g>`;
        })
        .join("");

    const caption = title
        ? `<figcaption class="stats-figcaption"><span class="stats-figtitle">${esc(title)}</span></figcaption>`
        : "";

    return (
        `<figure class="stats-figure">${caption}` +
        `<svg viewBox="0 0 ${W} ${H}" class="stats-svg" role="img" aria-label="${attr(`${title}の箱ひげ図`)}">` +
        grid +
        body +
        `</svg></figure>`
    );
}
