use std::fs;
use std::path::PathBuf;
use tauri::Manager;

const WORKSPACE_STATE_FILE: &str = "workspace-state.json";

fn workspace_state_path(app: &tauri::AppHandle) -> Result<PathBuf, String> {
    let dir = app
        .path()
        .app_config_dir()
        .map_err(|err| format!("failed to resolve app config dir: {err}"))?;
    Ok(dir.join(WORKSPACE_STATE_FILE))
}

#[tauri::command]
fn load_workspace_state(app: tauri::AppHandle) -> Result<Option<String>, String> {
    let path = workspace_state_path(&app)?;
    if !path.exists() {
        return Ok(None);
    }
    fs::read_to_string(&path)
        .map(Some)
        .map_err(|err| format!("failed to read workspace state: {err}"))
}

#[tauri::command]
fn save_workspace_state(app: tauri::AppHandle, json: String) -> Result<(), String> {
    let path = workspace_state_path(&app)?;
    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent)
            .map_err(|err| format!("failed to create config dir: {err}"))?;
    }
    fs::write(&path, json).map_err(|err| format!("failed to write workspace state: {err}"))
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_fs::init())
        .plugin(tauri_plugin_window_state::Builder::default().build())
        .invoke_handler(tauri::generate_handler![
            load_workspace_state,
            save_workspace_state
        ])
        .run(tauri::generate_context!())
        .expect("error while running Ave");
}
