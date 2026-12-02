// All dates are local calendar days as 'YYYY-MM-DD'. Parsed at noon to dodge DST edges.
const pad = (n: number) => String(n).padStart(2, '0');
export const keyOf = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const parse = (k: string) => { const [y, m, d] = k.split('-').map(Number); return new Date(y, m - 1, d, 12); };
let override: string | null = null;
export const setToday = (k: string | null) => { override = k; };
export const today = () => override ?? keyOf(new Date());
export const addDays = (k: string, n: number) => { const d = parse(k); d.setDate(d.getDate() + n); return keyOf(d); };
export const dow = (k: string) => parse(k).getDay(); // 0=Sun
export const weekStart = (k: string) => addDays(k, -((dow(k) + 6) % 7)); // Monday
export const diffDays = (a: string, b: string) => Math.round((parse(a).getTime() - parse(b).getTime()) / 86400000);
export const monthOf = (k: string) => k.slice(0, 7);
export const fmtLong = (k: string) => parse(k).toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' });
export const fmtShort = (k: string) => parse(k).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
export const DOW_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
export const DOW_LONG = ['Sundays', 'Mondays', 'Tuesdays', 'Wednesdays', 'Thursdays', 'Fridays', 'Saturdays'];

// ---- month helpers ----
export const monthStart = (k: string) => k.slice(0, 7) + '-01';
export const addMonths = (k: string, n: number) => { const d = parse(monthStart(k)); d.setMonth(d.getMonth() + n); return keyOf(d); };
export const daysInMonth = (k: string) => { const d = parse(monthStart(k)); return new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate(); };
export const fmtMonth = (k: string) => parse(monthStart(k)).toLocaleDateString(undefined, { month: 'long', year: 'numeric' });
export const fmtDay = (k: string) => parse(k).toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' });
export const fmtWeekday = (k: string) => parse(k).toLocaleDateString(undefined, { weekday: 'long' });
export const monthsBetween = (a: string, b: string) => { const x = parse(a), y = parse(b); return (y.getFullYear() - x.getFullYear()) * 12 + (y.getMonth() - x.getMonth()); };
export const monthEnd = (k: string) => addDays(addMonths(monthStart(k), 1), -1);
export const isValidYMD = (y: number, m: number, d: number) => { const dt = new Date(y, m - 1, d, 12); return dt.getFullYear() === y && dt.getMonth() === m - 1 && dt.getDate() === d; };
export const MONTH_NAMES = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
export const fmtMonthShort = (ym: string) => parse(ym + '-01').toLocaleDateString(undefined, { month: 'short', year: 'numeric' });
