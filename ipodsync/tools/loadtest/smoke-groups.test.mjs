// node --test smoke-groups.test.mjs : which smoke groups a set of changed phone files needs (3g2)
import test from 'node:test';
import assert from 'node:assert/strict';
import { groupsFor } from './smoke-groups.mjs';

test('a look-only change runs only the core checks', () => {
  assert.equal(groupsFor(['android/app/src/main/java/com/ipodemu/player/HomeTopUi.kt']), 'core');
});
test('Now Playing changes add Up next', () => {
  assert.equal(groupsFor(['android/app/src/main/java/com/ipodemu/player/NowPlayingUi.kt']), 'upnext');
});
test('Settings or cache changes add Storage', () => {
  assert.equal(groupsFor(['android/app/src/main/java/com/ipodemu/player/SettingsUi.kt', 'android/app/src/main/java/com/ipodemu/ArtCache.kt']), 'storage');
});
test('playback, library, start-up or build changes run everything', () => {
  for (const f of ['android/app/src/main/java/com/ipodemu/playback/PlayerController.kt', 'android/app/src/main/java/com/ipodemu/library/Library.kt',
    'android/app/src/main/java/com/ipodemu/App.kt', 'android/app/build.gradle.kts', 'android/app/src/main/AndroidManifest.xml'])
    assert.equal(groupsFor([f]), 'all', f);
});
test('no phone files changed still runs the core', () => assert.equal(groupsFor(['ipodsync/src/FLACie.App/x.razor']), 'core'));
test('a big change (over 40 files) runs everything', () => {
  assert.equal(groupsFor(Array.from({ length: 41 }, (_, i) => `android/app/src/main/java/com/ipodemu/player/P${i}.kt`)), 'all');
});
test('tests and docs never widen it', () => assert.equal(groupsFor(['android/app/src/test/java/com/ipodemu/player/XTest.kt']), 'core'));
