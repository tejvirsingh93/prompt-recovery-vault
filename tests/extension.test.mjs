import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import vm from 'node:vm';

const manifest = JSON.parse(
  await readFile(new URL('../manifest.json', import.meta.url), 'utf8'),
);
const constantsSource = await readFile(
  new URL('../src/shared/constants.js', import.meta.url),
  'utf8',
);
const utilsSource = await readFile(
  new URL('../src/shared/utils.js', import.meta.url),
  'utf8',
);

function createExtensionContext() {
  const stored = {};
  const context = {
    console,
    Date,
    Intl,
    Math,
    Promise,
    setTimeout,
    clearTimeout,
    chrome: {
      storage: {
        local: {
          get(keys, callback) {
            callback(Object.fromEntries(keys.map((key) => [key, stored[key]])));
          },
          set(values, callback) {
            Object.assign(stored, values);
            callback();
          },
        },
      },
      runtime: {
        lastError: null,
        sendMessage(_message, callback) {
          callback({ ok: true });
        },
      },
    },
  };
  context.self = context;
  vm.createContext(context);
  vm.runInContext(constantsSource, context);
  vm.runInContext(utilsSource, context);
  return context;
}

test('requests only the permissions and hosts required by the product', () => {
  assert.equal(manifest.manifest_version, 3);
  assert.deepEqual(manifest.permissions, ['storage', 'alarms', 'tabs']);
  assert.deepEqual(manifest.host_permissions, [
    'https://chatgpt.com/*',
    'https://chat.openai.com/*',
    'https://claude.ai/*',
  ]);
});

test('normalizes prompt text and bounds user settings', async () => {
  const context = createExtensionContext();
  const utils = context.PromptVaultUtils;

  assert.equal(utils.normalizeText('  one\r\ntwo\u00a0  '), 'one\ntwo');
  assert.equal(utils.getPreview('x'.repeat(300)).length, 240);
  assert.equal(utils.clampNumber('5000', 15, 1800, 60), 1800);

  const settings = await utils.saveSettings({
    autoTrack: false,
    checkpointIntervalSeconds: 1,
    recentLimit: 1000,
    theme: 'invalid',
  });
  assert.deepEqual(JSON.parse(JSON.stringify(settings)), {
    autoTrack: false,
    checkpointIntervalSeconds: 15,
    recentLimit: 500,
    theme: 'system',
  });
});

test('contains no remote-code execution primitives', async () => {
  const files = [
    '../src/background/service-worker.js',
    '../src/content/content-script.js',
    '../src/ui/popup.js',
  ];
  for (const relativePath of files) {
    const source = await readFile(new URL(relativePath, import.meta.url), 'utf8');
    assert.doesNotMatch(source, /\beval\s*\(/);
    assert.doesNotMatch(source, /\bnew\s+Function\s*\(/);
  }
});
