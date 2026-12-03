use std::fs;
use std::path::PathBuf;
use tauri::Manager;

const WORKSPACE_STATE_FILE: &str = "workspace-state.json";
const AUTOSAVE_DIR: &str = "autosave";
const AUTOSAVE_ORA_FILE: &str = "draft.ora";
const AUTOSAVE_ORA_TMP_FILE: &str = "draft.ora.tmp";
const AUTOSAVE_META_FILE: &str = "draft-meta.json";

fn workspace_state_path(app: &tauri::AppHandle) -> Result<PathBuf, String> {
    let dir = app
        .path()
        .app_config_dir()
        .map_err(|err| format!("failed to resolve app config dir: {err}"))?;
    Ok(dir.join(WORKSPACE_STATE_FILE))
}

fn autosave_dir(app: &tauri::AppHandle) -> Result<PathBuf, String> {
    let dir = app
        .path()
        .app_data_dir()
        .map_err(|err| format!("failed to resolve app data dir: {err}"))?;
    Ok(dir.join(AUTOSAVE_DIR))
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

#[tauri::command]
fn save_autosave_draft_bytes(
    app: tauri::AppHandle,
    request: tauri::ipc::Request<'_>,
) -> Result<(), String> {
    let dir = autosave_dir(&app)?;
    fs::create_dir_all(&dir).map_err(|err| format!("failed to create autosave dir: {err}"))?;

    let bytes: Vec<u8> = match request.body() {
        tauri::ipc::InvokeBody::Raw(raw) => raw.clone(),
        tauri::ipc::InvokeBody::Json(value) => serde_json::from_value(value.clone())
            .map_err(|err| format!("invalid json autosave bytes payload: {err}"))?,
    };

    let tmp_path = dir.join(AUTOSAVE_ORA_TMP_FILE);
    let final_path = dir.join(AUTOSAVE_ORA_FILE);
    fs::write(&tmp_path, &bytes).map_err(|err| format!("failed to write temp draft: {err}"))?;
    fs::rename(&tmp_path, &final_path).map_err(|err| format!("failed to commit draft: {err}"))
}

#[tauri::command]
fn save_autosave_draft_meta(app: tauri::AppHandle, json: String) -> Result<(), String> {
    let dir = autosave_dir(&app)?;
    fs::create_dir_all(&dir).map_err(|err| format!("failed to create autosave dir: {err}"))?;
    let meta_path = dir.join(AUTOSAVE_META_FILE);
    fs::write(&meta_path, json).map_err(|err| format!("failed to write autosave meta: {err}"))
}

#[tauri::command]
fn load_autosave_draft_bytes(app: tauri::AppHandle) -> Result<tauri::ipc::Response, String> {
    let path = autosave_dir(&app)?.join(AUTOSAVE_ORA_FILE);
    if !path.exists() {
        return Ok(tauri::ipc::Response::new(Vec::<u8>::new()));
    }
    let bytes =
        fs::read(&path).map_err(|err| format!("failed to read autosave draft: {err}"))?;
    Ok(tauri::ipc::Response::new(bytes))
}

#[tauri::command]
fn load_autosave_draft_meta(app: tauri::AppHandle) -> Result<Option<String>, String> {
    let path = autosave_dir(&app)?.join(AUTOSAVE_META_FILE);
    if !path.exists() {
        return Ok(None);
    }
    fs::read_to_string(&path)
        .map(Some)
        .map_err(|err| format!("failed to read autosave meta: {err}"))
}

#[tauri::command]
fn clear_autosave_draft(app: tauri::AppHandle) -> Result<(), String> {
    let dir = autosave_dir(&app)?;
    for file_name in [AUTOSAVE_ORA_FILE, AUTOSAVE_ORA_TMP_FILE, AUTOSAVE_META_FILE] {
        let path = dir.join(file_name);
        if path.exists() {
            fs::remove_file(&path)
                .map_err(|err| format!("failed to remove {file_name}: {err}"))?;
        }
    }
    Ok(())
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_fs::init())
        .plugin(tauri_plugin_window_state::Builder::default().build())
        .invoke_handler(tauri::generate_handler![
            load_workspace_state,
            save_workspace_state,
            save_autosave_draft_bytes,
            save_autosave_draft_meta,
            load_autosave_draft_bytes,
            load_autosave_draft_meta,
            clear_autosave_draft
        ])
        .run(tauri::generate_context!())
        .expect("error while running Ave");
}
