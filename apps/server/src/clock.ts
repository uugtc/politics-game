import { performance } from "node:perf_hooks";
/** One rules step per complete elapsed second. No wall-clock jumps or timer-count drift. */
export class FixedClock {
  private last: number;
  private remainder = 0;
  private timer: ReturnType<typeof setInterval> | undefined;
  constructor(
    private tick: () => void,
    private stalled: () => void,
    private now: () => number = () => performance.now(),
  ) {
    this.last = now();
  }
  pump() {
    const current = this.now();
    const delta = Math.max(0, current - this.last);
    this.last = current;
    if (delta >= 5000) {
      this.remainder = 0;
      this.stalled();
      return;
    }
    this.remainder += delta;
    while (this.remainder >= 1000) {
      this.remainder -= 1000;
      this.tick();
    }
  }
  start() {
    if (!this.timer) this.timer = setInterval(() => this.pump(), 100);
    this.timer?.unref();
  }
  stop() {
    if (this.timer) clearInterval(this.timer);
    this.timer = undefined;
  }
}
