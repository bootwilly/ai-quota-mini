use crate::model::{ProviderId, ProviderSnapshot, ProviderStatus};
use serde::{Deserialize, Serialize};
use std::{fs, path::Path};

const RETENTION_SECONDS: i64 = 30 * 86400;
const MAX_POINTS: usize = 100_000;

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct HistoryPoint {
    pub provider: ProviderId,
    pub group_id: String,
    pub group_title: String,
    pub window_id: String,
    pub window_label: String,
    pub recorded_at: i64,
    pub remaining_percent: f64,
    pub reset_at: Option<i64>,
}

pub fn load(path: &Path) -> Result<Vec<HistoryPoint>, String> {
    if !path.exists() {
        return Ok(Vec::new());
    }
    let bytes = fs::read(path).map_err(|_| "讀取用量歷史失敗".to_string())?;
    serde_json::from_slice(&bytes)
        .map_err(|_| "用量歷史格式損壞，已保留原檔，暫停寫入歷史".to_string())
}

pub fn append(points: &mut Vec<HistoryPoint>, snapshots: &[ProviderSnapshot], now: i64) {
    points.retain(|point| {
        point.recorded_at >= now - RETENTION_SECONDS
            && point.recorded_at <= now
            && point.remaining_percent.is_finite()
    });
    for snapshot in snapshots {
        if snapshot.stale || snapshot.status != ProviderStatus::Ok {
            continue;
        }
        let Some(recorded_at) = snapshot.updated_at else {
            continue;
        };
        if recorded_at > now || recorded_at < now - RETENTION_SECONDS {
            continue;
        }
        for group in &snapshot.groups {
            for window in &group.windows {
                if !window.remaining_percent.is_finite() {
                    continue;
                }
                if points.iter().rev().any(|point| {
                    point.provider == snapshot.provider
                        && point.group_id == group.id
                        && point.window_id == window.id
                        && point.recorded_at == recorded_at
                }) {
                    continue;
                }
                points.push(HistoryPoint {
                    provider: snapshot.provider,
                    group_id: group.id.clone(),
                    group_title: group.title.clone(),
                    window_id: window.id.clone(),
                    window_label: window.label.clone(),
                    recorded_at,
                    remaining_percent: window.remaining_percent.clamp(0.0, 100.0),
                    reset_at: window.reset_at,
                });
            }
        }
    }
    points.sort_by_key(|point| point.recorded_at);
    if points.len() > MAX_POINTS {
        points.drain(..points.len() - MAX_POINTS);
    }
}

pub fn save(path: &Path, points: &[HistoryPoint]) -> Result<(), String> {
    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent).map_err(|_| "建立歷史目錄失敗".to_string())?;
    }
    let temporary = path.with_extension("json.tmp");
    let bytes = serde_json::to_vec(points).map_err(|_| "序列化用量歷史失敗".to_string())?;
    fs::write(&temporary, bytes).map_err(|_| "寫入用量歷史失敗".to_string())?;
    crate::settings::replace_file(&temporary, path)
        .map_err(|_| "保存用量歷史失敗，原檔已保留".to_string())
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::model::{QuotaGroup, QuotaWindow};
    #[test]
    fn records_real_samples_not_stale_duplicates_or_expired_points() {
        let snapshot = ProviderSnapshot {
            provider: ProviderId::Codex,
            status: ProviderStatus::Ok,
            message: None,
            updated_at: Some(100),
            stale: false,
            groups: vec![QuotaGroup {
                id: "g".into(),
                title: "group".into(),
                windows: vec![QuotaWindow {
                    id: "w".into(),
                    label: "5h".into(),
                    remaining_percent: 42.0,
                    window_duration_mins: Some(300),
                    reset_at: Some(200),
                }],
            }],
        };
        let mut points = Vec::new();
        append(&mut points, &[snapshot.clone(), snapshot.clone()], 100);
        assert_eq!(points.len(), 1);
        let mut stale = snapshot;
        stale.stale = true;
        stale.updated_at = Some(110);
        append(&mut points, &[stale], 110);
        assert_eq!(points.len(), 1);
        let restored: Vec<HistoryPoint> =
            serde_json::from_slice(&serde_json::to_vec(&points).unwrap()).unwrap();
        assert_eq!(restored[0].remaining_percent, 42.0);
        append(&mut points, &[], 100 + RETENTION_SECONDS + 1);
        assert!(points.is_empty());
    }
}
