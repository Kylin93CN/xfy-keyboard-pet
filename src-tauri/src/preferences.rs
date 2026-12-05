use serde::{Deserialize, Serialize};
use std::{fs, io, path::Path};
use tauri::PhysicalPosition;

#[derive(Clone, Copy, Default, Deserialize, PartialEq, Serialize)]
#[serde(rename_all = "lowercase")]
pub enum Role {
    #[default]
    Xiaofeiyu,
    Doubao,
}

impl Role {
    pub fn handoff_label(self) -> &'static str {
        match self {
            Self::Xiaofeiyu => "交班给豆包",
            Self::Doubao => "交班给小肥鱼",
        }
    }
}

#[derive(Clone, Copy, Default, Deserialize, Serialize)]
#[serde(rename_all = "lowercase")]
pub enum LeaveFrequency {
    Off,
    Low,
    #[default]
    Medium,
    High,
}

#[derive(Clone, Copy, Serialize, Deserialize)]
pub struct Position {
    x: i32,
    y: i32,
}

impl From<PhysicalPosition<i32>> for Position {
    fn from(point: PhysicalPosition<i32>) -> Self {
        Self {
            x: point.x,
            y: point.y,
        }
    }
}

impl From<Position> for PhysicalPosition<i32> {
    fn from(point: Position) -> Self {
        Self::new(point.x, point.y)
    }
}

#[derive(Clone, Serialize, Deserialize)]
#[serde(default, rename_all = "camelCase")]
pub struct Preferences {
    pub role: Role,
    pub sound: bool,
    pub leave_frequency: LeaveFrequency,
    pub leave_delay_seconds: u8,
    pub position: Option<Position>,
}

impl Default for Preferences {
    fn default() -> Self {
        Self {
            role: Role::default(),
            sound: true,
            leave_frequency: LeaveFrequency::default(),
            leave_delay_seconds: 3,
            position: None,
        }
    }
}

impl Preferences {
    pub fn load(path: &Path, legacy: &Path) -> Self {
        let bytes = fs::read(path).or_else(|error| {
            if error.kind() == io::ErrorKind::NotFound {
                fs::read(legacy)
            } else {
                Err(error)
            }
        });
        let Ok(bytes) = bytes else {
            return Self::default();
        };
        let Ok(saved) = serde_json::from_slice::<serde_json::Value>(&bytes) else {
            return Self::default();
        };
        let mut preferences = Self::default();
        if let Some(role) = saved
            .get("role")
            .and_then(|value| serde_json::from_value(value.clone()).ok())
        {
            preferences.role = role;
        }
        if let Some(sound) = saved.get("sound").and_then(|value| value.as_bool()) {
            preferences.sound = sound;
        }
        if let Some(frequency) = saved
            .get("leaveFrequency")
            .and_then(|value| serde_json::from_value(value.clone()).ok())
        {
            preferences.leave_frequency = frequency;
        } else if let Some(minutes) = saved.get("leaveMinutes").and_then(|value| value.as_u64()) {
            preferences.leave_frequency = match minutes {
                0 => LeaveFrequency::Off,
                1..=5 => LeaveFrequency::High,
                16..=240 => LeaveFrequency::Low,
                _ => LeaveFrequency::Medium,
            };
        }
        if let Some(delay) = saved
            .get("leaveDelaySeconds")
            .and_then(|value| value.as_u64())
            .filter(|&delay| delay <= 30)
        {
            preferences.leave_delay_seconds = delay as u8;
        }
        preferences.position = saved
            .get("position")
            .and_then(|value| serde_json::from_value(value.clone()).ok());
        preferences
    }

    pub fn save(&self, path: &Path) -> io::Result<()> {
        let temporary = path.with_extension("json.tmp");
        fs::write(&temporary, serde_json::to_vec(self)?)?;
        fs::rename(temporary, path)
    }
}
