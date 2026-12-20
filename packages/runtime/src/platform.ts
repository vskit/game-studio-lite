/** 平台负责同步读写字符串，未命中用 null 表示。序列化与格式迁移留给上层。 */
export interface StoragePort {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

/** 玩法只传音效标识，宿主决定合成还是播放文件。浏览器的 unlock 需要由用户手势触发。 */
export interface AudioPort<Cue> {
  unlock(): void;
  play(cue: Cue): void;
  dispose(): void;
}

/**
 * 读写一个 JSON 存档。使用带版本的键或在 decode 中迁移，不能直接信任历史数据。
 * 读取失败、解码拒绝或数据损坏时返回 fallback；序列化失败或写入超限时返回 false。
 */
export function saveSlot<T>(store: StoragePort, key: string, decode: (raw: unknown) => T | undefined) {
  return {
    load(fallback: T): T {
      try {
        const raw = store.getItem(key);
        return raw === null ? fallback : decode(JSON.parse(raw)) ?? fallback;
      } catch {
        return fallback;
      }
    },
    save(value: T): boolean {
      try {
        const raw = JSON.stringify(value);
        if (raw === undefined) return false;
        store.setItem(key, raw);
        return true;
      } catch {
        return false;
      }
    },
  };
}
