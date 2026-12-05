use crate::{refresh_tray, SessionState, MAIN};
use std::{
    env,
    io::{self, BufRead, BufReader},
    process::{Child, Command, Stdio},
};
use tauri::{AppHandle, Emitter, Manager};

#[derive(Default)]
pub struct InputMonitor {
    child: Option<Child>,
    generation: u64,
}

impl InputMonitor {
    pub fn is_running(&self) -> bool {
        self.child.is_some()
    }

    pub fn stop(&mut self) {
        self.generation += 1;
        if let Some(mut child) = self.child.take() {
            let _ = child.kill();
            let _ = child.wait();
        }
    }

    pub fn start(&mut self, app: AppHandle) {
        if self.is_running() {
            return;
        }
        let mut child = match spawn_helper() {
            Ok(child) => child,
            Err(error) => {
                eprintln!("键鼠同步启动失败：{error}");
                return;
            }
        };
        let stdout = child.stdout.take().expect("监听程序标准输出缺失");
        self.generation += 1;
        self.child = Some(child);
        let generation = self.generation;
        std::thread::spawn(move || {
            let state = app.state::<SessionState>();
            for line in BufReader::new(stdout).lines().map_while(Result::ok) {
                let session = state.lock().unwrap();
                if session.input.generation != generation {
                    return;
                }
                if line.len() <= 1024 {
                    let _ = app.emit_to(MAIN, "pet-input", Some(line));
                }
            }
            {
                let mut session = state.lock().unwrap();
                if session.input.generation != generation {
                    return;
                }
                session.input.stop();
                let _ = app.emit_to(MAIN, "pet-input", Option::<String>::None);
            }
            refresh_tray(&app);
        });
    }
}

fn spawn_helper() -> io::Result<Child> {
    let executable = env::current_exe()?;
    let binary = if cfg!(windows) {
        executable.with_file_name("bin").join("keyboard-input.exe")
    } else {
        executable.with_file_name("keyboard-input")
    };
    let mut command = Command::new(binary);
    command
        .stdin(Stdio::null())
        .stdout(Stdio::piped())
        .stderr(Stdio::null());
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        const CREATE_NO_WINDOW: u32 = 0x0800_0000;
        command.creation_flags(CREATE_NO_WINDOW);
    }
    command.spawn()
}
