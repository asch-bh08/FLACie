import test from 'node:test'; import assert from 'node:assert/strict'; import { spawnSync } from 'node:child_process'; import { fileURLToPath } from 'node:url';
const run = (input) => spawnSync(process.execPath, [fileURLToPath(new URL('./crash-lines.mjs', import.meta.url))], { input, encoding: 'utf8' }).stdout;
const D = (s) => `12-27 00:20:44.100  8900  8900 F DEBUG   : ${s}`, J = (s) => `12-27 00:20:44.100  8900  8900 E AndroidRuntime: ${s}`;
const fell = (app) => [D('*** *** *** *** *** ***'), D(`pid: 1, tid: 2, name: RenderThread  >>> ${app} <<<`), D('signal 6 (SIGABRT), code -1 (SI_QUEUE), fault addr --------'), D("Abort message: 'out of memory'"), D('backtrace:'), D('      #00 pc 0001  /system/lib64/libhwui.so (abort)')].join('\n');
test('a crash below Java is told, with its reason and where', () => { const o = run(fell('app.flacie')); assert.match(o, /RenderThread/); assert.match(o.split('\n')[1], /out of memory.*SIGABRT/); assert.match(o, /#00 pc 0001/); });
test("another app's crash is not ours", () => assert.equal(run(fell('com.google.android.apps.messaging')), ''));
test('a Java crash is told, the one a walk asks for is not', () => {
  assert.match(run([J('FATAL EXCEPTION: main'), J('Process: app.flacie, PID: 1'), J('java.lang.IllegalStateException: x')].join('\n')), /IllegalStateException/);
  assert.equal(run([J('FATAL EXCEPTION: main'), J('Process: app.flacie, PID: 1'), J('android.app.RemoteServiceException$CrashedByAdbException: x')].join('\n')), '');
});
