// Hooks/JSX simulados: no renderer React Native, HTTP ni PostgreSQL.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const ts = require('typescript');
const plain = x => JSON.parse(JSON.stringify(x));
function load(path, deps) {
  const exports = {};
  vm.runInNewContext(ts.transpileModule(fs.readFileSync(`src/${path}`, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, jsx: ts.JsxEmit.ReactJSX } }).outputText,
    { exports, require: n => { assert.ok(n in deps, n); return deps[n]; } });
  return exports;
}
function harness() {
  const slots = [], sent = [], invalid = []; let i = 0, options, alive = true, version = 1, ended = 0, denied = 0, props = {}, answer;
  const react = {
    useState(init) { const n = i++; if (!(n in slots)) slots[n] = typeof init === 'function' ? init() : init; return [slots[n], v => slots[n] = typeof v === 'function' ? v(slots[n]) : v]; },
    useRef(init) { const n = i++; return slots[n] ??= { current: init }; },
  };
  const C = load('components/CrearSubtareaForm.tsx', {
    react, 'react/jsx-runtime': { jsx: (type, props) => ({ type, props }), jsxs: (type, props) => ({ type, props }) },
    'react-native': { Pressable: 'Pressable', Text: 'Text', TextInput: 'TextInput', View: 'View' },
    '@tanstack/react-query': { useQueryClient: () => ({ invalidateQueries: a => invalid.push(a) }), useMutation: o => { options = o; return { isPending: false, mutate: op => sent.push(op) }; } },
    '../api/tareas': { crearSubtarea: async () => answer }, '../api/client': { mensajeDeError: () => 'Validación rechazada' },
    '../api/tokenStorage': { getTokenVersion: () => version },
    '../lib/accionesProyecto': { accesoDenegado: e => [403,404].includes(e.statusCode), resultadoIncierto: e => !e.statusCode || e.statusCode >= 500,
      clavesInvalidacionTrasEditarTarea: op => [['tarea', op.tareaId], ['progreso', op.proyectoId], ['calendario', op.espacioId]] },
    '../lib/cacheTareas': { invalidarClaves: (_client, keys) => invalid.push(...plain(keys)) },
    '../lib/useGuardaContexto': { useGuardaContexto: () => ({ capturar: () => () => alive }) },
    './SelectorEtiquetasTarea': { SelectorEtiquetasTarea: 'SelectorEtiquetasTarea' },
    './SelectorResponsableTarea': { SelectorResponsableTarea: 'SelectorResponsableTarea' },
    './FechaLimiteField': { FechaLimiteField: 'FechaLimiteField' }, './PickerModal': { PickerModal: 'PickerModal' },
    './PrioridadBadge': { PrioridadBadge:'PrioridadBadge',PRIORIDAD_ORDEN:['BAJA','MEDIA','ALTA','URGENTE'] },
    '../lib/fechaEntrada': load('lib/fechaEntrada.ts', { './fechas': { ...load('lib/fechas.ts', {}),
      inicioDiaAIso: value => load('lib/fechas.ts', {}).inicioDiaAIso(value,'UTC') } }),
  }).CrearSubtareaForm;
  function all(x) { return !x || typeof x !== 'object' ? [] : [x, ...Object.values(x).flatMap(all)]; }
  const render = () => { i = 0; return C({ tareaId: 't1', proyectoId: 'p1', espacioId: 's1', disabled: false, onInicio: () => () => ended++, onAccesoPerdido: () => denied++, ...props }); };
  const field = label => all(render()).find(x => x.props?.accessibilityLabel === label || x.type === label);
  return { render, field, sent, invalid, get options() { return options; }, selector: () => all(render()).find(x => x.type === 'SelectorEtiquetasTarea'),
    leave: () => alive = false, session: () => version++, props: v => props = v, ended: () => ended, denied: () => denied, answer: v => answer = v };
}
test('subtarea envía etiquetas, bloquea doble POST y limpia solo al confirmar; invalida origen', () => {
  const h = harness(); h.field('Título de la nueva subtarea').props.onChangeText('  Revisar  ');
  h.selector().props.onSeleccionar(['e2']); const send = h.field('Añadir subtarea').props.onPress; send(); send();
  assert.equal(h.sent.length, 1); assert.deepEqual(plain(h.sent[0].input), { titulo: 'Revisar', etiquetas: ['e2'], responsableId: null });
  assert.equal(h.field('Título de la nueva subtarea').props.value, '  Revisar  ');
  assert.equal(h.invalid.length, 0);
  h.options.onSuccess({}, h.sent[0]); h.options.onSettled(null, null, h.sent[0]);
  assert.equal(h.field('Título de la nueva subtarea').props.value, '');
  assert.deepEqual(h.invalid, [['tarea','t1'], ['progreso','p1'], ['calendario','s1']]); assert.equal(h.ended(), 1);
});
test('alta de etiqueta bloquea simultáneamente subtarea; validación conserva borrador', () => {
  const h = harness(); h.field('Título de la nueva subtarea').props.onChangeText('Borrador');
  const finish = h.selector().props.onInicio(); h.field('Añadir subtarea').props.onPress(); assert.equal(h.sent.length, 0);
  finish(); h.field('Añadir subtarea').props.onPress(); h.options.onError({ statusCode: 400 }, h.sent[0]); h.options.onSettled(null, null, h.sent[0]);
  assert.equal(h.field('Título de la nueva subtarea').props.value, 'Borrador');
});
test('incierto bloquea reenvío sin éxito falso; pérdida de acceso revoca', () => {
  for (const statusCode of [503,0,403,404]) {
    const h = harness(); h.field('Título de la nueva subtarea').props.onChangeText('Borrador'); h.field('Añadir subtarea').props.onPress();
    h.options.onError({ statusCode }, h.sent[0]); h.options.onSettled(null, null, h.sent[0]);
    assert.equal(h.field('Título de la nueva subtarea').props.value, 'Borrador'); assert.equal(h.invalid.length, 0);
    if ([403,404].includes(statusCode)) assert.equal(h.denied(),1);
    else { assert.equal(h.field('Añadir subtarea').props.disabled, true); h.field('Añadir subtarea').props.onPress(); assert.equal(h.sent.length, 1); }
  }
});
test('sesión/contexto perdido no limpia borrador ni anuncia éxito; caché origen sí refresca', () => {
  for (const reason of ['leave','session']) {
    const h = harness(); h.field('Título de la nueva subtarea').props.onChangeText('Borrador'); h.field('Añadir subtarea').props.onPress(); h[reason]();
    h.options.onSuccess({}, h.sent[0]); h.options.onSettled(null,null,h.sent[0]);
    assert.equal(h.field('Título de la nueva subtarea').props.value, 'Borrador'); assert.equal(h.invalid.length,3);
    if (reason === 'leave') { assert.equal(h.field('Añadir subtarea').props.disabled,true); h.field('Añadir subtarea').props.onPress(); assert.equal(h.sent.length,1); }
  }
});
test('subtarea: error incierto fuera de foco no permite duplicar la intención al retornar', () => {
  const h = harness(); h.field('Título de la nueva subtarea').props.onChangeText('Paso'); h.field('Añadir subtarea').props.onPress(); h.leave();
  h.options.onError({ statusCode:503 },h.sent[0]); h.options.onSettled(null,null,h.sent[0]);
  assert.equal(h.field('Añadir subtarea').props.disabled,true); assert.equal(h.field('Título de la nueva subtarea').props.value,'Paso');
});
test('subtarea: HTTP sin identidad/contexto verificable se trata como incierto y conserva borrador', async () => {
  const h = harness(); h.field('Título de la nueva subtarea').props.onChangeText('Paso'); h.field('Añadir subtarea').props.onPress();
  for (const answer of [undefined, { id:'sub',proyectoId:'otro',tareaPadreId:'t1' },{ id:'sub',proyectoId:'p1',tareaPadreId:'otro' }]) {
    h.answer(answer); await assert.rejects(h.options.mutationFn(h.sent[0]),/No se pudo verificar/);
  }
  assert.equal(h.field('Título de la nueva subtarea').props.value,'Paso'); assert.equal(h.invalid.length,0);
  h.answer({ id:'sub',proyectoId:'p1',tareaPadreId:'t1' }); assert.equal((await h.options.mutationFn(h.sent[0])).id,'sub');
});
test('solo lectura bloquea subtarea y etiquetas sin POST', () => {
  const h = harness(); h.props({ disabled: true }); assert.equal(h.field('Título de la nueva subtarea').props.editable, false);
  assert.equal(h.selector().props.disabled, true); h.field('Añadir subtarea').props.onPress(); assert.equal(h.sent.length,0);
});
test('subtarea nueva permite miembro del espacio y conserva su nombre; lo limpia al confirmar', () => {
  const h = harness(); h.field('Título de la nueva subtarea').props.onChangeText('Paso');
  h.field('SelectorResponsableTarea').props.onSeleccionar({ id:'u2',nombre:'Nombre elegido',email:'e@invalid.test' });
  assert.equal(h.field('SelectorResponsableTarea').props.valor.nombre,'Nombre elegido');
  h.field('Añadir subtarea').props.onPress(); assert.equal(h.sent[0].input.responsableId,'u2');
  h.options.onSuccess({},h.sent[0]); assert.equal(h.field('SelectorResponsableTarea').props.valor,null);
});
test('subtarea: prioridad y fecha opcionales, sin POST al elegir; serializa ISO solo al enviar', () => {
  const h = harness(); h.field('Título de la nueva subtarea').props.onChangeText('Paso');
  h.field('PickerModal').props.onSeleccionar('ALTA'); h.field('FechaLimiteField').props.onChange('2026-12-31');
  assert.equal(h.sent.length,0); h.field('Añadir subtarea').props.onPress();
  assert.deepEqual(plain(h.sent[0].input), { titulo:'Paso', etiquetas:[],responsableId:null,prioridad:'ALTA',fechaLimite:'2026-12-31T00:00:00.000Z' });
  h.options.onSuccess({},h.sent[0]); h.options.onSettled(null,null,h.sent[0]);
  assert.equal(h.field('FechaLimiteField').props.value,''); assert.equal(h.field('PickerModal').props.valor,'MEDIA');
});
test('subtarea: fecha imposible bloquea envío; quitar omite fecha, bloqueo de lectura/pendiente propagado', () => {
  const h = harness(); h.field('Título de la nueva subtarea').props.onChangeText('Paso');
  h.field('FechaLimiteField').props.onChange('2026-02-30'); assert.equal(h.field('Añadir subtarea').props.disabled,true);
  h.field('Añadir subtarea').props.onPress(); assert.equal(h.sent.length,0);
  h.field('FechaLimiteField').props.onChange(''); h.field('Añadir subtarea').props.onPress();
  assert.equal('fechaLimite' in h.sent[0].input,false); assert.equal('prioridad' in h.sent[0].input,false);
  h.props({ disabled:true }); assert.equal(h.field('FechaLimiteField').props.disabled,true);
});
