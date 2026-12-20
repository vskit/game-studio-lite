// 部分受限页面仅访问 localStorage 属性就会抛错。延迟到实际读写时，让 saveSlot 处理异常。
export const browserStorage = {
  getItem: (key: string) => window.localStorage.getItem(key),
  setItem: (key: string, value: string) => window.localStorage.setItem(key, value),
};

/** 每组频率（Hz）按顺序合成为短音效。在点击或按键回调中调用 unlock，避免浏览器阻止自动播放。 */
export function chimes<Cue extends string>(notes: Record<Cue, readonly number[]>) {
  let audio: AudioContext | undefined;
  let disposed = false;
  return {
    unlock() {
      if (disposed || typeof AudioContext === "undefined") return;
      try {
        audio ??= new AudioContext();
        if (audio.state === "suspended") void audio.resume().catch(() => {});
      } catch { /* Audio is optional on restricted devices. */ }
    },
    play(cue: Cue) {
      if (audio?.state !== "running") return;
      const ctx = audio;
      notes[cue].forEach((frequency, i) => {
        const start = ctx.currentTime + i * 0.09;
        const tone = ctx.createOscillator();
        const gain = ctx.createGain();
        tone.frequency.value = frequency;
        gain.gain.setValueAtTime(0, start);
        gain.gain.linearRampToValueAtTime(0.075, start + 0.012);
        gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.29);
        tone.connect(gain).connect(ctx.destination);
        tone.start(start);
        tone.stop(start + 0.3);
      });
    },
    dispose() {
      disposed = true;
      if (audio) void audio.close().catch(() => {});
      audio = undefined;
    },
  };
}

/** 进入浏览器前进/后退缓存时只暂停，真正离开才销毁；返回值只解除 pagehide 监听。 */
export function pageLifetime(suspend: () => void, dispose: () => void) {
  const hide = (event: PageTransitionEvent) => event.persisted ? suspend() : dispose();
  window.addEventListener("pagehide", hide);
  return () => window.removeEventListener("pagehide", hide);
}
