// Kit: every file tool you need, on your own computer.
// Made by Mory (Alireza Moradpour) · https://moremory.com · MIT license
use serde::Serialize;
use std::collections::HashMap;
use std::sync::Mutex;
use tauri::{AppHandle, Emitter, Manager, State};
use tauri_plugin_shell::process::{CommandChild, CommandEvent};
use tauri_plugin_shell::ShellExt;

#[derive(Default)]
struct Jobs(Mutex<HashMap<String, CommandChild>>);

#[derive(Serialize, Clone)]
struct Info { alpha: bool, duration: f64, width: u32, height: u32, video: bool, audio: bool, image: bool, size: u64, codec: String }

#[derive(Serialize, Clone)]
struct Progress { id: String, pct: f64 }

#[derive(Serialize, Clone)]
struct Done { id: String, ok: bool, out: String, size: u64, error: String }

fn ffmpeg(app: &AppHandle) -> Result<tauri_plugin_shell::process::Command, String> {
    app.shell().sidecar("ffmpeg").map_err(|e| e.to_string())
}

/// Read basic facts about a file by asking ffmpeg (no ffprobe needed).
#[tauri::command]
async fn probe(app: AppHandle, path: String) -> Result<Info, String> {
    let out = ffmpeg(&app)?.args(["-hide_banner", "-i", &path]).output().await.map_err(|e| e.to_string())?;
    let s = String::from_utf8_lossy(&out.stderr).to_string();
    let mut info = Info { alpha: false, duration: 0.0, width: 0, height: 0, video: false, audio: false, image: false, size: 0, codec: String::new() };
    info.size = std::fs::metadata(&path).map(|m| m.len()).unwrap_or(0);
    if let Some(i) = s.find("Duration: ") {
        let t = &s[i + 10..i + 21];
        let p: Vec<f64> = t.split(':').filter_map(|x| x.trim().parse().ok()).collect();
        if p.len() == 3 { info.duration = p[0] * 3600.0 + p[1] * 60.0 + p[2]; }
    }
    for line in s.lines() {
        let l = line.trim();
        if l.starts_with("Stream #") && l.contains("Video:") && !info.video {
            info.video = true;
            let after = &l[l.find("Video:").unwrap() + 6..];
            info.codec = after.trim().split([' ', ',']).next().unwrap_or("").to_string();
            for tok in after.split([',', ' ']) {
                if let Some((w, h)) = tok.split_once('x') {
                    if let (Ok(w), Ok(h)) = (w.parse::<u32>(), h.trim_end_matches(']').parse::<u32>()) {
                        if w > 1 && h > 1 { info.width = w; info.height = h; break; }
                    }
                }
            }
            info.alpha = ["rgba", "bgra", "argb", "abgr", "yuva", "ya8", "ya16", "gbrap", "rgb32"].iter().any(|k| after.contains(k));
            let c = info.codec.as_str();
            info.image = l.contains("attached pic") || ["png", "mjpeg", "webp", "bmp", "tiff", "gif", "av1", "hevc"].contains(&c) && (info.duration < 0.05 || s.contains("image2") || s.contains("_pipe"));
        }
        if l.starts_with("Stream #") && l.contains("Audio:") { info.audio = true; }
    }
    if info.video && ["png", "mjpeg", "webp", "bmp", "tiff"].contains(&info.codec.as_str()) && info.duration <= 0.05 { info.image = true; }
    if info.video && (s.contains("image2") || s.contains("_pipe,")) { info.image = true; }
    Ok(info)
}

/// Run one ffmpeg job; reports progress (0..1) and the result as events.
#[tauri::command]
async fn run_job(app: AppHandle, jobs: State<'_, Jobs>, id: String, args: Vec<String>, out: String, duration: f64) -> Result<(), String> {
    let mut a: Vec<String> = vec!["-hide_banner".into(), "-y".into(), "-nostats".into(), "-progress".into(), "pipe:1".into()];
    a.extend(args);
    a.push(out.clone());
    let (mut rx, child) = ffmpeg(&app)?.args(a).spawn().map_err(|e| e.to_string())?;
    jobs.0.lock().unwrap().insert(id.clone(), child);
    let app2 = app.clone();
    tauri::async_runtime::spawn(async move {
        let mut err_tail = String::new();
        let mut code = -1;
        while let Some(ev) = rx.recv().await {
            match ev {
                CommandEvent::Stdout(line) => {
                    let l = String::from_utf8_lossy(&line);
                    if let Some(v) = l.trim().strip_prefix("out_time_us=") {
                        if let Ok(us) = v.parse::<f64>() {
                            if duration > 0.0 { let _ = app2.emit("progress", Progress { id: id.clone(), pct: (us / 1e6 / duration).clamp(0.0, 1.0) }); }
                        }
                    }
                }
                CommandEvent::Stderr(line) => {
                    err_tail.push_str(&String::from_utf8_lossy(&line));
                    err_tail.push('\n');
                    if err_tail.len() > 4000 { err_tail = err_tail[err_tail.len() - 2000..].to_string(); }
                }
                CommandEvent::Terminated(p) => { code = p.code.unwrap_or(-1); }
                _ => {}
            }
        }
        app2.state::<Jobs>().0.lock().unwrap().remove(&id);
        let size = std::fs::metadata(&out).map(|m| m.len()).unwrap_or(0);
        let ok = code == 0 && size > 0;
        let last: Vec<&str> = err_tail.lines().filter(|l| !l.trim().is_empty()).collect();
        let error = if ok { String::new() } else { last.iter().rev().take(3).rev().cloned().collect::<Vec<_>>().join(" · ") };
        let _ = app2.emit("done", Done { id, ok, out, size, error });
    });
    Ok(())
}

/// Files passed on launch ("Open with Kit", or dropped on the app icon).
#[tauri::command]
fn initial_files() -> serde_json::Value {
    let files: Vec<String> = std::env::args().skip(1).filter(|a| std::path::Path::new(a).is_file()).collect();
    serde_json::json!({ "files": files, "autostart": std::env::var("KIT_AUTOSTART").ok() })
}

/// Read a local file as raw bytes for the editor (same-origin, so the canvas can read pixels).
#[tauri::command]
fn read_bytes(path: String) -> Result<tauri::ipc::Response, String> {
    std::fs::read(&path).map(tauri::ipc::Response::new).map_err(|e| e.to_string())
}

/// Save an edited image (sent from the editor as base64).
#[tauri::command]
fn write_b64(path: String, data: String) -> Result<u64, String> {
    use base64::Engine;
    let bytes = base64::engine::general_purpose::STANDARD.decode(data.as_bytes()).map_err(|e| e.to_string())?;
    std::fs::write(&path, &bytes).map_err(|e| e.to_string())?;
    Ok(bytes.len() as u64)
}

#[tauri::command]
fn cancel(jobs: State<'_, Jobs>, id: String) {
    if let Some(c) = jobs.0.lock().unwrap().remove(&id) { let _ = c.kill(); }
}

/// Pick a free output name next to the source: photo.jpg -> photo_kit.webp, photo_kit-2.webp ...
#[tauri::command]
fn out_path(src: String, suffix: String, ext: String) -> String {
    let p = std::path::Path::new(&src);
    let dir = p.parent().map(|d| d.to_path_buf()).unwrap_or_default();
    let stem = p.file_stem().map(|s| s.to_string_lossy().to_string()).unwrap_or("file".into());
    let mut n = 1;
    loop {
        let name = if n == 1 { format!("{stem}{suffix}.{ext}") } else { format!("{stem}{suffix}-{n}.{ext}") };
        let c = dir.join(name);
        if !c.exists() { return c.to_string_lossy().to_string(); }
        n += 1;
    }
}

pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_shell::init())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_opener::init())
        .manage(Jobs::default())
        .invoke_handler(tauri::generate_handler![probe, run_job, cancel, out_path, initial_files, write_b64, read_bytes])
        .run(tauri::generate_context!())
        .expect("error while running Kit");
}
