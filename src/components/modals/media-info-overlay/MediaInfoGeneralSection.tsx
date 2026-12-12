import React from "react";
import type { MediaInfo } from "../../../contexts/PlayerStateContext";
import { formatTime } from "../../../utils/timeUtils";
import { formatBytes } from "./mediaInfoOverlayUtils";
import { cleanMediaName } from "../../../utils/mediaNameUtils";
import { useTranslation } from "../../../i18n/LanguageContext";

/**
 * Props for the general file info section.
 */
export interface MediaInfoGeneralSectionProps {
  /** Metadata for the currently playing media file. */
  mediaInfo: MediaInfo | null;
  /** Current playback position in seconds. */
  currentPosition: number;
  /** Заголовок медиа (для сетевых потоков без локального пути). */
  title?: string;
}

/**
 * Modular file info section (name, size, duration, position).
 * In "Capsule" style, rendered as a standalone floating card.
 */
export const MediaInfoGeneralSection: React.FC<MediaInfoGeneralSectionProps> = ({
  mediaInfo,
  currentPosition,
  title,
}) => {
  const { dict } = useTranslation();
  const rawPath = mediaInfo?.path?.trim() || "";
  // 网络流没有本地路径（mpv 返回 "?" 或 URL），此时用媒体标题当文件名
  const isNetwork = !rawPath || rawPath === "?" || /^https?:\/\//i.test(rawPath);
  const fromPath = isNetwork ? "" : cleanMediaName(rawPath);
  const filename = fromPath || title?.trim() || "—";

  return (
    <div className="media-info__section">
      <div className="media-info__row media-info__row--filename">
        <span className="media-info__label">{dict.mediaInfoModal.file}</span>
        <span
          className="media-info__value media-info__value--filename"
          title={filename}
        >
          {filename}
        </span>
      </div>
      <div className="media-info__row">
        <span className="media-info__label">{dict.mediaInfoModal.size}</span>
        <span className="media-info__value">
          {mediaInfo && mediaInfo.file_size > 0 ? formatBytes(mediaInfo.file_size) : "—"}
        </span>
      </div>
      <div className="media-info__row">
        <span className="media-info__label">{dict.mediaInfoModal.duration}</span>
        <span className="media-info__value">
          {mediaInfo && mediaInfo.duration > 0 ? formatTime(mediaInfo.duration) : "—"}
        </span>
      </div>
      <div className="media-info__row">
        <span className="media-info__label">{dict.mediaInfoModal.currentPosition}</span>
        <span className="media-info__value">{currentPosition > 0 ? formatTime(currentPosition) : "00:00"}</span>
      </div>
    </div>
  );
};

