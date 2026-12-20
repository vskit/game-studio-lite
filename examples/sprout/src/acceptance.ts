import type { AcceptanceDriver } from "game-framework-lite/acceptance";
import { createClimb, result, type Direction } from "./model.ts";

/** 与试玩共用同一个玩法模型，验收仅负责解码方向和提取玩家状态。 */
export const driver: AcceptanceDriver<Direction> = {
  decode(value) {
    if (value === -1 || value === 0 || value === 1) return value;
    throw Error("方向必须是 -1、0 或 1");
  },
  async create(seed) {
    const game = createClimb(seed);
    return { advance: game.step, snapshot: () => result(game.state), dispose() {} };
  },
};
