/**
 * 编译前自检：确认汉化版补丁的「挂点」还在。
 *
 * 汉化版对上游代码的改动依赖少量接入点（比如 main.tsx 里的一行 import、
 * App.tsx 里的 .video-area 容器）。上游作者改版时这些接入点可能被改掉，
 * 一旦改掉，我们的功能会静默失效。这个脚本让编译直接失败并说明原因，
 * 而不是悄悄发布一个坏版本。
 *
 * 用法：node scripts/check-patches.mjs   （在仓库根目录执行）
 */
import { existsSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const failures = [];

/** 读取仓库内文件内容，不存在则记一条失败。 */
function readFile(relativePath) {
  const absolutePath = join(root, relativePath);
  if (!existsSync(absolutePath)) {
    failures.push(`缺少文件：${relativePath}`);
    return null;
  }
  return readFileSync(absolutePath, "utf8");
}

/** 要求文件里包含指定内容。 */
function requirePattern(relativePath, content, pattern, reason) {
  if (content === null) return;
  if (!pattern.test(content)) {
    failures.push(`${relativePath} 里找不到${reason}（匹配 ${pattern}）`);
  }
}

/** 要求文件里不能出现指定内容。 */
function forbidPattern(relativePath, content, pattern, reason) {
  if (content === null) return;
  if (pattern.test(content)) {
    failures.push(`${relativePath} 里仍然存在${reason}（匹配 ${pattern}）`);
  }
}

// 1) 我们自己的补丁文件必须在
const entry = readFile("src/zh-cn/index.ts");
const drag = readFile("src/zh-cn/drag.ts");

requirePattern("src/zh-cn/index.ts", entry, /initVideoAreaWindowDrag/, "拖动补丁的初始化调用");
requirePattern("src/zh-cn/drag.ts", drag, /startDragging/, "窗口拖动调用");

// 2) main.tsx 的接入点
const mainTsx = readFile("src/main.tsx");
requirePattern("src/main.tsx", mainTsx, /import\s+"\.\/zh-cn"/, "汉化补丁入口 import");

// 3) App.tsx 的视频容器必须还在，且不应残留我们已迁走的旧拖动处理
const appTsx = readFile("src/App.tsx");
requirePattern("src/App.tsx", appTsx, /className=\{`video-area /, "视频画面容器 class（.video-area）");
forbidPattern("src/App.tsx", appTsx, /handleVideoMouseDown/, "旧的窗口拖动处理函数（应已迁到 src/zh-cn/drag.ts）");

// 4) 中文语言包必须已注册
const i18nIndex = readFile("src/i18n/index.ts");
requirePattern("src/i18n/index.ts", i18nIndex, /from\s+"\.\/locales\/zh"/, "简体中文语言包 import");
requirePattern("src/i18n/index.ts", i18nIndex, /\bzh\b/, "简体中文语言包注册");
readFile("src/i18n/locales/zh.ts");

// 5) 时间格式工具的单点实现必须还在
const timeFormat = readFile("src/utils/timeFormatUtils.ts");
requirePattern("src/utils/timeFormatUtils.ts", timeFormat, /getTimeFormatOptions/, "时间格式选项函数");

// 6) Lua 插件资产必须存在（mpv 自动扫 config/scripts/，无需 Rust 显式加载）
readFile("bundled/portable-assets/config/scripts/startup-format-logos.lua");
readFile("bundled/portable-assets/config/scripts/stats.lua");
readFile("bundled/portable-assets/config/script-modules/startup-logo-bounds.lua");
readFile("bundled/portable-assets/config/script-assets/startup-format-logos/runtime/manifest.json");
const statsConf = readFile("bundled/portable-assets/config/script-opts/stats.conf");

// 7) stats 右键触发链路：Rust 通用命令 + 前端按钮事件
const playback = readFile("src-tauri/src/commands/playback.rs");
requirePattern("src-tauri/src/commands/playback.rs", playback, /pub fn mpv_command/, "mpv_command 通用命令");
const libRs = readFile("src-tauri/src/lib.rs");
requirePattern("src-tauri/src/lib.rs", libRs, /commands::mpv_command/, "mpv_command 注册");
const playerControls = readFile("src/components/player/PlayerControls.tsx");
requirePattern("src/components/player/PlayerControls.tsx", playerControls, /stats\/display-stats-toggle/, "文件信息按钮右键触发 stats");
const mpvMgr = readFile("src-tauri/src/mpv_manager.rs");
requirePattern("src-tauri/src/mpv_manager.rs", mpvMgr, /load-stats-overlay/, "内置 stats 禁用（让位给 v30）");

// 8) v2.7.3：stats 位置补丁、数字键翻页、链接播放
const statsLua = readFile("bundled/portable-assets/config/scripts/stats.lua");
requirePattern("bundled/portable-assets/config/scripts/stats.lua", statsLua, /\\pos\(5\.5,14\)/, "stats 面板位置补丁 pos(5.5,14)");
requirePattern("src/App.tsx", appTsx, /display-page-\$\{page\}-toggle/, "数字键 1~4 转发 stats 翻页（4 映射轨道信息页）");
requirePattern("src/App.tsx", appTsx, /clipboard\.readText/, "Ctrl+V 粘贴链接播放");
requirePattern("src-tauri/src/mpv_manager.rs", mpvMgr, /ytdl_hook-ytdl_path/, "ytdl_hook 指向打包的 yt-dlp");
readFile("bundled/yt-dlp/yt-dlp.exe");
readFile("bundled/portable-assets/config/fonts/NotoSansCJK-Bold.ttc");
requirePattern("bundled/portable-assets/config/script-opts/stats.conf", statsConf, /font=Noto Sans CJK SC/, "stats.conf 默认字体 Noto Sans CJK SC");

// 9) v2.8.5 汉化版修复的挂点：音量 OSD 让位、yt-dlp 版本探测、统计链接清洗
const playerState = readFile("src/contexts/PlayerStateContext.tsx");
requirePattern("src/contexts/PlayerStateContext.tsx", playerState, /isVolumeIndicatorEnabled\(\)/, "音量指示器开启时抑制重复音量 OSD");
const analyticsCollector = readFile("src-tauri/src/analytics/collector.rs");
requirePattern("src-tauri/src/analytics/collector.rs", analyticsCollector, /fn is_network_url/, "在线播放链接识别（避免统计乱码格式）");
requirePattern("src-tauri/src/analytics/collector.rs", analyticsCollector, /fn drop_garbage_url_entries/, "旧统计乱码条目自动清理");
const sysIntegration = readFile("src-tauri/src/system_integration.rs");
requirePattern("src-tauri/src/system_integration.rs", sysIntegration, /from_secs\(12\)/, "yt-dlp 版本探测超时（12 秒）");

// 10) 最近文件：在线播放必须回填真标题，且网址不能整条显示
const recentUtils = readFile("src/utils/recentFilesUtils.ts");
requirePattern("src/utils/recentFilesUtils.ts", recentUtils, /export function updateRecentFileTitle/, "最近文件真标题回填函数");
requirePattern("src/utils/recentFilesUtils.ts", recentUtils, /\^https\?:\\\/\\\//, "最近文件链接识别");
const appForRecent = readFile("src/App.tsx");
requirePattern("src/App.tsx", appForRecent, /updateRecentFileTitle\(/, "在线播放后回填最近文件标题");
const playlistCmd = readFile("src-tauri/src/commands/playlist.rs");
requirePattern("src-tauri/src/commands/playlist.rs", playlistCmd, /filename\.contains\(":\/\/"\)/, "播放列表在线条目标题使用 mpv 解析结果");
requirePattern("src-tauri/src/commands/playlist.rs", playlistCmd, /playlist\/\{\}\/title/, "播放列表读取 mpv 标题");

// 11) v2.8.7：窗口显示 / 自适应 / CLI 监听统一由 useStartupReveal 负责，
//     App.tsx 里不得再内联一份（否则两套 resize 互相覆盖，竖屏越界问题会回来）
const startupHook = readFile("src/hooks/useStartupReveal.ts");
forbidPattern("src/App.tsx", appTsx, /const revealWindow = useCallback/, "重复内联的窗口显示逻辑（应只在 useStartupReveal 里）");
forbidPattern("src/App.tsx", appTsx, /const resizeWindowForVideo = useCallback/, "重复内联的窗口自适应逻辑（应只在 useStartupReveal 里）");
requirePattern("src/hooks/useStartupReveal.ts", startupHook, /options: payload\.options/, "外部调用参数转发（open-file-cli → open_file 的 options）");

if (failures.length > 0) {
  console.error("❌ 编译前自检未通过：上游改动动到了汉化版的挂点，请先修复再编译。");
  for (const item of failures) {
    console.error(`  - ${item}`);
  }
  process.exit(1);
}

console.log("✅ 编译前自检通过：汉化版挂点齐全。");
