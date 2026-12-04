import { describe, expect, it } from "vitest";
import { DEFAULT_SETTINGS } from "../settings";
import type { HistoryPoint } from "../types";
import { historySegments, historySeries, renderHistory } from "./history";

const point = (time: number, percent: number, windowId = "5h"): HistoryPoint => ({
  provider: "codex", groupId: "codex", groupTitle: "Codex", windowId, windowLabel: windowId,
  recordedAt: time, remainingPercent: percent, resetAt: null,
});

describe("quota history charts", () => {
  it("filters by actual time and enabled services, separating windows", () => {
    const series = historySeries([point(95000, 50), point(99900, 40), point(99950, 80, "7d"), point(1, 90), point(100001, 90)], DEFAULT_SETTINGS, 24, 100000);
    expect(series.map(samples => samples.length)).toEqual([2, 1]);
    expect(historySeries(series.flat(), { ...DEFAULT_SETTINGS, codexEnabled: false }, 24, 100000)).toEqual([]);
  });
  it("leaves offline gaps disconnected while retaining reset increases", () => {
    const segments = historySegments([point(100, 80), point(200, 10), point(300, 100), point(2000, 90)], 900);
    expect(segments.map(samples => samples.length)).toEqual([3, 1]);
    expect(segments[0][2].remainingPercent).toBe(100);
  });
  it("renders first sample, percentages, escaped titles and truthful empty state", () => {
    expect(renderHistory([], DEFAULT_SETTINGS, 24, 100000)).toContain("無法回補");
    const sample = { ...point(99999, 42.5), groupTitle: "<script>" };
    const html = renderHistory([sample], DEFAULT_SETTINGS, 24, 100000);
    expect(html).toContain("42.5%");
    expect(html).toContain("&lt;script&gt;");
    expect(html).toContain("第一筆紀錄");
    expect(html).not.toContain("NaN");
  });
});
