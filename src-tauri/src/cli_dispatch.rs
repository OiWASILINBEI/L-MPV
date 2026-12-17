//! CLI dispatch: secondary-instance forwarding and post-setup startup routing.
//!
//! Moved out of `lib.rs` without behavior changes; `run()` keeps builder
//! wiring and delegates here for window lifecycle decisions.

use crate::app_icon;
use crate::commands::{self, PlayerState};
use crate::liquid_glass;
use crate::logging;
use crate::mediainfo;
use crate::updater;
use crate::analytics;
use tauri::Manager;
use serde::Serialize;

/// mpv command-line options (whitelist) passed by external callers such as the URL scheme handler.
#[derive(Debug, Clone, Default, Serialize, serde::Deserialize)]
#[serde(default)]
pub struct MpvCliOptions {
    /// External audio files (`--audio-file`, repeatable).
    pub audio_files: Vec<String>,
    /// External subtitle files (`--sub-file`, repeatable).
    pub sub_files: Vec<String>,
    /// Combined HTTP header fields (`--http-header-fields`, e.g. Referer / Cookie / Origin).
    pub http_header_fields: Option<String>,
    /// Network proxy (`--http-proxy`).
    pub http_proxy: Option<String>,
    /// yt-dlp format (`--ytdl-format`).
    pub ytdl_format: Option<String>,
    /// Combined yt-dlp raw options (`--ytdl-raw-options`).
    pub ytdl_raw_options: Option<String>,
    /// Script options (`--script-opts`).
    pub script_opts: Option<String>,
    /// Forced media title (`--force-media-title`).
    pub force_media_title: Option<String>,
    /// Playback start position in seconds (`--start`).
    pub start: Option<f64>,
}

/// Payload of the `open-file-cli` event for secondary-instance forwarding.
#[derive(Debug, Clone, Serialize)]
pub struct OpenFileCliPayload {
    /// File path or URL to open.
    pub path: String,
    /// mpv options passed with the command line.
    pub options: MpvCliOptions,
}

/// Result of parsing command-line arguments on launch or secondary invocation.
#[derive(Debug, Clone, Default)]
pub struct ParsedCliArgs {
    /// Path to the media file, if provided in the arguments.
    pub file_path: Option<String>,
    /// Flag to open the MediaInfo window (`--mediainfo`, `-mediainfo`, `/mediainfo`).
    pub open_mediainfo: bool,
    /// Whitelisted mpv options passed with the command line.
    pub mpv: MpvCliOptions,
}

/// Parses `--start` values: plain seconds (`123.5`) or `HH:MM:SS` / `MM:SS`.
fn parse_start_seconds(raw: &str) -> Option<f64> {
    let raw = raw.trim().trim_matches('"');
    if let Ok(value) = raw.parse::<f64>() {
        return Some(value.max(0.0));
    }
    let parts: Vec<&str> = raw.split(':').collect();
    let seconds = match parts.as_slice() {
        [h, m, s] => {
            h.parse::<f64>().ok()? * 3600.0
                + m.parse::<f64>().ok()? * 60.0
                + s.parse::<f64>().ok()?
        }
        [m, s] => m.parse::<f64>().ok()? * 60.0 + s.parse::<f64>().ok()?,
        _ => return None,
    };
    Some(seconds.max(0.0))
}

/// Universal command-line argument parser with the mpv option whitelist.
pub fn parse_cli_args<I: IntoIterator<Item = String>>(args: I) -> ParsedCliArgs {
    let mut file_path = None;
    let mut open_mediainfo = false;
    let mut mpv = MpvCliOptions::default();
    let mut headers: Vec<String> = Vec::new();
    let mut ytdl_raw: Vec<String> = Vec::new();

    for arg in args.into_iter().skip(1) {
        let lower = arg.to_lowercase();
        if lower == "--mediainfo" || lower == "-mediainfo" || lower == "/mediainfo" {
            open_mediainfo = true;
            continue;
        }
        // Supported mpv options: --name=value. Unknown options are ignored.
        if let Some(rest) = arg.strip_prefix("--").or_else(|| arg.strip_prefix('-')) {
            let (name, value) = match rest.split_once('=') {
                Some((n, v)) => (n.to_lowercase(), v.trim_matches('"').to_string()),
                None => (rest.to_lowercase(), String::new()),
            };
            if value.is_empty() {
                continue;
            }
            match name.as_str() {
                "audio-file" => mpv.audio_files.push(value),
                "sub-file" => mpv.sub_files.push(value),
                "http-header-fields" => headers.push(value),
                "http-proxy" => mpv.http_proxy = Some(value),
                "ytdl-format" => mpv.ytdl_format = Some(value),
                "ytdl-raw-options" => ytdl_raw.push(value),
                "script-opts" => mpv.script_opts = Some(value),
                "force-media-title" => mpv.force_media_title = Some(value),
                "start" => mpv.start = parse_start_seconds(&value),
                _ => {}
            }
            continue;
        }
        if !arg.starts_with('/') && file_path.is_none() {
            file_path = Some(arg);
        }
    }

    if !headers.is_empty() {
        mpv.http_header_fields = Some(headers.join(","));
    }
    if !ytdl_raw.is_empty() {
        mpv.ytdl_raw_options = Some(ytdl_raw.join(","));
    }

    ParsedCliArgs {
        file_path,
        open_mediainfo,
        mpv,
    }
}

/// Handles `--register-context-menu` / `--unregister-context-menu` early exits.
/// Returns true when a flag matched and the process should exit.
pub fn run_context_menu_cli_command(raw_args: &[String]) -> bool {
    use crate::system_integration;
    if raw_args.iter().any(|a| a == "--register-context-menu") {
        match system_integration::register_explorer_context_menu(None) {
            Ok(logs) => {
                for log in logs {
                    println!("{}", log);
                }
            }
            Err(e) => eprintln!("[ERROR] {}", e),
        }
        return true;
    }
    if raw_args.iter().any(|a| a == "--unregister-context-menu") {
        match system_integration::unregister_explorer_context_menu(None) {
            Ok(logs) => {
                for log in logs {
                    println!("{}", log);
                }
            }
            Err(e) => eprintln!("[ERROR] {}", e),
        }
        return true;
    }
    false
}

/// Forwards secondary launches to the running instance (single-instance mode).
pub fn handle_secondary_instance(
    app: &tauri::AppHandle,
    args: Vec<String>,
    _cwd: String,
) {
    use tauri::Emitter;
    use tauri::Manager;
    let cli = parse_cli_args(args);
    if let Some(ref path) = cli.file_path {
        if cli.open_mediainfo {
            let app = app.clone();
            let path = path.clone();
            tauri::async_runtime::spawn(async move {
                let _ = mediainfo::open_or_update_mediainfo_window(&app, &path);
            });
        } else {
            let payload = OpenFileCliPayload {
                path: path.clone(),
                options: cli.mpv.clone(),
            };
            let _ = app.emit("open-file-cli", payload);
            if let Some(window) = app.get_webview_window("main") {
                let _ = window.show();
                let _ = window.unminimize();
                let _ = window.set_focus();
                app_icon::apply_app_icon_to_window(&window, app_icon::get_saved_app_icon_variant());
            }
        }
    } else {
        // Secondary launch without a file: show and focus the main window
        if let Some(window) = app.get_webview_window("main") {
            let _ = window.show();
            let _ = window.unminimize();
            let _ = window.set_focus();
            app_icon::apply_app_icon_to_window(&window, app_icon::get_saved_app_icon_variant());
        }
    }
}

/// Routes startup after window setup: analytics launch ping, Liquid Glass
/// prewarm, standalone MediaInfo, CLI file, post-update resume, or idle.
pub fn dispatch_cli_after_setup(
    app: &tauri::AppHandle,
    resume_exe_dir: &std::path::Path,
    initial_glass_theme: bool,
) -> Result<(), std::io::Error> {
    let cli = crate::startup_profiler::measure("cli_parse_second", || {
        parse_cli_args(std::env::args())
    });
    if !cli.open_mediainfo {
        crate::startup_profiler::measure("analytics_on_launch", || {
            analytics::on_app_launch(initial_glass_theme);
        });
    }
    if initial_glass_theme && !cli.open_mediainfo {
        let state = app.state::<PlayerState>();
        let glass_state = app.state::<liquid_glass::LiquidGlass>();
        crate::startup_profiler::measure("liquid_glass_prewarm", || {
            liquid_glass::prewarm_liquid_glass(&state, &glass_state, true);
        });
    }
    crate::startup_profiler::mark("dispatch_pre_route_done");
    if cli.open_mediainfo {
        crate::startup_profiler::set_launch_mode("mediainfo");
        let target_path = cli.file_path.as_deref().unwrap_or("");
        let app_handle = app.clone();
        if let Err(e) = mediainfo::open_or_update_mediainfo_window(&app_handle, target_path) {
            let msg = format!("Ошибка открытия автономного окна MediaInfo: {}", e);
            eprintln!("[L-MPV] {msg}");
            logging::log_error("mediainfo-startup", &msg);
        }
        // Main player window stays hidden in standalone MediaInfo mode
    } else if let Some(ref path) = cli.file_path {
        crate::startup_profiler::set_launch_mode("media");
        let state = app.state::<PlayerState>();
        let app_h = app.clone();
        commands::arm_startup_playback(&state, path)
            .map_err(std::io::Error::other)?;
        let open_res = crate::startup_profiler::measure("dispatch_open_file", || {
            commands::open_file_internal_with_options(&state, path, Some(&app_h), &cli.mpv)
        });
        if let Err(e) = open_res {
            let _ = commands::cancel_startup_playback(&state, true);
            let msg = format!("Ошибка открытия файла при запуске ({path}): {}", e);
            eprintln!("[L-MPV] {msg}");
            logging::log_error("startup-playback", &msg);
            let window = app.get_webview_window("main").unwrap();
            window.show().ok();
        }
    } else if let Some(resume) = updater::take_update_resume_session(resume_exe_dir) {
        crate::startup_profiler::set_launch_mode("update-resume");
        if std::path::Path::new(&resume.path).is_file() {
            let state = app.state::<PlayerState>();
            let app_h = app.clone();
            if !resume.paused {
                let _ = commands::arm_startup_playback(&state, &resume.path);
            }
            if let Err(e) = commands::open_file_after_update_resume(
                &state,
                &resume.path,
                resume.position,
                resume.paused,
                Some(&app_h),
            ) {
                let _ = commands::cancel_startup_playback(&state, !resume.paused);
                let msg = format!("Ошибка восстановления видео после обновления: {}", e);
                eprintln!("[L-MPV] {msg}");
                logging::log_error("update-resume", &msg);
                let window = app.get_webview_window("main").unwrap();
                window.show().ok();
            } else if resume.paused {
                let window = app.get_webview_window("main").unwrap();
                window.show().ok();
            }
        } else {
            let window = app.get_webview_window("main").unwrap();
            window.show().ok();
        }
    } else {
        crate::startup_profiler::set_launch_mode("empty");
        // Launch without a file: do NOT show the window here — a transparent window
        // before WebView renders causes a flash. The frontend will show the window
        // after the first frame (see startup_pending in App.tsx).
    }
    crate::startup_profiler::mark("dispatch_done");
    Ok(())
}
