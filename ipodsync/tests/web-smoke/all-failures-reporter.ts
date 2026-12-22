import type { FullConfig, Reporter, Suite, TestCase } from '@playwright/test/reporter';
import path from 'node:path';

// GitHub keeps ten error messages of one step: a part of the run with more failures than that lost the reasons of the rest. This puts every
// failed test with its first reason in a few messages of its own, five to a message (read by squad/test/check.mjs).
export default class AllFailures implements Reporter {
  private root?: Suite; private dir = '';
  onBegin(config: FullConfig, suite: Suite) { this.root = suite; this.dir = config.rootDir; }
  onEnd() {
    const failed = (this.root?.allTests() ?? []).filter((t) => t.outcome() === 'unexpected').map((t) => `${this.name(t)} ¦ ${this.why(t)}`);
    for (let i = 0; i < failed.length; i += 5)
      console.log(`::warning title=all failures::${failed.slice(i, i + 5).join('\n').replace(/%/g, '%25').replace(/\r/g, '%0D').replace(/\n/g, '%0A')}`);
  }
  private name(t: TestCase) { return `${path.relative(this.dir, t.location.file).replace(/\\/g, '/')}:${t.location.line}:${t.location.column} › ${t.titlePath().slice(3).join(' › ')}`; }
  private why(t: TestCase) {
    const e = t.results.find((r) => r.error)?.error; if (!e) return 'no reason given';
    const at = e.location && e.location.line !== t.location.line ? ` (at line ${e.location.line})` : '';
    return (e.message ?? e.value ?? '').replace(/\x1b\[[0-9;]*m/g, '').replace(/\s+/g, ' ').slice(0, 600) + at;
  }
}
