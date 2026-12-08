const test = require('node:test');
const assert = require('node:assert/strict');
const { loader } = require('./rf27-confirmation-fixture.cjs');

function setup({ os = 'android', go = false, environment = 'bare', version } = {}) {
  const calls = [], active = new Set();
  const listener = name => callback => {
    calls.push(name);
    const subscription = { callback, remove: () => { calls.push(`remove:${name}`); active.delete(subscription); } };
    active.add(subscription);
    return subscription;
  };
  const notifications = {
    IosAuthorizationStatus: { AUTHORIZED: 2, PROVISIONAL: 3, EPHEMERAL: 4 },
    AndroidImportance: { DEFAULT: 3 },
    setNotificationHandler: () => calls.push('handler'),
    addNotificationReceivedListener: listener('received'),
    addNotificationResponseReceivedListener: listener('response'),
    addPushTokenListener: listener('token'),
    getLastNotificationResponse: () => null,
    setNotificationChannelAsync: async () => calls.push('channel'),
    getPermissionsAsync: async () => { calls.push('permissions'); return { granted: true, ios: { status: 2 } }; },
    requestPermissionsAsync: async () => { throw Error('Unexpected permission prompt'); },
    getExpoPushTokenAsync: async () => { calls.push('remote-token'); return { data: 'ExpoPushToken[synthetic]' }; },
  };
  const api = loader({
    'expo': { isRunningInExpoGo: () => go },
    'expo-constants': { default: { executionEnvironment: environment, expoVersion: version,
      easConfig: { projectId: '00000000-0000-0000-0000-000000000000' } }, __esModule: true },
    'expo-device': { isDevice: true }, 'expo-notifications': notifications,
    'expo-secure-store': {}, 'react-native': { Platform: { OS: os } },
    '../api/dispositivos': { dispositivosApi: {} },
    '../api/client': { ApiRequestError: class extends Error {}, request: () => { throw Error('No HTTP allowed'); } },
  })('src/push/expoPush.ts');
  return { api, calls, active };
}

for (const version of [null, undefined]) {
  test(`Expo Go Android storeClient, expoVersion ${version}: no listeners ni permisos/token remoto`, async () => {
    const f = setup({ go: true, environment: 'storeClient', version });
    assert.equal(f.api.nativePushAvailable(), false);
    for (let mount = 0; mount < 2; mount++) f.api.listenPush({})();
    for (const ask of [false, true]) assert.ok((await f.api.expoToken(ask)).motivo);
    assert.deepEqual(f.calls, []);
    assert.equal(f.active.size, 0);
  });
}
for (const environment of ['bare', 'standalone', 'storeClient']) {
  test(`Build propio ${environment}: ruta original, cleanup y remount sin acumulación`, async () => {
    const f = setup({ environment });
    assert.equal(f.api.nativePushAvailable(), true);
    for (let mount = 0; mount < 2; mount++) {
      const cleanup = f.api.listenPush({});
      assert.equal(f.active.size, 3);
      cleanup();
      assert.equal(f.active.size, 0);
    }
    for (const name of ['received', 'response', 'token']) {
      assert.equal(f.calls.filter(c => c === name).length, 2);
      assert.equal(f.calls.filter(c => c === `remove:${name}`).length, 2);
    }
    assert.equal((await f.api.expoToken(false)).plataforma, 'ANDROID');
    assert.ok(f.calls.includes('permissions'));
    assert.ok(f.calls.includes('remote-token'));
  });
}
test('iOS conserva exactamente la guarda previa por expoVersion', () => {
  for (const version of [null, 'synthetic-version']) {
    const f = setup({ os: 'ios', go: true, environment: 'storeClient', version });
    assert.equal(f.api.nativePushAvailable(), version === null);
    const cleanup = f.api.listenPush({});
    assert.equal(f.active.size, version === null ? 3 : 0);
    cleanup();
    assert.equal(f.active.size, 0);
  }
});
test('web permanece sin push remoto', async () => {
  const f = setup({ os: 'web' });
  f.api.listenPush({})();
  assert.ok((await f.api.expoToken(true)).motivo);
  assert.deepEqual(f.calls, []);
});
