/**
 * Utilities for managing recently played file history in L-MPV.
 */

export interface RecentFile {
  path: string;
  title: string;
  timestamp: number;
}

export const RECENT_FILES_STORAGE_KEY = "l-mpv-recent-files";
export const MAX_RECENT_FILES = 8;

/**
 * Extracts a readable filename from an absolute path (supports Windows and POSIX separators).
 * Network URLs are reduced to their last path segment (or host) instead of the full link.
 */
export function extractFileNameFromPath(fullPath: string): string {
  if (!fullPath) return "";
  const trimmed = fullPath.trim();
  if (/^https?:\/\//i.test(trimmed)) {
    const base = trimmed.split(/[?#]/)[0];
    const withoutScheme = base.replace(/^https?:\/\//i, "");
    const segments = withoutScheme.split("/").filter(Boolean);
    const host = segments[0] || "";
    const last = segments.length > 1 ? segments[segments.length - 1] : "";
    const query = trimmed.split("?")[1]?.split("#")[0] || "";
    const videoId = new URLSearchParams(query).get("v");
    const generic = !last || ["watch", "video", "videos", "index", "play"].includes(last.toLowerCase());
    if (videoId && generic) return videoId;
    return last || host || trimmed;
  }
  const normalized = trimmed.replace(/\\/g, "/");
  const parts = normalized.split("/").filter(Boolean);
  return parts.pop() || trimmed;
}

/**
 * Retrieves the list of recently played files from localStorage.
 */
export function getRecentFiles(): RecentFile[] {
  try {
    const raw = localStorage.getItem(RECENT_FILES_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        return parsed
          .filter((item) => item && typeof item.path === "string" && item.path.trim().length > 0)
          .slice(0, MAX_RECENT_FILES)
          .map((item) => {
            // Keep resolved titles (yt-dlp name). Only fall back to the path when
            // the stored value is missing or is still a raw URL from older builds.
            const stored = typeof item.title === "string" ? item.title.trim() : "";
            // Drop raw URLs and leftovers such as "?p=102" stored by older builds.
            const usable =
              stored.length > 0 &&
              !/^[a-z][a-z0-9+.-]*:\/\//i.test(stored) &&
              !/^[?#/]/.test(stored);
            const title = usable ? stored : extractFileNameFromPath(item.path);
            return { ...item, title };
          });
      }
    }
  } catch (e) {
    console.error("Ошибка чтения недавних файлов из localStorage:", e);
  }
  return [];
}

/**
 * Adds a file to playback history with deduplication and move-to-front ordering.
 */
export function addRecentFile(fullPath: string): void {
  if (
    !fullPath ||
    typeof fullPath !== "string" ||
    fullPath.trim().length <= 1 ||
    fullPath === "-" ||
    fullPath.toLowerCase() === "null" ||
    fullPath.toLowerCase() === "undefined"
  ) {
    return;
  }
  try {
    const current = getRecentFiles();
    // Re-opening an entry must not wipe the name yt-dlp already resolved.
    const existing = current.find(
      (item) => item.path.toLowerCase() === fullPath.toLowerCase()
    );
    const title = existing?.title || extractFileNameFromPath(fullPath);
    const filtered = current.filter(
      (item) => item.path.toLowerCase() !== fullPath.toLowerCase()
    );

    const updated: RecentFile[] = [
      {
        path: fullPath,
        title,
        timestamp: Date.now(),
      },
      ...filtered,
    ].slice(0, MAX_RECENT_FILES);

    localStorage.setItem(RECENT_FILES_STORAGE_KEY, JSON.stringify(updated));
    window.dispatchEvent(new Event("l-mpv-recent-files-changed"));
  } catch (e) {
    console.error("Ошибка добавления недавнего файла в localStorage:", e);
  }
}

/**
 * Replaces the temporary name of a recent entry with the resolved media title.
 * Used for online playback, where yt-dlp reports the real title a moment later.
 */
export function updateRecentFileTitle(fullPath: string, title: string): void {
  const clean = (title || "").trim();
  if (!fullPath || !clean) return;
  // Never persist links (http://, edl://…) or fragments like "?p=102".
  if (/^[a-z][a-z0-9+.-]*:\/\//i.test(clean) || /^[?#/]/.test(clean)) return;
  try {
    const current = getRecentFiles();
    let changed = false;
    const updated = current.map((item) => {
      if (item.path.toLowerCase() !== fullPath.toLowerCase()) return item;
      if (item.title === clean) return item;
      changed = true;
      return { ...item, title: clean };
    });
    if (changed) {
      localStorage.setItem(RECENT_FILES_STORAGE_KEY, JSON.stringify(updated));
      window.dispatchEvent(new Event("l-mpv-recent-files-changed"));
    }
  } catch (e) {
    console.error("Ошибка обновления названия недавнего файла:", e);
  }
}

/**
 * Clears the entire recent files list.
 */
export function clearRecentFiles(): void {
  try {
    localStorage.removeItem(RECENT_FILES_STORAGE_KEY);
    window.dispatchEvent(new Event("l-mpv-recent-files-changed"));
  } catch (e) {
    console.error("Ошибка очистки недавних файлов в localStorage:", e);
  }
}
