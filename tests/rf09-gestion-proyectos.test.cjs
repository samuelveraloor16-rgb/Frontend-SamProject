const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const ts = require('typescript');
function load(path, deps) {
  const exports = {};
  vm.runInNewContext(ts.transpileModule(fs.readFileSync(`src/${path}`, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, jsx: ts.JsxEmit.ReactJSX } }).outputText, { exports, require: n => { assert.ok(n in deps, n); return deps[n]; }, Date, Object });
  return exports;
}
const plain = x => JSON.parse(JSON.stringify(x));
const fechas = { isoAEntrada: s => s.slice(0, 10), entradaAIso: s => /^\d{4}-\d\d-\d\d$/.test(s) && Number.isFinite(Date.parse(s)) ? `${s}T00:00:00.000Z` : null };
const logic = load('lib/edicionProyecto.ts', { './fechaEntrada': fechas });
const p = { id: 'p1', espacioId: 's1', nombre: 'Proyecto', descripcion: null, fechaInicio: '2026-01-01T12:00:00.000Z', fechaFin: '2026-02-01T12:00:00.000Z', archivado: false, esBandejaDeEntrada: false };
test('edición valida rango y conserva instantes no modificados y miembros', () => {
  const b = logic.borradorProyecto(p);
  assert.deepEqual(plain(logic.cambiosProyecto(p, b).cambios), {});
  assert.deepEqual(plain(logic.cambiosProyecto(p, { ...b, nombre: '  Nuevo ', descripcion: 'detalle', fechaFin: '' }).cambios), { nombre: 'Nuevo', descripcion: 'detalle', fechaFin: null });
  assert.match(logic.cambiosProyecto(p, { ...b, nombre: '   ' }).error, /nombre/i);
  assert.match(logic.cambiosProyecto(p, { ...b, fechaFin: '2025-01-01' }).error, /fecha/i);
  assert.match(logic.cambiosProyecto(p, { ...b, fechaFin: 'incorrecta' }).error, /formato/i);
});
test('API usa PATCH y POST exactos, propagando errores del servidor', async () => {
  const calls = [];
  const api = load('api/proyectos.ts', { './client': { request: async (...a) => { calls.push(plain(a)); if (a[0].includes('fallo')) throw new Error('403'); return p; } }, './espacios': { queryString: () => '' } });
  await api.actualizarProyecto('p/1', { nombre: 'Nuevo' }); await api.archivarProyecto('p/1', true); await api.archivarProyecto('p/1', false);
  assert.deepEqual(calls, [['/proyectos/p%2F1', { method: 'PATCH', body: { nombre: 'Nuevo' } }], ['/proyectos/p%2F1/archivar', { method: 'POST', body: { archivado: true } }], ['/proyectos/p%2F1/archivar', { method: 'POST', body: { archivado: false } }]]);
  await assert.rejects(api.archivarProyecto('fallo', true), /403/);
});
function harness(project = p) {
  const slots = []; let i = 0; const alerts = [], sent = [], keys = []; let options;
  const react = { useState(init) { const n = i++; if (!(n in slots)) slots[n] = typeof init === 'function' ? init() : init; return [slots[n], v => { slots[n] = typeof v === 'function' ? v(slots[n]) : v; }]; }, useRef(init) { const n = i++; return slots[n] ??= { current: init }; } };
  const jsx = { jsx: (type, props) => ({ type, props }), jsxs: (type, props) => ({ type, props }) };
  const C = load('components/GestionProyecto.tsx', { react, 'react/jsx-runtime': jsx, 'react-native': { Alert: { alert: (...a) => alerts.push(a) }, Text: 'Text', View: 'View', Pressable: 'Pressable' }, '@tanstack/react-query': { useQueryClient: () => ({ invalidateQueries: async x => keys.push(plain(x.queryKey)) }), useMutation: o => { options = o; return { isPending: false, mutate: x => sent.push(x) }; } }, '../api/proyectos': {}, '../api/tokenStorage': { getTokenVersion: () => 1 }, '../api/client': { mensajeDeError: () => 'Error' }, '../lib/edicionProyecto': logic, '../lib/accionesProyecto': { resultadoIncierto: e => e.statusCode >= 500 }, '../lib/useGuardaContexto': { useGuardaContexto: () => ({ capturar: () => () => true }) }, './FormField': { FormField: 'FormField' }, './SelectorMiembrosProyecto': { SelectorMiembrosProyecto: 'SelectorMiembrosProyecto' } }).GestionProyecto;
  function render() { i = 0; return C({ proyecto: project }); }
  function all(x) { return !x || typeof x !== 'object' ? [] : [x, ...Object.values(x).flatMap(all)]; }
  function button(tree, text) { return all(tree).find(x => x.type === 'Pressable' && (x.props.accessibilityLabel === text || all(x.props.children).some(n => n.type === 'Text' && n.props.children === text))); }
  return { render, button, alerts, sent, keys, get options() { return options; } };
}
test('archivar exige confirmación, protege Bandeja y bloquea doble envío; invalida cachés', async () => {
  const h = harness(); h.button(h.render(), 'Archivar proyecto').props.onPress(); assert.equal(h.sent.length, 0);
  h.alerts[0][2][1].onPress(); h.alerts[0][2][1].onPress(); assert.equal(h.sent.length, 1); assert.equal(h.sent[0].archivado, true);
  await h.options.onSuccess(p, h.sent[0]); assert.ok(h.keys.some(k => k[0] === 'proyecto' && k[1] === 'p1')); assert.ok(h.keys.some(k => k[0] === 'proyectos'));
  assert.equal(harness({ ...p, esBandejaDeEntrada: true }).render(), null);
  const archived = harness({ ...p, archivado: true }); assert.equal(archived.button(archived.render(), 'Editar proyecto'), undefined); archived.button(archived.render(), 'Desarchivar proyecto').props.onPress(); archived.alerts[0][2][1].onPress(); assert.equal(archived.sent[0].archivado, false);
});
