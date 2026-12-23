//! What differs between Linux, macOS and Windows: the programs that run, the ports they listen on, and memory.
use std::path::PathBuf;
use sysinfo::{MemoryRefreshKind, ProcessRefreshKind, ProcessesToUpdate, System, UpdateKind};

/// A running program. `cwd` is unknown for other users' programs.
pub struct Proc {
    pub pid: u32,
    pub cmd: Vec<String>,
    pub cwd: Option<PathBuf>,
    /// Memory it really holds now, in MB.
    pub resident: i64,
}

pub fn procs() -> Vec<Proc> {
    let Ok(mut sys) = System::new() else { return Vec::new() };
    let kind = ProcessRefreshKind::nothing().with_cmd(UpdateKind::Always).with_cwd(UpdateKind::Always).with_memory();
    sys.refresh_processes_specifics(ProcessesToUpdate::All, true, kind);
    let proc = |p: &sysinfo::Process| Proc {
        pid: p.pid().as_u32(),
        cmd: p.cmd().iter().map(|a| a.to_string_lossy().into_owned()).collect(),
        cwd: p.cwd().map(PathBuf::from),
        resident: (p.memory() >> 20) as i64,
    };
    // On Linux every thread is listed as a program too: an emulator was counted 130 times.
    sys.processes().values().filter(|p| p.thread_kind().is_none()).map(proc).collect()
}

/// This PC's memory in MB: (all of it, what is free for programs now).
pub fn memory() -> (i64, i64) {
    let Ok(mut sys) = System::new() else { return (0, 0) };
    sys.refresh_memory_specifics(MemoryRefreshKind::nothing().with_ram());
    ((sys.total_memory() >> 20) as i64, (sys.available_memory() >> 20) as i64)
}

/// Physical cores: the emulator gives a phone no more than this many.
pub fn cores() -> u32 {
    System::physical_core_count().map_or(4, |n| n as u32)
}

/// Every TCP port a program listens on, with that program: (port, pid). Only this user's programs on Linux and macOS.
#[cfg(target_os = "linux")]
pub fn listeners() -> Vec<(u16, u32)> {
    use std::collections::HashMap;
    use std::fs;
    use std::os::unix::fs::MetadataExt;
    let uid = fs::metadata("/proc/self").map_or(0, |m| m.uid());
    let sockets: HashMap<u64, u16> = ["/proc/net/tcp", "/proc/net/tcp6"]
        .iter()
        .flat_map(|file| listening(&fs::read_to_string(file).unwrap_or_default(), uid))
        .map(|(port, socket)| (socket, port))
        .collect();
    let mut found = Vec::new();
    for entry in fs::read_dir("/proc").into_iter().flatten().flatten() {
        let Some(pid) = entry.file_name().to_str().and_then(|n| n.parse::<u32>().ok()) else { continue };
        for fd in fs::read_dir(entry.path().join("fd")).into_iter().flatten().flatten() {
            let link = fs::read_link(fd.path()).unwrap_or_default();
            let socket = link.to_str().and_then(|l| l.strip_prefix("socket:[")?.strip_suffix(']')?.parse::<u64>().ok());
            found.extend(socket.and_then(|s| sockets.get(&s)).map(|port| (*port, pid)));
        }
    }
    found
}

#[cfg(target_os = "macos")]
pub fn listeners() -> Vec<(u16, u32)> {
    let out = std::process::Command::new("lsof").args(["-nP", "-iTCP", "-sTCP:LISTEN", "-Fpn"]).output();
    out.map_or(Vec::new(), |o| parse_lsof(&String::from_utf8_lossy(&o.stdout)))
}

#[cfg(windows)]
pub fn listeners() -> Vec<(u16, u32)> {
    let out = std::process::Command::new("netstat").args(["-ano", "-p", "TCP"]).output();
    let v6 = std::process::Command::new("netstat").args(["-ano", "-p", "TCPv6"]).output();
    [out, v6].into_iter().flatten().flat_map(|o| parse_netstat(&String::from_utf8_lossy(&o.stdout))).collect()
}

/// This user's listening sockets in Linux's /proc/net/tcp or tcp6: (port, socket number).
#[cfg_attr(not(target_os = "linux"), allow(dead_code))]
pub fn listening(table: &str, uid: u32) -> Vec<(u16, u64)> {
    let row = |l: &str| {
        let f: Vec<&str> = l.split_whitespace().collect();
        if *f.get(3)? != "0A" || f.get(7)?.parse::<u32>().ok()? != uid {
            return None;
        }
        Some((u16::from_str_radix(f[1].rsplit(':').next()?, 16).ok()?, f.get(9)?.parse().ok()?))
    };
    table.lines().filter_map(row).collect()
}

/// `lsof -Fpn` on macOS: a "p<pid>" line, then an "n<address>:<port>" line for each of its sockets.
#[cfg_attr(not(target_os = "macos"), allow(dead_code))]
pub fn parse_lsof(text: &str) -> Vec<(u16, u32)> {
    let (mut pid, mut found) = (0, Vec::new());
    for line in text.lines() {
        if let Some(p) = line.strip_prefix('p') {
            pid = p.parse().unwrap_or(0);
        } else if let Some(port) = line.strip_prefix('n').and_then(|n| n.rsplit(':').next()?.parse().ok()) {
            found.push((port, pid));
        }
    }
    found
}

/// `netstat -ano` on Windows: "TCP  0.0.0.0:8081  0.0.0.0:0  LISTENING  1234". The state word is translated on
/// non-English Windows, so a listening row is known by its far end, which is port 0.
#[cfg_attr(not(windows), allow(dead_code))]
pub fn parse_netstat(text: &str) -> Vec<(u16, u32)> {
    let row = |l: &str| {
        let f: Vec<&str> = l.split_whitespace().collect();
        (f.len() == 5 && f[0] == "TCP" && f[2].ends_with(":0")).then(|| Some((f[1].rsplit(':').next()?.parse().ok()?, f[4].parse().ok()?)))?
    };
    text.lines().filter_map(row).collect()
}
