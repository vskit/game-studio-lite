import assert from "node:assert/strict";
import { AssetManager, Entities, EventBus, Game, particleTrack } from "../runtime/index.ts";

// 不依赖浏览器刷新率。每局复用同一组资源键和跨局事件总线，放大漏解绑、漏释放的影响。
async function run(rounds) {
  const frames = 120, count = 32, dt = 1 / 60;
  let loads = 0, frees = 0, removed = 0, hits = 0, timers = 0, updates = 0, early = 0;
  const assets = new AssetManager(() => ++loads, () => { frees++; });
  const events = new EventBus();
  const game = new Game({ assets, events });
  const world = {
    modules: [async ({ scope, clock }) => {
      assert.equal(assets.size, 0);
      await Promise.all([
        assets.acquireGroup(scope, ["atlas", "audio", "atlas"]),
        assets.acquire(scope, "atlas"),
      ]);
      const entities = new Entities(scope);
      scope.defer(() => assert.equal(entities.size, 0));
      for (let i = 0; i < count; i++) {
        const entity = entities.spawn({ x: 0 });
        entity.scope.defer(() => { removed++; });
        events.on(entity.scope, "hit", () => { hits++; });
        clock.every(entity.scope, 30, () => { timers++; });
        if (i % 2 === 0) entity.remove();
      }
      return [
        ({ scope }) => {
          clock.after(scope, 2, () => scope.dispose());
          return () => { early++; };
        },
        () => seconds => {
          updates++;
          entities.forEach(({ data }) => { data.x += seconds; });
        },
      ];
    }],
  };
  const track = particleTrack({ count: 128, mode: "stream", seed: 42, lifetime: 60,
    initialize: (_, random) => ({ vx: random(), vy: -random(), gravity: 0.1 }) });
  const slots = track.sample(0), initial = [...slots];
  for (let round = 0; round < rounds; round++) {
    assert.equal(await game.replace(world), true);
    events.emit("hit");
    for (let tick = 0; tick < frames; tick++) {
      game.step(dt);
      assert.equal(track.sample(tick), slots);
    }
    for (let i = 0; i < slots.length; i++) assert.equal(slots[i], initial[i]);
  }
  game.dispose();
  events.emit("hit");
  assert.equal(assets.size, 0);
  assert.equal(loads, rounds * 2);
  assert.equal(frees, loads);
  assert.equal(removed, rounds * count);
  assert.equal(hits, rounds * count / 2);
  assert.equal(timers, rounds * count / 2 * (frames / 30));
  assert.equal(early, rounds);
  assert.equal(updates, rounds * frames);
  return { rounds, updates, removed, frees, samples: updates * slots.length };
}

await run(50);
global.gc?.();
const before = process.memoryUsage().heapUsed;
const start = performance.now();
const result = await run(1000);
const elapsed = performance.now() - start;
console.log(`压力检查通过：${result.rounds} 局，${result.updates} 帧，${result.samples} 次粒子采样，` +
  `释放 ${result.removed} 个实体和 ${result.frees} 份资源。`);
// GC 与耗时受 JIT、运行环境影响，只报告趋势。判定通过与否只依赖上面的确定性断言。
console.log(`含切场与断言耗时 ${elapsed.toFixed(1)} ms`);
if (global.gc) {
  global.gc();
  console.log(`前后强制 GC 后的堆差值 ${process.memoryUsage().heapUsed - before} 字节（仅供观察）`);
}
