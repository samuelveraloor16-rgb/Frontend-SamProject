// Cliente HTTP + ChatHost + ChatSubmission reales; servidor/control de sesión ficticios.
// No abre sockets, no usa cuentas reales ni pretende validar el motor de cuotas backend.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');
const tick = () => new Promise(resolve => setImmediate(resolve));
const version = 'groq-aviso-v1.0';
const response = (status, data) => ({ status, ok: status >= 200 && status < 300,
  headers: { get: () => null }, text: async () => JSON.stringify(data) });
const snapshot = (consumidas, motivos = [], local = true) => ({
  version: 'groq-por-llamada-v2', unidad: 'tokens_proveedor', diaUTC: '2026-12-10',
  refillEn: '2026-12-11T00:00:00.000Z', proveedorActivo: true,
  invocacionDisponible: false, motivo: 'ADMISION_LOCAL_NO_DISPONIBLE', politicaComercialRatificada: false,
  consultas: { limite: 10, consumidas, saldoEfectivo: 0 },
  tokens: { limiteUsuarioDia: 20000, cargadosOReservados: 2650, realesConfirmados: 0,
    totalReal: null, incertidumbre: true, pendientesOInciertas: 1 },
  porInvocacion: { maxProviderRoundtrips: 3, deadlineMs: 15000, inputPorLlamada: 2150,
    outputPorLlamada: 500, inputPorConsulta: 6450, outputPorConsulta: 1500,
    reservaMinimaAdmision: 2650, saldoEsAdmisionInicial: true },
  disponibilidad: { alcance: 'ADMISION_NO_AUTORIZACION', local: { saldoConsultas: 8, admisiblePorCuota: local },
    remota: { admisible: false, motivos } },
});

function fixture() {
  const modules = new Map(), calls = [], subscriptions = new Set(), pending = [];
  const accepted = new Set(); let user = 'actor-A', generation = 1, tokenVersion = 1;
  let dto = snapshot(2), returnedVersion = version, deferConsent = false, refreshes = 0;
  const auth = {
    capturarSesion: () => user ? { usuarioId: user, generation, tokenVersion } : null,
    esSesionActual: s => !!s && !!user && s.usuarioId === user && s.generation === generation && s.tokenVersion === tokenVersion,
    subscribeSesion: fn => { subscriptions.add(fn); return () => subscriptions.delete(fn); },
  };
  const captureToken = () => user ? `fixture-${user}-${generation}` : null;
  function load(file) {
    file = path.normalize(file); if (modules.has(file)) return modules.get(file);
    const exports = {};
    vm.runInNewContext(ts.transpileModule(fs.readFileSync(file, 'utf8'), { compilerOptions: {
      module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022,
    } }).outputText, { exports, Error, AbortController, setTimeout, clearTimeout,
      fetch: async (url, options) => {
        const actor = user, call = { actor, url, options }; calls.push(call);
        if (url.endsWith('/asistente/consentimiento')) {
          const key = `${actor}:${version}`;
          if (options.method === 'GET' && deferConsent) {
            return new Promise(resolve => { call.resolve = resolve; });
          }
          if (options.method === 'POST') {
            assert.deepEqual(JSON.parse(options.body), { version }); accepted.add(key);
          }
          if (options.method === 'DELETE') accepted.delete(key);
          return response(200, { version: returnedVersion, aceptado: accepted.has(key) });
        }
        if (url.endsWith('/asistente/consumo')) { assert.equal(options.body, undefined); return response(200, dto); }
        assert.match(url, /\/proyectos\/[^/]+\/asistente\/consultas$/);
        assert.deepEqual(Object.keys(JSON.parse(options.body)), ['pregunta']);
        return new Promise((resolve, reject) => { pending.push({ ...call, resolve, reject }); });
      }, require: name => {
        if (name === './config') return { API_BASE_URL: 'https://fixture.invalid/api/v1' };
        if (name === './tokenStorage') return { getToken: captureToken, getTokenVersion: () => tokenVersion };
        assert.ok(name.startsWith('.')); return load(path.join(path.dirname(file), name + '.ts'));
      } });
    modules.set(file, exports); return exports;
  }
  const api = load('src/api/asistente.ts'), client = load('src/api/client.ts');
  function change(next) { user = next; generation++; tokenVersion++; subscriptions.forEach(fn => fn()); }
  client.setUnauthorizedHandler(() => change(null), () => {
    const stamp = auth.capturarSesion(); return () => auth.esSesionActual(stamp);
  });
  const { ChatHost } = load('src/lib/ChatHost.ts'), host = new ChatHost(auth);
  const { ChatSubmission } = load('src/lib/ChatSubmission.ts');
  let observed;
  function open(project = 'project-A') {
    const ticket = host.abrirChat(project); assert.ok(ticket); host.confirmarAcceso(ticket, auth.capturarSesion());
    const stamp = auth.capturarSesion(), session = host.getSnapshot().session;
    return new ChatSubmission({ host,
      current: () => auth.esSesionActual(stamp) && host.getSnapshot().session === session,
      authenticated: () => auth.esSesionActual(stamp),
      getConsent: api.obtenerConsentimientoAsistente, accept: api.aceptarConsentimientoAsistente,
      withdraw: api.retirarConsentimientoAsistente, send: api.consultarAsistenteGroq,
      refresh: async () => { refreshes++; observed = await api.obtenerConsumoAsistente(); },
      denied: () => host.notificarRevocacion(), received: () => {},
    });
  }
  return { api, calls, pending, host, open, change, accepted,
    deferConsent: () => { deferConsent = true; }, setVersion: v => { returnedVersion = v; },
    setSnapshot: value => { dto = value; }, observed: () => observed, refreshes: () => refreshes };
}

test('aceptación servidor por cuenta y versión, compartida entre proyectos; logout no copia ni retira', async () => {
  const f = fixture(); let c = f.open(); await c.refrescarConsentimiento();
  assert.equal(c.getSnapshot().consent, false); c.leerAviso(); await c.aceptarAviso();
  assert.equal(f.pending.length, 0); const p = c.enviarPregunta('Pregunta autocontenida'); await tick();
  f.pending[0].resolve(response(200, { respuesta: 'Literal backend.' })); await p;
  c.dispose(); c = f.open('project-B'); await c.refrescarConsentimiento();
  assert.equal(c.getSnapshot().consent, true);
  const second = c.enviarPregunta('Otra pregunta autocontenida'); await tick();
  assert.equal(c.getSnapshot().phase, 'enviando');
  f.pending[1].resolve(response(200, { respuesta: 'Otro proyecto.' })); await second;
  c.dispose(); f.change(null); f.change('actor-B'); c = f.open(); await c.refrescarConsentimiento();
  assert.equal(c.getSnapshot().consent, false); const third = c.enviarPregunta('Pregunta de otra cuenta'); await tick();
  assert.equal(c.getSnapshot().phase, 'enviando'); assert.equal(f.pending.length, 3);
  f.pending[2].resolve(response(200, { respuesta: 'Local de otra cuenta sin aceptar.' })); await third;
  assert.equal(f.accepted.has(`actor-B:${version}`), false);
  c.dispose(); f.change('actor-A'); c = f.open(); await c.refrescarConsentimiento();
  assert.equal(c.getSnapshot().consent, true);
  assert.equal(f.calls.filter(x => x.options.method === 'POST' && x.url.endsWith('/consentimiento')).length, 1);
  assert.equal(f.calls.some(x => x.options.method === 'DELETE'), false);
});

for (const event of ['otra-cuenta', 'logout-login-misma-cuenta', 'otro-proyecto', 'ABA-proyecto']) {
  test(`GET consentimiento tardío no concede aceptación tras ${event}`, async () => {
    const f = fixture(); const c = f.open(); f.deferConsent();
    const p = c.refrescarConsentimiento(); const request = f.calls[0];
    if (event === 'otra-cuenta') f.change('actor-B');
    if (event === 'logout-login-misma-cuenta') { f.change(null); f.change('actor-A'); }
    if (event === 'otro-proyecto') f.open('project-B');
    if (event === 'ABA-proyecto') { f.open('project-B'); f.open('project-A'); }
    request.resolve(response(200, { version, aceptado: true })); await p;
    assert.equal(c.getSnapshot().consent, null); assert.equal(f.pending.length, 0);
    assert.equal(await c.aceptarAviso(), false); assert.equal(await c.enviarPregunta('Pregunta antigua'), false);
    assert.equal(f.host.getSnapshot().messages.length, 0);
  });
}
test('versión nueva/desconocida de privacidad no autoacepta ni bloquea consultas locales', async () => {
  const f = fixture(); f.accepted.add(`actor-A:${version}`); f.setVersion('groq-aviso-futuro');
  const c = f.open(); await c.refrescarConsentimiento();
  assert.equal(c.getSnapshot().consent, null); assert.equal(c.getSnapshot().phase, 'idle');
  assert.equal(f.pending.length, 0); assert.equal(f.calls.every(x => x.options.method === 'GET'), true);
  const p = c.enviarPregunta('Pregunta local autocontenida'); await tick();
  f.pending[0].resolve(response(200, { respuesta: 'Local.' })); await p;
  assert.equal(c.getSnapshot().consent, null);
});

for (const motivos of [['TOKENS_USUARIO'], ['TOKENS_GLOBAL'], ['CUARENTENA', 'CONCURRENCIA'],
  ['RETRY_AFTER_REMOTO'], ['RESTRICCION_REMOTA_SIN_PLAZO'], ['RPM', 'RPD', 'TPM', 'TPD'], ['NUEVO_MOTIVO']]) {
  test(`rechazo POST con snapshot remoto ${motivos.join('+')}: relectura literal, incertidumbre sin reembolso`, async () => {
    const f = fixture(); f.accepted.add(`actor-A:${version}`); f.setSnapshot(snapshot(2, motivos));
    const c = f.open(); const p = c.enviarPregunta('Pregunta autocontenida'); await tick();
    f.pending[0].resolve(response(503, { statusCode: 503, error: 'Service Unavailable', message: 'PRIVATE' })); await p;
    assert.equal(f.refreshes(), 1); assert.equal(f.pending.length, 1);
    const dto = f.observed(); assert.equal(dto.consultas.consumidas, 2); assert.equal(dto.consultas.saldoEfectivo, 0);
    assert.equal(dto.disponibilidad.local.admisiblePorCuota, true);
    assert.deepEqual(Array.from(dto.disponibilidad.remota.motivos), motivos);
    assert.equal(dto.tokens.totalReal, null); assert.equal(dto.tokens.cargadosOReservados, 2650);
    assert.match(f.host.getSnapshot().messages[1].texto, /puede haber consumido cuota/);
    assert.doesNotMatch(f.host.getSnapshot().messages[1].texto, /PRIVATE|tokens agotados|cuarentena/i);
    assert.equal(c.getSnapshot().phase, 'idle');
  });
}
test('revocación remota: POST403 guía Configuración sin revocar proyecto, releer ni autoaceptar', async () => {
  const f = fixture(); f.accepted.add(`actor-A:${version}`); const c = f.open();
  const p = c.enviarPregunta('Pregunta autocontenida'); await tick(); f.accepted.clear();
  f.pending[0].resolve(response(403, { statusCode: 403, error: 'Forbidden', message: 'Consentimiento del asistente requerido' })); await p;
  assert.equal(c.getSnapshot().consent, null); assert.ok(f.host.getSnapshot().context);
  assert.match(c.getSnapshot().message, /proveedor.*consentimiento vigente.*Configuración/);
  assert.equal(f.refreshes(), 1); assert.equal(c.getSnapshot().phase, 'idle'); assert.equal(f.pending.length, 1);
  assert.equal(f.calls.some(x => x.url.endsWith('/consentimiento')), false);
  assert.equal(f.calls.filter(x => x.options.method === 'POST' && x.url.endsWith('/consentimiento')).length, 0);
});
test('POST tardío después de cambiar cuenta no actualiza consumo ni conversación de otra cuenta', async () => {
  const f = fixture(); f.accepted.add(`actor-A:${version}`); const c = f.open();
  const p = c.enviarPregunta('Pregunta autocontenida'); await tick(); f.change('actor-B');
  const other = f.open(); await other.refrescarConsentimiento();
  f.pending[0].resolve(response(503, { message: 'PRIVATE', error: 'Service Unavailable' })); await p;
  assert.equal(f.refreshes(), 0); assert.equal(f.host.getSnapshot().messages.length, 0);
  assert.equal(other.getSnapshot().consent, false);
});
for (const alter of [dto => { dto.version = 'version-no-soportada'; },
  dto => { dto.tokens.totalReal = -1; }, dto => { dto.porInvocacion.saldoEsAdmisionInicial = false; }]) {
  test('DTO base incompatible falla cerrado sin sustituir contador ni aceptación', async () => {
    const f = fixture(), dto = snapshot(2); alter(dto); f.setSnapshot(dto);
    await assert.rejects(f.api.obtenerConsumoAsistente(), e => e.tipo === 'respuesta_invalida');
    assert.equal(f.pending.length, 0); assert.equal(f.accepted.size, 0);
    assert.equal(f.calls.length, 1);
  });
}
for (const alter of [d => { d.alcance = 'AUTORIZACION'; }, d => { d.local.saldoConsultas = -1; },
  d => { d.local.admisiblePorCuota = 'false'; }, d => { d.remota.motivos = [503]; }]) {
  test('extensión incompatible se ignora sin inventar saldo local desde saldo remoto cero', async () => {
    const f = fixture(), dto = snapshot(2); alter(dto.disponibilidad); f.setSnapshot(dto);
    const value = await f.api.obtenerConsumoAsistente();
    assert.equal(value.disponibilidad, undefined); assert.equal(value.consultas.consumidas, 2);
    assert.equal(value.consultas.saldoEfectivo, 0); assert.equal(f.pending.length, 0);
  });
}
test('error de red después de admisión: GET conserva cargo incierto sin replay ni compensación cliente', async () => {
  const f = fixture(); f.accepted.add(`actor-A:${version}`); const c = f.open();
  const p = c.enviarPregunta('Pregunta autocontenida'); await tick();
  f.setSnapshot(snapshot(2, ['CONCURRENCIA', 'CUARENTENA'])); f.pending[0].reject(Error('PRIVATE'));
  await p; await tick();
  assert.equal(f.refreshes(), 1); assert.equal(f.pending.length, 1);
  assert.equal(f.observed().tokens.totalReal, null); assert.equal(f.observed().tokens.incertidumbre, true);
  assert.equal(f.observed().tokens.cargadosOReservados, 2650);
  assert.match(f.host.getSnapshot().messages[1].texto, /puede haber consumido cuota/);
  assert.doesNotMatch(f.host.getSnapshot().messages[1].texto, /PRIVATE/);
});
test('primer uso, revocado y otra cuenta/proyecto: local sin GET/POST consentimiento ni identidad en body', async () => {
  const f = fixture();
  for (const [index, actor, project] of [[0, 'actor-A', 'project-A'], [1, 'actor-A', 'project-B'],
    [2, 'actor-B', 'project-A'], [3, 'actor-A', 'project-A']]) {
    f.change(actor); f.accepted.clear(); // servidor ficticio: ausente o revocado
    const c = f.open(project), p = c.enviarPregunta('Pregunta local autocontenida');
    assert.equal(c.getSnapshot().phase, 'enviando'); await tick();
    assert.match(f.pending[index].url, new RegExp(`/proyectos/${project}/asistente/consultas$`));
    assert.equal(f.pending[index].options.headers.Authorization, `Bearer fixture-${actor}-${index + 2}`);
    f.pending[index].resolve(response(200, { respuesta: 'Respuesta local sin aceptación.' })); await p;
    assert.equal(c.getSnapshot().consent, null); c.dispose();
  }
  assert.equal(f.calls.some(x => x.url.endsWith('/consentimiento')), false);
  assert.equal(f.accepted.size, 0); assert.equal(f.refreshes(), 4);
});
