/** RF07 focal: handlers originales/JSX instrumentado, sin red ni renderer nativo. */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const ts = require('typescript');
const { QueryClient, QueryObserver } = require('@tanstack/react-query');
function load(file, deps = {}) {
  const exports = {};
  vm.runInNewContext(ts.transpileModule(fs.readFileSync(`src/${file}`, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, jsx: ts.JsxEmit.ReactJSX },
  }).outputText, { exports, URLSearchParams, require: name => {
    assert.ok(name in deps, `Import no permitido: ${name}`); return deps[name];
  } });
  return exports;
}
const plain = x => JSON.parse(JSON.stringify(x));
class ApiRequestError extends Error { constructor(statusCode) { super('detalle técnico que no debe mostrarse'); this.statusCode = statusCode; } }
const logic = load('lib/miembrosEspacio.ts', { '../api/client': { ApiRequestError } });
const deferred = () => { let resolve, reject; const promise = new Promise((a, b) => { resolve = a; reject = b; }); return { promise, resolve, reject }; };
const flush = async () => { for (let i = 0; i < 80; i++) await Promise.resolve(); };
const miembro = { usuarioId: 'otro', nombre: 'Persona QA', email: 'qa@example.invalid', rol: 'MIEMBRO' };
const sello = { usuarioId: 'yo', generation: 1, tokenVersion: 2 };
const page = (pagina = 1, datos = [miembro]) => ({ datos, meta: { pagina, tamanoPagina: 20, total: 21, totalPaginas: 2 } });
const jsx = { jsx: (type, props) => ({ type, props }), jsxs: (type, props) => ({ type, props }) };
const native = Object.fromEntries(['ActivityIndicator', 'Modal', 'Pressable', 'Text', 'View'].map(k => [k, k]));
function nodes(tree) {
  if (!tree || typeof tree !== 'object') return [];
  if (Array.isArray(tree)) return tree.flatMap(nodes);
  return [tree, ...nodes(tree.props?.children)];
}
const button = (tree, label) => nodes(tree).find(n => n.type === 'Pressable' && n.props.accessibilityLabel === label);
const text = tree => nodes(tree).filter(n => n.type === 'Text').map(n => JSON.stringify(n.props.children)).join(' ');
function harness({ admin = true, personal = false, self = false, targetAdmin = false, adminCount = 2, request = async () => ({}), status = 0 } = {}) {
  let cursor = 0, current = true, focused = true, generation = 1, queryOptions, focusEffect;
  const values = [], calls = [], nav = [], invalidations = [];
  const refetch = async () => { calls.push(['refetch']); return {}; };
  const query = { isSuccess: true, isError: !!status, error: new ApiRequestError(status), isFetching: false, isPending: false, refetch,
    totalAdministradores: adminCount === null ? undefined : adminCount };
  const client = { cancelQueries: async ({ queryKey }) => invalidations.push(['cancel', plain(queryKey)]),
    invalidateQueries: async ({ queryKey }) => invalidations.push(['invalidate', plain(queryKey)]),
    removeQueries: ({ queryKey }) => invalidations.push(['remove', plain(queryKey)]),
    resetQueries: async ({ queryKey }) => invalidations.push(['reset', plain(queryKey)]) };
  const react = {
    useState(initial) { const i = cursor++; if (!(i in values)) values[i] = initial; return [values[i], next => { values[i] = typeof next === 'function' ? next(values[i]) : next; }]; },
    useRef(initial) { const i = cursor++; return values[i] ?? (values[i] = { current: initial }); },
    useMemo(fn, deps) { const i = cursor++; if (!values[i] || deps.some((d, j) => d !== values[i].deps[j])) values[i] = { deps, value: fn() }; return values[i].value; },
    useCallback(fn) { return fn; },
    useLayoutEffect(fn) { fn(); },
    useSyncExternalStore(_subscribe, snapshot) { return snapshot(); },
  };
  const props = { espacioId: 'equipo', espacio: { id: 'equipo', esPersonal: personal, miRol: admin ? 'ADMINISTRADOR' : 'MIEMBRO' }, esAdmin: admin,
    onInvitar: () => calls.push(['invitar']), onRevocarAdmin: () => { props.esAdmin = false; calls.push(['revocar']); } };
  const Component = load('components/MiembrosEspacioSection.tsx', {
    react, 'react/jsx-runtime': jsx, 'react-native': native,
    '@react-navigation/native': { useNavigation: () => ({ isFocused: () => focused, reset: x => nav.push(plain(x)) }), useFocusEffect(fn) { focusEffect = fn; } },
    '@tanstack/react-query': { useQueryClient: () => client, useQuery: options => {
      queryOptions = options; const data = page(options.queryKey.at(-1), query.empty ? [] : [{ ...miembro, ...(targetAdmin ? { rol: 'ADMINISTRADOR' } : {}), ...(self ? { usuarioId: 'yo', rol: 'ADMINISTRADOR' } : {}) }]);
      data.meta.totalAdministradores = query.totalAdministradores;
      return { ...query, data };
    } },
    '../api/client': { ApiRequestError },
    '../api/espacios': Object.fromEntries(['listarMiembrosEspacio', 'cambiarRolMiembro', 'quitarMiembro', 'salirEspacio'].map(name => [name, (...args) => { calls.push([name, ...args]); return request(); }])),
    '../hooks/useInvitaciones': { useSesionInvitaciones: () => ({ sello, vigente: () => generation === sello.generation }) },
    '../lib/miembrosEspacio': logic,
    '../lib/useGuardaContexto': { useGuardaContexto: () => ({ capturar: () => { const captured = current; return () => captured && current && focused; } }) },
    '../theme/colors': { colors: { primary: '#245B4A' } },
  }).MiembrosEspacioSection;
  const render = () => { cursor = 0; return Component(props); };
  return { render, calls, nav, invalidations, props, query, options: () => queryOptions,
    expire: () => { generation++; }, blur: () => { current = false; focused = false; }, focus: () => focusEffect() };
}

test('API: directorio paginado, PATCH body exacto, DELETE usuario y me sin body', async () => {
  const calls = [], signal = new AbortController().signal;
  const api = load('api/espacios.ts', { './client': { request: async (...args) => { calls.push(args); return page(2); } } });
  assert.equal((await api.listarMiembrosEspacio('equipo', 2, signal)).meta.total, 21);
  await api.cambiarRolMiembro('equipo', 'otro', 'ADMINISTRADOR');
  await api.quitarMiembro('equipo', 'otro'); await api.salirEspacio('equipo');
  assert.equal(calls[0][0], '/espacios/equipo/miembros?page=2&pageSize=20');
  assert.equal(calls[0][1].signal, signal);
  assert.deepEqual(plain(calls.slice(1)), [
    ['/espacios/equipo/miembros/otro', { method: 'PATCH', body: { rol: 'ADMINISTRADOR' } }],
    ['/espacios/equipo/miembros/otro', { method: 'DELETE' }], ['/espacios/equipo/miembros/me', { method: 'DELETE' }],
  ]);
});
test('directorio nombre/correo/rol para miembro, sin controles admin; permite salir', () => {
  const h = harness({ admin: false }); const tree = h.render();
  assert.match(text(tree), /Persona QA/); assert.match(text(tree), /qa@example.invalid/); assert.match(text(tree), /Miembro/);
  assert.equal(button(tree, 'Cambiar rol de Persona QA'), undefined);
  assert.equal(button(tree, 'Invitar miembros por correo'), undefined);
  assert.ok(button(tree, 'Abandonar espacio'));
});
test('paginación manual muestra total backend, no convierte primera página en total', () => {
  const h = harness(); let tree = h.render();
  assert.match(text(tree), /21/); assert.equal(h.options().queryKey.at(-1), 1);
  button(tree, 'Página siguiente de miembros').props.onPress(); tree = h.render();
  assert.equal(h.options().queryKey.at(-1), 2); assert.equal(button(tree, 'Página siguiente de miembros'), undefined);
  button(tree, 'Página anterior de miembros').props.onPress(); h.render(); assert.equal(h.options().queryKey.at(-1), 1);
});
test('query está ligada a cuenta/generación, rechaza resultado tardío tras cambio de sesión', async () => {
  const wait = deferred(); const h = harness({ request: () => wait.promise }); h.render();
  assert.deepEqual(plain(h.options().queryKey.slice(0, 5)), ['miembros-espacio', 'equipo', 'yo', 1, 2]);
  const pending = h.options().queryFn({ signal: undefined }); h.expire(); wait.resolve(page());
  await assert.rejects(pending, /Sesión no vigente/);
});
test('ajeno404 no muestra datos cacheados ni habilita mutaciones, mensaje sin JSON', () => {
  const h = harness({ status: 404 }); const tree = h.render();
  assert.doesNotMatch(text(tree), /qa@example.invalid|detalle técnico/);
  assert.match(text(tree), /no están disponibles/);
  assert.equal(button(tree, 'Invitar miembros por correo').props.disabled, true);
});
test('invitar en Miembros reutiliza callback existente sin crear membresía ni requests', () => {
  const h = harness(); button(h.render(), 'Invitar miembros por correo').props.onPress();
  assert.deepEqual(h.calls, [['invitar']]); assert.equal(h.invalidations.length, 0);
});
test('roles: abre confirmación, cancelar no hace PATCH; aceptar manda rol elegido una vez', async () => {
  const wait = deferred(); const h = harness({ request: () => wait.promise });
  button(h.render(), 'Cambiar rol de Persona QA').props.onPress();
  button(h.render(), 'Cancelar gestión de miembro').props.onPress(); assert.equal(h.calls.length, 0);
  button(h.render(), 'Cambiar rol de Persona QA').props.onPress();
  const confirm = button(h.render(), 'Confirmar gestión de miembro'); confirm.props.onPress(); confirm.props.onPress();
  assert.deepEqual(h.calls, [['cambiarRolMiembro', 'equipo', 'otro', 'ADMINISTRADOR']]);
  assert.equal(button(h.render(), 'Confirmar gestión de miembro').props.disabled, true);
  wait.resolve({ rol: 'ADMINISTRADOR' }); await flush();
  assert.match(text(h.render()), /Rol actualizado correctamente/);
  assert.ok(h.invalidations.some(([a, k]) => a === 'invalidate' && k[0] === 'espacios'));
});
test('409 último admin se muestra sin deducirlo de la página ni reintentar PATCH', async () => {
  const h = harness({ self: true, request: async () => { throw new ApiRequestError(409); } });
  button(h.render(), 'Cambiar rol de Persona QA').props.onPress();
  button(h.render(), 'Confirmar gestión de miembro').props.onPress(); await flush();
  assert.match(text(h.render()), /Debe quedar al menos un administrador/);
  assert.equal(h.calls.filter(x => x[0] === 'cambiarRolMiembro').length, 1); assert.equal(h.nav.length, 0);
});
test('autodegradación revoca controles admin y refresca detalle/espacios/directorio', async () => {
  const h = harness({ self: true }); button(h.render(), 'Cambiar rol de Persona QA').props.onPress();
  button(h.render(), 'Confirmar gestión de miembro').props.onPress(); await flush();
  assert.equal(h.props.esAdmin, false); assert.equal(button(h.render(), 'Invitar miembros por correo'), undefined);
  for (const key of ['espacio', 'espacios', 'miembros-espacio', 'proyectos', 'invitaciones']) {
    assert.ok(h.invalidations.some(([a, k]) => a === 'invalidate' && k[0] === key), key);
  }
});
for (const tipo of ['quitar', 'salir']) {
  test(`${tipo}: cancelación cero requests, aceptación DELETE y refresco/navegación apropiados`, async () => {
    const h = harness(); const label = tipo === 'quitar' ? 'Eliminar miembro: Persona QA' : 'Abandonar espacio';
    button(h.render(), label).props.onPress(); button(h.render(), 'Cancelar gestión de miembro').props.onPress();
    assert.equal(h.calls.length, 0);
    button(h.render(), label).props.onPress(); button(h.render(), 'Confirmar gestión de miembro').props.onPress(); await flush();
    assert.equal(h.calls[0][0], tipo === 'quitar' ? 'quitarMiembro' : 'salirEspacio');
    if (tipo === 'salir') {
      assert.deepEqual(h.nav, [{ index: 0, routes: [{ name: 'Principal', params: { screen: 'Inicio' } }] }]);
      assert.ok(h.invalidations.some(([a, k]) => a === 'remove' && k[0] === 'proyectos'));
      assert.ok(h.invalidations.some(([a, k]) => a === 'reset' && k[0] === 'espacios'));
    } else { assert.equal(h.nav.length, 0); assert.ok(h.invalidations.some(([a, k]) => a === 'invalidate' && k[0] === 'espacios')); }
  });
}
test('fila propia no ofrece autoeliminar; abandono es acción separada', () => {
  const h = harness({ self: true });
  assert.equal(button(h.render(), 'Eliminar miembro: Persona QA'), undefined);
  assert.ok(button(h.render(), 'Abandonar espacio'));
});
test('personal: ofrece salir/quitar según rol, sin mensaje de prohibición por tipo', () => {
  const h = harness({ personal: true }); const tree = h.render();
  assert.ok(button(tree, 'Abandonar espacio')); assert.ok(button(tree, 'Eliminar miembro: Persona QA'));
  assert.ok(button(tree, 'Cambiar rol de Persona QA'));
  assert.match(text(tree), /Puedes eliminar a otra persona/);
  assert.doesNotMatch(text(tree), /no se eliminan miembros|usa un espacio de equipo/i);
  assert.doesNotMatch(text(tree), /\b400\b|\b403\b|\b409\b|esPersonal|miRol|backend/i);
});
test('permiso revocado mientras confirmación abierta bloquea handler antiguo', async () => {
  const h = harness(); button(h.render(), 'Cambiar rol de Persona QA').props.onPress();
  const old = button(h.render(), 'Confirmar gestión de miembro'); h.props.esAdmin = false; h.render();
  old.props.onPress(); await flush(); assert.equal(h.calls.length, 0);
});
test('403 backend revoca admin, actualiza caché y no publica detalles técnicos', async () => {
  const h = harness({ request: async () => { throw new ApiRequestError(403); } });
  button(h.render(), 'Cambiar rol de Persona QA').props.onPress(); button(h.render(), 'Confirmar gestión de miembro').props.onPress(); await flush();
  assert.equal(h.props.esAdmin, false); assert.match(text(h.render()), /Ya no tienes permiso/); assert.doesNotMatch(text(h.render()), /detalle técnico/);
});
for (const fail of [false, true]) {
  test(`logout/nueva generación durante ${fail ? 'error' : 'éxito'} no navega, invalida ni revoca nueva cuenta`, async () => {
    const wait = deferred(); const h = harness({ request: () => wait.promise });
    button(h.render(), 'Abandonar espacio').props.onPress(); button(h.render(), 'Confirmar gestión de miembro').props.onPress();
    h.expire(); if (fail) wait.reject(new ApiRequestError(403)); else wait.resolve(); await flush();
    assert.equal(h.nav.length, 0); assert.equal(h.invalidations.length, 0); assert.equal(h.props.esAdmin, true);
  });
}
test('desenfoque conserva invalidación misma sesión, no navega ni anuncia resultado tardío', async () => {
  const wait = deferred(); const h = harness({ request: () => wait.promise });
  button(h.render(), 'Abandonar espacio').props.onPress(); button(h.render(), 'Confirmar gestión de miembro').props.onPress();
  h.blur(); wait.resolve(); await flush(); assert.equal(h.nav.length, 0); assert.ok(h.invalidations.length > 0);
  assert.doesNotMatch(text(h.render()), /Has salido/);
});
test('invalidaciones reales no inventan totales ni afectan perfil; salida purga descendientes', async () => {
  const c = new QueryClient();
  c.setQueryData(['espacios', 'lista'], { pages: [page()], pageParams: [1] });
  c.setQueryData(['espacio', 'equipo'], { totalMiembros: 21 }); c.setQueryData(['proyectos', 'equipo'], page());
  c.setQueryData(['tarea', 'privada'], { titulo: 'solo fixture' }); c.setQueryData(['perfil'], { nombre: 'Fixture' });
  await logic.refrescarTrasMiembro(c, 'equipo', () => true);
  assert.equal(c.getQueryData(['espacio', 'equipo']).totalMiembros, 21);
  assert.equal(c.getQueryState(['proyectos', 'equipo']).isInvalidated, true);
  await logic.refrescarTrasMiembro(c, 'equipo', () => true, true);
  assert.equal(c.getQueryData(['tarea', 'privada']), undefined); assert.equal(c.getQueryData(['espacio', 'equipo']), undefined);
  assert.deepEqual(c.getQueryData(['perfil']), { nombre: 'Fixture' }); c.clear();
});
test('cambio de cuenta durante cancelQueries evita cualquier invalidación/eliminación posterior', async () => {
  let current = true; const wait = deferred(), calls = [];
  const job = logic.refrescarTrasMiembro({ cancelQueries: () => wait.promise, invalidateQueries: () => calls.push('invalidate'), removeQueries: () => calls.push('remove') }, 'equipo', () => current, true);
  current = false; wait.resolve(); await job; assert.deepEqual(calls, []);
});
test('integración conserva InvitarModal previo y toast/cierre, no añade membresía de proyecto', () => {
  const src = fs.readFileSync('src/screens/MiembrosEspacioScreen.tsx', 'utf8');
  assert.match(src, /<MiembrosEspacioSection/); assert.match(src, /onInvitar=\{\(\) => setModalInvitar\(true\)\}/);
  assert.match(fs.readFileSync('src/components/InvitarMiembroModal.tsx', 'utf8'), /ToastAndroid.show\('Invitación enviada correctamente'/);
  assert.doesNotMatch(fs.readFileSync('src/components/MiembrosEspacioSection.tsx', 'utf8'), /crearProyecto|asignar|\/proyectos\//);
});
for (const tipo of ['quitar', 'salir']) test(`409 al ${tipo}: no navega ni purga como si la baja hubiera ocurrido`, async () => {
  const h = harness({ self: tipo === 'salir', request: async () => { throw new ApiRequestError(409); } });
  button(h.render(), tipo === 'quitar' ? 'Eliminar miembro: Persona QA' : 'Abandonar espacio').props.onPress();
  button(h.render(), 'Confirmar gestión de miembro').props.onPress(); await flush();
  assert.match(text(h.render()), /Debe quedar al menos un administrador/);
  assert.equal(h.nav.length, 0); assert.equal(h.invalidations.some(([action]) => action === 'remove'), false);
  assert.equal(h.calls.length, 1);
});
test('confirmación capturada antes de logout no manda ninguna solicitud después', async () => {
  const h = harness(); button(h.render(), 'Abandonar espacio').props.onPress();
  const old = button(h.render(), 'Confirmar gestión de miembro'); h.expire(); old.props.onPress(); await flush();
  assert.equal(h.calls.length, 0); assert.equal(h.nav.length, 0);
});
test('salida restablece lista activa de Inicio y vuelve a consultar datos del servidor', async () => {
  const c = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  let reads = 0;
  const observer = new QueryObserver(c, { queryKey: ['espacios', 'lista'], queryFn: async () => {
    reads++; return { datos: reads === 1 ? [{ id: 'equipo' }] : [], meta: { total: reads === 1 ? 1 : 0 } };
  } });
  const unsubscribe = observer.subscribe(() => {}); await observer.refetch();
  assert.equal(observer.getCurrentResult().data.meta.total, 1);
  await logic.refrescarTrasMiembro(c, 'equipo', () => true, true);
  assert.equal(reads, 2); assert.equal(observer.getCurrentResult().data.meta.total, 0);
  unsubscribe(); c.clear();
});
test('único administrador: Cambiar a miembro sigue visible pero deshabilitado; no llama API ni con handler forzado', () => {
  const h = harness({ self: true, adminCount: 1 }); const tree = h.render();
  const role = button(tree, 'Cambiar rol de Persona QA'), leave = button(tree, 'Abandonar espacio');
  assert.equal(role.props.disabled, true); assert.equal(leave.props.disabled, true);
  assert.match(text(tree), /Primero asigna el rol de administrador a otra persona/);
  role.props.onPress(); leave.props.onPress(); assert.equal(button(h.render(), 'Confirmar gestión de miembro'), undefined);
  assert.equal(h.calls.length, 0);
});
test('página parcial con un administrador no acredita total; ausencia de conteo bloquea sin inferir', () => {
  const h = harness({ self: true, adminCount: null }); const tree = h.render();
  assert.equal(h.options().queryKey.at(-1), 1); // Fixture meta.total21/2páginas, no se inspecciona para contar ADMIN.
  assert.equal(button(tree, 'Cambiar rol de Persona QA').props.disabled, true);
  assert.match(text(tree), /No se ha podido confirmar el total de administradores/);
  button(tree, 'Cambiar rol de Persona QA').props.onPress(); assert.equal(h.calls.length, 0);
});
test('conteo global2 permite autodegradar aunque sólo se vea un administrador en esta página', async () => {
  const h = harness({ self: true, adminCount: 2 }); const tree = h.render();
  assert.equal(button(tree, 'Cambiar rol de Persona QA').props.disabled, false);
  button(tree, 'Cambiar rol de Persona QA').props.onPress(); button(h.render(), 'Confirmar gestión de miembro').props.onPress(); await flush();
  assert.deepEqual(h.calls[0], ['cambiarRolMiembro', 'equipo', 'yo', 'MIEMBRO']); assert.equal(h.props.esAdmin, false);
});
test('conteo cae a1 con confirmación abierta: handler capturado ya no manda PATCH', () => {
  const h = harness({ self: true, adminCount: 2 }); button(h.render(), 'Cambiar rol de Persona QA').props.onPress();
  const old = button(h.render(), 'Confirmar gestión de miembro'); h.query.totalAdministradores = 1; h.render(); old.props.onPress();
  assert.equal(h.calls.length, 0);
});
test('Eliminar miembro es visible sólo para admin sobre otro miembro, con nombre en confirmación', () => {
  const h = harness(); const del = button(h.render(), 'Eliminar miembro: Persona QA');
  assert.ok(del); assert.equal(del.props.disabled, false); assert.equal(del.props.style.minHeight, 48);
  assert.match(text(del), /Eliminar miembro/); del.props.onPress(); assert.match(text(h.render()), /Persona QA perderá el acceso/);
  for (const opts of [{ admin: false }, { self: true }]) {
    assert.equal(button(harness(opts).render(), 'Eliminar miembro: Persona QA'), undefined);
  }
});
test('totales inválidos nunca se usan como permiso de retirar administración', () => {
  for (const value of [undefined, NaN, Infinity, -1, 0, 1, 1.5, '2']) assert.equal(logic.puedeCederAdministracion(value), false);
  assert.equal(logic.puedeCederAdministracion(2), true);
});
function directoryScreenFixture(request = async () => ({ id: 'equipo', nombre: 'Equipo QA', miRol: 'ADMINISTRADOR' })) {
  let cursor = 0, current = true, options; const values = [], refreshed = [], invalidated = [];
  const react = { useCallback: f => f, useState(initial) { const i = cursor++; if (!(i in values)) values[i] = initial; return [values[i], value => { values[i] = value; }]; } };
  const Component = load('screens/MiembrosEspacioScreen.tsx', {
    react, 'react/jsx-runtime': jsx, 'react-native': { ...native, ScrollView: 'ScrollView', RefreshControl: 'RefreshControl' },
    '@react-navigation/native': { useRoute: () => ({ params: { espacioId: 'equipo' } }), useFocusEffect() {} },
    '@tanstack/react-query': { useQueryClient: () => ({ invalidateQueries: async x => invalidated.push(plain(x.queryKey)) }),
      useQuery: x => { options = x; return { data: { id: 'equipo', nombre: 'Equipo QA', miRol: 'ADMINISTRADOR' },
      isSuccess: true, isFetchedAfterMount: true, refetch: async () => { refreshed.push(true); return { isSuccess: true }; } }; } },
    '../api/espacios': { obtenerEspacio: request }, '../components/ScreenHeader': { ScreenHeader: 'ScreenHeader' },
    '../components/MiembrosEspacioSection': { MiembrosEspacioSection: 'MiembrosEspacioSection' },
    '../components/InvitarMiembroModal': { InvitarModal: 'InvitarModal' },
    '../hooks/useInvitaciones': { useSesionInvitaciones: () => ({ sello, vigente: () => current }) },
    '../lib/useGuardaContexto': { useGuardaContexto: () => ({ capturar: () => () => current }) },
    '../lib/miembrosEspacio': logic, '../theme/colors': { colors: { primary: '#245B4A' } },
  }).MiembrosEspacioScreen;
  return { render: () => { cursor = 0; return Component(); }, options: () => options, refreshed, invalidated, expire: () => { current = false; } };
}
test('pantalla dedicada registrada, encabezado Volver y directorio key aislada por sesión', () => {
  const f = directoryScreenFixture(); const tree = f.render();
  const header = nodes(tree).find(n => n.type === 'ScreenHeader'); assert.equal(header.props.titulo, 'Miembros'); assert.notEqual(header.props.sinAtras, true);
  assert.ok(nodes(tree).some(n => n.type === 'MiembrosEspacioSection'));
  assert.match(fs.readFileSync('src/navigation/AppNavigator.tsx', 'utf8'), /name="MiembrosEspacio" component=\{MiembrosEspacioScreen\}/);
  assert.doesNotMatch(fs.readFileSync('src/screens/EspacioScreen.tsx', 'utf8'), /MiembrosEspacioSection|listarMiembrosEspacio|InvitarModal/);
});
test('pantalla dedicada no entrega detalle tardío de una cuenta/generación anterior', async () => {
  const wait = deferred(), f = directoryScreenFixture(() => wait.promise); f.render();
  const pending = f.options().queryFn(); f.expire(); wait.resolve({ id: 'equipo' }); await assert.rejects(pending, /Sesión no vigente/);
  const tree = f.render(); assert.equal(nodes(tree).some(n => n.type === 'MiembrosEspacioSection'), false);
});
test('DTO global conserva totalAdministradores en página parcial y vacía sin contar filas', async () => {
  let empty = false;
  const api = load('api/espacios.ts', { './client': { request: async () => ({
    datos: empty ? [] : [{ ...miembro, rol: 'ADMINISTRADOR' }],
    meta: { pagina: empty ? 99 : 1, tamanoPagina: 20, total: 21, totalPaginas: 2, totalAdministradores: 2 },
  }) } });
  const first = await api.listarMiembrosEspacio('equipo');
  assert.equal(first.datos.length, 1); assert.equal(first.meta.totalAdministradores, 2);
  empty = true; const last = await api.listarMiembrosEspacio('equipo', 99);
  assert.equal(last.datos.length, 0); assert.equal(last.meta.totalAdministradores, 2);
});
test('página vacía con meta global2 permite abandono ADMIN y vuelve al Inicio', async () => {
  const h = harness({ self: true, adminCount: 2 }); h.query.empty = true;
  const tree = h.render(); assert.equal(button(tree, 'Abandonar espacio').props.disabled, false);
  button(tree, 'Abandonar espacio').props.onPress(); button(h.render(), 'Confirmar gestión de miembro').props.onPress(); await flush();
  assert.equal(h.calls[0][0], 'salirEspacio'); assert.equal(h.nav[0].routes[0].name, 'Principal');
});
test('refetch del directorio no usa meta global2 cacheada para retirar administración', () => {
  const h = harness({ self: true, adminCount: 2 }); h.query.isFetching = true;
  const tree = h.render(); assert.equal(button(tree, 'Cambiar rol de Persona QA').props.disabled, true);
  assert.equal(button(tree, 'Abandonar espacio').props.disabled, true);
  button(tree, 'Cambiar rol de Persona QA').props.onPress(); button(tree, 'Abandonar espacio').props.onPress(); assert.equal(h.calls.length, 0);
});
test('una sola acción Actualizar arriba refresca directorio y permisos; inferior sin botón duplicado', async () => {
  const f = directoryScreenFixture(), h = harness(); const tree = f.render();
  const refresh = nodes(tree).filter(n => n.type === 'Pressable' && /Actualizar/.test(n.props.accessibilityLabel ?? ''));
  assert.equal(refresh.length, 1);
  assert.equal(button(h.render(), 'Actualizar miembros'), undefined);
  refresh[0].props.onPress(); await flush(); assert.equal(f.refreshed.length, 1);
  assert.deepEqual(f.invalidated, [['miembros-espacio', 'equipo']]);
});
test('eliminar es primera acción explícita de otro miembro y ocupa ancho disponible sin encogerse', () => {
  const h = harness(), tree = h.render(), buttons = nodes(tree).filter(n => n.type === 'Pressable');
  const del = button(tree, 'Eliminar miembro: Persona QA'), role = button(tree, 'Cambiar rol de Persona QA');
  assert.ok(buttons.indexOf(del) < buttons.indexOf(role));
  assert.equal(del.props.style.alignSelf, 'stretch'); assert.equal(del.props.style.flexShrink, 0); assert.equal(del.props.style.minHeight, 48);
  assert.match(text(tree), /Puedes eliminar a otra persona/);
});
test('otro administrador primero debe cambiar a miembro; nunca ofrece eliminación directa', async () => {
  const h = harness({ targetAdmin: true, adminCount: 2 });
  const tree = h.render();
  assert.equal(button(tree, 'Eliminar miembro: Persona QA'), undefined);
  assert.match(text(tree), /cambia primero su rol a miembro/);
  const role = button(tree, 'Cambiar rol de Persona QA');
  assert.equal(role.props.disabled, false);
  role.props.onPress(); button(h.render(), 'Cancelar gestión de miembro').props.onPress();
  assert.equal(h.calls.length, 0);
  button(h.render(), 'Cambiar rol de Persona QA').props.onPress();
  button(h.render(), 'Confirmar gestión de miembro').props.onPress(); await flush();
  assert.deepEqual(h.calls[0], ['cambiarRolMiembro', 'equipo', 'otro', 'MIEMBRO']);
});

for (const personal of [false, true]) {
  const tipo = personal ? 'personal' : 'equipo';
  test(`${tipo}: admin quita otro MIEMBRO con CTA, confirmación, cancelación sin API y refresco`, async () => {
    const h = harness({ personal });
    const del = button(h.render(), 'Eliminar miembro: Persona QA');
    assert.equal(del.props.disabled, false); del.props.onPress();
    assert.match(text(h.render()), /Persona QA perderá el acceso/);
    button(h.render(), 'Cancelar gestión de miembro').props.onPress(); assert.equal(h.calls.length, 0);
    button(h.render(), 'Eliminar miembro: Persona QA').props.onPress();
    button(h.render(), 'Confirmar gestión de miembro').props.onPress(); await flush();
    assert.deepEqual(h.calls, [['quitarMiembro', 'equipo', 'otro']]); assert.equal(h.nav.length, 0);
    for (const key of ['miembros-espacio', 'espacio', 'espacios', 'proyectos', 'invitaciones'])
      assert.ok(h.invalidations.some(([a, k]) => a === 'invalidate' && k[0] === key), key);
  });
  test(`${tipo}: MIEMBRO sale sin acciones sobre otros, cancelación y reset a Inicio`, async () => {
    const h = harness({ personal, admin: false, adminCount: 1 }); const tree = h.render();
    for (const label of ['Eliminar miembro: Persona QA', 'Cambiar rol de Persona QA', 'Invitar miembros por correo'])
      assert.equal(button(tree, label), undefined);
    assert.equal(button(tree, 'Abandonar espacio').props.disabled, false);
    button(tree, 'Abandonar espacio').props.onPress();
    button(h.render(), 'Cancelar gestión de miembro').props.onPress(); assert.equal(h.calls.length, 0);
    button(h.render(), 'Abandonar espacio').props.onPress();
    button(h.render(), 'Confirmar gestión de miembro').props.onPress(); await flush();
    assert.deepEqual(h.calls, [['salirEspacio', 'equipo']]);
    assert.deepEqual(h.nav, [{ index: 0, routes: [{ name: 'Principal', params: { screen: 'Inicio' } }] }]);
    assert.ok(h.invalidations.some(([a, k]) => a === 'remove' && k[0] === 'espacio'));
    assert.ok(h.invalidations.some(([a, k]) => a === 'reset' && k[0] === 'espacios'));
  });
  test(`${tipo}: ADMIN con dos sale; con uno/desconocido no abre ni confirma salida`, async () => {
    const h = harness({ personal, adminCount: 2 });
    button(h.render(), 'Abandonar espacio').props.onPress();
    button(h.render(), 'Confirmar gestión de miembro').props.onPress();
    await flush();
    assert.equal(h.calls.length, 1); assert.equal(h.nav[0].routes[0].name, 'Principal');
    for (const adminCount of [1, null]) {
      const blocked = harness({ personal, adminCount }); const tree = blocked.render();
      const leave = button(tree, 'Abandonar espacio'); assert.equal(leave.props.disabled, true);
      leave.props.onPress(); assert.equal(button(blocked.render(), 'Confirmar gestión de miembro'), undefined);
      assert.equal(blocked.calls.length, 0);
    }
    const changed = harness({ personal, adminCount: 2 });
    button(changed.render(), 'Abandonar espacio').props.onPress(); const confirm = button(changed.render(), 'Confirmar gestión de miembro');
    changed.query.totalAdministradores = 1; changed.render(); confirm.props.onPress(); assert.equal(changed.calls.length, 0);
  });
  test(`${tipo}: otro ADMIN exige degradar; autodegradación con dos sigue permitida`, async () => {
    const h = harness({ personal, targetAdmin: true }); const tree = h.render();
    assert.equal(button(tree, 'Eliminar miembro: Persona QA'), undefined);
    assert.match(text(tree), /cambia primero su rol a miembro/);
    button(tree, 'Cambiar rol de Persona QA').props.onPress();
    button(h.render(), 'Confirmar gestión de miembro').props.onPress(); await flush();
    assert.deepEqual(h.calls, [['cambiarRolMiembro', 'equipo', 'otro', 'MIEMBRO']]);
    const self = harness({ personal, self: true }); button(self.render(), 'Cambiar rol de Persona QA').props.onPress();
    button(self.render(), 'Confirmar gestión de miembro').props.onPress(); await flush();
    assert.deepEqual(self.calls, [['cambiarRolMiembro', 'equipo', 'yo', 'MIEMBRO'], ['revocar']]); assert.equal(self.props.esAdmin, false);
  });
  for (const accion of ['Eliminar miembro: Persona QA', 'Abandonar espacio']) {
    test(`${tipo}: ${accion} descarta confirmación y resultado de sesión antigua`, async () => {
      const old = harness({ personal }); button(old.render(), accion).props.onPress();
      const confirm = button(old.render(), 'Confirmar gestión de miembro'); old.expire(); confirm.props.onPress();
      assert.equal(old.calls.length, 0);
      const wait = deferred(), h = harness({ personal, request: () => wait.promise });
      button(h.render(), accion).props.onPress(); button(h.render(), 'Confirmar gestión de miembro').props.onPress();
      h.expire(); wait.resolve(); await flush();
      assert.equal(h.calls.length, 1); assert.equal(h.nav.length, 0); assert.equal(h.invalidations.length, 0);
    });
  }
  test(`${tipo}: foco refresca autoridad y directorio, cleanup cierra confirmación sin API`, async () => {
    const h = harness({ personal }); h.render(); const cleanup = h.focus(); await flush();
    assert.ok(h.calls.some(([name]) => name === 'refetch'));
    assert.ok(h.invalidations.some(([a, k]) => a === 'invalidate' && k[0] === 'espacio'));
    button(h.render(), 'Eliminar miembro: Persona QA').props.onPress(); cleanup();
    assert.equal(button(h.render(), 'Confirmar gestión de miembro'), undefined);
    assert.equal(h.calls.some(([name]) => name === 'quitarMiembro'), false);
  });
}
test('errores400 no afirman que personal prohíbe quitar/salir; no quedan guards por tipo en miembros', () => {
  assert.doesNotMatch(logic.mensajeMiembros(new ApiRequestError(400)), /personal|no puedes salir/i);
  assert.doesNotMatch(fs.readFileSync('src/components/MiembrosEspacioSection.tsx', 'utf8'), /esPersonal|current\.personal/);
});
test('salida personal con cero espacios: reset a Inicio, lista vacía real y Home sin reingreso ni acceso revocado', async () => {
  const h = harness({ personal: true, admin: false });
  button(h.render(), 'Abandonar espacio').props.onPress();
  button(h.render(), 'Confirmar gestión de miembro').props.onPress(); await flush();
  assert.deepEqual(h.nav, [{ index: 0, routes: [{ name: 'Principal', params: { screen: 'Inicio' } }] }]);
  const c = new QueryClient({ defaultOptions: { queries: { retry: false } } }); let reads = 0;
  const observer = new QueryObserver(c, { queryKey: ['espacios', 'lista'], queryFn: async () => {
    reads++; return { datos: reads === 1 ? [{ id: 'personal', esPersonal: true }] : [], meta: { total: reads === 1 ? 1 : 0 } };
  } });
  const unsubscribe = observer.subscribe(() => {}); await observer.refetch();
  await logic.refrescarTrasMiembro(c, 'personal', () => true, true);
  const result = observer.getCurrentResult(); assert.equal(result.data.meta.total, 0); assert.equal(reads, 2);
  const nav = [], queryOptions = [];
  const Home = load('screens/HomeScreen.tsx', {
    react: { useState: initial => [initial, () => {}] }, 'react/jsx-runtime': jsx,
    'react-native': { ...native, Image: 'Image', ScrollView: 'ScrollView', RefreshControl: 'RefreshControl' },
    '@expo/vector-icons': { Ionicons: 'Ionicons' },
    '@react-navigation/native': { useNavigation: () => ({ navigate: (...args) => nav.push(args) }) },
    '@tanstack/react-query': { useQuery: options => { queryOptions.push(options); return {}; } },
    '../auth/AuthContext': { useAuth: () => ({ usuario: { id: 'yo', nombre: 'QA', email: 'qa@example.invalid' } }) },
    '../api/espacios': { obtenerBandejaTotal: () => assert.fail('No consultar espacio abandonado') },
    '../theme/colors': { colors: {} }, '../components/TareaFab': { TareaFab: 'TareaFab' },
    '../components/NombreEspacioForm': { NombreEspacioForm: 'NombreEspacioForm' },
    '../hooks/useEspacios': { useEspacios: () => ({ espacios: result.data.datos, isSuccess: true, data: { pages: [result.data] } }) },
    '../../assets/Logo.png': 1, '../components/InvitacionesAcceso': { InvitacionesAcceso: 'InvitacionesAcceso' },
    '../components/NotificacionesAcceso': { NotificacionesAcceso: 'NotificacionesAcceso' },
  }).HomeScreen;
  const tree = Home(); assert.match(text(tree), /Tus espacios/);
  assert.ok(button(tree, 'Crear espacio de equipo')); assert.equal(nav.length, 0);
  assert.equal(nodes(tree).some(n => n.props?.accessibilityLabel === 'Abrir personal'), false);
  assert.equal(queryOptions[0].enabled, false);
  const quick = nodes(tree).find(n => n.type === 'TareaFab'); assert.equal(quick.props.deshabilitado, true);
  quick.props.onPress(); assert.equal(nav.length, 0);
  unsubscribe(); c.clear();
});
