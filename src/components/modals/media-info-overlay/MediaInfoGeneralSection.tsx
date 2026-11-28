import React from "react";
import type { MediaInfo } from "../../../contexts/PlayerStateContext";
import { formatTime } from "../../../utils/timeUtils";
import { formatBytes } from "./mediaInfoOverlayUtils";
import { cleanMediaName } from "../../../utils/mediaNameUtils";
import { useTranslation } from "../../../i18n/LanguageContext";

/**
 * Пропсы секции общих сведений о файле.
 */
export interface MediaInfoGeneralSectionProps {
  /** Данные о текущем воспроизводимом медиафайле. */
  mediaInfo: MediaInfo | null;
  /** Текущая позиция воспроизведения в секундах. */
  currentPosition: number;
  /** Заголовок медиа (для сетевых потоков без локального пути). */
  title?: string;
}

/**
 * Модульная секция сведений о файле (имя, размер, длительность, позиция).
 * В стиле «Капсула» оформляется как самостоятельная парящая карточка.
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

