import type { HistoryPoint, ProviderId, QuotaWindow } from "../types";

export function sparklineSamples(history: HistoryPoint[], provider: ProviderId, groupId: string, windowId: string, now: number): HistoryPoint[] {
  return history.filter(point => point.provider === provider && point.groupId === groupId && point.windowId === windowId
    && point.recordedAt >= now - 7 * 86400 && point.recordedAt <= now && Number.isFinite(point.remainingPercent))
    .sort((a, b) => a.recordedAt - b.recordedAt);
}

export function renderSparkline(history: HistoryPoint[], provider: ProviderId, groupId: string, window: QuotaWindow, now = Date.now() / 1000): string {
  const samples = sparklineSamples(history, provider, groupId, window.id, now);
  const start = now - 7 * 86400;
  const x = (point: HistoryPoint) => 6 + (point.recordedAt - start) / (7 * 86400) * 308;
  const y = (point: HistoryPoint) => 8 + (100 - Math.min(100, Math.max(0, point.remainingPercent))) * .52;
  const stamp = (timestamp: number) => new Date(timestamp * 1000).toLocaleString("zh-TW", { timeZone: "Asia/Taipei", month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit", hour12: false });
  const display: HistoryPoint[] = [];
  if (samples.length) {
    const segment = samples;
    const step = Math.max(1, Math.ceil(segment.length / 100));
    for (let index = 0; index < segment.length; index += step) {
      const bucket = segment.slice(index, index + step);
      const min = bucket.reduce((a, b) => a.remainingPercent < b.remainingPercent ? a : b);
      const max = bucket.reduce((a, b) => a.remainingPercent > b.remainingPercent ? a : b);
      display.push(...[...new Set([bucket[0], min, max, bucket.at(-1)!])].sort((a, b) => a.recordedAt - b.recordedAt));
    }
  }
  // The initial 100% section is a display baseline, not persisted observations.
  const firstX = display.length ? x(display[0]).toFixed(2) : "314.00";
  const lastY = display.length ? y(display[display.length - 1]).toFixed(2) : "8.00";
  const coordinates = ["6.00,8.00", `${firstX},8.00`, ...display.map(point => `${x(point).toFixed(2)},${y(point).toFixed(2)}`), `314.00,${lastY}`].join(" ");
  let hash = 2166136261;
  for (const character of JSON.stringify([provider, groupId, window.id])) hash = Math.imul(hash ^ character.charCodeAt(0), 16777619) >>> 0;
  const gradientId = `quota-area-${hash.toString(16)}`;
  const paths = `<polygon points="${coordinates} 314,60 6,60" fill="url(#${gradientId})"/>
    <polyline class="sparkline-data" points="${coordinates}"/>
    ${display.map(point => `<circle cx="${x(point).toFixed(2)}" cy="${y(point).toFixed(2)}" r="2" class="sparkline-point"><title>${stamp(point.recordedAt)}：${point.remainingPercent.toFixed(1)}%</title></circle>`).join("")}`;
  return `<div class="quota-sparkline"><div class="sparkline-caption"><span>近 7 天剩餘走勢</span><span>${samples.length ? `${samples.length} 筆` : "等待紀錄"}</span></div>
    <svg viewBox="0 0 320 76" role="img" aria-label="近七天剩餘用量走勢">
      <defs><linearGradient id="${gradientId}" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="#70d9b4" stop-opacity="0.38"/><stop offset="100%" stop-color="#70d9b4" stop-opacity="0.02"/></linearGradient></defs>
      <line x1="6" x2="314" y1="60" y2="60" class="sparkline-grid"/>
      ${paths}<text x="6" y="74">7 天前</text><text x="314" y="74" text-anchor="end">現在</text>
    </svg><p>起始基準 100% · 資料點為查詢紀錄</p></div>`;
}
