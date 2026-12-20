import type { MiniAPI, MiniImage, MiniSound } from "./api.ts";

/** 将平台的空字符串或非字符串返回值统一视为未命中，可直接传给核心的 saveSlot。 */
export function miniStorage(api: MiniAPI) {
  return {
    getItem(key: string) {
      const value = api.getStorageSync(key);
      return typeof value === "string" && value !== "" ? value : null;
    },
    setItem(key: string, value: string) { api.setStorageSync(key, value); },
  };
}

/** 将原生加载回调转成 Promise。先挂监听再设置路径，兼容同步命中的本地图片缓存。 */
export function miniImage(api: MiniAPI, path: string) {
  return new Promise<MiniImage>((resolve, reject) => {
    const image = api.createImage();
    image.onload = () => {
      image.onload = image.onerror = null;
      resolve(image);
    };
    image.onerror = () => {
      image.onload = image.onerror = null;
      reject(new Error(`Image load failed: ${path}`));
    };
    image.src = path;
  });
}

/**
 * 每个音效首次播放时才分配一个原生对象，重播同一音效会先停止上一次播放。
 * 切到后台可调用 stop 保留缓存；退出游戏时调用 dispose 释放所有音频对象。
 */
export function miniAudio<Cue extends string>(api: MiniAPI, path: (cue: Cue) => string) {
  const sounds = new Map<Cue, MiniSound>();
  let closed = false;
  function stop() {
    for (const sound of sounds.values()) {
      try { sound.stop(); } catch { /* Host may already have suspended audio. */ }
    }
  }
  return {
    unlock() { /* No Web Audio user-gesture context on this host. */ },
    play(cue: Cue) {
      if (closed || !api.createInnerAudioContext) return;
      try {
        let sound = sounds.get(cue);
        if (!sound) {
          sound = api.createInnerAudioContext();
          sounds.set(cue, sound);
          sound.src = path(cue);
        } else sound.stop();
        sound.play();
      } catch { /* Keep playing when audio is restricted. */ }
    },
    stop,
    dispose() {
      closed = true;
      stop();
      for (const sound of sounds.values()) {
        try { sound.destroy(); } catch { /* Release the remaining effects. */ }
      }
      sounds.clear();
    },
  };
}
