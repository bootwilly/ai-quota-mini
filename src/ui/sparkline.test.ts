import { expect, it } from "vitest";
import type { HistoryPoint, QuotaWindow } from "../types";
import { renderSparkline, sparklineSamples } from "./sparkline";

const window: QuotaWindow = { id: "weekly", label: "一週", remainingPercent: 80, windowDurationMins: 10080, resetAt: null };
const point = (recordedAt: number, remainingPercent: number): HistoryPoint => ({ provider: "codex", groupId: "g", groupTitle: "Codex", windowId: "weekly", windowLabel: "一週", recordedAt, remainingPercent, resetAt: null });

it("starts with a full-width 100% line and gradient area without adding stored samples", () => {
  const html = renderSparkline([], "codex", "g", window, 1000000);
  expect(html).toContain('points="6.00,8.00 314.00,8.00 314.00,8.00"');
  expect(html).toContain('<linearGradient');
  expect(html).toContain('<polygon');
  expect(html).toContain("起始基準 100%");
  expect(html).not.toContain('<circle');
});

it("shows a flat full-quota history then drops toward the right", () => {
  const samples = [point(999400, 100), point(999700, 100), point(1000000, 80)];
  const html = renderSparkline(samples, "codex", "g", window, 1000000);
  expect(html).toContain('313.69,8.00 313.85,8.00 314.00,18.40');
  expect(sparklineSamples([...samples, point(1, 80)], "codex", "g", "weekly", 1000000)).toHaveLength(3);
  expect(sparklineSamples(samples, "codex", "other", "weekly", 1000000)).toHaveLength(0);
});

it("uses separate gradient identifiers for independent quota charts", () => {
  const first = renderSparkline([], "codex", "g", window, 1000000).match(/id="(quota-area-[^"]+)"/)?.[1];
  const second = renderSparkline([], "codex", "g", { ...window, id: "5h" }, 1000000).match(/id="(quota-area-[^"]+)"/)?.[1];
  expect(first).toBeTruthy();
  expect(first).not.toBe(second);
});
