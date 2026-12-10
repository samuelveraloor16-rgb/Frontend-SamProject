// Transporte ficticio: ninguna petición HTTP real ni datos personales del dispositivo.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const ts = require('typescript');

function fixture() {
  const modules = new Map(), calls = [];
  let zone = 'America/New_York', broken = false, actor = 'actor-A', generation = 1;
  const fakeIntl = { DateTimeFormat: function (locale, options) {
    if (broken) throw Error('Unavailable');
    return options ? new Intl.DateTimeFormat(locale, options) : { resolvedOptions: () => ({ timeZone: zone }) };
  } };
  function load(file) {
    file = path.normalize(file); if (modules.has(file)) return modules.get(file);
    const exports = {};
    vm.runInNewContext(ts.transpileModule(fs.readFileSync(file, 'utf8'), { compilerOptions: {
      module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022,
    } }).outputText, { exports, Error, Intl: fakeIntl, fetch: async (url, options) => {
      calls.push({ url, options });
      const data = url.endsWith('/consentimiento') ? { version: 'groq-aviso-v1.0', aceptado: false }
        : { respuesta: 'Respuesta sintética.' };
      return { status: 200, ok: true, headers: { get: () => null }, text: async () => JSON.stringify(data) };
    }, require: name => {
      if (name === './config') return { API_BASE_URL: 'https://fixture.invalid/api/v1' };
      if (name === './tokenStorage') return { getToken: () => `fixture-${actor}`, getTokenVersion: () => generation };
      assert.ok(name.startsWith('.')); return load(path.join(path.dirname(file), name + '.ts'));
    } }); modules.set(file, exports); return exports;
  }
  return { api: load('src/api/asistente.ts'), calls,
    zone: value => { zone = value; }, broken: () => { broken = true; },
    missingIntl: () => { fakeIntl.DateTimeFormat = undefined; },
    switchAccount: () => { actor = 'actor-B'; generation++; } };
}

for (const zone of ['America/New_York', 'America/Guayaquil', 'Europe/Madrid', 'UTC', 'Etc/GMT+5']) {
  test(`POST envía zona IANA validada ${zone}, conserva JWT/baseURL/body exactos`, async () => {
    const f = fixture(); f.zone(zone);
    await f.api.consultarAsistenteGroq('project-A', { pregunta: 'Pregunta sintética' });
    const c = f.calls[0];
    assert.equal(c.url, 'https://fixture.invalid/api/v1/proyectos/project-A/asistente/consultas');
    assert.equal(c.options.method, 'POST');
    assert.deepEqual(JSON.parse(c.options.body), { pregunta: 'Pregunta sintética' });
    assert.deepEqual(JSON.parse(JSON.stringify(c.options.headers)), {
      'Cache-Control': 'no-store', 'X-Sam-Time-Zone': new Intl.DateTimeFormat('en', { timeZone: zone }).resolvedOptions().timeZone,
      Accept: 'application/json', 'Content-Type': 'application/json', Authorization: 'Bearer fixture-actor-A',
    });
  });
}
for (const zone of [undefined, null, '', 42, '+05:00', 'GMT+0500', 'Zona/Desconocida',
  'America/New_York\r\nOther: value', 'x'.repeat(129)]) {
  test(`zona ausente/no IANA (${JSON.stringify(zone)}): omite header sin inventar default`, async () => {
    const f = fixture(); f.zone(zone);
    await f.api.consultarAsistenteGroq('project-A', { pregunta: 'Pregunta sintética' });
    assert.equal(f.calls[0].options.headers['X-Sam-Time-Zone'], undefined);
    assert.equal(f.calls.length, 1);
    assert.deepEqual(JSON.parse(f.calls[0].options.body), { pregunta: 'Pregunta sintética' });
  });
}
test('resolución Intl falla: consulta sigue sin header, sin retry ni otros datos del dispositivo', async () => {
  const f = fixture(); f.broken();
  await f.api.consultarAsistenteGroq('project-A', { pregunta: 'Pregunta sintética' });
  assert.equal(f.calls.length, 1); assert.equal(f.calls[0].options.headers['X-Sam-Time-Zone'], undefined);
  assert.deepEqual(Object.keys(f.calls[0].options.headers).sort(), ['Accept', 'Authorization', 'Cache-Control', 'Content-Type']);
});
test('Intl.DateTimeFormat ausente: no impide POST ni envía una zona supuesta', async () => {
  const f = fixture(); f.missingIntl();
  await f.api.consultarAsistenteGroq('project-A', { pregunta: 'Pregunta sintética' });
  assert.equal(f.calls.length, 1); assert.equal(f.calls[0].options.headers['X-Sam-Time-Zone'], undefined);
});
test('cada POST resuelve de nuevo; cambio de cuenta/proyecto no hereda zona ni token', async () => {
  const f = fixture(); await f.api.consultarAsistenteGroq('project-A', { pregunta: 'Primera sintética' });
  f.zone('Europe/Madrid'); f.switchAccount();
  await f.api.consultarAsistenteGroq('project-B', { pregunta: 'Segunda sintética' });
  assert.equal(f.calls[0].options.headers['X-Sam-Time-Zone'], 'America/New_York');
  assert.equal(f.calls[1].options.headers['X-Sam-Time-Zone'], 'Europe/Madrid');
  assert.equal(f.calls[1].options.headers.Authorization, 'Bearer fixture-actor-B');
  assert.match(f.calls[1].url, /\/proyectos\/project-B\/asistente\/consultas$/);
  f.zone(undefined); await f.api.consultarAsistenteGroq('project-A', { pregunta: 'Tercera sintética' });
  assert.equal(f.calls[2].options.headers['X-Sam-Time-Zone'], undefined);
});
test('GET consentimiento no recibe zona ni modifica aceptación; helper no amplía endpoints', async () => {
  const f = fixture(); await f.api.obtenerConsentimientoAsistente();
  assert.equal(f.calls[0].options.method, 'GET'); assert.equal(f.calls[0].options.body, undefined);
  assert.equal(f.calls[0].options.headers['X-Sam-Time-Zone'], undefined);
  assert.deepEqual(Object.keys(f.api).filter(x => /zona|timeZone/i.test(x)), []);
});
