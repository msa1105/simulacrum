//! Localhost Simulacrum: web previews and real Android emulators for whatever dev servers run on this PC.
use std::collections::HashMap;
use std::io::{self, Read, Write};
use std::net::{Shutdown, TcpListener, TcpStream};
use std::path::{Path, PathBuf};
use std::process::{self, ChildStdin, Command, Stdio};
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};
use std::{env, fs, thread};

mod host;

const PORT: u16 = 4000;
/// Previews load through this port, at <device>.<dev server's port>.localhost.
const PROXY: u16 = 4001;
const EMULATOR_BASE: u16 = 5554;
const BEZELS: &str = concat!(env!("CARGO_MANIFEST_DIR"), "/bezels");
const EXPO_GO: &str = "host.exp.exponent";
// The page code is TypeScript in web/, compiled by build.rs.
const PAGE: &str = include_str!("../web/index.html");
const APP: &str = include_str!(concat!(env!("OUT_DIR"), "/app.js"));
const DEVICES: &str = include_str!(concat!(env!("OUT_DIR"), "/devices.js"));
const INJECT: &str = concat!("<script>", include_str!(concat!(env!("OUT_DIR"), "/inject.js")), "</script>");
/// Memory an emulator needs on top of the phone's own, and what is always left for the rest of the PC (MB).
const OVERHEAD_MB: i64 = 1024;
const RESERVE_MB: i64 = 2048;

/// A dev server: a port that one of this user's programs listens on and that answers HTTP.
struct Server {
    name: String,
    port: u16,
    /// Opens in Expo Go on Android; any other server opens in the phone's browser.
    expo: bool,
}

struct Portal {
    sdk: PathBuf,
    home: PathBuf,
    threads: u32,
    /// Physical cores: the emulator gives a phone no more than this many.
    cores: u32,
    /// This PC's rough Geekbench 6 scores (single, multi), which phone speeds are scaled against.
    score: (u32, u32),
    /// Ports already asked whether they speak HTTP: (program, answer, when).
    probed: Mutex<HashMap<u16, (u32, bool, Instant)>>,
    /// Speed limits (percent of a PC core for each of the phone's cores) waiting for their emulator to finish
    /// booting: a limited boot would take many minutes.
    quotas: Mutex<HashMap<String, u32>>,
    /// Whether a phone is slowed from inside Android. Only Linux can hold an emulator's cores back from outside (with
    /// control groups, through systemd); SIMULACRUM_SPEED=android uses the inside way there too.
    inside: bool,
    booting: Mutex<()>,
    shells: Mutex<HashMap<String, ChildStdin>>,
    consoles: Mutex<HashMap<String, TcpStream>>,
}

type Res<T> = Result<T, String>;

fn main() -> io::Result<()> {
    let home = PathBuf::from(env::var("HOME").or_else(|_| env::var("USERPROFILE")).expect("HOME is not set"));
    // Where Android Studio puts the SDK on each system.
    let sdk = if cfg!(target_os = "macos") {
        home.join("Library/Android/sdk")
    } else if cfg!(windows) {
        PathBuf::from(env::var("LOCALAPPDATA").unwrap_or_default()).join("Android/Sdk")
    } else {
        home.join("Android/Sdk")
    };
    let portal = Arc::new(Portal {
        sdk: env::var("ANDROID_HOME").map_or(sdk, PathBuf::from),
        home,
        threads: thread::available_parallelism().map_or(4, |n| n.get() as u32),
        cores: host::cores(),
        // Rough Geekbench 6 scores of a 2025 laptop; set SIMULACRUM_PC_SCORE=single,multi to this PC's own.
        score: env::var("SIMULACRUM_PC_SCORE")
            .ok()
            .and_then(|s| s.split_once(',').and_then(|(a, b)| Some((a.parse().ok()?, b.parse().ok()?))))
            .unwrap_or((2650, 10000)),
        probed: Mutex::default(),
        quotas: Mutex::default(),
        inside: !cfg!(target_os = "linux") || env::var("SIMULACRUM_SPEED").is_ok_and(|v| v == "android"),
        booting: Mutex::default(),
        shells: Mutex::default(),
        consoles: Mutex::default(),
    });
    let (previews, p) = (TcpListener::bind(("127.0.0.1", PROXY))?, portal.clone());
    thread::spawn(move || serve(previews, move |s| proxy(&p, s)));
    let listener = TcpListener::bind(("127.0.0.1", PORT))?;
    println!("Simulacrum: http://localhost:{PORT}");
    serve(listener, move |s| handle(&portal, s));
    Ok(())
}

fn serve(listener: TcpListener, f: impl Fn(TcpStream) -> io::Result<()> + Send + Sync + 'static) {
    let f = Arc::new(f);
    for stream in listener.incoming().flatten() {
        let f = f.clone();
        thread::spawn(move || f(stream));
    }
}

fn speaks_http(port: u16) -> bool {
    let Ok(mut s) = connect_local(port) else { return false };
    let _ = s.set_read_timeout(Some(Duration::from_millis(1500)));
    let mut start = [0u8; 5];
    s.write_all(format!("HEAD / HTTP/1.1\r\nHost: localhost:{port}\r\nConnection: close\r\n\r\n").as_bytes()).is_ok()
        && s.read_exact(&mut start).is_ok()
        && &start == b"HTTP/"
}

/// The dev server a preview's address names: <device>.<port>.localhost:4001.
fn preview_port(host: &str) -> Option<u16> {
    let (device, port) = host.strip_suffix(&format!(".localhost:{PROXY}"))?.split_once('.')?;
    let label = !device.is_empty() && device.bytes().all(|b| b.is_ascii_lowercase() || b.is_ascii_digit() || b == b'-');
    port.parse().ok().filter(|_| label)
}

// ---- HTTP ----

struct Head {
    method: String,
    target: String,
    headers: Vec<(String, String)>,
    rest: Vec<u8>, // body bytes that arrived with the head
}

impl Head {
    fn get(&self, name: &str) -> &str {
        self.headers.iter().find(|(k, _)| k.eq_ignore_ascii_case(name)).map_or("", |(_, v)| v)
    }
    /// Blocks other websites from reaching the portal through DNS rebinding or cross-site requests: the page asking
    /// and the address asked for must both be `ours`. Browsers keep *.localhost on this PC.
    fn is_local(&self, ours: impl Fn(&str) -> bool) -> bool {
        let origin = self.get("origin");
        ours(self.get("host")) && (origin.is_empty() || origin.strip_prefix("http://").is_some_and(ours))
    }
}

fn read_head(s: &mut TcpStream) -> io::Result<Head> {
    let bad = || io::Error::new(io::ErrorKind::InvalidData, "bad request");
    let (mut buf, mut chunk) = (Vec::new(), [0u8; 8192]);
    let end = loop {
        if let Some(i) = buf.windows(4).position(|w| w == b"\r\n\r\n") {
            break i;
        }
        let n = s.read(&mut chunk)?;
        if n == 0 || buf.len() > 65536 {
            return Err(bad());
        }
        buf.extend_from_slice(&chunk[..n]);
    };
    let rest = buf[end + 4..].to_vec();
    let text = String::from_utf8_lossy(&buf[..end]).into_owned();
    let mut lines = text.split("\r\n");
    let mut first = lines.next().unwrap_or("").split(' ');
    Ok(Head {
        method: first.next().unwrap_or("").into(),
        target: first.next().ok_or_else(bad)?.into(),
        headers: lines
            .filter_map(|l| l.split_once(':'))
            .map(|(k, v)| (k.trim().into(), v.trim().into()))
            .collect(),
        rest,
    })
}

fn reply(s: &mut TcpStream, status: &str, kind: &str, body: &str) -> io::Result<()> {
    write!(
        s,
        "HTTP/1.1 {status}\r\nContent-Type: {kind}; charset=utf-8\r\nContent-Length: {}\r\nCache-Control: no-store\r\nConnection: close\r\n\r\n{body}",
        body.len()
    )
}

fn decode(s: &str) -> String {
    let b = s.as_bytes();
    let (mut out, mut i) = (Vec::new(), 0);
    while i < b.len() {
        let hex = (b[i] == b'%').then(|| b.get(i + 1..i + 3)).flatten();
        match hex.and_then(|h| u8::from_str_radix(std::str::from_utf8(h).ok()?, 16).ok()) {
            Some(v) => {
                out.push(v);
                i += 3;
            }
            None => {
                out.push(if b[i] == b'+' { b' ' } else { b[i] });
                i += 1;
            }
        }
    }
    String::from_utf8_lossy(&out).into_owned()
}

fn json(s: &str) -> String {
    let mut out = String::from("\"");
    for c in s.chars() {
        match c {
            '"' | '\\' => out.extend(['\\', c]),
            c if c.is_control() => out.push_str(&format!("\\u{:04x}", c as u32)),
            c => out.push(c),
        }
    }
    out + "\""
}

// ---- Proxy: serves a dev server's pages and adds inject.js so safe areas match the phone ----

fn proxy(p: &Portal, mut client: TcpStream) -> io::Result<()> {
    let head = read_head(&mut client)?;
    let Some(metro) = preview_port(head.get("host")).filter(|_| head.is_local(|h| preview_port(h).is_some())) else {
        return reply(&mut client, "403 Forbidden", "text/plain", "Local use only");
    };
    // Only ports found to be dev servers are passed on, not everything that listens on this PC.
    let known = p.probed.lock().unwrap().get(&metro).is_some_and(|v| v.1);
    let Some(mut up) = known.then(|| connect_local(metro).ok()).flatten() else {
        return reply(&mut client, "502 Bad Gateway", "text/plain", "This dev server is not running.");
    };
    let upgrade = !head.get("upgrade").is_empty();
    let page = head.method == "GET" && head.get("accept").contains("text/html");
    // HTTP/1.0 stops the server chunking the page, so the script can be spliced in.
    let version = if page { "1.0" } else { "1.1" };
    let mut req = format!("{} {} HTTP/{version}\r\nHost: localhost:{metro}\r\n", head.method, head.target);
    for (k, v) in &head.headers {
        match k.to_ascii_lowercase().as_str() {
            "host" => {}
            "connection" if !upgrade => {}
            "accept-encoding" | "if-none-match" | "if-modified-since" if page => {}
            "origin" => req += &format!("Origin: http://localhost:{metro}\r\n"),
            _ => req += &format!("{k}: {v}\r\n"),
        }
    }
    if !upgrade {
        req += "Connection: close\r\n";
    }
    up.write_all((req + "\r\n").as_bytes())?;
    up.write_all(&head.rest)?;

    if page {
        let mut raw = Vec::new();
        up.read_to_end(&mut raw)?;
        return client.write_all(&inject(raw));
    }
    let (mut from, mut to) = (client.try_clone()?, up.try_clone()?);
    thread::spawn(move || {
        let _ = io::copy(&mut from, &mut to);
        let _ = to.shutdown(Shutdown::Write);
    });
    let _ = io::copy(&mut up, &mut client);
    client.shutdown(Shutdown::Both)
}

/// The task that slows a phone from inside Android: see the file.
const SPEED: &str = include_str!("speed.sh");

/// What sets a phone's speed limit inside Android: one real-time task for each core, each taking its core for
/// `percent`'s share of what the phone's programs use. It reports "slowed" once they all run. 0 only stops them.
fn speed_commands(percent: u32) -> String {
    // Stops the last limit first. (The pattern is written so that it does not match a shell that was handed it.)
    let mut c = String::from("su 0 pkill -f 'simulacrum-speed[.]sh'\nsetprop debug.simulacrum.quota 0\n");
    if percent > 0 && percent < 100 {
        let burn = (100 - percent) * 125; // microseconds of each 12.5 ms, at full use
        c += &format!(
            "f=/data/local/tmp/simulacrum-speed\ncat > $f.sh <<'END'\n{SPEED}END\nsu 0 sh -c \"[ -p $f.wait ] || mkfifo $f.wait\"\nc=0; while [ $c -lt $(nproc) ]; do su 0 setsid chrt -f 50 taskset $(printf %x $((1 << c))) sh $f.sh $c {burn} </dev/null >/dev/null 2>&1 & c=$((c + 1)); done\nsleep 1\n[ $(pgrep -f 'simulacrum-speed[.]sh' | wc -l) -ge $(nproc) ] && setprop debug.simulacrum.quota {percent} && echo slowed\n"
        );
    }
    c
}

#[cfg(target_os = "linux")]
fn cgroup(pid: u32) -> PathBuf {
    let groups = fs::read_to_string(format!("/proc/{pid}/cgroup")).unwrap_or_default();
    PathBuf::from(format!("/sys/fs/cgroup{}", groups.lines().find_map(|l| l.strip_prefix("0::")).unwrap_or("")))
}

#[cfg(not(target_os = "linux"))]
fn limit_cores(_pid: u32, _percent: u32) -> io::Result<()> {
    Ok(())
}

#[cfg(not(target_os = "linux"))]
fn cpu_quota(_pid: u32) -> u64 {
    0
}

/// Holds each of an emulator's virtual cores to `percent` of a PC core. Only those threads are limited: the threads
/// that draw the screen stay free, as a phone's graphics chip is not its processor. (One limit on the whole emulator
/// starves the drawing and leaves a single busy app thread at full PC speed.)
#[cfg(target_os = "linux")]
fn limit_cores(pid: u32, percent: u32) -> io::Result<()> {
    let group = cgroup(pid);
    let mut cores = Vec::new();
    for task in fs::read_dir(format!("/proc/{pid}/task"))?.flatten() {
        let stat = fs::read_to_string(task.path().join("stat")).unwrap_or_default();
        // Only a virtual core spends time running the guest: field 43, counted after the name, which may hold spaces.
        let guest = stat.rsplit(") ").next().and_then(|rest| rest.split(' ').nth(40)?.parse::<u64>().ok());
        if guest.is_some_and(|ticks| ticks > 0) {
            cores.push(task.file_name());
        }
    }
    let dirs: Vec<PathBuf> = (0..cores.len()).map(|i| group.join(format!("core{i}"))).collect();
    for dir in &dirs {
        fs::create_dir_all(dir)?;
        fs::write(dir.join("cgroup.type"), "threaded")?;
    }
    fs::write(group.join("cgroup.subtree_control"), "+cpu")?;
    for (dir, thread) in dirs.iter().zip(&cores) {
        fs::write(dir.join("cgroup.threads"), thread.as_encoded_bytes())?;
        // A short period, so a slow core is evenly slow rather than stopping for most of each tenth of a second.
        fs::write(dir.join("cpu.max"), format!("{} 20000", percent * 200))?;
    }
    Ok(())
}

/// An emulator's speed limit, in percent of a PC core for each of its cores. 0 means none.
#[cfg(target_os = "linux")]
fn cpu_quota(pid: u32) -> u64 {
    let max = fs::read_to_string(cgroup(pid).join("core0/cpu.max")).unwrap_or_default();
    let mut parts = max.split_whitespace().map(|p| p.parse::<u64>().ok());
    match (parts.next().flatten(), parts.next().flatten()) {
        (Some(quota), Some(period)) if period > 0 => quota * 100 / period,
        _ => 0,
    }
}

fn connect_local(port: u16) -> io::Result<TcpStream> {
    TcpStream::connect(("127.0.0.1", port)).or_else(|_| TcpStream::connect(("::1", port)))
}

fn inject(raw: Vec<u8>) -> Vec<u8> {
    let Some(end) = raw.windows(4).position(|w| w == b"\r\n\r\n") else { return raw };
    let head = String::from_utf8_lossy(&raw[..end]).into_owned();
    if !head.to_ascii_lowercase().contains("content-type: text/html") {
        return raw;
    }
    let body = String::from_utf8_lossy(&raw[end + 4..]).replacen("<head>", &format!("<head>{INJECT}"), 1);
    let head: Vec<&str> =
        head.split("\r\n").filter(|l| !l.to_ascii_lowercase().starts_with("content-length:")).collect();
    format!("{}\r\nContent-Length: {}\r\n\r\n{body}", head.join("\r\n"), body.len()).into_bytes()
}

// ---- iOS simulators: Apple's own, on a Mac with Xcode ----

fn is_udid(s: &str) -> bool {
    s.len() == 36 && s.bytes().all(|b| b.is_ascii_hexdigit() || b == b'-')
}

/// `xcrun simctl list devices available` -> (name, udid, booted), from lines like "iPhone 17 Pro (UDID) (Shutdown)".
/// A name that exists on several iOS versions keeps the booted one, else the last listed.
fn parse_simctl(text: &str) -> Vec<(String, String, bool)> {
    let mut found: Vec<(String, String, bool)> = Vec::new();
    let last = |l: &str| l.strip_suffix(')').and_then(|l| l.rsplit_once(" (")).map(|(a, b)| (a.to_owned(), b.to_owned()));
    for line in text.lines() {
        let Some((rest, state)) = last(line.trim()) else { continue };
        let Some((name, udid)) = last(&rest).filter(|(_, udid)| is_udid(udid)) else { continue };
        let sim = (name, udid, state == "Booted");
        match found.iter_mut().find(|s| s.0 == sim.0) {
            Some(old) if old.2 => {}
            Some(old) => *old = sim,
            None => found.push(sim),
        }
    }
    found
}

/// Runs Xcode's simulator tool. It only exists on a Mac with Xcode; anywhere else every call fails.
fn simctl(args: &[&str]) -> Res<String> {
    let out = Command::new("xcrun").arg("simctl").args(args).stdin(Stdio::null()).output().map_err(|_| "iOS simulators need a Mac with Xcode".to_owned())?;
    if out.status.success() {
        return Ok(String::from_utf8_lossy(&out.stdout).into_owned());
    }
    Err(format!("simctl {}: {}", args[0], String::from_utf8_lossy(&out.stderr).trim()))
}

fn udid(q: &HashMap<String, String>) -> Res<&str> {
    q.get("udid").map(String::as_str).filter(|u| is_udid(u)).ok_or("bad udid".into())
}

/// A touch on an iOS simulator, in points. Apple's tool cannot touch the screen, so this goes through idb.
fn ios_input(q: &HashMap<String, String>) -> Res<()> {
    let n = |k| number(q, k).map(|v| v.to_string());
    let args = match q.get("kind").map_or("", String::as_str) {
        "tap" => vec!["tap".into(), n("x")?, n("y")?],
        "swipe" => vec!["swipe".into(), n("x")?, n("y")?, n("x2")?, n("y2")?],
        "home" => vec!["button".into(), "HOME".into()],
        _ => return Err("unknown input".into()),
    };
    let run = Command::new("idb").arg("ui").args(args).args(["--udid", udid(q)?]).stdin(Stdio::null()).output();
    match run {
        Ok(out) if out.status.success() => Ok(()),
        Ok(out) => Err(format!("idb: {}", String::from_utf8_lossy(&out.stderr).trim())),
        Err(_) => Err("Touching an iOS simulator from here needs idb: brew install facebook/fb/idb-companion, then pipx install fb-idb. Without it, use the Simulator app's own window.".into()),
    }
}

fn ios_conditions(q: &HashMap<String, String>) -> Res<()> {
    let id = udid(q)?;
    simctl(&["ui", id, "appearance", if within(q, "dark", 0, 1)? == 1 { "dark" } else { "light" }])?;
    if let (Some(lat), Some(lon)) = (q.get("lat"), q.get("lon")) {
        let degrees = |v: &str, max: f64| v.parse::<f64>().ok().filter(|d| d.abs() <= max).ok_or("bad location");
        simctl(&["location", id, "set", &format!("{},{}", degrees(lat, 90.0)?, degrees(lon, 180.0)?)])?;
    }
    Ok(())
}

/// Streams an iOS simulator's screen as a run of JPEG pictures, which an <img> shows as they arrive.
fn ios_screen(mut s: TcpStream, id: &str) -> io::Result<()> {
    if !is_udid(id) {
        return reply(&mut s, "400 Bad Request", "text/plain", "bad udid");
    }
    write!(s, "HTTP/1.1 200 OK\r\nContent-Type: multipart/x-mixed-replace; boundary=frame\r\nCache-Control: no-store\r\nConnection: close\r\n\r\n")?;
    let file = env::temp_dir().join(format!("simulacrum-{id}.jpg"));
    // Until the page goes away (the write fails) or the simulator shuts down (the screenshot fails).
    while simctl(&["io", id, "screenshot", "--type=jpeg", &file.to_string_lossy()]).is_ok() {
        let jpeg = fs::read(&file)?;
        write!(s, "--frame\r\nContent-Type: image/jpeg\r\nContent-Length: {}\r\n\r\n", jpeg.len())?;
        s.write_all(&jpeg)?;
        s.write_all(b"\r\n")?;
        thread::sleep(Duration::from_millis(80));
    }
    let _ = fs::remove_file(file);
    Ok(())
}

// ---- Portal API ----

fn handle(p: &Portal, mut s: TcpStream) -> io::Result<()> {
    let head = read_head(&mut s)?;
    if !head.is_local(|h| h == format!("localhost:{PORT}") || h == format!("127.0.0.1:{PORT}")) {
        return reply(&mut s, "403 Forbidden", "text/plain", "Local use only");
    }
    let (path, query) = head.target.split_once('?').unwrap_or((&head.target, ""));
    let q: HashMap<String, String> =
        query.split('&').filter_map(|kv| kv.split_once('=')).map(|(k, v)| (decode(k), decode(v))).collect();
    let arg = |k: &str| q.get(k).cloned().unwrap_or_default();
    let result = match (head.method.as_str(), path) {
        ("GET", "/") => return reply(&mut s, "200 OK", "text/html", PAGE),
        ("GET", "/app.js") => return reply(&mut s, "200 OK", "text/javascript", APP),
        ("GET", "/devices.js") => return reply(&mut s, "200 OK", "text/javascript", DEVICES),
        ("GET", "/api/android/stats") => {
            return match p.stats(&arg("avd")) {
                Ok(stats) => reply(&mut s, "200 OK", "application/json", &stats),
                Err(e) => reply(&mut s, "400 Bad Request", "text/plain", &e),
            }
        }
        ("GET", "/api/android/log") => return p.log(s, &arg("avd"), q.contains_key("recent")),
        ("GET", "/api/android/shot") => return p.shot(s, &arg("avd")),
        ("GET", "/api/state") => return reply(&mut s, "200 OK", "application/json", &p.state()),
        ("GET", "/api/bezels") => {
            let names: Vec<String> = bezels().iter().map(|n| json(n)).collect();
            return reply(&mut s, "200 OK", "application/json", &format!("[{}]", names.join(",")));
        }
        ("GET", "/bezel") => return bezel(s, &arg("file")),
        ("GET", "/api/android/screen") => return p.screen(s, &arg("avd")),
        ("GET", "/api/ios/screen") => return ios_screen(s, &arg("udid")),
        ("POST", "/api/ios/start") => udid(&q).and_then(|id| simctl(&["boot", id]).map(drop)),
        ("POST", "/api/ios/stop") => udid(&q).and_then(|id| simctl(&["shutdown", id]).map(drop)),
        ("POST", "/api/ios/input") => ios_input(&q),
        ("POST", "/api/ios/conditions") => ios_conditions(&q),
        ("POST", "/api/ios/open") => udid(&q).and_then(|id| {
            let port = number(&q, "port")? as u16;
            let expo = p.servers().iter().find(|s| s.port == port).ok_or("That dev server is not running")?.expo;
            // An Expo link needs Expo Go in the simulator: `npx expo start --ios` installs it the first time.
            simctl(&["openurl", id, &link(port, expo, &arg("route"))?]).map(drop)
        }),
        ("POST", "/api/android/start") => p.start_emulator(&q),
        ("POST", "/api/android/resize") => p.resize(&q),
        ("POST", "/api/android/load") => load_command(&q).and_then(|c| p.shell(&arg("avd"), &c)),
        ("POST", "/api/android/conditions") => conditions(&q).and_then(|(shell, console)| {
            p.shell(&arg("avd"), &shell)?;
            p.console(&arg("avd"), &console)
        }),
        ("POST", "/api/android/stop") => p.stop_emulator(&arg("avd")),
        ("POST", "/api/android/open") => number(&q, "port").and_then(|port| p.open_app(&arg("avd"), port as u16, &arg("route"))),
        ("POST", "/api/android/touch") => touch_command(&q).and_then(|c| p.console(&arg("avd"), &c)),
        ("POST", "/api/android/input") => input_command(&q).and_then(|c| p.shell(&arg("avd"), &c)),
        _ => return reply(&mut s, "404 Not Found", "text/plain", "Not found"),
    };
    match result {
        Ok(()) => reply(&mut s, "200 OK", "text/plain", "ok"),
        Err(e) => reply(&mut s, "400 Bad Request", "text/plain", &e),
    }
}

fn bezels() -> Vec<String> {
    let mut names: Vec<String> = fs::read_dir(BEZELS)
        .map(|d| d.flatten().filter_map(|e| e.file_name().into_string().ok()).collect())
        .unwrap_or_default();
    names.retain(|n| n.ends_with(".png"));
    names.sort();
    names
}

fn bezel(mut s: TcpStream, file: &str) -> io::Result<()> {
    // Only names from the listing are served, so a request cannot reach other folders.
    if !bezels().iter().any(|n| n == file) {
        return reply(&mut s, "404 Not Found", "text/plain", "No such bezel");
    }
    send_png(s, &fs::read(Path::new(BEZELS).join(file))?)
}

fn send_png(mut s: TcpStream, png: &[u8]) -> io::Result<()> {
    write!(
        s,
        "HTTP/1.1 200 OK\r\nContent-Type: image/png\r\nContent-Length: {}\r\nCache-Control: no-cache\r\nConnection: close\r\n\r\n",
        png.len()
    )?;
    s.write_all(png)
}

fn number(q: &HashMap<String, String>, k: &str) -> Res<u32> {
    q.get(k).and_then(|v| v.parse().ok()).ok_or(format!("bad {k}"))
}

/// The emulator console takes touches in screen pixels; the last value is 1 while the finger is down.
fn touch_command(q: &HashMap<String, String>) -> Res<String> {
    Ok(format!("event mouse {} {} 0 {}", number(q, "x")?, number(q, "y")?, number(q, "down")?.min(1)))
}

fn within(q: &HashMap<String, String>, k: &str, low: u32, high: u32) -> Res<u32> {
    number(q, k).ok().filter(|v| (low..=high).contains(v)).ok_or(format!("bad {k}"))
}

/// Simulated load inside Android: busy loops on `cpu` cores, and `ram` percent of the memory that is free at that
/// moment held by data that cannot be compressed. (A share of all memory killed the app on a 4 GB phone.)
fn load_command(q: &HashMap<String, String>) -> Res<String> {
    let (cpu, ram) = (within(q, "cpu", 0, 64)?, within(q, "ram", 0, 90)?);
    // Stops the last load first. The odd sleep length is how its memory holder is found again.
    let mut c = String::from("pkill -f portal-load; pkill -f 'sleep 31415926';");
    c += &" sh -c 'while :; do :; done' portal-load &".repeat(cpu as usize);
    if ram > 0 {
        // Each dd fills a 32 MB buffer and then waits for ever to write it to a sleep that never reads. (A single
        // `tail -c` took three times what it was sent and died above 3 GB.)
        c += &format!(
            " n=$(awk '/MemAvailable/ {{ print int($2 * {ram} / 100 / 32768) }}' /proc/meminfo); sh -c \"i=0; while [ \\$i -lt $n ]; do dd if=/dev/urandom bs=32M count=1 2>/dev/null & i=\\$((i+1)); done; wait\" portal-load | sleep 31415926 &"
        );
    }
    Ok(c)
}

/// Test conditions for one emulator: (Android shell command, emulator console commands). Everything is checked first.
fn conditions(q: &HashMap<String, String>) -> Res<(String, String)> {
    let night = if within(q, "dark", 0, 1)? == 1 { "yes" } else { "no" };
    let font = within(q, "font", 85, 200)?;
    let (speed, delay) = match q.get("net").map_or("", String::as_str) {
        "full" => ("full", "none"),
        "lte" => ("lte", "none"),
        "umts" => ("umts", "umts"),
        "edge" => ("edge", "edge"),
        _ => return Err("bad net".into()),
    };
    let mut console = format!("network speed {speed}\nnetwork delay {delay}");
    if let (Some(lat), Some(lon)) = (q.get("lat"), q.get("lon")) {
        let degrees = |v: &str, max: f64| v.parse::<f64>().ok().filter(|d| d.abs() <= max).ok_or("bad location");
        console += &format!("\ngeo fix {} {}", degrees(lon, 180.0)?, degrees(lat, 90.0)?);
    }
    Ok((format!("cmd uimode night {night}; settings put system font_scale {}.{:02}", font / 100, font % 100), console))
}

/// "2G", "2048M" or "2048" -> MB.
fn megabytes(text: &str) -> u32 {
    let t = text.trim();
    let n: u32 = t.trim_end_matches(|c: char| c.is_ascii_alphabetic()).parse().unwrap_or(0);
    if t.ends_with(['G', 'g']) { n * 1024 } else { n }
}

/// A running emulator, from its command line: (AVD, console port, memory in MB, cores). 0 where the flag is not given.
fn emulator_args(cmdline: &str) -> Option<(String, u16, u32, u32)> {
    let args: Vec<&str> = cmdline.split('\0').collect();
    let flag = |name: &str| args.iter().position(|a| *a == name).and_then(|i| args.get(i + 1).copied());
    if !args[0].contains("qemu-system") {
        return None;
    }
    let number = |name: &str| flag(name).and_then(|v| v.parse().ok()).unwrap_or(0);
    Some((flag("-avd")?.to_owned(), flag("-port")?.parse().ok()?, number("-memory"), number("-cores")))
}

/// A new emulator's settings, from an existing one's with the screen changed.
fn avd_config(template: &str, w: u32, h: u32, density: u32) -> String {
    let lines = template.lines().filter(|l| !l.starts_with("skin.")).map(|l| match l.split_once('=').map(|(k, _)| k) {
        Some("hw.lcd.width") => format!("hw.lcd.width={w}"),
        Some("hw.lcd.height") => format!("hw.lcd.height={h}"),
        Some("hw.lcd.density") => format!("hw.lcd.density={density}"),
        _ => l.to_owned(),
    });
    lines.collect::<Vec<_>>().join("\n") + "\n"
}

/// Android's own counters -> JSON. Lines: /proc/stat's first, MemTotal, MemAvailable, the time used by the encoder of
/// the portal's own screen stream (taken off `busy`: a phone on a desk does not film itself; it was 3 of 6 cores),
/// then the app's statm and stat if it runs. (Time the speed limit takes stays in `busy`: it is taken in proportion
/// to what the phone's programs use, so with it `busy` is their share of the slower phone.)
fn parse_stats(text: &str) -> Option<String> {
    let mut lines = text.lines();
    let cpu: Vec<u64> = lines.next()?.split_whitespace().skip(1).filter_map(|v| v.parse().ok()).collect();
    let mut kb = || lines.next()?.split_whitespace().nth(1)?.parse::<u64>().ok();
    let (mem, free) = (kb()?, kb()?);
    let (total, idle) = (cpu.iter().sum::<u64>(), cpu.get(3)? + cpu.get(4)?);
    let field = |line: Option<&str>, i: usize| line.and_then(|l| l.split_whitespace().nth(i)?.parse::<u64>().ok()).unwrap_or(0);
    let codec = lines.next()?;
    let (statm, stat) = (lines.next(), lines.next());
    let (app, app_busy) = (field(statm, 1) * 4, field(stat, 13) + field(stat, 14));
    Some(format!("{{\"busy\":{},\"total\":{total},\"mem\":{mem},\"free\":{free},\"app\":{app},\"appBusy\":{app_busy}}}", (total - idle).saturating_sub(field(Some(codec), 1) + field(Some(codec), 2))))
}

struct Running {
    avd: String,
    port: u16,
    pid: u32,
    /// PC memory it really holds now, in MB.
    resident: i64,
    ram: u32,
    cores: u32,
}

/// The address a phone opens a dev server at. A route goes through the Android shell, so only plain paths are allowed.
fn link(port: u16, expo: bool, route: &str) -> Res<String> {
    let route = route.trim_start_matches('/');
    if !route.chars().all(|c| c.is_ascii_alphanumeric() || "/-_.".contains(c)) {
        return Err("Android routes can only use letters, numbers and / - _ .".into());
    }
    if !expo {
        return Ok(format!("http://127.0.0.1:{port}/{route}"));
    }
    let link = if route.is_empty() { String::new() } else { format!("/--/{route}") };
    Ok(format!("exp://127.0.0.1:{port}{link}"))
}

/// Turns a key press into an Android `input` command. Everything is validated because it reaches a shell.
fn input_command(q: &HashMap<String, String>) -> Res<String> {
    match q.get("kind").map(String::as_str) {
        Some("key") => match q.get("key").map_or("", String::as_str) {
            k @ ("BACK" | "HOME" | "APP_SWITCH" | "ENTER" | "DEL" | "TAB" | "DPAD_LEFT" | "DPAD_RIGHT" | "DPAD_UP" | "DPAD_DOWN") => {
                Ok(format!("input keyevent KEYCODE_{k}"))
            }
            _ => Err("unsupported key".into()),
        },
        // For agents: a tap or swipe in screen pixels, as a screenshot shows them.
        Some("tap") => Ok(format!("input tap {} {}", number(q, "x")?, number(q, "y")?)),
        Some("swipe") => Ok(format!(
            "input swipe {} {} {} {} {}",
            number(q, "x")?, number(q, "y")?, number(q, "x2")?, number(q, "y2")?, within(q, "ms", 50, 5000)?
        )),
        Some("text") => {
            let t = q.get("text").map_or("", String::as_str);
            if t.is_empty() || !t.chars().all(|c| c == ' ' || c.is_ascii_graphic()) {
                return Err("Android's input tool only types plain ASCII text".into());
            }
            Ok(format!("input text '{}'", t.replace('\'', "'\\''").replace(' ', "%s")))
        }
        _ => Err("unknown input".into()),
    }
}

impl Portal {
    /// The dev servers running now. Nothing is configured: they are found by their listening ports, and named after
    /// the folder their program runs in.
    fn servers(&self) -> Vec<Server> {
        let procs = host::procs();
        let mut found: Vec<Server> = Vec::new();
        for (port, pid) in host::listeners() {
            let Some(p) = procs.iter().find(|p| p.pid == pid) else { continue };
            let program = p.cmd.first().and_then(|c| Path::new(c).file_name()).map_or(String::new(), |f| f.to_string_lossy().to_lowercase());
            // Not the portal itself, nor the emulators and the helpers they run.
            let ours = pid == process::id() || program.trim_end_matches(".exe") == "adb" || ["qemu-system", "crashpad", "netsimd"].iter().any(|own| program.contains(own));
            if ours || port == PORT || port == PROXY || found.iter().any(|s| s.port == port) {
                continue;
            }
            // A dev server runs in its project's folder; tools that run from the home folder or the root are not one.
            let Some(dir) = p.cwd.as_ref().filter(|d| **d != self.home && d.parent().is_some()) else { continue };
            // A port that did not answer is asked again later: a server may listen before it is ready.
            let known = self.probed.lock().unwrap().get(&port).copied().filter(|(of, ok, when)| *of == pid && (*ok || when.elapsed() < Duration::from_secs(30)));
            let http = known.map_or_else(|| speaks_http(port), |k| k.1);
            if known.is_none() {
                self.probed.lock().unwrap().insert(port, (pid, http, Instant::now()));
            }
            if http {
                let folder = dir.file_name().map_or("server".into(), |f| f.to_string_lossy().into_owned());
                found.push(Server { name: format!("{folder} :{port}"), port, expo: p.cmd.iter().any(|a| a.contains("expo")) });
            }
        }
        found.sort_by_key(|s| s.port);
        found
    }

    fn avd_setting(&self, avd: &str, key: &str) -> Option<String> {
        let config = fs::read_to_string(self.home.join(format!(".android/avd/{avd}.avd/config.ini"))).ok()?;
        config.lines().find_map(|l| l.strip_prefix(key)?.strip_prefix('=')).map(str::to_owned)
    }

    /// The emulators that are running now, found by their processes. Nothing is remembered, so emulators started
    /// by an earlier portal are found too, and adding a phone never moves another one's port.
    fn running(&self) -> Vec<Running> {
        let mut found = Vec::new();
        for p in host::procs() {
            let Some((avd, port, ram, cores)) = emulator_args(&p.cmd.join("\0")) else { continue };
            let setting = |key| self.avd_setting(&avd, key).map_or(0, |v| megabytes(&v));
            let (ram, cores) = (if ram > 0 { ram } else { setting("hw.ramSize") }, if cores > 0 { cores } else { setting("hw.cpu.ncore") });
            found.push(Running { avd, port, pid: p.pid, resident: p.resident, ram, cores: cores.min(self.cores) });
        }
        found.sort_by_key(|r| r.port);
        found
    }

    fn port(&self, avd: &str) -> Res<u16> {
        self.running().iter().find(|r| r.avd == avd).map(|r| r.port).ok_or(format!("{avd} is not running"))
    }

    /// PC memory (MB) a new emulator may take: what is free now, less what running emulators were promised but have
    /// not touched yet, less a reserve for everything else.
    fn usable(&self, running: &[Running]) -> i64 {
        let promised: i64 = running.iter().map(|r| (i64::from(r.ram) - r.resident).max(0)).sum();
        host::memory().1 - promised - RESERVE_MB
    }

    fn adb(&self, port: u16) -> Command {
        let mut c = Command::new(self.sdk.join("platform-tools/adb"));
        c.args(["-s", &format!("emulator-{port}")]).stdin(Stdio::null());
        c
    }

    fn adb_run(&self, port: u16, args: &[&str]) -> Res<String> {
        let out = self.adb(port).args(args).output().map_err(|e| format!("adb: {e}"))?;
        let text = String::from_utf8_lossy(&out.stdout).trim().to_owned();
        if out.status.success() {
            return Ok(text);
        }
        Err(format!("adb {}: {text} {}", args[0], String::from_utf8_lossy(&out.stderr).trim()))
    }

    fn state(&self) -> String {
        let servers: Vec<String> = self
            .servers()
            .iter()
            .map(|s| format!("{{\"name\":{},\"port\":{},\"expo\":{}}}", json(&s.name), s.port, s.expo))
            .collect();
        let running = self.running();
        let avds: Vec<String> = running
            .iter()
            .map(|r| {
                let props = self.adb_run(r.port, &["shell", "getprop sys.boot_completed; getprop debug.simulacrum.quota"]).unwrap_or_default();
                let ready = props.lines().next() == Some("1");
                // A limit set inside Android is remembered there, as it outlives this program.
                let mut quota = if self.inside { props.lines().nth(1).and_then(|q| q.parse().ok()).unwrap_or(0) } else { cpu_quota(r.pid) };
                if let Some(wanted) = ready.then(|| self.quotas.lock().unwrap().remove(&r.avd)).flatten() {
                    let done = if self.inside { self.slow(r.port, wanted) } else { limit_cores(r.pid, wanted).map_err(|e| e.to_string()) };
                    match done {
                        Ok(()) if self.inside => quota = u64::from(wanted),
                        Ok(()) => quota = cpu_quota(r.pid),
                        Err(e) => eprintln!("Could not limit {}'s speed: {e}", r.avd),
                    }
                }
                let status = if ready { "ready" } else { "booting" };
                format!(
                    "{{\"name\":{},\"status\":\"{status}\",\"ram\":{},\"cores\":{},\"quota\":{quota}}}",
                    json(&r.avd), r.ram, r.cores
                )
            })
            .collect();
        let host = format!(
            "{{\"ram\":{},\"usable\":{},\"threads\":{},\"cores\":{},\"single\":{},\"multi\":{}}}",
            host::memory().0, self.usable(&running), self.threads, self.cores, self.score.0, self.score.1
        );
        // Empty anywhere but a Mac with Xcode.
        let ios: Vec<String> = simctl(&["list", "devices", "available"])
            .map_or(Vec::new(), |text| parse_simctl(&text))
            .iter()
            .map(|(name, udid, booted)| format!("{{\"name\":{},\"udid\":{},\"booted\":{booted}}}", json(name), json(udid)))
            .collect();
        format!("{{\"servers\":[{}],\"avds\":[{}],\"ios\":[{}],\"host\":{host}}}", servers.join(","), avds.join(","), ios.join(","))
    }

    /// Boots a phone with the memory, cores and speed limit asked for, creating its emulator the first time.
    fn start_emulator(&self, q: &HashMap<String, String>) -> Res<()> {
        let avd = q.get("avd").map_or("", String::as_str);
        if avd.is_empty() || avd.len() > 40 || !avd.bytes().all(|b| b.is_ascii_lowercase() || b.is_ascii_digit() || b == b'_') {
            return Err("bad avd".into());
        }
        let _one_at_a_time = self.booting.lock().unwrap(); // two boots must not take the same port or the same memory
        let running = self.running();
        if running.iter().any(|r| r.avd == avd) {
            return Ok(());
        }
        let (ram, cores) = (within(q, "ram", 1024, 65536)?, within(q, "cores", 1, 64)?.min(self.cores));
        let quota = match within(q, "quota", 0, 100)? {
            0 => 0,
            percent => percent.max(5), // the kernel's smallest slice of the 20 ms period used
        };
        let scoped = quota > 0 && !self.inside;
        let (need, usable) = (i64::from(ram) + OVERHEAD_MB, self.usable(&running));
        if need > usable {
            let gb = |mb: i64| format!("{:.1} GB", mb.max(0) as f64 / 1024.0);
            return Err(format!(
                "Not booted: this phone needs {} of PC memory ({} for the phone and 1 GB for the emulator), and {} is free for emulators. Shut another phone down, or turn off Real RAM and CPU.",
                gb(need), gb(ram.into()), gb(usable)
            ));
        }
        self.ensure_avd(avd, within(q, "w", 240, 4000)?, within(q, "h", 240, 4000)?, within(q, "density", 100, 800)?)?;
        // adb only looks for emulators on these 16 ports.
        let port = (0..16)
            .map(|i| EMULATOR_BASE + 2 * i)
            .find(|p| running.iter().all(|r| r.port != *p) && TcpStream::connect(("127.0.0.1", *p)).is_err())
            .ok_or("16 emulators are already running")?;
        let emulator = self.sdk.join("emulator/emulator");
        // Its own control group, handed to us by systemd, so its cores can be limited once Android has booted.
        let mut command = if scoped { Command::new("systemd-run") } else { Command::new(&emulator) };
        if scoped {
            command.args(["--user", "--scope", "--collect", "--quiet", "-p", "Delegate=yes", &format!("--unit=simulacrum-{avd}"), "--"]).arg(&emulator);
        }
        let mut child = command
            .args(["-avd", avd, "-port", &port.to_string(), "-memory", &ram.to_string(), "-cores", &cores.to_string()])
            // The PC's graphics chip draws the phones. Left to choose, the emulator distrusts this PC's driver and draws
            // in software, which took 9 processor threads for one phone. SIMULACRUM_GPU=auto goes back to that.
            .args(["-no-window", "-no-audio", "-no-boot-anim", "-gpu", &env::var("SIMULACRUM_GPU").unwrap_or("host".into())])
            .env("ANDROID_HOME", &self.sdk)
            .stdin(Stdio::null())
            .spawn()
            .map_err(|e| format!("Could not start the emulator: {e}"))?;
        thread::spawn(move || child.wait());
        for _ in 0..100 {
            if self.running().iter().any(|r| r.avd == avd) {
                let mut quotas = self.quotas.lock().unwrap();
                // Inside Android even "no limit" is set once booted: a phone that was shut down slowed wakes up slowed.
                if quota > 0 || self.inside { quotas.insert(avd.into(), quota) } else { quotas.remove(avd) };
                return Ok(());
            }
            thread::sleep(Duration::from_millis(100));
        }
        Err("The emulator did not start. Simulacrum's terminal shows why.".into())
    }

    fn ensure_avd(&self, avd: &str, w: u32, h: u32, density: u32) -> Res<()> {
        let dir = self.home.join(".android/avd");
        let (ini, home) = (dir.join(format!("{avd}.ini")), dir.join(format!("{avd}.avd")));
        if ini.exists() {
            return Ok(());
        }
        let read = |file: &str| fs::read_to_string(dir.join(file)).map_err(|_| "Run ./setup-android.sh once first".to_owned());
        let (template, pointer) = (read("pixel_8.avd/config.ini")?, read("pixel_8.ini")?);
        let write = |path: PathBuf, text: String| fs::write(path, text).map_err(|e| format!("Could not create the emulator: {e}"));
        fs::create_dir_all(&home).map_err(|e| format!("Could not create the emulator: {e}"))?;
        write(home.join("config.ini"), avd_config(&template, w, h, density))?;
        write(ini, pointer.replace("pixel_8", avd))
    }

    /// Changes the size of the Android screen while it runs, as a folding phone does. 0 puts the emulator's own back.
    fn resize(&self, q: &HashMap<String, String>) -> Res<()> {
        let port = self.port(q.get("avd").map_or("", String::as_str))?;
        let size = match number(q, "w")? {
            0 => "reset".to_owned(),
            _ => format!("{}x{}", within(q, "w", 240, 4000)?, within(q, "h", 240, 4000)?),
        };
        self.adb_run(port, &["shell", "wm", "size", &size]).map(drop)
    }

    /// Sets or lifts (0) a phone's speed limit from inside Android.
    fn slow(&self, port: u16, percent: u32) -> Res<()> {
        // Through the shell's input, so the script needs no quoting.
        let mut child = self.adb(port).arg("shell").stdin(Stdio::piped()).stdout(Stdio::piped()).stderr(Stdio::null()).spawn().map_err(|e| format!("adb: {e}"))?;
        let sent = child.stdin.take().ok_or("adb has no stdin")?.write_all(speed_commands(percent).as_bytes());
        let out = child.wait_with_output().map_err(|e| format!("adb: {e}"))?;
        if sent.is_ok() && (percent == 0 || String::from_utf8_lossy(&out.stdout).contains("slowed")) {
            return Ok(());
        }
        Err("Android would not start the speed limit. It needs root inside the emulator, which google_apis images give and Play Store images do not.".into())
    }

    fn stats(&self, avd: &str) -> Res<String> {
        let read = format!(
            "head -1 /proc/stat; grep -E '^Mem(Total|Available)' /proc/meminfo; c=$(pidof media.swcodec); echo codec $([ -n \"$c\" ] && cut -d' ' -f14,15 /proc/$c/stat); p=$(pidof {EXPO_GO} | cut -d' ' -f1); [ -n \"$p\" ] && cat /proc/$p/statm /proc/$p/stat"
        );
        let text = self.adb(self.port(avd)?).args(["shell", &read]).output().map_err(|e| format!("adb: {e}"))?;
        parse_stats(&String::from_utf8_lossy(&text.stdout)).ok_or("Android gave no figures".into())
    }

    /// Streams the app's JavaScript errors as they happen, one per line; `recent` sends the last 200 and ends.
    fn log(&self, mut s: TcpStream, avd: &str, recent: bool) -> io::Result<()> {
        let port = match self.port(avd) {
            Ok(p) => p,
            Err(e) => return reply(&mut s, "400 Bad Request", "text/plain", &e),
        };
        write!(s, "HTTP/1.1 200 OK\r\nContent-Type: text/plain; charset=utf-8\r\nCache-Control: no-store\r\nConnection: close\r\n\r\n")?;
        let mut child =
            self.adb(port).args(["logcat", "-v", "raw", "ReactNativeJS:E", "*:S"]).args(if recent { &["-d", "-t", "200"][..] } else { &["-T", "1"] }).stdout(Stdio::piped()).spawn()?;
        let sent = io::copy(child.stdout.as_mut().unwrap(), &mut s);
        let _ = child.kill();
        let _ = child.wait();
        sent.map(drop)
    }

    fn stop_emulator(&self, avd: &str) -> Res<()> {
        self.shells.lock().unwrap().remove(avd);
        self.consoles.lock().unwrap().remove(avd);
        let port = self.port(avd)?;
        if self.inside {
            let _ = self.slow(port, 0); // or the phone's saved state would hold the limit
        }
        self.adb_run(port, &["emu", "kill"]).map(drop)
    }

    /// A screenshot as a PNG, in the screen's own pixels.
    fn shot(&self, mut s: TcpStream, avd: &str) -> io::Result<()> {
        let png = self.port(avd).and_then(|p| self.adb(p).args(["exec-out", "screencap", "-p"]).output().map_err(|e| format!("adb: {e}")));
        match png {
            Ok(out) if out.stdout.starts_with(b"\x89PNG") => send_png(s, &out.stdout),
            Ok(_) => reply(&mut s, "400 Bad Request", "text/plain", "Android gave no picture"),
            Err(e) => reply(&mut s, "400 Bad Request", "text/plain", &e),
        }
    }

    fn open_app(&self, avd: &str, server: u16, route: &str) -> Res<()> {
        let port = self.port(avd)?;
        let expo = self.servers().iter().find(|s| s.port == server).ok_or("That dev server is not running")?.expo;
        let url = link(server, expo, route)?;
        if expo && self.adb_run(port, &["shell", "pm", "path", EXPO_GO]).is_err() {
            let apk = concat!(env!("CARGO_MANIFEST_DIR"), "/expo-go.apk");
            self.adb_run(port, &["install", "-r", apk])?;
        }
        let tcp = format!("tcp:{server}");
        self.adb_run(port, &["reverse", &tcp, &tcp])?;
        let mut start = vec!["shell", "am", "start", "-a", "android.intent.action.VIEW", "-d", &url];
        start.extend(expo.then_some(EXPO_GO)); // any other server opens in the phone's browser
        self.adb_run(port, &start).map(drop)
    }

    /// Keeps one adb shell open per device, because starting adb for every tap is slow.
    fn shell(&self, avd: &str, command: &str) -> Res<()> {
        let mut shells = self.shells.lock().unwrap();
        for _ in 0..2 {
            if !shells.contains_key(avd) {
                let mut child = self
                    .adb(self.port(avd)?)
                    .arg("shell")
                    .stdin(Stdio::piped())
                    .stdout(Stdio::null())
                    .spawn()
                    .map_err(|e| format!("adb: {e}"))?;
                shells.insert(avd.into(), child.stdin.take().ok_or("adb has no stdin")?);
                thread::spawn(move || child.wait());
            }
            if writeln!(shells.get_mut(avd).unwrap(), "{command}").is_ok() {
                return Ok(());
            }
            shells.remove(avd); // the device restarted: reconnect once
        }
        Err("The device is not responding".into())
    }

    /// Keeps the emulator's console open for touches: `adb shell input` takes about 120 ms each, too slow to drag.
    fn console(&self, avd: &str, command: &str) -> Res<()> {
        let mut consoles = self.consoles.lock().unwrap();
        for _ in 0..2 {
            if !consoles.contains_key(avd) {
                let connect = |port| -> io::Result<TcpStream> {
                    let token = fs::read_to_string(self.home.join(".emulator_console_auth_token"))?;
                    let mut s = TcpStream::connect(("127.0.0.1", port))?;
                    s.set_nodelay(true)?;
                    writeln!(s, "auth {}", token.trim())?;
                    let mut replies = s.try_clone()?;
                    thread::spawn(move || io::copy(&mut replies, &mut io::sink()));
                    Ok(s)
                };
                let s = connect(self.port(avd)?).map_err(|e| format!("Emulator console: {e}"))?;
                consoles.insert(avd.into(), s);
            }
            if consoles.get_mut(avd).unwrap().write_all(format!("{command}\n").as_bytes()).is_ok() {
                return Ok(());
            }
            consoles.remove(avd); // the device restarted: reconnect once
        }
        Err("The device is not responding".into())
    }

    /// Streams the emulator screen as raw H.264, which the page decodes with WebCodecs.
    fn screen(&self, mut s: TcpStream, avd: &str) -> io::Result<()> {
        let size = self.port(avd).and_then(|p| Ok((p, self.adb_run(p, &["shell", "wm", "size"])?)));
        // The last line is the size in use; the first is the emulator's own, which differs while a phone is unfolded.
        let last = |line: Option<&str>| line.and_then(|l| l.rsplit(' ').next()).unwrap_or("").to_owned();
        let (port, size, physical) = match size {
            Ok((p, text)) => (p, last(text.lines().last()), last(text.lines().next())),
            Err(e) => return reply(&mut s, "400 Bad Request", "text/plain", &e),
        };
        // Half resolution: the emulator encodes in software, and this doubles the frame rate.
        let video = size
            .split_once('x')
            .and_then(|(w, h)| Some((w.parse::<u32>().ok()?, h.parse::<u32>().ok()?)))
            .map(|(w, h)| format!("--size={}x{}", w / 4 * 2, h / 4 * 2));
        write!(s, "HTTP/1.1 200 OK\r\nContent-Type: video/h264\r\nX-Size: {size}\r\nX-Physical: {physical}\r\nCache-Control: no-store\r\nConnection: close\r\n\r\n")?;
        // screenrecord stops itself after 3 minutes, so keep starting it until the page or device goes away.
        loop {
            let mut child = self
                .adb(port)
                .args(["exec-out", "screenrecord", "--output-format=h264", "--bit-rate", "8M"])
                .args(&video)
                .arg("-")
                .stdout(Stdio::piped())
                .spawn()?;
            let sent = io::copy(child.stdout.as_mut().unwrap(), &mut s);
            let _ = child.kill();
            let _ = child.wait();
            if sent? == 0 {
                return Ok(());
            }
            thread::sleep(Duration::from_millis(100));
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn q(pairs: &[(&str, &str)]) -> HashMap<String, String> {
        pairs.iter().map(|(k, v)| (k.to_string(), v.to_string())).collect()
    }

    #[test]
    fn input_cannot_escape_the_shell() {
        let text = |t| input_command(&q(&[("kind", "text"), ("text", t)]));
        assert_eq!(text("a b").unwrap(), "input text 'a%sb'");
        assert_eq!(text("x'; reboot '").unwrap(), r"input text 'x'\'';%sreboot%s'\'''");
        assert!(text("a\nreboot").is_err());
        assert!(input_command(&q(&[("kind", "key"), ("key", "HOME; reboot")])).is_err());
        assert!(touch_command(&q(&[("x", "1;kill"), ("y", "2"), ("down", "1")])).is_err());
        assert_eq!(touch_command(&q(&[("x", "1"), ("y", "2"), ("down", "1")])).unwrap(), "event mouse 1 2 0 1");
        assert_eq!(link(8191, true, "/store/1").unwrap(), "exp://127.0.0.1:8191/--/store/1");
        assert_eq!(link(8191, true, "/").unwrap(), "exp://127.0.0.1:8191");
        assert_eq!(link(5173, false, "/store/1").unwrap(), "http://127.0.0.1:5173/store/1");
        assert!(link(8191, true, "a;reboot").is_err() && link(5173, false, "a;reboot").is_err());
        let tap = |x| input_command(&q(&[("kind", "tap"), ("x", x), ("y", "20")]));
        assert_eq!(tap("10").unwrap(), "input tap 10 20");
        assert!(tap("10; reboot").is_err());
        let swipe = q(&[("kind", "swipe"), ("x", "1"), ("y", "2"), ("x2", "3"), ("y2", "4"), ("ms", "300")]);
        assert_eq!(input_command(&swipe).unwrap(), "input swipe 1 2 3 4 300");
    }

    #[test]
    fn only_local_pages_are_allowed() {
        let head = |host: &str, origin: &str| Head {
            method: "POST".into(),
            target: "/".into(),
            headers: vec![("Host".into(), host.into()), ("Origin".into(), origin.into())],
            rest: vec![],
        };
        let portal = |h: &str| h == "localhost:4000";
        assert!(head("localhost:4000", "http://localhost:4000").is_local(portal));
        assert!(!head("localhost:4000", "https://evil.example").is_local(portal));
        assert!(!head("evil.example:4000", "").is_local(portal));
        // Previews have their own addresses, which name the dev server's port.
        assert_eq!(preview_port("iphone-17.8081.localhost:4001"), Some(8081));
        let preview = |h: &str| preview_port(h).is_some();
        assert!(head("iphone-17.8081.localhost:4001", "http://iphone-17.8081.localhost:4001").is_local(preview));
        assert!(!head("iphone-17.8081.localhost:4001", "https://evil.example").is_local(preview));
        for bad in ["iphone-17.8081.localhost:4000", "localhost.evil.example:4001", "a.b.8081.localhost:4001", "8081.localhost:4001", "a.99999.localhost:4001"] {
            assert_eq!(preview_port(bad), None, "{bad}");
        }
    }

    #[test]
    fn listening_ports_are_read() {
        let table = "  sl  local_address rem_address   st tx_queue rx_queue tr tm->when retrnsmt   uid  timeout inode
   0: 00000000:1F91 00000000:0000 0A 00000000:00000000 00:00000000 00000000  1000        0 5512 1 0000 100 0 0 10 0
   1: 0100007F:1538 00000000:0000 0A 00000000:00000000 00:00000000 00000000   999        0 77 1 0000 100 0 0 10 0
   2: 0100007F:9C40 0100007F:1F91 01 00000000:00000000 00:00000000 00000000  1000        0 88 1 0000 100 0 0 10 0";
        assert_eq!(host::listening(table, 1000), vec![(8081, 5512)]); // not another user's, and not a connection
        let lsof = "p412\nn*:8081\nn[::1]:5173\np977\nn127.0.0.1:3000\n";
        assert_eq!(host::parse_lsof(lsof), vec![(8081, 412), (5173, 412), (3000, 977)]);
        let netstat = "\r\nActive Connections\r\n\r\n  Proto  Local Address          Foreign Address        State           PID\r\n  TCP    0.0.0.0:8081           0.0.0.0:0              LISTENING       4120\r\n  TCP    [::1]:5173             [::]:0                 ABHÖREN         77\r\n  TCP    127.0.0.1:50211        127.0.0.1:8081         ESTABLISHED     900\r\n";
        assert_eq!(host::parse_netstat(netstat), vec![(8081, 4120), (5173, 77)]);
        // The real thing: this test's own listening port is found, with this program as its owner.
        let mine = TcpListener::bind(("127.0.0.1", 0)).unwrap();
        let port = mine.local_addr().unwrap().port();
        assert!(host::listeners().contains(&(port, process::id())));
        let me = host::procs().into_iter().find(|p| p.pid == process::id()).unwrap();
        assert_eq!(host::procs().iter().filter(|p| p.cmd == me.cmd).count(), 1); // its threads are not listed as programs
        assert!(me.cwd.is_some() && !me.cmd.is_empty() && me.resident > 0);
        assert!(host::memory().0 > host::memory().1 && host::memory().1 > 0 && host::cores() > 0);
    }

    #[test]
    fn ios_simulators_are_read() {
        let list = "== Devices ==\n-- iOS 18.6 --\n    iPhone 17 Pro (11111111-2222-3333-4444-555555555555) (Booted) \n    iPad mini (A17 Pro) (AAAAAAAA-2222-3333-4444-555555555555) (Shutdown) \n-- iOS 26.0 --\n    iPhone 17 Pro (99999999-2222-3333-4444-555555555555) (Shutdown) \n    iPhone Air (BBBBBBBB-2222-3333-4444-555555555555) (Shutdown) \n    Broken (not-a-udid) (Shutdown)\n";
        let sims = parse_simctl(list);
        assert_eq!(sims.len(), 3);
        assert_eq!(sims[0], ("iPhone 17 Pro".into(), "11111111-2222-3333-4444-555555555555".into(), true)); // the booted one wins
        assert_eq!(sims[1].0, "iPad mini (A17 Pro)");
        assert!(udid(&q(&[("udid", "x; reboot")])).is_err() && ios_input(&q(&[("kind", "tap"), ("x", "1;"), ("y", "2"), ("udid", "11111111-2222-3333-4444-555555555555")])).is_err());
    }

    #[test]
    fn script_goes_into_html_only() {
        let html = b"HTTP/1.1 200 OK\r\nContent-Type: text/html\r\nContent-Length: 13\r\n\r\n<head></head>".to_vec();
        let out = String::from_utf8(inject(html)).unwrap();
        let (head, body) = out.split_once("\r\n\r\n").unwrap();
        assert!(body.starts_with("<head><script>"));
        assert!(head.ends_with(&format!("Content-Length: {}", body.len())));
        let js = b"HTTP/1.1 200 OK\r\nContent-Type: text/javascript\r\n\r\n<head>".to_vec();
        assert_eq!(inject(js.clone()), js);
    }

    #[test]
    fn emulators_are_read_and_made_correctly() {
        let line = "/sdk/qemu-system-x86_64-headless\0-avd\0galaxy_s21\0-port\05560\0-memory\08192\0-cores\08";
        assert_eq!(emulator_args(line), Some(("galaxy_s21".into(), 5560, 8192, 8)));
        assert_eq!(emulator_args("/sdk/qemu-system-x86_64\0-avd\0old\0-port\05554"), Some(("old".into(), 5554, 0, 0)));
        assert_eq!(emulator_args("bash\0-avd\0x\0-port\05554"), None);
        assert_eq!((megabytes("2G"), megabytes("2048"), megabytes("1536M")), (2048, 2048, 1536));
        let made = avd_config("hw.lcd.width=1\nskin.name=pixel_8\nhw.lcd.density=2\nhw.ramSize=2G", 1080, 2400, 480);
        assert_eq!(made, "hw.lcd.width=1080\nhw.lcd.density=480\nhw.ramSize=2G\n");
    }

    #[test]
    fn load_and_conditions_cannot_escape_the_shell() {
        let load = load_command(&q(&[("cpu", "2"), ("ram", "1")])).unwrap();
        assert_eq!(load.matches("while :").count(), 2);
        assert!(load.contains("print int($2 * 1 / 100 / 32768)") && load.contains("while [ \\$i -lt $n ]; do dd if=/dev/urandom bs=32M count=1"));
        assert!(load_command(&q(&[("cpu", "2; reboot"), ("ram", "1")])).is_err());
        let set = |net, lat| conditions(&q(&[("dark", "1"), ("font", "130"), ("net", net), ("lat", lat), ("lon", "28.2")]));
        let (shell, console) = set("umts", "-25.7").unwrap();
        assert_eq!(shell, "cmd uimode night yes; settings put system font_scale 1.30");
        assert_eq!(console, "network speed umts\nnetwork delay umts\ngeo fix 28.2 -25.7");
        assert!(set("full\nkill", "0").is_err());
        assert!(set("full", "1\nkill").is_err());
    }

    #[test]
    fn android_figures_are_read() {
        let text = "cpu  100 0 50 800 50 0 0 0 0 0\nMemTotal: 8000 kB\nMemAvailable: 3000 kB\ncodec 20 10\n9 2500 3\n77 (app) S 1 2 3 4 5 6 7 8 9 10 30 12 0";
        assert_eq!(parse_stats(text).unwrap(), r#"{"busy":120,"total":1000,"mem":8000,"free":3000,"app":10000,"appBusy":42}"#);
        assert!(parse_stats("cpu  1 2 3 4 5\nMemTotal: 8 kB\nMemAvailable: 3 kB\ncodec\n").unwrap().ends_with(r#""app":0,"appBusy":0}"#));
    }

    #[test]
    fn speed_limit_is_set_inside_android() {
        assert!(speed_commands(0).contains("pkill") && !speed_commands(0).contains("chrt"));
        let c = speed_commands(40); // 60% of each 12.5 ms is 7.5 ms
        assert!(c.contains("sh $f.sh $c 7500 ") && c.contains("quota 40 && echo slowed"));
        assert!(SPEED.ends_with('\n') && !SPEED.lines().any(|l| l == "END")); // it is sent as a here-document
    }

    #[test]
    fn urls_decode() {
        assert_eq!(decode("My%20Mobile+App%"), "My Mobile App%");
    }
}
