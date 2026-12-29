/**
 * 统一处理播放器里显示的文件名（标题栏、媒体信息面板共用）。
 *
 * 顺序很关键：先砍网址查询尾巴，再取最后一段，
 * 否则 ".../BV1xxx/?p=102" 的“最后一段”会变成 "?p=102"。
 */
export function cleanMediaName(raw: string | null | undefined): string {
  if (!raw) return "";
  const trimmed = raw.trim();
  const withoutQuery = trimmed.split(/[?#]/)[0];
  const segments = withoutQuery.split(/[/\\]/).filter(Boolean);
  let name = segments.pop() || "";
  // 1. URL 解码：%E4%B9%9D%E9%97%A8 -> 中文
  if (name.includes("%")) {
    try {
      name = decodeURIComponent(name);
    } catch (_) {}
  }
  // 2. 只删 B 站分段流的内部编号（..._BV1xxxx.p2.mp4），
  //    普通含空格的文件名（Dolby Vision-Oblivion.ts）不受影响
  name = name.replace(
    /[_\s]+(?:BV[0-9A-Za-z]{4,}|[A-Za-z0-9]{8,})\.p\d+\.(?:mp4|m4s|ts)$/i,
    ""
  );
  // 3. 链接以 / 结尾时退回上一段（例：.../BV1xxx/ -> BV1xxx）
  return name || segments.pop() || "";
}
