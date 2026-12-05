#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod input;
mod preferences;

use input::InputMonitor;
use preferences::{LeaveFrequency, Preferences, Role};
use serde::{Deserialize, Serialize};
use std::{
    fs,
    path::PathBuf,
    sync::Mutex,
    time::{Duration, SystemTime, UNIX_EPOCH},
};
use tauri::{
    menu::{CheckMenuItem, Menu, MenuItem},
    tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent},
    AppHandle, Emitter, LogicalPosition, Manager, PhysicalPosition, RunEvent, WebviewWindow,
    WindowEvent, Wry,
};

const MAIN: &str = "main";

struct Session {
    preferences: Preferences,
    path: PathBuf,
    shift_started_at: u64,
    drag_offset: Option<LogicalPosition<f64>>,
    input: InputMonitor,
    ready: bool,
    off_duty: bool,
    exiting: bool,
}

struct TrayMenu {
    handoff: MenuItem<Wry>,
    tracking: CheckMenuItem<Wry>,
    sound: CheckMenuItem<Wry>,
}

type SessionState = Mutex<Session>;

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct Snapshot {
    #[serde(flatten)]
    preferences: Preferences,
    tracking: bool,
    shift_started_at: u64,
}

impl Session {
    fn snapshot(&self) -> Snapshot {
        Snapshot {
            preferences: self.preferences.clone(),
            tracking: self.input.is_running(),
            shift_started_at: self.shift_started_at,
        }
    }

    fn save(&self) {
        if let Err(error) = self.preferences.save(&self.path) {
            eprintln!("保存桌宠偏好失败：{error}");
        }
    }
}

fn now_ms() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap_or_default()
        .as_millis() as u64
}

fn show_pet(app: &AppHandle) {
    if let Some(window) = app.get_webview_window(MAIN) {
        let _ = window.show();
    }
}

fn action(app: &AppHandle, name: &str) {
    let _ = app.emit_to(MAIN, "pet-action", name);
}

fn refresh_tray(app: &AppHandle) {
    let state = app.state::<SessionState>();
    let snapshot = state.lock().unwrap().snapshot();
    if let Some(menu) = app.try_state::<TrayMenu>() {
        let _ = menu
            .handoff
            .set_text(snapshot.preferences.role.handoff_label());
        let _ = menu.sound.set_checked(snapshot.preferences.sound);
        let _ = menu.tracking.set_checked(snapshot.tracking);
    }
}

fn toggle_tracking(app: &AppHandle) {
    let state = app.state::<SessionState>();
    {
        let mut session = state.lock().unwrap();
        if session.input.is_running() {
            session.input.stop();
            let _ = app.emit_to(MAIN, "pet-input", Option::<String>::None);
        } else if !session.off_duty {
            session.input.start(app.clone());
        }
    }
    refresh_tray(app);
}

fn finish_quit(app: &AppHandle) {
    let state = app.state::<SessionState>();
    {
        let mut session = state.lock().unwrap();
        if session.exiting {
            return;
        }
        session.exiting = true;
        session.input.stop();
    }
    app.exit(0);
}

fn request_off_duty(app: &AppHandle) {
    let state = app.state::<SessionState>();
    let ready = {
        let mut session = state.lock().unwrap();
        if session.off_duty || session.exiting {
            return;
        }
        session.off_duty = true;
        session.ready
    };
    if !ready {
        finish_quit(app);
        return;
    }
    show_pet(app);
    action(app, "off-duty");
    let handle = app.clone();
    std::thread::spawn(move || {
        std::thread::sleep(Duration::from_secs(18));
        finish_quit(&handle);
    });
}

fn position_pet(window: &WebviewWindow, point: Option<PhysicalPosition<i32>>) -> tauri::Result<()> {
    let size = window.outer_size()?;
    let monitor = match point {
        Some(point) => window.monitor_from_point(
            f64::from(point.x) + f64::from(size.width) / 2.0,
            f64::from(point.y) + f64::from(size.height) / 2.0,
        )?,
        None => None,
    }
    .or(window.primary_monitor()?);
    let Some(monitor) = monitor else {
        return Ok(());
    };
    let area = monitor.work_area();
    let min = area.position;
    let max = PhysicalPosition::new(
        min.x + area.size.width.saturating_sub(size.width) as i32,
        min.y + area.size.height.saturating_sub(size.height) as i32,
    );
    let target = point.unwrap_or(PhysicalPosition::new(max.x - 24, max.y - 24));
    window.set_position(PhysicalPosition::new(
        target.x.clamp(min.x, max.x),
        target.y.clamp(min.y, max.y),
    ))
}

fn save_position(window: &WebviewWindow) -> tauri::Result<()> {
    let point = window.outer_position()?;
    let state = window.state::<SessionState>();
    let mut session = state.lock().unwrap();
    session.preferences.position = Some(point.into());
    session.save();
    Ok(())
}

fn reset_position(window: &WebviewWindow) -> tauri::Result<()> {
    position_pet(window, None)?;
    save_position(window)?;
    window.show()
}

fn create_tray(app: &AppHandle) -> tauri::Result<()> {
    let handoff = MenuItem::with_id(app, "handoff", "交班", true, None::<&str>)?;
    let idle = MenuItem::with_id(app, "idle", "播放待机", true, None::<&str>)?;
    let tracking = CheckMenuItem::with_id(
        app,
        "toggle-tracking",
        "跟随键鼠",
        true,
        false,
        None::<&str>,
    )?;
    let sound = CheckMenuItem::with_id(app, "toggle-sound", "声音", true, true, None::<&str>)?;
    let reset = MenuItem::with_id(app, "reset-position", "找回桌宠", true, None::<&str>)?;
    let quit = MenuItem::with_id(app, "off-duty", "下班", true, None::<&str>)?;
    let menu = Menu::with_items(app, &[&handoff, &idle, &tracking, &sound, &reset, &quit])?;
    let mut tray = TrayIconBuilder::new()
        .menu(&menu)
        .tooltip("小肥鱼和豆包")
        .show_menu_on_left_click(false)
        .on_menu_event(|app, event| match event.id.as_ref() {
            "off-duty" => request_off_duty(app),
            "reset-position" => {
                if let Some(window) = app.get_webview_window(MAIN) {
                    let _ = reset_position(&window);
                }
            }
            "toggle-tracking" => toggle_tracking(app),
            name => action(app, name),
        })
        .on_tray_icon_event(|tray, event| {
            if matches!(
                event,
                TrayIconEvent::Click {
                    button: MouseButton::Left,
                    button_state: MouseButtonState::Up,
                    ..
                }
            ) {
                show_pet(tray.app_handle());
            }
        });
    if let Some(icon) = app.default_window_icon() {
        tray = tray.icon(icon.clone());
    }
    tray.build(app)?;
    app.manage(TrayMenu {
        handoff,
        tracking,
        sound,
    });
    refresh_tray(app);
    Ok(())
}

#[tauri::command]
fn get_pet_state(state: tauri::State<'_, SessionState>) -> Snapshot {
    state.lock().unwrap().snapshot()
}

#[derive(Deserialize)]
struct PetUpdate {
    role: Role,
    sound: bool,
}

#[tauri::command]
fn set_pet_state(app: AppHandle, state: PetUpdate) -> Snapshot {
    let session = app.state::<SessionState>();
    let snapshot = {
        let mut session = session.lock().unwrap();
        if session.preferences.role != state.role {
            session.shift_started_at = now_ms();
        }
        session.preferences.role = state.role;
        session.preferences.sound = state.sound;
        session.save();
        session.snapshot()
    };
    refresh_tray(&app);
    snapshot
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct LeaveSettings {
    leave_frequency: LeaveFrequency,
    leave_delay_seconds: u8,
}

#[tauri::command]
fn set_leave_settings(
    state: tauri::State<'_, SessionState>,
    settings: LeaveSettings,
) -> Result<Snapshot, String> {
    if settings.leave_delay_seconds > 30 {
        return Err("延迟须为 0–30 秒。".into());
    }
    let mut session = state.lock().unwrap();
    session.preferences.leave_frequency = settings.leave_frequency;
    session.preferences.leave_delay_seconds = settings.leave_delay_seconds;
    session.save();
    Ok(session.snapshot())
}

#[tauri::command]
fn pet_command(window: WebviewWindow, name: String) -> Result<Snapshot, String> {
    match name.as_str() {
        "toggle-tracking" => toggle_tracking(window.app_handle()),
        "reset-position" => reset_position(&window).map_err(|error| error.to_string())?,
        "off-duty" => request_off_duty(window.app_handle()),
        _ => return Err("未知的桌宠操作".into()),
    }
    Ok(get_pet_state(window.state()))
}

#[derive(Deserialize)]
#[serde(rename_all = "lowercase")]
enum DragPhase {
    Start,
    Move,
    End,
}

#[tauri::command]
fn pet_drag(
    window: WebviewWindow,
    phase: DragPhase,
    grab: Option<LogicalPosition<f64>>,
) -> tauri::Result<()> {
    let state = window.state::<SessionState>();
    let offset = {
        let mut session = state.lock().unwrap();
        if matches!(phase, DragPhase::Start) {
            // The pointer can already have moved by the time this IPC arrives.
            session.drag_offset = grab.filter(|point| point.x.is_finite() && point.y.is_finite());
            return Ok(());
        }
        let Some(offset) = session.drag_offset else {
            return Ok(());
        };
        if matches!(phase, DragPhase::End) {
            session.drag_offset = None;
        }
        offset
    };
    let cursor = window.cursor_position()?;
    let offset = offset.to_physical::<f64>(window.scale_factor()?);
    let point = PhysicalPosition::new(
        (cursor.x - offset.x).round() as i32,
        (cursor.y - offset.y).round() as i32,
    );
    if matches!(phase, DragPhase::End) {
        position_pet(&window, Some(point))?;
        save_position(&window)
    } else {
        window.set_position(point)
    }
}

#[tauri::command]
fn pet_ready(window: WebviewWindow) -> tauri::Result<()> {
    let state = window.state::<SessionState>();
    {
        let mut session = state.lock().unwrap();
        if session.ready {
            return Ok(());
        }
        session.ready = true;
        session.input.start(window.app_handle().clone());
    }
    refresh_tray(window.app_handle());
    window.show()
}

#[tauri::command]
fn pet_quit(app: AppHandle) {
    finish_quit(&app);
}

fn main() {
    tauri::Builder::default()
        .plugin(tauri_plugin_single_instance::init(|app, _, _| {
            show_pet(app)
        }))
        .invoke_handler(tauri::generate_handler![
            get_pet_state,
            set_pet_state,
            set_leave_settings,
            pet_command,
            pet_drag,
            pet_ready,
            pet_quit
        ])
        .setup(|app| {
            let path = app.path().app_config_dir()?.join("pet.json");
            let legacy = app
                .path()
                .config_dir()?
                .join("小肥鱼和豆包")
                .join("pet.json");
            let preferences = Preferences::load(&path, &legacy);
            let window = app.get_webview_window(MAIN).expect("桌宠窗口缺失");
            let point = preferences.position.map(Into::into);
            position_pet(&window, point)?;
            fs::create_dir_all(path.parent().expect("偏好目录缺失"))?;
            app.manage(Mutex::new(Session {
                preferences,
                path,
                shift_started_at: now_ms(),
                drag_offset: None,
                input: InputMonitor::default(),
                ready: false,
                off_duty: false,
                exiting: false,
            }));
            create_tray(app.handle())?;
            Ok(())
        })
        .on_window_event(|window, event| {
            if let WindowEvent::CloseRequested { api, .. } = event {
                if !window.state::<SessionState>().lock().unwrap().exiting {
                    api.prevent_close();
                    request_off_duty(window.app_handle());
                }
            }
        })
        .build(tauri::generate_context!())
        .expect("无法启动桌宠")
        .run(|app, event| {
            if let RunEvent::ExitRequested { api, .. } = event {
                if !app.state::<SessionState>().lock().unwrap().exiting {
                    api.prevent_exit();
                    request_off_duty(app);
                }
            }
        });
}
