// 跨平台公共入口。保持这里的依赖可在无 DOM、无 Node 类型的环境中编译。
// 生命周期与逻辑帧：宿主提供时间，世界管理资源归属和更新顺序。
export { Scope, type Cleanup } from "./scope.ts";
export { EventBus, Signal } from "./events.ts";
export { Scheduler } from "./scheduler.ts";
export { Game, type Context, type Controller, type Module, type Update, type World } from "./game.ts";
export { FixedStep, InputTape, playback, seededRandom, type Replay } from "./simulation.ts";
// 独立玩法工具：按需导入，不要求先创建 Game。
export { clamp, lerp, distanceSquared, intersects, type Vector2, type Rect, type Circle } from "./math.ts";
export { Pool, type PoolOptions } from "./pool.ts";
export { StateMachine, type Transitions } from "./fsm.ts";
export { tween, type Tween } from "./tween.ts";
export { AssetManager } from "./assets.ts";
export { Panels, type Panel } from "./panels.ts";
export { Entities, type Entity } from "./entities.ts";
export { Camera2D } from "./camera.ts";
export { saveSlot, type StoragePort, type AudioPort } from "./platform.ts";
// 回放与动效都可以直接按逻辑帧定位，不保存渲染引擎的对象。
export { parseReplay, replayCursor, type ReplayWorld } from "./debug.ts";
export { defineAtlas, frameClip, type Region } from "./animation.ts";
export { particleTrack, type Particle, type ParticleSpec } from "./particles.ts";
