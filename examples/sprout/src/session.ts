import { FixedStep, InputTape, playback, type Replay } from "game-framework-lite";
import { createClimb, HZ, type Direction } from "./model.ts";

/** 只记录方向变化；等待、暂停及恢复前的时间不计入录像。 */
export function createSession(seed: number, replay?: Replay<Direction>) {
  const { state, step } = createClimb(replay?.seed ?? seed);
  const clock = new FixedStep(HZ);
  const tape = new InputTape<Direction>(seed);
  const frames = replay && playback(replay);
  let direction: Direction = 0;
  let paused = false;
  const done = () => state.over || state.tick === replay?.ticks;

  function tick() {
    if (done()) return;
    if (frames) {
      const frame = frames.next();
      if (!frame.done) step(frame.value);
    } else {
      const commands = direction === state.direction ? [] : [direction];
      tape.record(commands);
      step(commands);
    }
  }

  return {
    state, done, replaying: !!replay,
    steer(value: Direction) { if (!paused && !frames) direction = value; },
    pause(value: boolean) {
      paused = value;
      direction = 0;
      clock.reset();
    },
    frame(seconds: number) { if (!paused && !done()) clock.advance(seconds, tick); },
    recording: () => replay ?? tape.snapshot(),
  };
}
