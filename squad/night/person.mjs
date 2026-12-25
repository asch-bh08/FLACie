// Is somebody using this PC? Seconds since the last key, mouse or gamepad; null = it cannot be told, and then nothing runs.
// How busy the PC is comes from the runner's own Machine, so a film or a game that needs no hands counts as use too.
import { execFileSync, spawn } from 'node:child_process'; import path from 'node:path'; import readline from 'node:readline';
import { Machine } from '../runner/machine.mjs';

export class Person {
  constructor() {
    this.machine = new Machine('here', () => []); this.machine.start(); if (process.platform !== 'win32') return;
    this.child = spawn('powershell', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', path.join(import.meta.dirname, 'idle.ps1')], { windowsHide: true, stdio: ['ignore', 'pipe', 'ignore'] }); this.child.on('error', () => {});
    readline.createInterface({ input: this.child.stdout }).on('line', (l) => { if (/^\d+$/.test(l.trim())) { this.idle = Number(l); this.at = Date.now(); } });
  }
  /** Seconds since somebody touched this PC. */
  away() {
    if (process.platform === 'win32') return this.at && Date.now() - this.at < 5000 ? this.idle : null;
    try { return Math.floor(Number(execFileSync('xprintidle', { encoding: 'utf8', timeout: 3000, stdio: ['ignore', 'pipe', 'ignore'] }).trim() || NaN) / 1000) || 0; } catch { return null; }
  }
  /** {cpu, gpu} in percent, measured after `since`; null when there is no such measurement yet. */
  load(since) { const m = this.machine; return m.now && m.at > since + 1000 ? { cpu: m.now.cpu.pct, gpu: m.now.gpu?.pct ?? 0 } : null; }
  stop() { this.machine.stop(); this.child?.kill(); }
}
