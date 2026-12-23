use std::process::{Child, Command};
use std::sync::Mutex;
use tauri::{Manager, RunEvent};

struct SidecarProcess(Mutex<Option<Child>>);

#[tauri::command]
fn get_sidecar_url() -> String {
    std::env::var("SYNTHEFRAME_SIDECAR_URL")
        .unwrap_or_else(|_| "http://127.0.0.1:4317".to_string())
}

fn try_spawn_dev_sidecar() -> Option<Child> {
    if std::net::TcpStream::connect("127.0.0.1:4317").is_ok() {
        return None;
    }

    Command::new("bun")
        .args(["--cwd", "../sidecar", "src/index.ts"])
        .spawn()
        .ok()
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let app = tauri::Builder::default()
        .plugin(tauri_plugin_shell::init())
        .manage(SidecarProcess(Mutex::new(try_spawn_dev_sidecar())))
        .invoke_handler(tauri::generate_handler![get_sidecar_url])
        .build(tauri::generate_context!())
        .expect("Помилка ініціалізації Tauri-додатку SyntheFrame");

    app.run(|app_handle, event| {
        if let RunEvent::Exit = event {
            if let Some(state) = app_handle.try_state::<SidecarProcess>() {
                if let Ok(mut guard) = state.0.lock() {
                    if let Some(mut child) = guard.take() {
                        let _ = child.kill();
                    }
                }
            }
        }
    });
}
