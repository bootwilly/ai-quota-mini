import { PROVIDER_META, type HistoryPoint, type Settings } from "../types";
import { enabledProviders } from "../settings";

export function historySeries(points: HistoryPoint[], settings: Settings, hours: number, now: number): HistoryPoint[][] {
  const enabled = enabledProviders(settings);
  const groups = new Map<string, HistoryPoint[]>();
  for (const point of points) {
    if (!enabled.includes(point.provider) || !Number.isFinite(point.remainingPercent) || !Number.isFinite(point.recordedAt) || point.recordedAt < now - hours * 3600 || point.recordedAt > now) continue;
    const key = JSON.stringify([point.provider, point.groupId, point.windowId]);
    const series = groups.get(key) ?? [];
    series.push(point);
    groups.set(key, series);
  }
  return [...groups.values()].map(series => series.sort((a, b) => a.recordedAt - b.recordedAt));
}

export function historySegments(series: HistoryPoint[], maxGapSeconds: number): HistoryPoint[][] {
  const segments: HistoryPoint[][] = [];
  for (const point of series) {
    const last = segments.at(-1);
    if (!last || point.recordedAt - last[last.length - 1].recordedAt > maxGapSeconds) segments.push([point]);
    else last.push(point);
  }
  return segments;
}

function escape(text: string): string {
  return text.replace(/[&<>"']/g, character => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[character]!);
}

function time(timestamp: number): string {
  return new Date(timestamp * 1000).toLocaleString("zh-TW", { timeZone: "Asia/Taipei", month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit", hour12: false });
}

export function renderHistory(points: HistoryPoint[], settings: Settings, hours = 24, now = Date.now() / 1000): string {
  const series = historySeries(points, settings, hours, now);
  const start = now - hours * 3600;
  const x = (point: HistoryPoint) => 36 + (point.recordedAt - start) / (now - start) * 288;
  const y = (point: HistoryPoint) => 18 + (100 - Math.max(0, Math.min(100, point.remainingPercent))) * 1.2;
  const cards = series.map((samples, index) => {
    const latest = samples[samples.length - 1];
    const name = `${PROVIDER_META[latest.provider].name} · ${latest.groupTitle} · ${latest.windowLabel}`;
    const color = ["#83aaff", "#70d9b4", "#f2be70"][index % 3];
    const segments = historySegments(samples, settings.pollingIntervalSeconds * 3);
    // Bound SVG size while retaining endpoints and local extrema in each bucket.
    const paths = segments.map(segment => {
      const bucketSize = Math.max(1, Math.ceil(segment.length / 150));
      const display: HistoryPoint[] = [];
      for (let offset = 0; offset < segment.length; offset += bucketSize) {
        const bucket = segment.slice(offset, offset + bucketSize);
        const low = bucket.reduce((a, b) => a.remainingPercent < b.remainingPercent ? a : b);
        const high = bucket.reduce((a, b) => a.remainingPercent > b.remainingPercent ? a : b);
        const selected = [...new Set([bucket[0], low, high, bucket[bucket.length - 1]])].sort((a, b) => a.recordedAt - b.recordedAt);
        display.push(...selected);
      }
      return `<polyline fill="none" stroke="${color}" stroke-width="2" points="${display.map(point => `${x(point).toFixed(2)},${y(point).toFixed(2)}`).join(" ")}" />${display.map(point => `<circle cx="${x(point).toFixed(2)}" cy="${y(point).toFixed(2)}" r="3" fill="${color}"><title>${escape(time(point.recordedAt))}：${point.remainingPercent.toFixed(1)}%</title></circle>`).join("")}`;
    }).join("");
    return `<article class="history-card"><h3>${escape(name)}</h3><div class="history-latest">剩餘 ${latest.remainingPercent.toFixed(1)}% <span>${samples.length} 筆紀錄 · ${escape(time(latest.recordedAt))}</span></div>
      <svg viewBox="0 0 350 165" role="img" aria-label="${escape(name)}剩餘用量歷史">
      ${[0, 50, 100].map(percent => `<line x1="36" x2="324" y1="${18 + (100 - percent) * 1.2}" y2="${18 + (100 - percent) * 1.2}" class="history-grid"/><text x="3" y="${22 + (100 - percent) * 1.2}">${percent}%</text>`).join("")}
      ${paths}<text x="36" y="158">${escape(time(start))}</text><text x="324" y="158" text-anchor="end">${escape(time(now))}</text></svg>
      ${samples.length === 1 ? '<p class="history-empty">已有第一筆紀錄，下一次更新後開始形成曲線。</p>' : ""}</article>`;
  }).join("");
  return `<section class="history-panel"><h2>剩餘用量趨勢</h2><div class="history-ranges">${[24, 168, 720].map(value => `<button data-action="history-${value}" class="${hours === value ? "active" : ""}" aria-pressed="${hours === value}">${value === 24 ? "24 小時" : value === 168 ? "7 天" : "30 天"}</button>`).join("")}</div>
    <p class="history-note">縱軸：剩餘 % · 橫軸：台北時間。額度重設會回升；超過三次更新間隔的空白不連線。游標停在資料點可查看數值。</p>
    ${cards || '<p class="history-empty">尚無此期間的紀錄。成功更新後會自動累積，保留最近 30 天；無法回補安裝前的用量。</p>'}</section>`;
}
