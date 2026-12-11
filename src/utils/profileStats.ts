import raw from "../../data/profile.json";

export interface Profile {
    name: string;
    bust: number | null;
    waist: number | null;
    hip: number | null;
    height: number | null;
    weight: number | null;
    birthday: string;
    instagram: string;
    x: string;
    youtube: string;
    memo: string;
}

export const PROFILES = raw as Profile[];

export type MetricKey = "height" | "bust" | "waist" | "hip" | "weight";

export interface MetricDef {
    key: MetricKey;
    label: string;
    unit: string;
    /** ヒストグラムのビン幅 */
    bin: number;
}

export const METRICS: MetricDef[] = [
    { key: "height", label: "身長", unit: "cm", bin: 2 },
    { key: "bust", label: "バスト", unit: "cm", bin: 2 },
    { key: "waist", label: "ウエスト", unit: "cm", bin: 2 },
    { key: "hip", label: "ヒップ", unit: "cm", bin: 2 },
    { key: "weight", label: "体重", unit: "kg", bin: 2 },
];

export interface Point {
    name: string;
    value: number;
}

export function points(key: MetricKey, list: Profile[] = PROFILES): Point[] {
    return list
        .filter((p) => typeof p[key] === "number")
        .map((p) => ({ name: p.name, value: p[key] as number }));
}

/** 線形補間による分位点（values は昇順） */
export function quantile(sorted: number[], q: number): number {
    if (sorted.length === 0) return NaN;
    const pos = (sorted.length - 1) * q;
    const lo = Math.floor(pos);
    const hi = Math.ceil(pos);
    return sorted[lo] + (sorted[hi] - sorted[lo]) * (pos - lo);
}

export interface Summary {
    n: number;
    coverage: number;
    mean: number;
    median: number;
    sd: number;
    cv: number;
    min: number;
    max: number;
    q1: number;
    q3: number;
    iqr: number;
    /** Tukey の柵（1.5×IQR） */
    lowFence: number;
    highFence: number;
    /** 柵の内側での最小・最大（箱ひげのひげの端） */
    whiskerLow: number;
    whiskerHigh: number;
    outliers: Point[];
}

export function summarize(pts: Point[], total = PROFILES.length): Summary {
    const v = pts.map((p) => p.value).sort((a, b) => a - b);
    const n = v.length;
    if (n === 0) {
        // 絞り込みで 0 件になったとき。数値はすべて NaN（fmt / pct で「—」表示）
        const nan = NaN;
        return {
            n: 0, coverage: total ? 0 : nan, mean: nan, median: nan, sd: nan, cv: nan, min: nan, max: nan,
            q1: nan, q3: nan, iqr: nan, lowFence: nan, highFence: nan, whiskerLow: nan, whiskerHigh: nan, outliers: [],
        };
    }
    const mean = v.reduce((s, x) => s + x, 0) / n;
    const sd = n > 1 ? Math.sqrt(v.reduce((s, x) => s + (x - mean) ** 2, 0) / (n - 1)) : 0;
    const q1 = quantile(v, 0.25);
    const q3 = quantile(v, 0.75);
    const iqr = q3 - q1;
    const lowFence = q1 - 1.5 * iqr;
    const highFence = q3 + 1.5 * iqr;
    const inside = v.filter((x) => x >= lowFence && x <= highFence);
    return {
        n,
        coverage: n / total,
        mean,
        median: quantile(v, 0.5),
        sd,
        cv: sd / mean,
        min: v[0],
        max: v[n - 1],
        q1,
        q3,
        iqr,
        lowFence,
        highFence,
        whiskerLow: inside[0],
        whiskerHigh: inside[inside.length - 1],
        outliers: pts
            .filter((p) => p.value < lowFence || p.value > highFence)
            .sort((a, b) => a.value - b.value),
    };
}

export interface Bin {
    from: number;
    to: number;
    count: number;
    /** 端のビンは範囲外の値もまとめる */
    edge: "low" | "high" | null;
}

/**
 * ヒストグラム。表示範囲は「第1四分位−3×IQR 〜 第3四分位＋3×IQR」で切り、
 * それより外側の値は両端のビンにまとめる（極端な外れ値で横軸が伸びないように）。
 */
export function histogram(pts: Point[], binWidth: number): Bin[] {
    const v = pts.map((p) => p.value).sort((a, b) => a - b);
    const q1 = quantile(v, 0.25);
    const q3 = quantile(v, 0.75);
    const iqr = q3 - q1;
    const lo = Math.floor(Math.max(v[0], q1 - 3 * iqr) / binWidth) * binWidth;
    const hi = Math.ceil((Math.min(v[v.length - 1], q3 + 3 * iqr) + 1e-9) / binWidth) * binWidth;
    const bins: Bin[] = [];
    for (let x = lo; x < hi; x += binWidth) {
        bins.push({ from: x, to: x + binWidth, count: 0, edge: null });
    }
    if (bins.length === 0) bins.push({ from: lo, to: lo + binWidth, count: 0, edge: null });
    for (const x of v) {
        let i = Math.floor((x - lo) / binWidth);
        i = Math.max(0, Math.min(bins.length - 1, i));
        bins[i].count++;
    }
    if (v[0] < lo) bins[0].edge = "low";
    if (v[v.length - 1] >= hi) bins[bins.length - 1].edge = "high";
    return bins;
}

export const fmt = (x: number, digits = 1) =>
    Number.isFinite(x) ? x.toFixed(digits).replace(/\.0+$/, "") : "—";

export const pct = (x: number) => (Number.isFinite(x) ? `${Math.round(x * 100)}%` : "—");

export function birthYear(p: Profile): number | null {
    const m = /^(\d{4})-\d{2}-\d{2}$/.exec(p.birthday);
    return m ? Number(m[1]) : null;
}

/** ツールチップ（innerHTML）に入れる文字列のエスケープ */
export const esc = (s: string) =>
    s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

/* ---------- 年代別 ---------- */

export interface Era {
    key: string;
    label: string;
    members: Profile[];
}

/** 生まれた年代でグループ化。人数の少ない両端はまとめる */
export function eras(list: Profile[] = PROFILES): Era[] {
    const defs = [
        { key: "-1959", label: "〜1959年", test: (y: number) => y < 1960 },
        { key: "1960s", label: "1960年代", test: (y: number) => y >= 1960 && y < 1970 },
        { key: "1970s", label: "1970年代", test: (y: number) => y >= 1970 && y < 1980 },
        { key: "1980s", label: "1980年代", test: (y: number) => y >= 1980 && y < 1990 },
        { key: "1990s", label: "1990年代", test: (y: number) => y >= 1990 && y < 2000 },
        { key: "2000-", label: "2000年〜", test: (y: number) => y >= 2000 },
    ];
    return defs.map((d) => ({
        key: d.key,
        label: d.label,
        members: list.filter((p) => {
            const y = birthYear(p);
            return y !== null && d.test(y);
        }),
    }));
}

/* ---------- ランキング ---------- */

export interface RankingDef {
    key: string;
    label: string;
    unit: string;
    digits: number;
    order: "desc" | "asc";
    value: (p: Profile) => number | null;
}

const num = (v: number | null): v is number => typeof v === "number";

export const RANKINGS: RankingDef[] = [
    { key: "height-desc", label: "身長が高い", unit: "cm", digits: 1, order: "desc", value: (p) => p.height },
    { key: "height-asc", label: "身長が低い", unit: "cm", digits: 1, order: "asc", value: (p) => p.height },
    { key: "bust-desc", label: "バスト", unit: "cm", digits: 1, order: "desc", value: (p) => p.bust },
    { key: "waist-asc", label: "ウエストが細い", unit: "cm", digits: 1, order: "asc", value: (p) => p.waist },
    { key: "hip-desc", label: "ヒップ", unit: "cm", digits: 1, order: "desc", value: (p) => p.hip },
    {
        key: "whr-asc",
        label: "ウエスト÷ヒップ比が小さい",
        unit: "",
        digits: 3,
        order: "asc",
        value: (p) => (num(p.waist) && num(p.hip) ? p.waist / p.hip : null),
    },
    {
        key: "bw-desc",
        label: "バスト−ウエスト差",
        unit: "cm",
        digits: 1,
        order: "desc",
        value: (p) => (num(p.bust) && num(p.waist) ? p.bust - p.waist : null),
    },
];

export interface RankedRow {
    rank: number;
    name: string;
    value: number;
    birthday: string;
    /** 極端な外れ値（3×IQR の外）か、memo に疑いの記述がある */
    suspect: boolean;
}

/** memo に、データの正確さを疑う記述があるか */
export const isDoubtful = (p: Profile) => /未確認|可能性|食い違|誤記|誤り|別人|サバ|資料により|とする資料/.test(p.memo);

/** 上位 limit 件。同じ値は同順位（1,2,2,4…） */
export function ranking(def: RankingDef, limit = 20, list: Profile[] = PROFILES) {
    const all = list
        .map((p) => ({ p, v: def.value(p) }))
        .filter((r): r is { p: Profile; v: number } => num(r.v))
        .sort((a, b) => (def.order === "desc" ? b.v - a.v : a.v - b.v) || a.p.name.localeCompare(b.p.name, "ja"));
    const s = summarize(all.map((r) => ({ name: r.p.name, value: r.v })), list.length);
    const lo = s.q1 - 3 * s.iqr;
    const hi = s.q3 + 3 * s.iqr;
    const rows: RankedRow[] = [];
    all.forEach((r, i) => {
        const rank = i > 0 && r.v === all[i - 1].v ? rows[i - 1].rank : i + 1;
        rows.push({
            rank,
            name: r.p.name,
            value: r.v,
            birthday: r.p.birthday,
            suspect: r.v < lo || r.v > hi || isDoubtful(r.p),
        });
    });
    const top = rows.slice(0, limit);
    const last = top[top.length - 1];
    // 最下位と同率で表示しきれなかった人数
    const tiedHidden = last ? rows.slice(limit).filter((r) => r.rank === last.rank).length : 0;
    return { rows: top, tiedHidden, n: all.length, median: s.median, q1: s.q1, q3: s.q3, min: s.min, max: s.max };
}

/** 基準日（JST）時点の満年齢 */
export function ageAt(birthday: string, today = new Date()): number | null {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(birthday);
    if (!m) return null;
    const jst = new Date(today.getTime() + 9 * 3600 * 1000);
    const y = jst.getUTCFullYear();
    const md = (jst.getUTCMonth() + 1) * 100 + jst.getUTCDate();
    const bmd = Number(m[2]) * 100 + Number(m[3]);
    return y - Number(m[1]) - (md < bmd ? 1 : 0);
}

/* ---------- 絞り込み（年齢層・B−W 区分） ---------- */

export interface GroupDef {
    key: string;
    label: string;
}

/** 現在の年齢層。年齢は閲覧日（JST）基準で計算する */
export const AGE_GROUPS: (GroupDef & { test: (age: number) => boolean })[] = [
    { key: "20s", label: "20代", test: (a) => a < 30 },
    { key: "30s", label: "30代", test: (a) => a >= 30 && a < 40 },
    { key: "40s", label: "40代", test: (a) => a >= 40 && a < 50 },
    { key: "50s", label: "50代", test: (a) => a >= 50 && a < 60 },
    { key: "60s", label: "60代以上", test: (a) => a >= 60 },
];

export function ageGroup(p: Profile, today = new Date()): string | null {
    const age = ageAt(p.birthday, today);
    if (age === null) return null;
    return AGE_GROUPS.find((g) => g.test(age))?.key ?? null;
}

/** B−W（バスト − ウエスト）の区分。カップの代わりの推定指標 */
export const BW_GROUPS: (GroupDef & { test: (d: number) => boolean })[] = [
    { key: "-19", label: "〜19", test: (d) => d < 20 },
    { key: "20-24", label: "20〜24", test: (d) => d >= 20 && d < 25 },
    { key: "25-29", label: "25〜29", test: (d) => d >= 25 && d < 30 },
    { key: "30-", label: "30〜", test: (d) => d >= 30 },
];

export function bwGroup(p: Profile): string | null {
    if (typeof p.bust !== "number" || typeof p.waist !== "number") return null;
    const d = p.bust - p.waist;
    return BW_GROUPS.find((g) => g.test(d))?.key ?? null;
}

export interface ProfileFilter {
    /** 年齢層のキー。空なら絞り込まない（指定時は誕生日なしを除外） */
    ages?: string[];
    /** B−W 区分のキー。空なら絞り込まない（指定時は B・W なしを除外） */
    bw?: string[];
    /** B・W・H・身長がすべてある人だけ */
    completeOnly?: boolean;
}

export function filterProfiles(list: Profile[], f: ProfileFilter, today = new Date()): Profile[] {
    return list.filter((p) => {
        if (f.ages?.length) {
            const g = ageGroup(p, today);
            if (g === null || !f.ages.includes(g)) return false;
        }
        if (f.bw?.length) {
            const g = bwGroup(p);
            if (g === null || !f.bw.includes(g)) return false;
        }
        if (f.completeOnly && !(p.bust != null && p.waist != null && p.hip != null && p.height != null)) {
            return false;
        }
        return true;
    });
}

/* ---------- 相関 ---------- */

export interface AxisDef {
    key: string;
    label: string;
    unit: string;
    value: (p: Profile) => number | null;
}

export const AXES: Record<string, AxisDef> = {
    height: { key: "height", label: "身長", unit: "cm", value: (p) => p.height },
    bust: { key: "bust", label: "バスト", unit: "cm", value: (p) => p.bust },
    waist: { key: "waist", label: "ウエスト", unit: "cm", value: (p) => p.waist },
    hip: { key: "hip", label: "ヒップ", unit: "cm", value: (p) => p.hip },
    weight: { key: "weight", label: "体重", unit: "kg", value: (p) => p.weight },
    year: { key: "year", label: "生年", unit: "年", value: (p) => birthYear(p) },
};

export const SCATTER_PAIRS: [string, string][] = [
    ["height", "weight"],
    ["bust", "hip"],
    ["waist", "hip"],
    ["bust", "waist"],
    ["height", "bust"],
    ["height", "hip"],
    ["year", "height"],
    ["year", "bust"],
];

/** 3×IQR の外にある「極端な値」の範囲 */
export function extremeRange(values: number[]): [number, number] {
    const v = [...values].sort((a, b) => a - b);
    const q1 = quantile(v, 0.25);
    const q3 = quantile(v, 0.75);
    return [q1 - 3 * (q3 - q1), q3 + 3 * (q3 - q1)];
}

export function pearson(xs: number[], ys: number[]): number {
    const n = xs.length;
    if (n < 3) return NaN;
    const mx = xs.reduce((s, v) => s + v, 0) / n;
    const my = ys.reduce((s, v) => s + v, 0) / n;
    let sxy = 0, sxx = 0, syy = 0;
    for (let i = 0; i < n; i++) {
        sxy += (xs[i] - mx) * (ys[i] - my);
        sxx += (xs[i] - mx) ** 2;
        syy += (ys[i] - my) ** 2;
    }
    return sxy / Math.sqrt(sxx * syy);
}

/** 最小二乗法の回帰直線 y = a + b x */
export function regression(xs: number[], ys: number[]) {
    const n = xs.length;
    const mx = xs.reduce((s, v) => s + v, 0) / n;
    const my = ys.reduce((s, v) => s + v, 0) / n;
    let sxy = 0, sxx = 0;
    for (let i = 0; i < n; i++) {
        sxy += (xs[i] - mx) * (ys[i] - my);
        sxx += (xs[i] - mx) ** 2;
    }
    const b = sxx ? sxy / sxx : 0;
    return { a: my - b * mx, b };
}

/** 相関の強さを言葉で */
export function describeR(r: number): string {
    const a = Math.abs(r);
    if (!Number.isFinite(r)) return "判定できない";
    const dir = r > 0 ? "正の" : "負の";
    if (a >= 0.7) return `強い${dir}相関`;
    if (a >= 0.4) return `${dir}相関`;
    if (a >= 0.2) return `弱い${dir}相関`;
    return "ほぼ相関なし";
}

/* ---------- 要確認データ ---------- */

export interface Issue {
    name: string;
    item: string;
    value: string;
    reason: string;
}

/** 入力ミスや別人の情報が混ざっている可能性のあるデータを洗い出す */
export function findIssues(list: Profile[] = PROFILES): Issue[] {
    const issues: Issue[] = [];
    for (const m of METRICS) {
        const pts = points(m.key, list);
        const [lo, hi] = extremeRange(pts.map((p) => p.value));
        for (const p of pts) {
            if (p.value < lo || p.value > hi) {
                issues.push({
                    name: p.name,
                    item: m.label,
                    value: `${fmt(p.value)}${m.unit}`,
                    reason: `極端な値（多くの人は ${fmt(Math.max(0, lo), 0)}〜${fmt(hi, 0)}${m.unit} に収まる）`,
                });
            }
        }
    }
    for (const p of list) {
        if (num(p.waist) && num(p.bust) && p.waist >= p.bust) {
            issues.push({ name: p.name, item: "B・W", value: `B${p.bust} / W${p.waist}`, reason: "ウエストがバスト以上" });
        }
        if (num(p.waist) && num(p.hip) && p.waist >= p.hip) {
            issues.push({ name: p.name, item: "W・H", value: `W${p.waist} / H${p.hip}`, reason: "ウエストがヒップ以上" });
        }
        if (num(p.height) && num(p.weight)) {
            const bmi = p.weight / (p.height / 100) ** 2;
            if (bmi < 14 || bmi > 32) {
                issues.push({
                    name: p.name,
                    item: "身長・体重",
                    value: `${p.height}cm / ${p.weight}kg`,
                    reason: `身長と体重の組み合わせが不自然（BMI ${bmi.toFixed(1)}）`,
                });
            }
        }
        const y = birthYear(p);
        if (y !== null && (y < 1920 || y > new Date().getFullYear() - 10)) {
            issues.push({ name: p.name, item: "誕生日", value: p.birthday, reason: "生年が不自然" });
        }
        if (isDoubtful(p)) {
            issues.push({ name: p.name, item: "memo", value: "", reason: p.memo });
        }
    }
    return issues.sort((a, b) => a.name.localeCompare(b.name, "ja"));
}

/** 誕生月ごとの人数（月日が分かる人のみ） */
export function birthMonths(list: Profile[] = PROFILES): number[] {
    const counts = Array(12).fill(0);
    for (const p of list) {
        const m = /^\d{4}-(\d{2})-\d{2}$/.exec(p.birthday);
        if (m) counts[Number(m[1]) - 1]++;
    }
    return counts;
}
