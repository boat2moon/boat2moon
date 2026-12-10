"use client";

import { ChevronLeft, ChevronRight, Loader2 } from "lucide-react";
import Image, { type StaticImageData } from "next/image";
import { useCallback, useEffect, useState, useRef } from "react";
import { cn } from "@/lib/utils";
import { subscribeMediaGate } from "@/lib/mediaGate";

export type MediaItem =
  | { type: "image"; src: string | StaticImageData }
  | {
      type: "video";
      src: string;
      /** 首帧占位图（极小），视频加载前先显示，保证快速滚动时内容完整 */
      poster?: string;
      /** GIF 替代视频：无控制条、自动循环，且不暂停自动轮播 */
      gifLike?: boolean;
    };

type ProjectCarouselProps = {
  media: MediaItem[];
  title: string;
  aspectRatio?: string;
};

export default function ProjectCarousel({
  media,
  title,
  aspectRatio = "16/9",
}: ProjectCarouselProps) {
  const [currentIndex, setCurrentIndex] = useState(0);
  const [isHovered, setIsHovered] = useState(false);
  const [isThrottled, setIsThrottled] = useState(false);
  const [resetTimer, setResetTimer] = useState(0); // 用于重置自动轮播定时器

  // 追踪图片/视频的加载状态
  const [loadedSet, setLoadedSet] = useState<Set<number>>(new Set());
  const [videoReadySet, setVideoReadySet] = useState<Set<number>>(new Set());

  // 是否接近视口（提前 1200px 预加载），一旦接近就保持
  const [isNear, setIsNear] = useState(false);
  // 是否真正在视口内（用于播放/暂停视频，节省 CPU）
  const [isOnScreen, setIsOnScreen] = useState(false);
  // 首屏带宽闸门是否已放行
  const [gateOpen, setGateOpen] = useState(false);

  const rootRef = useRef<HTMLDivElement>(null);
  const videoRefs = useRef<(HTMLVideoElement | null)[]>([]);
  const prevIndexRef = useRef(0);

  // 只有「接近视口 + 闸门放行」时才真正下载视频
  const canLoadMedia = isNear && gateOpen;

  const handleImageLoad = useCallback((index: number) => {
    setLoadedSet((prev) => {
      const next = new Set(prev);
      next.add(index);
      return next;
    });
  }, []);

  const handleVideoReady = useCallback((index: number) => {
    setVideoReadySet((prev) => {
      const next = new Set(prev);
      next.add(index);
      return next;
    });
  }, []);

  // 只有多张媒体资源时才启用自动轮播
  const hasMultipleItems = media.length > 1;
  const currentItem = media[currentIndex];
  // 仅「带控制条的真实视频」暂停自动轮播；GIF 替代视频不暂停
  const isCurrentRealVideo = currentItem?.type === "video" && !currentItem.gifLike;

  // 订阅首屏闸门
  useEffect(() => subscribeMediaGate(() => setGateOpen(true)), []);

  // 接近视口检测（大 rootMargin 提前预加载）+ 在屏检测（播放/暂停）
  useEffect(() => {
    const el = rootRef.current;
    if (!el) return;

    const nearObserver = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) {
          setIsNear(true);
          nearObserver.disconnect(); // 一旦接近就保持，不再取消加载
        }
      },
      { rootMargin: "1200px 0px" },
    );
    nearObserver.observe(el);

    const screenObserver = new IntersectionObserver(
      ([entry]) => setIsOnScreen(entry.isIntersecting),
      { threshold: 0.05 },
    );
    screenObserver.observe(el);

    return () => {
      nearObserver.disconnect();
      screenObserver.disconnect();
    };
  }, []);

  useEffect(() => {
    // 单图 / 真实视频 / 悬停时不自动轮播
    if (!hasMultipleItems || isHovered || isCurrentRealVideo) return;

    const interval = setInterval(() => {
      setCurrentIndex((prev) => (prev + 1) % media.length);
    }, 3000); // 3秒自动切换

    return () => clearInterval(interval);
  }, [hasMultipleItems, isHovered, media.length, resetTimer, isCurrentRealVideo]);

  // 切换 / 在屏状态变化时：播放当前视频，暂停其余
  useEffect(() => {
    const indexChanged = prevIndexRef.current !== currentIndex;
    prevIndexRef.current = currentIndex;

    videoRefs.current.forEach((video, idx) => {
      if (!video) return;
      if (idx !== currentIndex) {
        video.pause();
        return;
      }
      if (!canLoadMedia || !isOnScreen) {
        video.pause();
        return;
      }
      if (indexChanged) video.currentTime = 0;
      video.play().catch(() => {
        /* 自动播放被浏览器拦截时忽略 */
      });
    });
  }, [currentIndex, canLoadMedia, isOnScreen]);

  const handlePrev = (e: React.MouseEvent) => {
    e.preventDefault(); // 防止触发父级 Link 跳转
    e.stopPropagation();

    if (isThrottled) return;
    setIsThrottled(true);
    setTimeout(() => setIsThrottled(false), 500); // 500ms 节流，对应过渡动画时长

    setCurrentIndex((prev) => (prev - 1 + media.length) % media.length);
    setResetTimer((prev) => prev + 1); // 重置定时器
  };

  const handleNext = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();

    if (isThrottled) return;
    setIsThrottled(true);
    setTimeout(() => setIsThrottled(false), 500);

    setCurrentIndex((prev) => (prev + 1) % media.length);
    setResetTimer((prev) => prev + 1);
  };

  return (
    <div
      ref={rootRef}
      className="relative w-full overflow-hidden rounded-md bg-zinc-100 dark:bg-zinc-800"
      style={{ aspectRatio }}
      onMouseEnter={() => setIsHovered(true)}
      onMouseLeave={() => setIsHovered(false)}
    >
      {media.length > 0 ? (
        <>
          {/* 媒体容器 */}
          <div
            className="flex h-full w-full transition-transform duration-500 ease-in-out"
            style={{ transform: `translateX(-${currentIndex * 100}%)` }}
          >
            {media.map((item, index) => (
              <div
                key={index}
                className="relative h-full w-full shrink-0 flex items-center justify-center
                  bg-black"
              >
                {item.type === "video" ? (
                  <>
                    {/* 无 poster 时才显示骨架屏；有 poster 时首帧图即内容 */}
                    {!item.poster && !videoReadySet.has(index) && (
                      <div
                        className="absolute inset-0 media-skeleton flex items-center justify-center"
                      >
                        <Loader2 className="h-8 w-8 animate-spin text-zinc-400 dark:text-zinc-500" />
                      </div>
                    )}
                    <div
                      className={cn(
                        "h-full w-full transition-opacity duration-500",
                        item.poster || videoReadySet.has(index) ? "opacity-100" : "opacity-0",
                      )}
                      onClick={(e) => {
                        e.preventDefault();
                        e.stopPropagation();
                      }}
                      onMouseDown={(e) => e.stopPropagation()}
                      onMouseUp={(e) => e.stopPropagation()}
                      onPointerDown={(e) => e.stopPropagation()}
                    >
                      <video
                        ref={(el) => {
                          videoRefs.current[index] = el;
                        }}
                        // 仅「接近视口 + 闸门放行 + 当前 slide」才下载视频本体，
                        // 避免整组 slide 并发拉流掐断连接；其余 slide 由 poster 保证内容完整。
                        src={canLoadMedia && index === currentIndex ? item.src : undefined}
                        poster={item.poster}
                        className="h-full w-full object-cover"
                        controls={!item.gifLike}
                        autoPlay={item.gifLike}
                        muted
                        loop
                        playsInline
                        preload={canLoadMedia && index === currentIndex ? "auto" : "none"}
                        onCanPlay={() => {
                          handleVideoReady(index);
                          const v = videoRefs.current[index];
                          if (v && index === currentIndex && canLoadMedia && isOnScreen) {
                            v.play().catch(() => {});
                          }
                        }}
                        onError={(e) => {
                          // 网络抖动导致加载失败时重试一次，仍失败则保留 poster
                          const el = e.currentTarget;
                          if (el.dataset.retried) return;
                          el.dataset.retried = "1";
                          window.setTimeout(() => el.load(), 1500);
                        }}
                      />
                    </div>
                  </>
                ) : (
                  <>
                    {/* 图片骨架屏占位 */}
                    {!loadedSet.has(index) && <div className="absolute inset-0 media-skeleton" />}
                    <Image
                      src={item.src}
                      alt={`${title} - ${index + 1}`}
                      fill
                      loading="eager"
                      decoding="async"
                      className={cn(
                        "object-cover transition-opacity duration-500",
                        loadedSet.has(index) ? "opacity-100" : "opacity-0",
                        !hasMultipleItems &&
                          `transition-transform duration-500 group-hover:scale-105
                            group-data-[active=true]:scale-105`,
                      )}
                      onLoad={() => handleImageLoad(index)}
                    />
                  </>
                )}
              </div>
            ))}
          </div>

          {/* 切换按钮 - 仅在多图且悬停时显示 */}
          {hasMultipleItems && (
            <>
              <button
                onClick={handlePrev}
                className={cn(
                  `absolute left-2 top-1/2 -translate-y-1/2 rounded-full bg-black/50 p-1.5
                    text-white backdrop-blur-sm transition-all hover:bg-black/70 z-10`,
                  "opacity-0 md:group-hover:opacity-100 max-md:opacity-100",
                )}
                aria-label="Previous media"
              >
                <ChevronLeft size={16} />
              </button>
              <button
                onClick={handleNext}
                className={cn(
                  `absolute right-2 top-1/2 -translate-y-1/2 rounded-full bg-black/50 p-1.5
                    text-white backdrop-blur-sm transition-all hover:bg-black/70 z-10`,
                  "opacity-0 md:group-hover:opacity-100 max-md:opacity-100",
                )}
                aria-label="Next media"
              >
                <ChevronRight size={16} />
              </button>

              {/* 指示器小圆点 - 仅在当前项不是真实视频时显示 */}
              {!isCurrentRealVideo && (
                <div className="absolute bottom-2 left-1/2 flex -translate-x-1/2 gap-1.5 z-10">
                  {media.map((_, idx) => (
                    <div
                      key={idx}
                      className={cn(
                        "h-1.5 w-1.5 rounded-full transition-all shadow-sm",
                        idx === currentIndex ? "bg-white w-3" : "bg-white/50",
                      )}
                    />
                  ))}
                </div>
              )}
            </>
          )}
        </>
      ) : (
        <div
          className="flex h-full w-full items-center justify-center text-zinc-300
            dark:text-zinc-700"
        >
          <span className="text-5xl">🚧</span>
        </div>
      )}
    </div>
  );
}
