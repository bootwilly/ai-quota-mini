use crate::model::{ProviderId, ProviderSnapshot, ProviderStatus, QuotaWindow, Settings};
use std::collections::HashMap;

// NOTIFYICONDATAW reserves 128 UTF-16 units including the trailing NUL.
const MAX_TOOLTIP_UNITS: usize = 127;

pub fn format_tooltip(
    settings: &Settings,
    snapshots: &HashMap<ProviderId, ProviderSnapshot>,
) -> String {
    let mut lines = vec!["剩餘用量".to_string()];
    for provider in settings.enabled_providers() {
        let name = match provider {
            ProviderId::Codex => "Codex",
            ProviderId::Antigravity => "AGY",
            ProviderId::ClaudeCode => "Claude Code",
        };
        let Some(snapshot) = snapshots.get(&provider) else {
            lines.push(format!("{name}: 等待更新"));
            continue;
        };
        let mut has_values = false;
        for group in &snapshot.groups {
            let values = group
                .windows
                .iter()
                .filter(|window| window.remaining_percent.is_finite())
                .map(|window| {
                    format!(
                        "{} {:.1}%",
                        window_label(window),
                        window.remaining_percent.clamp(0.0, 100.0)
                    )
                })
                .collect::<Vec<_>>();
            if values.is_empty() {
                continue;
            }
            has_values = true;
            let group_label = if provider == ProviderId::Antigravity {
                let lower = group.title.to_lowercase();
                if lower.contains("gemini") {
                    " Gemini".to_string()
                } else if lower.contains("claude") || lower.contains("gpt") {
                    " Claude/GPT".to_string()
                } else {
                    format!(" {}", group.title)
                }
            } else if snapshot.groups.len() > 1 {
                format!(" {}", group.title)
            } else {
                String::new()
            };
            let stale = if snapshot.stale { " [過期]" } else { "" };
            lines.push(format!(
                "{name}{group_label}{stale}: {}",
                values.join(" / ")
            ));
        }
        if !has_values {
            let status = match snapshot.status {
                ProviderStatus::Loading => "更新中",
                ProviderStatus::Auth => "需要登入",
                ProviderStatus::Error => "更新失敗",
                ProviderStatus::Ok | ProviderStatus::Unavailable => "無配額資料",
            };
            lines.push(format!("{name}: {status}"));
        }
    }
    if lines.len() == 1 {
        lines.push("未啟用監控".to_string());
    }
    truncate_utf16(&lines.join("\n"), MAX_TOOLTIP_UNITS)
}

fn window_label(window: &QuotaWindow) -> String {
    match window.window_duration_mins {
        Some(minutes) if minutes > 0 && minutes % 1440 == 0 => format!("{}天", minutes / 1440),
        Some(minutes) if minutes > 0 && minutes % 60 == 0 => format!("{}h", minutes / 60),
        Some(minutes) if minutes > 0 => format!("{minutes}m"),
        _ => window.label.clone(),
    }
}

fn truncate_utf16(text: &str, limit: usize) -> String {
    if text.encode_utf16().count() <= limit {
        return text.to_string();
    }
    let mut result = String::new();
    let mut units = 0;
    for character in text.chars() {
        if units + character.len_utf16() >= limit {
            break;
        }
        result.push(character);
        units += character.len_utf16();
    }
    result.push('…');
    result
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::model::QuotaGroup;

    #[test]
    fn shows_all_windows_and_marks_stale_data() {
        let settings = Settings {
            antigravity_enabled: false,
            ..Settings::default()
        };
        let snapshot = ProviderSnapshot {
            provider: ProviderId::Codex,
            status: ProviderStatus::Error,
            message: None,
            updated_at: None,
            stale: true,
            groups: vec![QuotaGroup {
                id: "codex".into(),
                title: "Codex".into(),
                windows: [300, 10080]
                    .into_iter()
                    .map(|mins| QuotaWindow {
                        id: mins.to_string(),
                        label: "window".into(),
                        remaining_percent: 42.5,
                        window_duration_mins: Some(mins),
                        reset_at: None,
                    })
                    .collect(),
            }],
        };
        let snapshots = HashMap::from([(ProviderId::Codex, snapshot)]);
        assert_eq!(
            format_tooltip(&settings, &snapshots),
            "剩餘用量\nCodex [過期]: 5h 42.5% / 7天 42.5%"
        );
    }

    #[test]
    fn waiting_and_disabled_services_do_not_show_fake_percentages() {
        let settings = Settings {
            codex_enabled: false,
            ..Settings::default()
        };
        assert_eq!(
            format_tooltip(&settings, &HashMap::new()),
            "剩餘用量\nAGY: 等待更新"
        );
        let settings = Settings {
            antigravity_enabled: false,
            ..settings
        };
        assert_eq!(
            format_tooltip(&settings, &HashMap::new()),
            "剩餘用量\n未啟用監控"
        );
    }

    #[test]
    fn keeps_model_groups_separate_and_reports_unavailable_service() {
        let settings = Settings {
            codex_enabled: false,
            claude_code_enabled: true,
            ..Settings::default()
        };
        let snapshot = ProviderSnapshot {
            provider: ProviderId::Antigravity,
            status: ProviderStatus::Ok,
            message: None,
            updated_at: None,
            stale: false,
            groups: ["Gemini Models", "Claude and GPT models"]
                .into_iter()
                .enumerate()
                .map(|(index, title)| QuotaGroup {
                    id: index.to_string(),
                    title: title.into(),
                    windows: vec![QuotaWindow {
                        id: "weekly".into(),
                        label: "weekly".into(),
                        remaining_percent: (index * 100) as f64,
                        window_duration_mins: Some(10080),
                        reset_at: None,
                    }],
                })
                .collect(),
        };
        let unavailable = ProviderSnapshot {
            provider: ProviderId::ClaudeCode,
            status: ProviderStatus::Unavailable,
            message: None,
            updated_at: None,
            stale: false,
            groups: vec![],
        };
        let snapshots = HashMap::from([
            (ProviderId::Antigravity, snapshot),
            (ProviderId::ClaudeCode, unavailable),
        ]);
        assert_eq!(
            format_tooltip(&settings, &snapshots),
            "剩餘用量\nAGY Gemini: 7天 0.0%\nAGY Claude/GPT: 7天 100.0%\nClaude Code: 無配額資料"
        );
    }

    #[test]
    fn respects_windows_limit_without_splitting_surrogate_pairs() {
        let text = "😀".repeat(100);
        let result = truncate_utf16(&text, MAX_TOOLTIP_UNITS);
        assert_eq!(result.encode_utf16().count(), 127);
        assert!(result.ends_with('…'));
    }
}
