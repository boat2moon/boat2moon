/**
 * mediaGate —— 首屏与媒体加载的带宽协调闸门。
 *
 * 首屏（词云 echarts chunks）优先占用带宽；项目视频等较重媒体
 * 等到「词云就绪 / 用户主动滚动 / 6 秒兜底」三者之一发生后再加载，
 * 避免大体积媒体与首屏脚本抢占带宽导致词云迟迟不出现。
 *
 * poster 首帧图体积极小，不受本闸门限制，始终立即加载，
 * 保证快速滚动时内容看起来是完整的。
 */

let open = false;
const subscribers = new Set<() => void>();

function openGate() {
  if (open) return;
  open = true;
  subscribers.forEach((cb) => cb());
  subscribers.clear();
}

/** 词云渲染完成后调用，放行媒体加载。 */
export function markHeroReady() {
  openGate();
}

/** 订阅闸门开启；若已开启则立即回调。返回取消订阅函数。 */
export function subscribeMediaGate(cb: () => void): () => void {
  if (open) {
    cb();
    return () => {};
  }
  subscribers.add(cb);
  return () => {
    subscribers.delete(cb);
  };
}

if (typeof window !== "undefined") {
  // 兜底：无论首屏是否就绪，6 秒后都放行，避免媒体永远不加载
  window.setTimeout(openGate, 6000);

  // 用户主动滚动 / 触摸 / 按键下滑 → 立即放行
  const onIntent = () => openGate();
  window.addEventListener("wheel", onIntent, { once: true, passive: true });
  window.addEventListener("touchmove", onIntent, { once: true, passive: true });
  window.addEventListener("scroll", onIntent, { once: true, passive: true });
}
