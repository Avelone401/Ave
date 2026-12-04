use serde::{Deserialize, Serialize};
use std::fs;
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};
use std::sync::atomic::{AtomicU64, Ordering};
use std::time::{Duration, Instant};
use tauri::Manager;

#[cfg(target_os = "windows")]
use std::os::windows::process::CommandExt;

#[cfg(target_os = "windows")]
const CREATE_NO_WINDOW: u32 = 0x08000000;

static GMIC_JOB_SEQ: AtomicU64 = AtomicU64::new(1);
static GMIC_PREVIEW_GEN: AtomicU64 = AtomicU64::new(0);

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct GmicStatus {
    available: bool,
    version: String,
    binary_path: Option<String>,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct GmicRunHeader {
    width: u32,
    height: u32,
    command: String,
    args: String,
    is_preview: bool,
}

struct TempFileGuard(Vec<PathBuf>);

impl Drop for TempFileGuard {
    fn drop(&mut self) {
        for path in &self.0 {
            let _ = fs::remove_file(path);
        }
    }
}

fn find_gmic_paths(app: &tauri::AppHandle) -> Option<(PathBuf, PathBuf)> {
    let mut candidates: Vec<PathBuf> = Vec::new();
    if let Ok(res_dir) = app.path().resource_dir() {
        candidates.push(res_dir.join("resources").join("gmic"));
        candidates.push(res_dir.join("gmic"));
    }
    if let Ok(exe_path) = std::env::current_exe() {
        if let Some(exe_dir) = exe_path.parent() {
            candidates.push(exe_dir.join("resources").join("gmic"));
            candidates.push(exe_dir.join("gmic"));
        }
    }
    candidates.push(
        PathBuf::from(env!("CARGO_MANIFEST_DIR"))
            .join("resources")
            .join("gmic"),
    );

    for dir in candidates {
        let exe = dir.join("gmic.exe");
        let update = dir.join("update410.gmic");
        if exe.exists() && update.exists() {
            return Some((exe, update));
        }
    }
    None
}

fn is_valid_gmic_command(cmd: &str) -> bool {
    !cmd.is_empty()
        && cmd.len() <= 64
        && cmd.chars().all(|c| c.is_ascii_alphanumeric() || c == '_')
}

fn run_gmic_process(
    gmic_exe: &Path,
    update_file: &Path,
    header: &GmicRunHeader,
    rgba: &[u8],
    my_preview_gen: u64,
) -> Result<Vec<u8>, String> {
    if !is_valid_gmic_command(&header.command) {
        return Err("Geçersiz G'MIC komut adı".to_string());
    }
    if header.width == 0 || header.height == 0 || header.width > 8192 || header.height > 8192 {
        return Err("Geçersiz görsel boyutu".to_string());
    }
    let expected_len = (header.width as usize)
        .checked_mul(header.height as usize)
        .and_then(|px| px.checked_mul(4))
        .ok_or_else(|| "Görsel boyutu taşması".to_string())?;
    if rgba.len() != expected_len {
        return Err("Piksel arabelleği boyutu uyuşmuyor".to_string());
    }

    let seq = GMIC_JOB_SEQ.fetch_add(1, Ordering::Relaxed);
    let temp_dir = std::env::temp_dir();
    let in_path = temp_dir.join(format!("ave_gmic_{}_{}.in.rgba", std::process::id(), seq));
    let out_path = temp_dir.join(format!("ave_gmic_{}_{}.out.rgba", std::process::id(), seq));
    let _cleanup = TempFileGuard(vec![in_path.clone(), out_path.clone()]);

    fs::write(&in_path, rgba).map_err(|err| format!("Geçici girdi yazılamadı: {err}"))?;

    let in_spec = format!(
        "raw:{},uint8,4,{},{},1",
        in_path.to_string_lossy().replace('\\', "/"),
        header.width,
        header.height
    );
    let out_spec = format!(
        "raw:{},uint8",
        out_path.to_string_lossy().replace('\\', "/")
    );
    let update_str = update_file.to_string_lossy().replace('\\', "/");
    let resize_spec = format!("{},{},1,4,1", header.width, header.height);

    let mut cmd = Command::new(gmic_exe);
    if let Some(parent) = gmic_exe.parent() {
        cmd.current_dir(parent);
    }
    #[cfg(target_os = "windows")]
    cmd.creation_flags(CREATE_NO_WINDOW);

    cmd.stdin(Stdio::null())
        .stdout(Stdio::null())
        .stderr(Stdio::piped())
        .arg("-v")
        .arg("-99")
        .arg("-m")
        .arg(&update_str)
        .arg("-input")
        .arg(&in_spec)
        .arg("-permute")
        .arg("yzcx")
        .arg(format!("-{}", header.command));

    let trimmed_args = header.args.trim();
    if !trimmed_args.is_empty() {
        cmd.arg(trimmed_args);
    }

    cmd.arg("-keep[0]")
        .arg("-to_rgba")
        .arg("-cut")
        .arg("0,255")
        .arg("-round")
        .arg("-resize")
        .arg(&resize_spec)
        .arg("-permute")
        .arg("cxyz")
        .arg("-output")
        .arg(&out_spec);

    let mut child = cmd
        .spawn()
        .map_err(|err| format!("G'MIC başlatılamadı: {err}"))?;

    let start = Instant::now();
    let timeout = Duration::from_secs(30);

    loop {
        if header.is_preview && GMIC_PREVIEW_GEN.load(Ordering::Acquire) != my_preview_gen {
            let _ = child.kill();
            let _ = child.wait();
            return Err("ABORTED".to_string());
        }
        if start.elapsed() > timeout {
            let _ = child.kill();
            let _ = child.wait();
            return Err("G'MIC işlemi zaman aşımına uğradı (30 sn)".to_string());
        }
        match child.try_wait() {
            Ok(Some(status)) => {
                if !status.success() {
                    let output = child.wait_with_output().ok();
                    let stderr_msg = output
                        .map(|o| String::from_utf8_lossy(&o.stderr).trim().to_string())
                        .unwrap_or_default();
                    return Err(if stderr_msg.is_empty() {
                        format!("G'MIC hata kodu: {status}")
                    } else {
                        stderr_msg
                    });
                }
                break;
            }
            Ok(None) => std::thread::sleep(Duration::from_millis(12)),
            Err(err) => {
                let _ = child.kill();
                let _ = child.wait();
                return Err(format!("G'MIC izleme hatası: {err}"));
            }
        }
    }

    let out_bytes = fs::read(&out_path).map_err(|err| format!("Çıktı okunamadı: {err}"))?;
    if out_bytes.len() != expected_len {
        return Err(format!(
            "G'MIC çıktı boyutu uyuşmuyor ({} != {})",
            out_bytes.len(),
            expected_len
        ));
    }
    Ok(out_bytes)
}

#[tauri::command]
fn gmic_status(app: tauri::AppHandle) -> GmicStatus {
    match find_gmic_paths(&app) {
        Some((exe, _)) => GmicStatus {
            available: true,
            version: "4.1.0".to_string(),
            binary_path: Some(exe.to_string_lossy().to_string()),
        },
        None => GmicStatus {
            available: false,
            version: "4.1.0".to_string(),
            binary_path: None,
        },
    }
}

#[tauri::command]
async fn run_gmic_effect(
    app: tauri::AppHandle,
    request: tauri::ipc::Request<'_>,
) -> Result<tauri::ipc::Response, String> {
    let raw: Vec<u8> = match request.body() {
        tauri::ipc::InvokeBody::Raw(bytes) => bytes.clone(),
        tauri::ipc::InvokeBody::Json(value) => serde_json::from_value(value.clone())
            .map_err(|err| format!("Geçersiz G'MIC ikili yükü: {err}"))?,
    };
    if raw.len() < 4 {
        return Err("Eksik G'MIC başlık verisi".to_string());
    }
    let hdr_len = u32::from_le_bytes([raw[0], raw[1], raw[2], raw[3]]) as usize;
    if raw.len() < 4 + hdr_len {
        return Err("Bozuk G'MIC başlık uzunluğu".to_string());
    }
    let header: GmicRunHeader = serde_json::from_slice(&raw[4..4 + hdr_len])
        .map_err(|err| format!("G'MIC başlığı çözümlenemedi: {err}"))?;
    let rgba = raw[4 + hdr_len..].to_vec();

    let (gmic_exe, update_file) = find_gmic_paths(&app)
        .ok_or_else(|| "G'MIC ikili dosyası bulunamadı".to_string())?;

    let my_gen = if header.is_preview {
        GMIC_PREVIEW_GEN.fetch_add(1, Ordering::AcqRel) + 1
    } else {
        GMIC_PREVIEW_GEN.load(Ordering::Acquire)
    };

    let out_bytes = tauri::async_runtime::spawn_blocking(move || {
        run_gmic_process(&gmic_exe, &update_file, &header, &rgba, my_gen)
    })
    .await
    .map_err(|err| format!("G'MIC iş parçacığı hatası: {err}"))??;

    Ok(tauri::ipc::Response::new(out_bytes))
}

const WORKSPACE_STATE_FILE: &str = "workspace-state.json";
const RECENT_FILES_FILE: &str = "recent-files.json";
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

fn recent_files_path(app: &tauri::AppHandle) -> Result<PathBuf, String> {
    let dir = app
        .path()
        .app_config_dir()
        .map_err(|err| format!("failed to resolve app config dir: {err}"))?;
    Ok(dir.join(RECENT_FILES_FILE))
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
fn load_recent_files(app: tauri::AppHandle) -> Result<Option<String>, String> {
    let path = recent_files_path(&app)?;
    if !path.exists() {
        return Ok(None);
    }
    fs::read_to_string(&path)
        .map(Some)
        .map_err(|err| format!("failed to read recent files: {err}"))
}

#[tauri::command]
fn save_recent_files(app: tauri::AppHandle, json: String) -> Result<(), String> {
    let path = recent_files_path(&app)?;
    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent)
            .map_err(|err| format!("failed to create config dir: {err}"))?;
    }
    fs::write(&path, json).map_err(|err| format!("failed to write recent files: {err}"))
}

#[tauri::command]
fn read_file_bytes(path: String) -> Result<tauri::ipc::Response, String> {
    let file_path = Path::new(&path);
    let ext = file_path
        .extension()
        .and_then(|s| s.to_str())
        .map(|s| s.to_ascii_lowercase())
        .unwrap_or_default();
    if !matches!(ext.as_str(), "ora" | "png" | "jpg" | "jpeg" | "webp" | "bmp") {
        return Err("UNSUPPORTED_EXTENSION".to_string());
    }
    if !file_path.is_file() {
        return Err("NOT_FOUND".to_string());
    }
    let bytes = fs::read(file_path).map_err(|err| format!("failed to read file: {err}"))?;
    Ok(tauri::ipc::Response::new(bytes))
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
            load_recent_files,
            save_recent_files,
            read_file_bytes,
            save_autosave_draft_bytes,
            save_autosave_draft_meta,
            load_autosave_draft_bytes,
            load_autosave_draft_meta,
            clear_autosave_draft,
            gmic_status,
            run_gmic_effect
        ])
        .run(tauri::generate_context!())
        .expect("error while running Ave");
}
