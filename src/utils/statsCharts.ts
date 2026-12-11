/**
 * 統計グラフの SVG を文字列で組み立てる。
 * ビルド時（Astro コンポーネント）とブラウザ（フィルタ後の再描画）の両方から使う。
 */
import {
    PROFILES,
    histogram,
    summarize,
    fmt,
    esc,
    extremeRange,
    pearson,
    regression,
    describeR,
    type AxisDef,
    type Point,
    type Profile,
} from "./profileStats";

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

/* ---------- 棒グラフ（カテゴリ別の人数） ---------- */

export interface Bar {
    label: string;
    value: number;
    /** ツールチップ（HTML）。省略時はラベルと値 */
    tip?: string;
}

export interface BarChartOptions {
    title?: string;
    note?: string;
    unit?: string;
    bars: Bar[];
}

export function barChartSvg({ title, note, unit = "人", bars }: BarChartOptions): string {
    const W = 640;
    const H = 240;
    const pad = { top: 28, right: 8, bottom: 36, left: 36 };
    const plotW = W - pad.left - pad.right;
    const plotH = H - pad.top - pad.bottom;

    const maxV = Math.max(1, ...bars.map((b) => b.value));
    const step = maxV > 120 ? 50 : maxV > 60 ? 20 : maxV > 30 ? 10 : 5;
    const yMax = Math.ceil(maxV / step) * step;
    const yTicks = Array.from({ length: yMax / step + 1 }, (_, i) => i * step);
    const y = (v: number) => pad.top + plotH - (v / yMax) * plotH;

    const slot = plotW / bars.length;
    const bw = Math.min(56, slot * 0.62);

    const caption = title
        ? `<figcaption class="stats-figcaption"><span class="stats-figtitle">${esc(title)}</span>` +
          (note ? `<span class="body-xs">${esc(note)}</span>` : "") +
          `</figcaption>`
        : "";

    const grid = yTicks
        .map(
            (t) =>
                `<g><line x1="${pad.left}" x2="${W - pad.right}" y1="${y(t)}" y2="${y(t)}" class="stats-grid"></line>` +
                `<text x="${pad.left - 6}" y="${y(t)}" class="stats-tick" text-anchor="end" dominant-baseline="middle">${t}</text></g>`,
        )
        .join("");

    const barsSvg = bars
        .map((b, i) => {
            const cx = pad.left + slot * (i + 0.5);
            const tip = b.tip ?? `${esc(b.label)}<br><b>${b.value}${esc(unit)}</b>`;
            return (
                `<g class="stats-hit" data-tip="${attr(tip)}">` +
                `<rect x="${pad.left + slot * i}" y="${pad.top}" width="${slot}" height="${plotH}" fill="transparent"></rect>` +
                (b.value > 0 ? `<path d="${barPath(cx - bw / 2, cx + bw / 2, y(b.value), y(0))}" class="stats-bar"></path>` : "") +
                `<text x="${cx}" y="${y(b.value) - 6}" class="stats-tick" text-anchor="middle">${b.value}</text>` +
                `<text x="${cx}" y="${y(0) + 18}" class="stats-tick" text-anchor="middle">${esc(b.label)}</text></g>`
            );
        })
        .join("");

    return (
        `<figure class="stats-figure">` +
        caption +
        `<svg viewBox="0 0 ${W} ${H}" class="stats-svg" role="img" aria-label="${attr(title ?? "棒グラフ")}">` +
        grid +
        `<text x="${pad.left - 6}" y="${pad.top - 14}" class="stats-tick" text-anchor="end">${esc(unit)}</text>` +
        barsSvg +
        `<line x1="${pad.left}" x2="${W - pad.right}" y1="${y(0)}" y2="${y(0)}" class="stats-axis"></line>` +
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

/* ---------- 散布図 ---------- */

export interface ScatterOptions {
    xAxis: AxisDef;
    yAxis: AxisDef;
    /** 対象の人。省略時は全員 */
    list?: Profile[];
}

export function scatterSvg({ xAxis, yAxis, list = PROFILES }: ScatterOptions): string {
    const title = `${esc(xAxis.label)} × ${esc(yAxis.label)}`;
    const all = list
        .map((p) => ({ name: p.name, x: xAxis.value(p), y: yAxis.value(p) }))
        .filter((d): d is { name: string; x: number; y: number } => typeof d.x === "number" && typeof d.y === "number");

    if (all.length === 0) {
        return (
            `<figure class="stats-figure">` +
            `<figcaption class="stats-figcaption"><span class="stats-figtitle">${title}</span>` +
            `<span class="body-xs">n=0</span></figcaption>` +
            `<p class="stats-empty body-sm">該当するデータがありません</p></figure>`
        );
    }

    // 極端な値（3×IQR の外）は図と相関係数から外す
    const [xl, xh] = extremeRange(all.map((d) => d.x));
    const [yl, yh] = extremeRange(all.map((d) => d.y));
    const shown = all.filter((d) => d.x >= xl && d.x <= xh && d.y >= yl && d.y <= yh);
    const hidden = all.length - shown.length;

    const xs = shown.map((d) => d.x);
    const ys = shown.map((d) => d.y);
    const r = pearson(xs, ys);
    const { a, b } = regression(xs, ys);

    const W = 480;
    const H = 380;
    const pad = { top: 16, right: 16, bottom: 44, left: 48 };
    const plotW = W - pad.left - pad.right;
    const plotH = H - pad.top - pad.bottom;

    const niceStep = (range: number) => (range > 60 ? 20 : range > 25 ? 10 : 5);
    const xStep = niceStep(Math.max(...xs) - Math.min(...xs));
    const yStep = niceStep(Math.max(...ys) - Math.min(...ys));
    const x0 = Math.floor(Math.min(...xs) / xStep) * xStep;
    const x1 = Math.ceil(Math.max(...xs) / xStep) * xStep || x0 + xStep;
    const y0 = Math.floor(Math.min(...ys) / yStep) * yStep;
    const y1 = Math.ceil(Math.max(...ys) / yStep) * yStep || y0 + yStep;
    const sx = (v: number) => pad.left + ((v - x0) / (x1 - x0 || 1)) * plotW;
    const sy = (v: number) => pad.top + plotH - ((v - y0) / (y1 - y0 || 1)) * plotH;

    const range = (from: number, to: number, step: number) => {
        const out: number[] = [];
        for (let t = from; t <= to + 1e-9; t += step) out.push(t);
        return out;
    };

    // 同じ座標の人はひとつの点にまとめる（重なりが多いほど濃く）
    const groups = new Map<string, { x: number; y: number; names: string[] }>();
    for (const d of shown) {
        const k = `${d.x},${d.y}`;
        const g = groups.get(k) ?? { x: d.x, y: d.y, names: [] };
        g.names.push(d.name);
        groups.set(k, g);
    }
    const clipId = `scatter-clip-${xAxis.key}-${yAxis.key}`;
    const tipNames = (names: string[]) =>
        names.length > 8 ? `${names.slice(0, 8).map(esc).join("、")} ほか${names.length - 8}人` : names.map(esc).join("、");

    const yGrid = range(y0, y1, yStep)
        .map(
            (t) =>
                `<g><line x1="${pad.left}" x2="${W - pad.right}" y1="${sy(t)}" y2="${sy(t)}" class="stats-grid"></line>` +
                `<text x="${pad.left - 6}" y="${sy(t)}" class="stats-tick" text-anchor="end" dominant-baseline="middle">${t}</text></g>`,
        )
        .join("");
    const xGrid = range(x0, x1, xStep)
        .map(
            (t) =>
                `<g><line x1="${sx(t)}" x2="${sx(t)}" y1="${pad.top}" y2="${pad.top + plotH}" class="stats-grid"></line>` +
                `<text x="${sx(t)}" y="${pad.top + plotH + 16}" class="stats-tick" text-anchor="middle">${t}</text></g>`,
        )
        .join("");
    const dots = [...groups.values()]
        .map((g) => {
            const tip = `<b>${tipNames(g.names)}</b><br>${esc(xAxis.label)} ${g.x}${esc(xAxis.unit)} ／ ${esc(yAxis.label)} ${g.y}${esc(yAxis.unit)}`;
            return (
                `<g class="stats-hit" data-tip="${attr(tip)}">` +
                `<circle cx="${sx(g.x)}" cy="${sy(g.y)}" r="9" fill="transparent"></circle>` +
                `<circle cx="${sx(g.x)}" cy="${sy(g.y)}" r="4.5" class="stats-dot" fill-opacity="${Math.min(1, 0.3 + 0.14 * g.names.length)}"></circle></g>`
            );
        })
        .join("");
    const trend = Number.isFinite(r)
        ? `<line x1="${sx(x0)}" y1="${sy(a + b * x0)}" x2="${sx(x1)}" y2="${sy(a + b * x1)}" class="stats-trend" clip-path="url(#${clipId})"></line>`
        : "";

    return (
        `<figure class="stats-figure">` +
        `<figcaption class="stats-figcaption"><span class="stats-figtitle">${title}</span>` +
        `<span class="body-xs">n=${shown.length} ・ 相関係数 r = ${Number.isFinite(r) ? r.toFixed(2) : "—"}（${describeR(r)}）` +
        (hidden > 0 ? ` ・ 極端な値の${hidden}人は除外` : "") +
        (shown.length < SMALL_N ? `</span><span class="body-xs stats-small-n">少人数のため参考値` : "") +
        `</span></figcaption>` +
        `<svg viewBox="0 0 ${W} ${H}" class="stats-svg stats-svg-scatter" role="img" aria-label="${attr(`${xAxis.label}と${yAxis.label}の散布図`)}">` +
        `<defs><clipPath id="${clipId}"><rect x="${pad.left}" y="${pad.top}" width="${plotW}" height="${plotH}"></rect></clipPath></defs>` +
        yGrid +
        xGrid +
        `<text x="${W - pad.right}" y="${H - 6}" class="stats-tick" text-anchor="end">${esc(xAxis.label)}（${esc(xAxis.unit)}）→</text>` +
        `<text x="${pad.left}" y="${pad.top - 4}" class="stats-tick">↑ ${esc(yAxis.label)}（${esc(yAxis.unit)}）</text>` +
        dots +
        trend +
        `</svg></figure>`
    );
}
