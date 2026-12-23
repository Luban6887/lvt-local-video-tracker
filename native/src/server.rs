use serde_json::{json, Value};
use std::cmp::Ordering;
use std::collections::HashMap;
use std::fs;
use std::io::{BufRead, BufReader, Read, Seek, SeekFrom, Write};
use std::net::{TcpListener, TcpStream};
use std::path::{Path, PathBuf};
use std::process::Command;
use std::sync::{Arc, Mutex};
use std::thread;
use std::time::{SystemTime, UNIX_EPOCH};

const INDEX_HTML: &str = include_str!("../ui/index.html");
const STYLE_CSS: &str = include_str!("../ui/style.css");
const APP_JS: &str = include_str!("../ui/app.js");

const VIDEO_EXT: [&str; 6] = ["mp4", "m4v", "webm", "mov", "mkv", "avi"];
const PLAYABLE_EXT: [&str; 4] = ["mp4", "m4v", "webm", "mov"];

struct State {
    root: PathBuf,
    lock: Mutex<()>,
}

pub fn start(root: PathBuf) -> u16 {
    let mut bound = None;
    for port in 4318..4330 {
        if let Ok(listener) = TcpListener::bind(("127.0.0.1", port)) {
            bound = Some((port, listener));
            break;
        }
    }
    let (port, listener) = bound.expect("no free port");
    let state = Arc::new(State { root, lock: Mutex::new(()) });
    thread::spawn(move || {
        for conn in listener.incoming().flatten() {
            let st = state.clone();
            thread::spawn(move || {
                let _ = handle_conn(&st, conn);
            });
        }
    });
    port
}

/* ---------------- request / response ---------------- */

struct Request {
    method: String,
    path: String,
    query: String,
    headers: HashMap<String, String>,
    body: Vec<u8>,
}

fn read_request(stream: &mut TcpStream) -> std::io::Result<Request> {
    let mut reader = BufReader::new(stream.try_clone()?);
    let mut line = String::new();
    reader.read_line(&mut line)?;
    let mut parts = line.split_whitespace();
    let method = parts.next().unwrap_or("").to_string();
    let target = parts.next().unwrap_or("/").to_string();

    let mut headers = HashMap::new();
    loop {
        let mut raw = String::new();
        if reader.read_line(&mut raw)? == 0 {
            break;
        }
        let raw = raw.trim_end();
        if raw.is_empty() {
            break;
        }
        if let Some((k, v)) = raw.split_once(':') {
            headers.insert(k.trim().to_lowercase(), v.trim().to_string());
        }
    }

    let len: usize = headers
        .get("content-length")
        .and_then(|v| v.parse().ok())
        .unwrap_or(0);
    let mut body = vec![0u8; len];
    if len > 0 {
        reader.read_exact(&mut body)?;
    }

    let (path, query) = match target.split_once('?') {
        Some((p, q)) => (p.to_string(), q.to_string()),
        None => (target, String::new()),
    };
    Ok(Request { method, path: url_decode(&path), query, headers, body })
}

fn respond(
    stream: &mut TcpStream,
    status: &str,
    ctype: &str,
    body: &[u8],
    extra: &[(&str, String)],
    head: bool,
) -> std::io::Result<()> {
    let mut h = format!(
        "HTTP/1.1 {status}\r\nContent-Type: {ctype}\r\nContent-Length: {}\r\nConnection: close\r\n",
        body.len()
    );
    for (k, v) in extra {
        h.push_str(&format!("{k}: {v}\r\n"));
    }
    h.push_str("\r\n");
    stream.write_all(h.as_bytes())?;
    if !head {
        stream.write_all(body)?;
    }
    stream.flush()
}

fn send_json(stream: &mut TcpStream, status: &str, value: &Value) -> std::io::Result<()> {
    let body = serde_json::to_vec(value).unwrap_or_default();
    respond(stream, status, "application/json; charset=utf-8", &body, &[], false)
}

/* ---------------- misc helpers ---------------- */

fn now_ms() -> u64 {
    SystemTime::now().duration_since(UNIX_EPOCH).map(|d| d.as_millis() as u64).unwrap_or(0)
}

fn url_decode(s: &str) -> String {
    let bytes = s.as_bytes();
    let mut out: Vec<u8> = Vec::with_capacity(bytes.len());
    let mut i = 0;
    while i < bytes.len() {
        match bytes[i] {
            b'%' if i + 2 < bytes.len() => {
                let hex = std::str::from_utf8(&bytes[i + 1..i + 3]).unwrap_or("");
                if let Ok(v) = u8::from_str_radix(hex, 16) {
                    out.push(v);
                    i += 3;
                    continue;
                }
                out.push(bytes[i]);
                i += 1;
            }
            b'+' => {
                out.push(b' ');
                i += 1;
            }
            b => {
                out.push(b);
                i += 1;
            }
        }
    }
    String::from_utf8_lossy(&out).to_string()
}

fn qp(query: &str, key: &str) -> Option<String> {
    query.split('&').find_map(|kv| {
        let (k, v) = kv.split_once('=').unwrap_or((kv, ""));
        if k == key {
            Some(url_decode(v))
        } else {
            None
        }
    })
}

fn normalize_folder(p: &str) -> String {
    p.trim().trim_end_matches(['\\', '/']).to_string()
}

fn same_path(a: &str, b: &str) -> bool {
    normalize_folder(a).eq_ignore_ascii_case(&normalize_folder(b))
}

fn meta_dir(folder: &str) -> PathBuf {
    Path::new(folder).join("lvt_data")
}

fn meta_file(folder: &str, name: &str) -> PathBuf {
    meta_dir(folder).join(name)
}

fn within(base: &Path, full: &Path) -> bool {
    let b = base.to_string_lossy().to_lowercase();
    let f = full.to_string_lossy().to_lowercase();
    f == b || f.starts_with(&(b + "\\"))
}

/* ---------------- json storage ---------------- */

fn read_json(path: &Path, fallback: Value) -> Value {
    let Ok(raw) = fs::read_to_string(path) else { return fallback };
    let raw = raw.trim_start_matches('\u{feff}');
    match serde_json::from_str::<Value>(raw) {
        Ok(v) => v,
        Err(_) => {
            let corrupt = format!("{}.corrupt-{}", path.display(), now_ms());
            let _ = fs::rename(path, corrupt);
            fallback
        }
    }
}

fn write_json(path: &Path, value: &Value) {
    if let Some(parent) = path.parent() {
        let _ = fs::create_dir_all(parent);
    }
    let tmp = path.with_extension("json.tmp");
    if let Ok(text) = serde_json::to_string_pretty(value) {
        if fs::write(&tmp, text).is_ok() {
            let _ = fs::rename(&tmp, path);
        }
    }
}

fn mutate<F, R>(state: &State, path: &Path, fallback: Value, f: F) -> R
where
    F: FnOnce(&mut Value) -> R,
{
    let _guard = state.lock.lock().unwrap();
    let mut data = read_json(path, fallback);
    let result = f(&mut data);
    write_json(path, &data);
    result
}

/* ---------------- library ---------------- */

fn library_file(state: &State) -> PathBuf {
    state.root.join("data").join("library.json")
}

fn folders(state: &State) -> Vec<String> {
    read_json(&library_file(state), json!({ "folders": [] }))
        .get("folders")
        .and_then(|f| f.as_array())
        .map(|a| a.iter().filter_map(|x| x.as_str().map(String::from)).collect())
        .unwrap_or_default()
}

fn save_folders(state: &State, folders: &[String]) {
    write_json(&library_file(state), &json!({ "folders": folders }));
}

fn is_library_folder(state: &State, folder: &str) -> bool {
    folders(state).iter().any(|f| same_path(f, folder))
}

/* ---------------- scanning ---------------- */

fn tokenize(s: &str) -> Vec<String> {
    let mut out = Vec::new();
    let mut cur = String::new();
    let mut cur_digit: Option<bool> = None;
    for c in s.chars() {
        let d = c.is_ascii_digit();
        if cur_digit.is_some() && cur_digit != Some(d) && !cur.is_empty() {
            out.push(std::mem::take(&mut cur));
        }
        cur_digit = Some(d);
        cur.push(c.to_ascii_lowercase());
    }
    if !cur.is_empty() {
        out.push(cur);
    }
    out
}

fn natural_cmp(a: &str, b: &str) -> Ordering {
    let ta = tokenize(a);
    let tb = tokenize(b);
    for (x, y) in ta.iter().zip(tb.iter()) {
        let ord = match (x.parse::<u64>(), y.parse::<u64>()) {
            (Ok(nx), Ok(ny)) => nx.cmp(&ny),
            _ => x.cmp(y),
        };
        if ord != Ordering::Equal {
            return ord;
        }
    }
    ta.len().cmp(&tb.len())
}

fn scan_videos(folder: &Path) -> Vec<Value> {
    fn walk(dir: &Path, base: &Path, out: &mut Vec<Value>) {
        let Ok(entries) = fs::read_dir(dir) else { return };
        for entry in entries.flatten() {
            let name = entry.file_name().to_string_lossy().to_string();
            if name.starts_with('.') || name == "lvt_data" {
                continue;
            }
            let path = entry.path();
            if path.is_dir() {
                walk(&path, base, out);
                continue;
            }
            let ext = path.extension().map(|e| e.to_string_lossy().to_lowercase()).unwrap_or_default();
            if !VIDEO_EXT.contains(&ext.as_str()) {
                continue;
            }
            let size = fs::metadata(&path).map(|m| m.len()).unwrap_or(0);
            let rel = path.strip_prefix(base).unwrap_or(&path).to_string_lossy().replace('\\', "/");
            let stem = path.file_stem().map(|s| s.to_string_lossy().to_string()).unwrap_or_default();
            let clean = stem.trim().replace(['.', '_'], " ");
            out.push(json!({
                "id": rel,
                "name": if clean.trim().is_empty() { stem } else { clean.trim().to_string() },
                "ext": ext,
                "size": size,
                "playable": PLAYABLE_EXT.contains(&ext.as_str())
            }));
        }
    }
    let mut out = Vec::new();
    walk(folder, folder, &mut out);
    out.sort_by(|a, b| {
        natural_cmp(
            a.get("id").and_then(|v| v.as_str()).unwrap_or(""),
            b.get("id").and_then(|v| v.as_str()).unwrap_or(""),
        )
    });
    out
}

/* ---------------- views ---------------- */

fn entry_pct(entry: &Value) -> f64 {
    if entry.get("completed").and_then(|b| b.as_bool()).unwrap_or(false) {
        return 100.0;
    }
    let dur = entry.get("duration").and_then(|d| d.as_f64()).unwrap_or(0.0);
    if dur > 0.0 {
        ((entry.get("position").and_then(|p| p.as_f64()).unwrap_or(0.0) / dur) * 100.0).clamp(0.0, 100.0)
    } else {
        0.0
    }
}

fn course_card(state: &State, folder: &str) -> Value {
    let name = Path::new(folder)
        .file_name()
        .map(|n| n.to_string_lossy().to_string())
        .unwrap_or_else(|| folder.to_string());
    if !Path::new(folder).is_dir() {
        return json!({ "path": folder, "name": name, "exists": false, "videoCount": 0, "done": 0, "pct": 0, "lastWatched": 0, "noteCount": 0 });
    }
    let videos = scan_videos(Path::new(folder));
    let progress = read_json(&meta_file(folder, "progress.json"), json!({}));
    let notes = read_json(&meta_file(folder, "notes.json"), json!({}));
    let mut sum = 0.0;
    let mut done = 0;
    let mut last = 0u64;
    for v in &videos {
        let id = v.get("id").and_then(|x| x.as_str()).unwrap_or("");
        let entry = progress.get(id).cloned().unwrap_or(json!({}));
        sum += entry_pct(&entry);
        if entry.get("completed").and_then(|b| b.as_bool()).unwrap_or(false) {
            done += 1;
        }
        last = last.max(entry.get("updatedAt").and_then(|x| x.as_u64()).unwrap_or(0));
    }
    let pct = if videos.is_empty() { 0 } else { (sum / videos.len() as f64).round() as u64 };
    json!({
        "path": folder,
        "name": name,
        "exists": true,
        "videoCount": videos.len(),
        "done": done,
        "pct": pct,
        "lastWatched": last,
        "noteCount": notes.as_object().map(|o| o.len()).unwrap_or(0)
    })
}

fn library_view(state: &State) -> Value {
    let cards: Vec<Value> = folders(state).iter().map(|f| course_card(state, f)).collect();
    json!({ "folders": cards })
}

fn course_view(state: &State, folder: &str) -> Value {
    let videos = scan_videos(Path::new(folder));
    let progress = read_json(&meta_file(folder, "progress.json"), json!({}));
    let notes = read_json(&meta_file(folder, "notes.json"), json!({}));
    let titles = read_json(&meta_file(folder, "titles.json"), json!({}));
    let name = Path::new(folder).file_name().map(|n| n.to_string_lossy().to_string()).unwrap_or_default();
    json!({ "folder": folder, "name": name, "videos": videos, "progress": progress, "notes": notes, "titles": titles })
}

/* ---------------- media ---------------- */

fn serve_media(req: &Request, stream: &mut TcpStream, path: &Path) -> std::io::Result<()> {
    let Ok(meta) = fs::metadata(path) else {
        return send_json(stream, "404 Not Found", &json!({ "error": "Video not found" }));
    };
    if !meta.is_file() {
        return send_json(stream, "404 Not Found", &json!({ "error": "Video not found" }));
    }
    let total = meta.len();
    let ext = path.extension().map(|e| e.to_string_lossy().to_lowercase()).unwrap_or_default();
    let mime = match ext.as_str() {
        "mp4" | "m4v" => "video/mp4",
        "webm" => "video/webm",
        "mov" => "video/quicktime",
        "mkv" => "video/x-matroska",
        "avi" => "video/x-msvideo",
        _ => "application/octet-stream",
    };
    let head = req.method == "HEAD";
    let range = req.headers.get("range").cloned();

    let (status, start, end) = match range.as_deref() {
        None => ("200 OK", 0u64, total.saturating_sub(1)),
        Some(r) => {
            let mut matched = false;
            let mut s = 0u64;
            let mut e = total.saturating_sub(1);
            if let Some(rest) = r.strip_prefix("bytes=") {
                if let Some((a, b)) = rest.split_once('-') {
                    matched = true;
                    if a.is_empty() {
                        if let Ok(suffix) = b.parse::<u64>() {
                            s = total.saturating_sub(suffix);
                        }
                    } else {
                        s = a.parse().unwrap_or(0);
                        if !b.is_empty() {
                            e = b.parse().unwrap_or(total.saturating_sub(1)).min(total.saturating_sub(1));
                        }
                    }
                }
            }
            if !matched {
                ("200 OK", 0, total.saturating_sub(1))
            } else if s > e || s >= total {
                ("416 Range Not Satisfiable", 0, 0)
            } else {
                ("206 Partial Content", s, e)
            }
        }
    };

    if status == "416 Range Not Satisfiable" {
        let mut h = format!("HTTP/1.1 416 Range Not Satisfiable\r\nContent-Range: bytes */{total}\r\nContent-Length: 0\r\nConnection: close\r\n\r\n");
        stream.write_all(h.as_bytes())?;
        return Ok(());
    }

    let len = end - start + 1;
    let mut h = format!(
        "HTTP/1.1 {status}\r\nContent-Type: {mime}\r\nAccept-Ranges: bytes\r\nCache-Control: no-cache\r\nContent-Length: {len}\r\nConnection: close\r\n"
    );
    if status == "206 Partial Content" {
        h.push_str(&format!("Content-Range: bytes {start}-{end}/{total}\r\n"));
    }
    h.push_str("\r\n");
    stream.write_all(h.as_bytes())?;
    if head {
        return Ok(());
    }
    let mut file = fs::File::open(path)?;
    file.seek(SeekFrom::Start(start))?;
    let mut remaining = len;
    let mut buf = vec![0u8; 64 * 1024];
    while remaining > 0 {
        let want = remaining.min(buf.len() as u64) as usize;
        let n = file.read(&mut buf[..want])?;
        if n == 0 {
            break;
        }
        stream.write_all(&buf[..n])?;
        remaining -= n as u64;
    }
    Ok(())
}

fn safe_name(id: &str) -> String {
    id.chars().map(|c| if "\\/:*?\"<>|".contains(c) { '_' } else { c }).collect()
}

fn run_ffmpeg_thumb(input: &Path, output: &Path, at: u32) {
    let _ = Command::new("ffmpeg")
        .args(["-v", "error", "-ss", &at.to_string(), "-i"])
        .arg(input)
        .args(["-frames:v", "1", "-vf", "scale=320:-2", "-q:v", "5", "-y"])
        .arg(output)
        .status();
}

fn serve_thumb(stream: &mut TcpStream, folder: &str, rel: &str) -> std::io::Result<()> {
    let input = Path::new(folder).join(rel);
    if !input.is_file() {
        return send_json(stream, "404 Not Found", &json!({ "error": "Video not found" }));
    }
    let out = meta_dir(folder).join("thumbs").join(format!("{}.jpg", safe_name(rel)));
    if !out.is_file() {
        let _ = fs::create_dir_all(out.parent().unwrap_or(Path::new(".")));
        run_ffmpeg_thumb(&input, &out, 15);
        if !out.is_file() {
            run_ffmpeg_thumb(&input, &out, 0);
        }
    }
    let Ok(bytes) = fs::read(&out) else {
        return send_json(stream, "404 Not Found", &json!({ "error": "No thumbnail" }));
    };
    respond(stream, "200 OK", "image/jpeg", &bytes, &[("Cache-Control", "max-age=86400".into())], false)
}

/* ---------------- folder picker ---------------- */

fn pick_folder() -> String {
    rfd::FileDialog::new()
        .set_title("Select a video course folder")
        .pick_folder()
        .map(|p| p.to_string_lossy().to_string())
        .unwrap_or_default()
}

/* ---------------- api ---------------- */

fn origin_allowed(origin: &str, host: &str) -> bool {
    let Some(rest) = origin.strip_prefix("http://") else { return false };
    if rest != host {
        return false;
    }
    let hostname = rest.split(':').next().unwrap_or("");
    hostname == "127.0.0.1" || hostname == "localhost"
}

fn handle_api(state: &Arc<State>, stream: &mut TcpStream, req: &Request) -> std::io::Result<()> {
    if req.method == "POST" || req.method == "DELETE" {
        if req.method == "POST" {
            let ct = req.headers.get("content-type").cloned().unwrap_or_default().to_lowercase();
            if !ct.contains("application/json") {
                return send_json(stream, "415 Unsupported Media Type", &json!({ "error": "Content-Type must be application/json" }));
            }
        }
        if let Some(origin) = req.headers.get("origin") {
            let host = req.headers.get("host").cloned().unwrap_or_default();
            if !origin_allowed(origin, &host) {
                return send_json(stream, "403 Forbidden", &json!({ "error": "Forbidden origin" }));
            }
        }
    }

    let body: Value = if req.body.is_empty() {
        json!({})
    } else {
        match serde_json::from_slice(&req.body) {
            Ok(v) => v,
            Err(_) => return send_json(stream, "400 Bad Request", &json!({ "error": "Invalid JSON body" })),
        }
    };
    let q = req.query.as_str();
    let method = req.method.as_str();
    let path = req.path.as_str();

    if method == "GET" && path == "/api/library" {
        return send_json(stream, "200 OK", &library_view(state));
    }

    if method == "POST" && path == "/api/folders" {
        let folder = normalize_folder(body.get("path").and_then(|p| p.as_str()).unwrap_or(""));
        if folder.is_empty() || !Path::new(&folder).is_dir() {
            return send_json(stream, "400 Bad Request", &json!({ "error": "Folder does not exist" }));
        }
        let mut list = folders(state);
        if !list.iter().any(|f| same_path(f, &folder)) {
            list.push(folder.clone());
            save_folders(state, &list);
        }
        return send_json(stream, "200 OK", &library_view(state));
    }

    if method == "POST" && path == "/api/folders/pick" {
        return send_json(stream, "200 OK", &json!({ "path": pick_folder() }));
    }

    if method == "DELETE" && path == "/api/folders" {
        let Some(folder) = qp(q, "folder") else {
            return send_json(stream, "400 Bad Request", &json!({ "error": "folder required" }));
        };
        let list: Vec<String> = folders(state).into_iter().filter(|f| !same_path(f, &folder)).collect();
        save_folders(state, &list);
        return send_json(stream, "200 OK", &library_view(state));
    }

    if method == "POST" && path == "/api/folders/order" {
        let list: Vec<String> = body
            .get("folders")
            .and_then(|f| f.as_array())
            .map(|a| a.iter().filter_map(|x| x.as_str().map(String::from)).collect())
            .unwrap_or_default();
        let current = folders(state);
        if list.len() != current.len() || !list.iter().all(|f| current.iter().any(|c| same_path(c, f))) {
            return send_json(stream, "400 Bad Request", &json!({ "error": "Invalid folder order" }));
        }
        save_folders(state, &list);
        return send_json(stream, "200 OK", &library_view(state));
    }

    if method == "POST" && path == "/api/reveal" {
        let target = body.get("path").and_then(|p| p.as_str()).unwrap_or("");
        let path = Path::new(target);
        let dir = if path.is_dir() {
            path.to_path_buf()
        } else {
            path.parent().map(|p| p.to_path_buf()).unwrap_or_default()
        };
        if !dir.exists() {
            return send_json(stream, "400 Bad Request", &json!({ "error": "Path does not exist" }));
        }
        let _ = Command::new("explorer.exe").arg(&dir).spawn();
        return send_json(stream, "200 OK", &json!({ "ok": true, "path": dir.to_string_lossy() }));
    }

    if method == "GET" && path == "/api/course" {
        let Some(folder) = qp(q, "folder") else {
            return send_json(stream, "403 Forbidden", &json!({ "error": "Folder is not in the library" }));
        };
        if !is_library_folder(state, &folder) {
            return send_json(stream, "403 Forbidden", &json!({ "error": "Folder is not in the library" }));
        }
        return send_json(stream, "200 OK", &course_view(state, &normalize_folder(&folder)));
    }

    if method == "POST" && path == "/api/scan" {
        let folder = body.get("folder").and_then(|f| f.as_str()).unwrap_or("");
        if !is_library_folder(state, folder) {
            return send_json(stream, "403 Forbidden", &json!({ "error": "Folder is not in the library" }));
        }
        return send_json(stream, "200 OK", &json!({ "videos": scan_videos(Path::new(folder)) }));
    }

    if method == "POST" && path == "/api/progress" {
        let id = body.get("id").and_then(|i| i.as_str()).unwrap_or("");
        let folder = body.get("folder").and_then(|f| f.as_str()).unwrap_or("");
        if id.is_empty() {
            return send_json(stream, "400 Bad Request", &json!({ "error": "id required" }));
        }
        if !is_library_folder(state, folder) {
            return send_json(stream, "403 Forbidden", &json!({ "error": "Folder is not in the library" }));
        }
        let entry = mutate(state, &meta_file(folder, "progress.json"), json!({}), |data| {
            let mut next = data.get(id).cloned().unwrap_or(json!({}));
            if let Some(obj) = next.as_object_mut() {
                if let Some(pos) = body.get("position").and_then(|p| p.as_f64()) {
                    obj.insert("position".into(), json!(pos.max(0.0)));
                }
                if let Some(dur) = body.get("duration").and_then(|p| p.as_f64()) {
                    obj.insert("duration".into(), json!(dur.max(0.0)));
                }
                if let Some(done) = body.get("completed").and_then(|c| c.as_bool()) {
                    obj.insert("completed".into(), json!(done));
                }
                obj.insert("updatedAt".into(), json!(now_ms()));
            }
            data[id] = next.clone();
            next
        });
        return send_json(stream, "200 OK", &json!({ "ok": true, "entry": entry }));
    }

    if method == "POST" && path == "/api/progress/reset" {
        let id = body.get("id").and_then(|i| i.as_str()).unwrap_or("");
        let folder = body.get("folder").and_then(|f| f.as_str()).unwrap_or("");
        if id.is_empty() || !is_library_folder(state, folder) {
            return send_json(stream, "400 Bad Request", &json!({ "error": "folder and id required" }));
        }
        mutate(state, &meta_file(folder, "progress.json"), json!({}), |data| {
            if let Some(obj) = data.as_object_mut() {
                obj.remove(id);
            }
        });
        return send_json(stream, "200 OK", &json!({ "ok": true }));
    }

    if method == "POST" && path == "/api/notes" {
        let video_id = body.get("videoId").and_then(|v| v.as_str()).unwrap_or("");
        let folder = body.get("folder").and_then(|f| f.as_str()).unwrap_or("");
        if video_id.is_empty() {
            return send_json(stream, "400 Bad Request", &json!({ "error": "videoId required" }));
        }
        if !is_library_folder(state, folder) {
            return send_json(stream, "403 Forbidden", &json!({ "error": "Folder is not in the library" }));
        }
        let id = format!("n_{}_{}", now_ms(), now_ms() % 99991);
        let note = json!({
            "id": id,
            "videoId": video_id,
            "time": body.get("time").and_then(|t| t.as_f64()).unwrap_or(0.0).max(0.0),
            "text": body.get("text").and_then(|t| t.as_str()).unwrap_or("").chars().take(8000).collect::<String>(),
            "kind": if body.get("kind").and_then(|k| k.as_str()) == Some("bookmark") { "bookmark" } else { "note" },
            "pinned": false,
            "createdAt": now_ms(),
            "updatedAt": now_ms()
        });
        mutate(state, &meta_file(folder, "notes.json"), json!({}), |data| {
            data[&id] = note.clone();
        });
        return send_json(stream, "200 OK", &json!({ "ok": true, "note": note }));
    }

    if method == "POST" && path == "/api/notes/update" {
        let id = body.get("id").and_then(|i| i.as_str()).unwrap_or("");
        let folder = body.get("folder").and_then(|f| f.as_str()).unwrap_or("");
        if id.is_empty() || !is_library_folder(state, folder) {
            return send_json(stream, "400 Bad Request", &json!({ "error": "folder and id required" }));
        }
        let updated = mutate(state, &meta_file(folder, "notes.json"), json!({}), |data| {
            let Some(note) = data.get_mut(id) else { return None };
            if let Some(text) = body.get("text").and_then(|t| t.as_str()) {
                note["text"] = json!(text.chars().take(8000).collect::<String>());
            }
            if let Some(time) = body.get("time").and_then(|t| t.as_f64()) {
                note["time"] = json!(time.max(0.0));
            }
            if let Some(pinned) = body.get("pinned").and_then(|p| p.as_bool()) {
                note["pinned"] = json!(pinned);
            }
            note["updatedAt"] = json!(now_ms());
            Some(note.clone())
        });
        return match updated {
            Some(note) => send_json(stream, "200 OK", &json!({ "ok": true, "note": note })),
            None => send_json(stream, "404 Not Found", &json!({ "error": "Note not found" })),
        };
    }

    if method == "POST" && path == "/api/lesson-note" {
        let video_id = body.get("videoId").and_then(|v| v.as_str()).unwrap_or("");
        let folder = body.get("folder").and_then(|f| f.as_str()).unwrap_or("");
        if video_id.is_empty() {
            return send_json(stream, "400 Bad Request", &json!({ "error": "videoId required" }));
        }
        if !is_library_folder(state, folder) {
            return send_json(stream, "403 Forbidden", &json!({ "error": "Folder is not in the library" }));
        }
        let text: String = body.get("text").and_then(|t| t.as_str()).unwrap_or("").chars().take(4000).collect();
        let note = mutate(state, &meta_file(folder, "notes.json"), json!({}), |data| {
            let existing = data.as_object().and_then(|obj| {
                obj.iter()
                    .find(|(_, n)| n.get("videoId").and_then(|v| v.as_str()) == Some(video_id) && n.get("kind").and_then(|k| k.as_str()) == Some("lesson"))
                    .map(|(k, _)| k.clone())
            });
            if text.trim().is_empty() {
                if let Some(id) = existing {
                    if let Some(obj) = data.as_object_mut() {
                        obj.remove(&id);
                    }
                }
                return Value::Null;
            }
            if let Some(id) = existing {
                if let Some(n) = data.get_mut(&id) {
                    n["text"] = json!(text);
                    n["updatedAt"] = json!(now_ms());
                    return n.clone();
                }
            }
            let id = format!("n_{}_l", now_ms());
            let note = json!({
                "id": id,
                "videoId": video_id,
                "time": body.get("time").and_then(|t| t.as_f64()).unwrap_or(0.0),
                "text": text,
                "kind": "lesson",
                "pinned": false,
                "createdAt": now_ms(),
                "updatedAt": now_ms()
            });
            data[&id] = note.clone();
            note
        });
        return send_json(stream, "200 OK", &json!({ "ok": true, "note": note }));
    }

    if method == "POST" && path == "/api/title" {
        let id = body.get("id").and_then(|i| i.as_str()).unwrap_or("");
        let folder = body.get("folder").and_then(|f| f.as_str()).unwrap_or("");
        if id.is_empty() || !is_library_folder(state, folder) {
            return send_json(stream, "400 Bad Request", &json!({ "error": "folder and id required" }));
        }
        let title: String = body.get("title").and_then(|t| t.as_str()).unwrap_or("").trim().chars().take(200).collect();
        mutate(state, &meta_file(folder, "titles.json"), json!({}), |data| {
            if let Some(obj) = data.as_object_mut() {
                if title.is_empty() {
                    obj.remove(id);
                } else {
                    obj.insert(id.to_string(), json!(title));
                }
            }
        });
        return send_json(stream, "200 OK", &json!({ "ok": true, "title": if title.is_empty() { Value::Null } else { json!(title) } }));
    }

    if method == "DELETE" && path == "/api/notes" {
        let folder = qp(q, "folder").unwrap_or_default();
        let id = qp(q, "id").unwrap_or_default();
        if !is_library_folder(state, &folder) {
            return send_json(stream, "403 Forbidden", &json!({ "error": "Folder is not in the library" }));
        }
        if id.is_empty() {
            return send_json(stream, "400 Bad Request", &json!({ "error": "id required" }));
        }
        mutate(state, &meta_file(&folder, "notes.json"), json!({}), |data| {
            if let Some(obj) = data.as_object_mut() {
                obj.remove(&id);
            }
        });
        return send_json(stream, "200 OK", &json!({ "ok": true }));
    }

    if method == "GET" && path == "/api/export" {
        let Some(folder) = qp(q, "folder") else {
            return send_json(stream, "403 Forbidden", &json!({ "error": "Folder is not in the library" }));
        };
        if !is_library_folder(state, &folder) {
            return send_json(stream, "403 Forbidden", &json!({ "error": "Folder is not in the library" }));
        }
        let progress = read_json(&meta_file(&folder, "progress.json"), json!({}));
        let notes = read_json(&meta_file(&folder, "notes.json"), json!({}));
        let titles = read_json(&meta_file(&folder, "titles.json"), json!({}));
        let payload = json!({ "app": "lvt-local-video-tracker", "version": 6, "exportedAt": now_ms(), "folder": folder, "progress": progress, "notes": notes, "titles": titles });
        let text = serde_json::to_vec_pretty(&payload).unwrap_or_default();
        return respond(
            stream,
            "200 OK",
            "application/json; charset=utf-8",
            &text,
            &[
                ("Content-Disposition", "attachment; filename=\"lvt-backup.json\"".into()),
            ],
            false,
        );
    }

    if method == "POST" && path == "/api/import" {
        let folder = body.get("folder").and_then(|f| f.as_str()).unwrap_or("");
        if !is_library_folder(state, folder) {
            return send_json(stream, "403 Forbidden", &json!({ "error": "Folder is not in the library" }));
        }
        let data = body.get("data").cloned().unwrap_or(body.clone());
        for key in ["progress", "notes", "titles"] {
            if let Some(value) = data.get(key) {
                if value.is_object() {
                    write_json(&meta_file(folder, &format!("{key}.json")), value);
                }
            }
        }
        return send_json(stream, "200 OK", &json!({ "ok": true }));
    }

    if method == "POST" && path == "/api/open-data" {
        let folder = body.get("folder").and_then(|f| f.as_str()).unwrap_or("");
        if !is_library_folder(state, folder) {
            return send_json(stream, "403 Forbidden", &json!({ "error": "Folder is not in the library" }));
        }
        let dir = meta_dir(folder);
        let _ = fs::create_dir_all(&dir);
        let _ = Command::new("explorer.exe").arg(dir).spawn();
        return send_json(stream, "200 OK", &json!({ "ok": true }));
    }

    send_json(stream, "404 Not Found", &json!({ "error": "Unknown API route" }))
}

/* ---------------- connection ---------------- */

fn handle_conn(state: &Arc<State>, mut stream: TcpStream) -> std::io::Result<()> {
    let req = read_request(&mut stream)?;

    if req.path == "/media" {
        let folder = qp(&req.query, "folder").unwrap_or_default();
        let rel = qp(&req.query, "file").unwrap_or_default();
        if !is_library_folder(state, &folder) {
            return send_json(&mut stream, "403 Forbidden", &json!({ "error": "Folder is not in the library" }));
        }
        let base = PathBuf::from(&folder);
        let full = base.join(&rel);
        if !within(&base, &full) {
            return send_json(&mut stream, "403 Forbidden", &json!({ "error": "Forbidden" }));
        }
        return serve_media(&req, &mut stream, &full);
    }

    if req.path == "/thumb" {
        let folder = qp(&req.query, "folder").unwrap_or_default();
        let rel = qp(&req.query, "file").unwrap_or_default();
        if !is_library_folder(state, &folder) {
            return send_json(&mut stream, "403 Forbidden", &json!({ "error": "Folder is not in the library" }));
        }
        let base = PathBuf::from(&folder);
        let full = base.join(&rel);
        if !within(&base, &full) {
            return send_json(&mut stream, "403 Forbidden", &json!({ "error": "Forbidden" }));
        }
        return serve_thumb(&mut stream, &normalize_folder(&folder), &rel);
    }

    if req.path.starts_with("/api/") {
        return handle_api(state, &mut stream, &req);
    }

    if req.method == "GET" || req.method == "HEAD" {
        let head = req.method == "HEAD";
        return match req.path.as_str() {
            "/" => respond(&mut stream, "200 OK", "text/html; charset=utf-8", INDEX_HTML.as_bytes(), &[], head),
            "/style.css" => respond(&mut stream, "200 OK", "text/css; charset=utf-8", STYLE_CSS.as_bytes(), &[], head),
            "/app.js" => respond(&mut stream, "200 OK", "text/javascript; charset=utf-8", APP_JS.as_bytes(), &[], head),
            _ => send_json(&mut stream, "404 Not Found", &json!({ "error": "Not found" })),
        };
    }

    send_json(&mut stream, "405 Method Not Allowed", &json!({ "error": "Method not allowed" }))
}
