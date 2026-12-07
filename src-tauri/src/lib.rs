// Kit: every file tool you need, on your own computer.
// Made by Mory (Alireza Moradpour) · https://moremory.com · MIT license
use serde::Serialize;
use std::collections::{HashMap, HashSet};
use std::sync::Mutex;
use tauri::{AppHandle, Emitter, Manager, State};
use tauri_plugin_shell::process::{CommandChild, CommandEvent};
use tauri_plugin_shell::ShellExt;

#[derive(Default)]
struct Jobs(Mutex<HashMap<String, CommandChild>>);
#[derive(Default)]
struct Stopped(Mutex<HashSet<String>>);

#[derive(Serialize, Clone)]
struct Info { alpha: bool, fps: f64, duration: f64, width: u32, height: u32, video: bool, audio: bool, image: bool, size: u64, codec: String }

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
    let mut info = Info { alpha: false, fps: 0.0, duration: 0.0, width: 0, height: 0, video: false, audio: false, image: false, size: 0, codec: String::new() };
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
            for part in after.split(',') {
                let p = part.trim();
                if let Some(v) = p.strip_suffix(" fps") { info.fps = v.trim().parse().unwrap_or(0.0); }
                else if info.fps == 0.0 { if let Some(v) = p.strip_suffix(" tbr") { info.fps = v.trim().trim_end_matches('k').parse().unwrap_or(0.0); } }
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
    app.state::<Stopped>().0.lock().unwrap().remove(&id);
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
        let size = out_size(&out);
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
fn cancel(jobs: State<'_, Jobs>, stopped: State<'_, Stopped>, id: String) {
    stopped.0.lock().unwrap().insert(id.clone());
    if let Some(c) = jobs.0.lock().unwrap().remove(&id) { let _ = c.kill(); }
}

/// Size of an output. For an image sequence (name_%05d.png) it adds up the whole folder.
fn out_size(out: &str) -> u64 {
    if out == "-" { return 1; }
    if out.contains("%0") {
        let dir = std::path::Path::new(out).parent().map(|d| d.to_path_buf()).unwrap_or_default();
        return std::fs::read_dir(dir).map(|r| r.filter_map(|e| e.ok()).filter_map(|e| e.metadata().ok()).map(|m| m.len()).sum()).unwrap_or(0);
    }
    std::fs::metadata(out).map(|m| m.len()).unwrap_or(0)
}

/// Pick a free output name next to the source: photo.jpg -> photo_kit.webp, photo_kit-2.webp ...
#[tauri::command]
fn out_path(src: String, suffix: String, ext: String, dir: Option<String>) -> String {
    let p = std::path::Path::new(&src);
    let dir = match dir.filter(|d| !d.is_empty()) {
        Some(d) => { let d = if std::path::Path::new(&d).is_absolute() { std::path::PathBuf::from(d) } else { p.parent().map(|x| x.join(&d)).unwrap_or_default() }; let _ = std::fs::create_dir_all(&d); d }
        None => p.parent().map(|d| d.to_path_buf()).unwrap_or_default(),
    };
    let stem = p.file_stem().map(|s| s.to_string_lossy().to_string()).unwrap_or("file".into());
    let mut n = 1;
    loop {
        let name = if n == 1 { format!("{stem}{suffix}.{ext}") } else { format!("{stem}{suffix}-{n}.{ext}") };
        let c = dir.join(name);
        if !c.exists() { return c.to_string_lossy().to_string(); }
        n += 1;
    }
}


/// Make a fresh folder for an image sequence and return "folder/name_%05d.ext".
#[tauri::command]
fn seq_path(src: String, ext: String, dir: Option<String>) -> Result<String, String> {
    let folder = out_path(src.clone(), "_frames".into(), "x".into(), dir);
    let folder = folder.trim_end_matches(".x").to_string();
    std::fs::create_dir_all(&folder).map_err(|e| e.to_string())?;
    let stem = std::path::Path::new(&src).file_stem().map(|s| s.to_string_lossy().to_string()).unwrap_or("frame".into());
    Ok(std::path::Path::new(&folder).join(format!("{stem}_%05d.{ext}")).to_string_lossy().to_string())
}

/// Write a small text file in the temp folder (used for the merge list).
#[tauri::command]
fn temp_text(name: String, text: String) -> Result<String, String> {
    let p = std::env::temp_dir().join(format!("kit-{}-{name}", std::process::id()));
    std::fs::write(&p, text).map_err(|e| e.to_string())?;
    Ok(p.to_string_lossy().to_string())
}

/// Which graphics-card video encoders work on this computer (tested for real, takes a second).
#[tauri::command]
async fn gpu_encoders(app: AppHandle) -> Vec<String> {
    let all = ["h264_nvenc", "hevc_nvenc", "h264_qsv", "hevc_qsv", "h264_amf", "hevc_amf", "h264_videotoolbox", "hevc_videotoolbox"];
    let list = ffmpeg(&app).ok();
    let Some(cmd) = list else { return vec![] };
    let enc = cmd.args(["-hide_banner", "-encoders"]).output().await.map(|o| String::from_utf8_lossy(&o.stdout).to_string()).unwrap_or_default();
    let mut ok = vec![];
    for e in all.iter().filter(|e| enc.contains(*e)) {
        let Ok(c) = ffmpeg(&app) else { continue };
        let r = c.args(["-hide_banner", "-f", "lavfi", "-i", "color=c=black:s=640x360:r=30:d=0.2", "-c:v", e, "-f", "null", "-"]).output().await;
        if matches!(r, Ok(ref o) if o.status.success()) { ok.push(e.to_string()); }
    }
    ok
}

/// Run one helper program to the end. Calls `on_line` for every output line. Can be stopped with cancel(id).
async fn exec(app: &AppHandle, id: &str, prog: &str, args: Vec<String>, mut on_line: impl FnMut(&str)) -> Result<(), String> {
    if app.state::<Stopped>().0.lock().unwrap().contains(id) { return Err("stopped".into()); }
    let (mut rx, child) = app.shell().sidecar(prog).map_err(|e| e.to_string())?.args(args).spawn().map_err(|e| e.to_string())?;
    app.state::<Jobs>().0.lock().unwrap().insert(id.to_string(), child);
    let mut tail = String::new();
    let mut code = -1;
    while let Some(ev) = rx.recv().await {
        match ev {
            CommandEvent::Stdout(l) | CommandEvent::Stderr(l) => {
                let l = String::from_utf8_lossy(&l).to_string();
                for part in l.split(['\r', '\n']) { if !part.trim().is_empty() { on_line(part.trim()); tail.push_str(part.trim()); tail.push('\n'); } }
                if tail.len() > 4000 { tail = tail[tail.len() - 1500..].to_string(); }
            }
            CommandEvent::Terminated(p) => code = p.code.unwrap_or(-1),
            _ => {}
        }
    }
    app.state::<Jobs>().0.lock().unwrap().remove(id);
    if app.state::<Stopped>().0.lock().unwrap().contains(id) { return Err("stopped".into()); }
    if code == 0 { return Ok(()); }
    let last: Vec<&str> = tail.lines().filter(|l| !l.ends_with('%')).collect();
    let msg = last.iter().rev().take(2).rev().cloned().collect::<Vec<_>>().join(" · ");
    if prog == "realesrgan" && (msg.contains("vk") || msg.contains("Vulkan") || msg.contains("gpu") || msg.is_empty()) {
        return Err("No working graphics card found for AI upscale. Update your graphics driver and try again.".into());
    }
    Err(if msg.is_empty() { format!("{prog} stopped (code {code})") } else { msg })
}

/// Laptops can have two graphics cards. Ask Real-ESRGAN which ones it sees and pick the strongest
/// (NVIDIA, then AMD, then Apple, then Intel). Done once per app start.
static BEST_GPU: std::sync::OnceLock<Option<String>> = std::sync::OnceLock::new();
async fn best_gpu(app: &AppHandle, models: &std::path::Path) -> Option<String> {
    if let Some(g) = BEST_GPU.get() { return g.clone(); }
    let tmp = std::env::temp_dir().join(format!("kit-gpu-{}", std::process::id()));
    let _ = std::fs::create_dir_all(&tmp);
    let (src, dst) = (tmp.join("a.png"), tmp.join("b.png"));
    let mut out = String::new();
    if let Ok(c) = ffmpeg(app) {
        let _ = c.args(["-hide_banner", "-y", "-f", "lavfi", "-i", "color=c=gray:s=16x16", "-frames:v", "1", &src.to_string_lossy()]).output().await;
        if let Ok(r) = app.shell().sidecar("realesrgan") {
            if let Ok(o) = r.args(["-i", &src.to_string_lossy(), "-o", &dst.to_string_lossy(), "-n", "realesr-animevideov3", "-s", "2", "-m", &models.to_string_lossy()]).output().await {
                out = String::from_utf8_lossy(&o.stderr).to_string() + &String::from_utf8_lossy(&o.stdout);
            }
        }
    }
    let _ = std::fs::remove_dir_all(&tmp);
    let mut gpus: Vec<(u32, String)> = vec![];
    for l in out.lines() {
        if let Some(rest) = l.trim().strip_prefix('[') {
            let mut it = rest.splitn(2, ' ');
            if let (Some(n), Some(name)) = (it.next(), it.next()) {
                if let Ok(n) = n.parse::<u32>() { let name = name.split(']').next().unwrap_or("").to_lowercase(); if !gpus.iter().any(|g| g.0 == n) { gpus.push((n, name)); } }
            }
        }
    }
    let score = |n: &str| if n.contains("nvidia") || n.contains("geforce") || n.contains("rtx") { 4 } else if n.contains("amd") || n.contains("radeon") { 3 } else if n.contains("apple") { 2 } else if n.contains("llvmpipe") || n.contains("swiftshader") { 0 } else { 1 };
    let pick = gpus.iter().max_by_key(|g| score(&g.1)).map(|g| g.0.to_string());
    let _ = BEST_GPU.set(pick.clone());
    pick
}

fn count_files(dir: &std::path::Path) -> usize { std::fs::read_dir(dir).map(|r| r.count()).unwrap_or(0) }

/// AI upscale on this computer's graphics card (Real-ESRGAN, open source, runs offline).
/// Photo: decode -> upscale -> save. Video: split into frames -> upscale every frame -> rebuild with the original sound.
#[tauri::command]
async fn upscale(app: AppHandle, id: String, input: String, out: String, video: bool, model: String, scale: u32, fps: f64, duration: f64, post: Vec<String>) -> Result<(), String> {
    app.state::<Stopped>().0.lock().unwrap().remove(&id);
    let app2 = app.clone();
    tauri::async_runtime::spawn(async move {
        let app = app2;
        let tmp = std::env::temp_dir().join(format!("kit-up-{}-{}", std::process::id(), id));
        let _ = std::fs::remove_dir_all(&tmp);
        let r = upscale_steps(&app, &id, &input, &out, video, &model, scale, fps, duration, &post, &tmp).await;
        let _ = std::fs::remove_dir_all(&tmp);
        let size = std::fs::metadata(&out).map(|m| m.len()).unwrap_or(0);
        let (ok, error) = match r { Ok(_) if size > 0 => (true, String::new()), Ok(_) => (false, "no output".into()), Err(e) => { let _ = std::fs::remove_file(&out); (false, e) } };
        let _ = app.emit("done", Done { id, ok, out, size, error });
    });
    Ok(())
}

async fn upscale_steps(app: &AppHandle, id: &str, input: &str, out: &str, video: bool, model: &str, scale: u32, fps: f64, duration: f64, post: &[String], tmp: &std::path::Path) -> Result<(), String> {
    // Windows gives "\\?\C:\..." paths; Real-ESRGAN can't read those, so use the normal form
    let models = app.path().resource_dir().map_err(|e| e.to_string())?.join("models");
    let models = std::path::PathBuf::from(models.to_string_lossy().trim_start_matches(r"\\?\").to_string());
    let gpu: Vec<String> = match best_gpu(app, &models).await { Some(g) => vec!["-g".into(), g], None => vec![] };
    let (din, dout) = (tmp.join("in"), tmp.join("out"));
    std::fs::create_dir_all(&din).map_err(|e| e.to_string())?;
    std::fs::create_dir_all(&dout).map_err(|e| e.to_string())?;
    let s = |p: &std::path::Path| p.to_string_lossy().to_string();
    let emit = |pct: f64| { let _ = app.emit("progress", Progress { id: id.to_string(), pct: pct.clamp(0.0, 1.0) }); };
    let time_pct = |l: &str| -> Option<f64> { l.strip_prefix("out_time_us=").and_then(|v| v.parse::<f64>().ok()).map(|us| if duration > 0.0 { us / 1e6 / duration } else { 0.0 }) };
    if !video {
        let src = din.join("in.png");
        exec(app, id, "ffmpeg", vec!["-hide_banner".into(), "-y".into(), "-i".into(), input.into(), "-frames:v".into(), "1".into(), s(&src)], |_| {}).await?;
        emit(0.05);
        let up = dout.join("up.png");
        exec(app, id, "realesrgan", vec!["-i".into(), s(&src), "-o".into(), s(&up), "-n".into(), model.into(), "-s".into(), scale.to_string(), "-m".into(), s(&models)].into_iter().chain(gpu.clone()).collect(), |l| {
            if let Some(v) = l.strip_suffix('%') { if let Ok(p) = v.trim().parse::<f64>() { emit(0.05 + p / 100.0 * 0.85); } }
        }).await?;
        emit(0.92);
        let mut a: Vec<String> = vec!["-hide_banner".into(), "-y".into(), "-i".into(), s(&up)];
        a.extend(post.iter().cloned());
        a.push(out.into());
        exec(app, id, "ffmpeg", a, |_| {}).await?;
        emit(1.0);
        return Ok(());
    }
    // video: 1) frames out (0-8%)
    exec(app, id, "ffmpeg", vec!["-hide_banner".into(), "-y".into(), "-nostats".into(), "-progress".into(), "pipe:1".into(), "-i".into(), input.into(), "-map".into(), "0:v:0".into(), "-q:v".into(), "1".into(), s(&din.join("%08d.jpg"))], |l| {
        if let Some(p) = time_pct(l) { emit(p * 0.08); }
    }).await?;
    let total = count_files(&din).max(1);
    // 2) upscale every frame on the graphics card (8-92%), progress = frames finished
    let watch_dir = dout.clone();
    let (app_w, id_w) = (app.clone(), id.to_string());
    let done_flag = std::sync::Arc::new(std::sync::atomic::AtomicBool::new(false));
    let df = done_flag.clone();
    let watcher = tauri::async_runtime::spawn(async move {
        while !df.load(std::sync::atomic::Ordering::Relaxed) {
            let n = count_files(&watch_dir);
            let _ = app_w.emit("progress", Progress { id: id_w.clone(), pct: 0.08 + 0.84 * (n as f64 / total as f64).min(1.0) });
            tokio::time::sleep(std::time::Duration::from_millis(800)).await;
        }
    });
    let r = exec(app, id, "realesrgan", vec!["-i".into(), s(&din), "-o".into(), s(&dout), "-n".into(), model.into(), "-s".into(), scale.to_string(), "-f".into(), "jpg".into(), "-m".into(), s(&models)].into_iter().chain(gpu.clone()).collect(), |_| {}).await;
    done_flag.store(true, std::sync::atomic::Ordering::Relaxed);
    let _ = watcher.await;
    r?;
    let _ = std::fs::remove_dir_all(&din);
    // 3) rebuild the video with the original sound (92-100%)
    let rate = if fps > 0.0 { format!("{fps}") } else { "30".into() };
    let mut a: Vec<String> = vec!["-hide_banner".into(), "-y".into(), "-nostats".into(), "-progress".into(), "pipe:1".into(), "-framerate".into(), rate, "-i".into(), s(&dout.join("%08d.jpg")), "-i".into(), input.into(), "-map".into(), "0:v".into(), "-map".into(), "1:a?".into()];
    a.extend(post.iter().cloned());
    a.push(out.into());
    exec(app, id, "ffmpeg", a, |l| { if let Some(p) = time_pct(l) { emit(0.92 + p * 0.08); } }).await?;
    emit(1.0);
    Ok(())
}


pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_shell::init())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_updater::Builder::new().build())
        .plugin(tauri_plugin_process::init())
        .manage(Jobs::default())
        .manage(Stopped::default())
        .invoke_handler(tauri::generate_handler![probe, run_job, cancel, out_path, initial_files, write_b64, read_bytes, seq_path, temp_text, gpu_encoders, upscale])
        .run(tauri::generate_context!())
        .expect("error while running Kit");
}
