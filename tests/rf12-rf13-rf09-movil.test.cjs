/**
 * Pruebas focales de la Etapa A móvil (RF-09, RF-12, RF-13, RF-16, RF-17).
 *
 * Sin renderer React/nativo ni emulador: se cargan los módulos TypeScript con
 * `typescript.transpileModule` en un contexto `vm` y se afirma el
 * comportamiento de la lógica pura, de los clientes API (con `fetch` falso) y
 * el cableado declarativo de las pantallas. No hay peticiones reales.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const ts = require('typescript');

function load(path, deps = {}, globals = {}) {
  const exports = {};
  const file = fs.existsSync(`src/${path}.tsx`) ? `src/${path}.tsx` : `src/${path}.ts`;
  vm.runInNewContext(
    ts.transpileModule(fs.readFileSync(file, 'utf8'), {
      compilerOptions: {
        module: ts.ModuleKind.CommonJS,
        target: ts.ScriptTarget.ES2020,
        jsx: ts.JsxEmit.ReactJSX,
      },
    }).outputText,
    {
      exports,
      require: (name) => {
        assert.ok(name in deps, `Import no permitido: ${name}`);
        return deps[name];
      },
      Error,
      AbortController,
      setTimeout,
      clearTimeout,
      ...globals,
    },
  );
  return exports;
}

// Zona UTC explícita del fixture histórico; fechas-movil prueba zonas reales y DST.
const fechas = load('lib/fechas');
const fecha = load('lib/fechaEntrada', { './fechas': {
  claveDia: value => fechas.claveDia(value, 'UTC'), inicioDiaAIso: value => fechas.inicioDiaAIso(value, 'UTC'),
} });
const acciones = load('lib/accionesProyecto', { './fechaEntrada': fecha });
const cache = load('lib/cacheTareas');
const jerarquia = load('lib/jerarquiaTareas');
const recurrencia = load('lib/recurrenciaTarea', { './miDia': { resolverZonaMiDia: () => 'America/Guayaquil' } });

/** `fetch` falso compartido por el contexto del cliente: nunca hay red real. */
const llamadas = [];
let responderFetch = async () => respuesta(500, { error: 'Sin stub' });

const cliente = load(
  'api/client',
  {
    './config': { API_BASE_URL: 'https://example.invalid/api/v1' },
    './tokenStorage': { getToken: () => 'token-de-prueba', getTokenVersion: () => 1 },
  },
  {
    fetch: (url, init) => {
      llamadas.push({ url, init });
      return responderFetch(url, init);
    },
  },
);

function respuesta(status, body) {
  return {
    status,
    ok: status >= 200 && status < 300,
    headers: { get: () => null },
    text: async () => (body === undefined ? '' : JSON.stringify(body)),
  };
}

const plain = (valor) => JSON.parse(JSON.stringify(valor));

function apiTareas() {
  return load('api/tareas', { './client': cliente, './espacios': { queryString: () => '' } });
}

function apiProyectos() {
  return load('api/proyectos', { './client': cliente, './espacios': { queryString: () => '' } });
}

// --- Título, borrador y fecha (RF-09 / RF-12) -------------------------------

test('título obligatorio 1–200 sin espacios externos', () => {
  assert.equal(acciones.validarTituloTarea('   '), 'El título es obligatorio.');
  assert.match(acciones.validarTituloTarea(''), /obligatorio/);
  assert.equal(acciones.validarTituloTarea('  Comprar pilas  '), null);
  assert.equal(acciones.validarTituloTarea('a'.repeat(200)), null);
  assert.match(acciones.validarTituloTarea('a'.repeat(201)), /200/);
});

test('borrador: solo campos admitidos, MEDIA/PENDIENTE los pone el backend', () => {
  const vacio = acciones.construirCrearTareaInput({
    titulo: '  Revisar informe  ',
    descripcion: '   ',
    prioridad: 'MEDIA',
    responsableId: null,
    fechaLimite: '',
    etiquetaIds: [],
  });
  assert.equal(vacio.errorTitulo, null);
  assert.equal(vacio.fechaInvalida, false);
  assert.deepEqual(JSON.parse(JSON.stringify(vacio.input)), { titulo: 'Revisar informe' });

  const completo = acciones.construirCrearTareaInput({
    titulo: 'Preparar demo',
    descripcion: '  Con datos reales  ',
    prioridad: 'URGENTE',
    responsableId: 'u1',
    fechaLimite: '2026-12-31',
    etiquetaIds: ['e1', '  ', 'e2', ''],
  });
  assert.deepEqual(JSON.parse(JSON.stringify(completo.input)), {
    titulo: 'Preparar demo',
    descripcion: 'Con datos reales',
    prioridad: 'URGENTE',
    responsableId: 'u1',
    fechaLimite: '2026-12-31T00:00:00.000Z',
    etiquetas: ['e1', 'e2'],
  });
  assert.equal('estado' in completo.input, false);
  assert.equal('vencida' in completo.input, false);
  assert.equal('proyectoId' in completo.input, false);
});

test('fecha del formulario: rechaza formatos y fechas imposibles sin enviar', () => {
  assert.equal(fecha.entradaAIso('2026-02-30'), null);
  assert.equal(fecha.entradaAIso('2026-13-01'), null);
  assert.equal(fecha.entradaAIso('31/12/2026'), null);
  assert.equal(fecha.entradaAIso('2024-02-29'), '2024-02-29T00:00:00.000Z');
  assert.equal(fecha.isoAEntrada('2026-12-31T00:00:00.000Z'), '2026-12-31');

  const imposible = acciones.construirCrearTareaInput({
    titulo: 'Tarea',
    fechaLimite: '2026-02-30',
  });
  assert.equal(imposible.input, null);
  assert.equal(imposible.fechaInvalida, true);

  const sinTitulo = acciones.construirCrearTareaInput({ titulo: '  ' });
  assert.equal(sinTitulo.input, null);
  assert.match(sinTitulo.errorTitulo, /obligatorio/);
});

// --- Gate de borrado (RF-09) ------------------------------------------------

test('eliminar proyecto: solo ADMINISTRADOR confirmado fuera de la Bandeja', () => {
  assert.equal(acciones.puedeEliminarProyecto({ miRol: 'ADMINISTRADOR', esBandejaDeEntrada: false }), true);
  assert.equal(acciones.puedeEliminarProyecto({ miRol: 'ADMINISTRADOR', esBandejaDeEntrada: true }), false);
  assert.equal(acciones.puedeEliminarProyecto({ miRol: 'MIEMBRO', esBandejaDeEntrada: false }), false);
  assert.equal(acciones.puedeEliminarProyecto({ miRol: undefined, esBandejaDeEntrada: false }), false);
  assert.equal(acciones.puedeEliminarProyecto({ miRol: null }), false);
  assert.equal(acciones.puedeEliminarProyecto(null), false);
  assert.equal(acciones.puedeEliminarProyecto({ miRol: 'PROPIETARIO', esBandejaDeEntrada: false }), false);
});

test('texto del Alert: permanente, en cascada y sin deshacer', () => {
  assert.equal(
    acciones.mensajeEliminacionProyecto('Lanzamiento'),
    'Se eliminará permanentemente «Lanzamiento», junto con sus tareas, subtareas, comentarios y adjuntos asociados. Esta acción no se puede deshacer.',
  );
});

// --- Errores de escritura (401/403/404/red/5xx) -----------------------------

test('errores de acción: 401/403/404/red/5xx sin éxito falso', () => {
  const e = (statusCode) => new cliente.ApiRequestError(statusCode, 'Error', ['detalle']);
  assert.match(acciones.mensajeErrorEscritura(e(401)), /sesión/i);
  assert.equal(acciones.mensajeErrorEscritura(e(403)), 'No tienes permiso para realizar esta acción.');
  assert.match(acciones.mensajeErrorEscritura(e(404)), /ya no está disponible/i);
  for (const status of [0, 408, 500, 502, 503]) {
    assert.equal(acciones.mensajeErrorEscritura(e(status)), acciones.MENSAJE_ESCRITURA_INCIERTA);
    assert.equal(acciones.resultadoIncierto(e(status)), true);
  }
  assert.equal(acciones.resultadoIncierto(new Error('sin estado')), true);
  assert.equal(acciones.resultadoIncierto(e(400)), false);
  assert.equal(acciones.mensajeErrorEscritura(e(400), 'El título es obligatorio.'), 'El título es obligatorio.');
});

// --- Invalidación de caché (RF-12/RF-09) ------------------------------------

test('claves de invalidación tras crear tarea y tras borrar proyecto', () => {
  const crear = JSON.stringify(acciones.clavesInvalidacionTrasCrearTarea('p1'));
  for (const clave of ['["tareas"]', '["proyecto","p1"]', '["progreso","p1"]', '["proyectos"]',
    '["proyecto-bandeja"]', '["bandeja-total"]', '["calendario"]']) {
    assert.ok(crear.includes(clave), clave);
  }
  const rapida = JSON.stringify(acciones.clavesInvalidacionTrasCrearTareaRapida());
  assert.ok(rapida.includes('["bandeja-total"]') && rapida.includes('["calendario"]'));

  const plan = acciones.planCacheEliminarProyecto('p9');
  assert.deepEqual(plain(plan.eliminar), [
    ['proyecto', 'p9'],
    ['progreso', 'p9'],
    ['tareas', 'proyecto:p9'],
  ]);
  assert.ok(JSON.stringify(plan.invalidar).includes('["proyectos"]'));
});

test('aplicar claves usa TanStack con invalidate/remove exactos y sin duplicados', () => {
  const invalidadas = [];
  const eliminadas = [];
  const falso = {
    invalidateQueries: (arg) => invalidadas.push(arg),
    removeQueries: (arg) => eliminadas.push(arg),
  };
  cache.invalidarClaves(falso, acciones.clavesInvalidacionTrasCrearTarea('p1'));
  assert.equal(invalidadas.length, 7);
  assert.deepEqual(plain(invalidadas[0]), { queryKey: ['tareas'] });
  assert.deepEqual(plain(invalidadas[1]), { queryKey: ['proyecto', 'p1'] });

  const plan = acciones.planCacheEliminarProyecto('p9');
  cache.eliminarClaves(falso, plan.eliminar);
  cache.invalidarClaves(falso, plan.invalidar);
  assert.deepEqual(plain(eliminadas[0]), { queryKey: ['proyecto', 'p9'] });
  assert.equal(eliminadas.length, 3);
  assert.equal(invalidadas.length, 7 + 6);
});

// --- Guardas de gesto y de envío -------------------------------------------

test('Kanban: el arrastre bloquea la apertura del detalle; el toque la permite', () => {
  const guarda = acciones.crearGuardaApertura();
  assert.equal(guarda.puedeAbrir('t1'), true);
  guarda.iniciarArrastre('t1');
  assert.equal(guarda.puedeAbrir('t1'), false);
  guarda.finalizarArrastre();
  assert.equal(guarda.puedeAbrir('t1'), true);
});

test('doble POST: la guarda sincrónica permite un solo envío hasta liberar', () => {
  const guarda = acciones.crearGuardaEnvio();
  const enviados = [];
  assert.equal(guarda.intentar(() => enviados.push('a')), true);
  assert.equal(guarda.intentar(() => enviados.push('b')), false);
  assert.deepEqual(enviados, ['a']);
  guarda.liberar();
  assert.equal(guarda.intentar(() => enviados.push('c')), true);
  assert.deepEqual(enviados, ['a', 'c']);
});

// --- Clientes API con fetch falso ------------------------------------------

test('crearTarea hace POST al proyecto con etiquetas y sin campos prohibidos', async () => {
  llamadas.length = 0;
  responderFetch = () => respuesta(201, { id: 't1', titulo: 'Nueva' });
  const api = apiTareas();
  const tarea = await api.crearTarea('p1', { titulo: 'Nueva', etiquetas: ['e1'] });
  assert.equal(tarea.id, 't1');
  assert.equal(llamadas[0].url, 'https://example.invalid/api/v1/proyectos/p1/tareas');
  assert.equal(llamadas[0].init.method, 'POST');
  assert.deepEqual(plain(JSON.parse(llamadas[0].init.body)), { titulo: 'Nueva', etiquetas: ['e1'] });
});

test('eliminarProyecto: 204 sin cuerpo y 403 del backend se propaga sin navegar', async () => {
  llamadas.length = 0;
  responderFetch = () => respuesta(204);
  const apiOk = apiProyectos();
  assert.equal(await apiOk.eliminarProyecto('p1'), undefined);
  assert.equal(llamadas[0].init.method, 'DELETE');
  assert.equal(llamadas[0].url, 'https://example.invalid/api/v1/proyectos/p1');

  responderFetch = () => respuesta(403, { error: 'Forbidden', message: 'Solo el administrador puede eliminar.' });
  const apiDenegado = apiProyectos();
  await assert.rejects(() => apiDenegado.eliminarProyecto('p1'), (error) => {
    assert.equal(error.statusCode, 403);
    assert.equal(acciones.resultadoIncierto(error), false);
    return true;
  });
});

// --- Cableado declarativo (sin renderer) ------------------------------------

function fuente(ruta) {
  return fs.readFileSync(ruta, 'utf8');
}

test('alta contextual obligatoria por proyecto y sin fallback a Bandeja', () => {
  const crear = fuente('src/screens/CrearTareaScreen.tsx');
  const tipos = fuente('src/navigation/types.ts');
  const nav = fuente('src/navigation/AppNavigator.tsx');
  assert.match(tipos, /CrearTarea: \{ proyectoId: string \}/);
  assert.ok(nav.includes('<Stack.Screen name="CrearTarea" component={CrearTareaScreen} />'));
  assert.ok(crear.includes('crearTarea(proyectoId, input)'));
  assert.ok(!crear.includes('crearTareaRapida'));
  assert.ok(crear.includes("navigation.replace('TareaDetalle', { tareaId: tarea.id })"));
  assert.ok(crear.includes('testID="tarea-crear-titulo"'));
  assert.ok(crear.includes('testID="tarea-crear-guardar"'));
  assert.ok(crear.includes('SelectorEtiquetasTarea'));
  assert.ok(fs.readFileSync('src/components/SelectorEtiquetasTarea.tsx', 'utf8').includes('listarEtiquetasEspacio'));
  assert.ok(!crear.includes('estado:'));
});

test('proyecto: CTA de cuerpo, vacío accionable y borrado solo admin', () => {
  const proyecto = fuente('src/screens/ProyectoScreen.tsx');
  assert.ok(proyecto.includes('testID="proyecto-nueva-tarea"'));
  assert.ok(proyecto.includes('testID="tareas-vacio-crear"'));
  assert.ok(proyecto.includes('testID="proyecto-eliminar"'));
  assert.ok(proyecto.includes('Aún no hay tareas en este proyecto'));
  assert.ok(proyecto.includes('puedeEliminarProyecto({'));
  assert.ok(proyecto.includes("Alert.alert('¿Eliminar proyecto?'"));
  assert.ok(proyecto.includes('mensajeEliminacionProyecto(proyecto.nombre)'));
  assert.ok(proyecto.includes('guardaBorrado.intentar'));
  assert.ok(proyecto.includes("navigation.navigate('CrearTarea', { proyectoId })"));
  // El FAB de proyecto se retiró: allí el alta es contextual.
  assert.ok(!proyecto.includes('<TareaFab'));
});

test('lista y Bandeja: vacío real, filtros y captura integrada sin FAB/modal redundante', () => {
  const contenido = fuente('src/components/TareasContent.tsx');
  assert.ok(contenido.includes('Aún no hay tareas en este proyecto'));
  assert.ok(contenido.includes('Tu Bandeja está vacía'));
  assert.ok(contenido.includes('Nada coincide con esos filtros'));
  assert.ok(contenido.includes('testID="tareas-limpiar-filtros"'));
  assert.ok(contenido.includes("modo === 'bandeja' && espacioId ? ("));
  assert.ok(contenido.includes('<CapturaBandeja key={espacioId}'));
  assert.ok(!contenido.includes('<TareaFab'));
  assert.ok(contenido.includes("navigation.navigate('CrearTarea', { proyectoId: proyectoId! })"));
  // Nunca un acceso rápido de proyecto que pueda caer en el espacio personal.
  assert.ok(!contenido.includes("navigate('TareaRapida', { espacioId: espacioIdDelProyecto })"));
});

test('jerarquía: ambas listas entregan solo padres a FlatList y conservan navegación y acciones por ID', () => {
  const datos = [
    { id: 'h1', proyectoId: 'p1', tareaPadreId: 't1', estado: 'PENDIENTE', titulo: 'Hija' },
    { id: 't1', proyectoId: 'p1', tareaPadreId: null, estado: 'PENDIENTE', titulo: 'Padre', subtareas: 1 },
    { id: 'h2', proyectoId: 'p1', tareaPadreId: 'fuera', estado: 'HECHA', titulo: 'Otra hija' },
  ];
  for (const nombre of ['ProyectoScreen', 'TareasContent']) {
    const h = pantalla(nombre);
    h.queries.tareas.data = { datos, meta: { total: 3, totalPaginas: 2 }, pages: [{ datos, meta: { total: 3, totalPaginas: 2 } }] };
    h.render({ modo: 'proyecto', proyectoId: 'p1' });
    const lista = h.find((n) => typeof n.props.renderItem === 'function');
    assert.deepEqual(plain(lista.props.data.map((grupo) => grupo.padre.id)), ['t1']);
    const row = lista.props.renderItem({ item: lista.props.data[0] });
    assert.equal(row.props.grupo.hijos[0].id, 'h1');
    row.props.onAbrir('h1'); row.props.onAbrir('t1');
    assert.deepEqual(plain(h.navegaciones), [
      ['navigate', 'TareaDetalle', { tareaId: 'h1' }], ['navigate', 'TareaDetalle', { tareaId: 't1' }],
    ]);
    row.props.onCambiarEstado(datos[0], 'HECHA');
    const mutation = h.mutations.find((m) => m.enviados.length);
    assert.equal(mutation.enviados[0].id, 'h1');
    assert.deepEqual(plain(datos.map((t) => t.id)), ['h1', 't1', 'h2']);
  }
});

test('jerarquía: lista con solo hijas no anuncia vacío real ni filtros sin coincidencias', () => {
  for (const nombre of ['ProyectoScreen', 'TareasContent']) {
    const h = pantalla(nombre);
    const datos = [{ id: 'h', proyectoId: 'p1', tareaPadreId: 'fuera', titulo: 'Hija' }];
    h.queries.tareas.data = { datos, meta: { total: 1, totalPaginas: 1 }, pages: [{ datos, meta: { total: 1, totalPaginas: 1 } }] };
    h.render({ modo: 'proyecto', proyectoId: 'p1' });
    const lista = h.find((n) => typeof n.props.renderItem === 'function');
    assert.equal(lista.props.data.length, 0);
    assert.equal(lista.props.ListEmptyComponent, undefined);
    const separadas = h.find((n) => n.type === 'SubtareasSinPadre');
    assert.equal(separadas.props.tareas[0].id, 'h');
  }
});

test('Inicio: FAB extendido con texto visible y destino personal automático', () => {
  const inicio = fuente('src/screens/HomeScreen.tsx');
  assert.ok(inicio.includes('<TareaFab'));
  assert.ok(inicio.includes("'Tarea rápida · Bandeja'"));
  assert.ok(inicio.includes('testID="inicio-tarea-rapida"'));
  assert.ok(inicio.includes("navigation.navigate('TareaRapida', { espacioId: espacioPersonal.id })"));
  assert.ok(inicio.includes('paddingBottom: 120'));
  // No hay selector intermedio en Inicio: abrir + Guardar son los dos toques.
  assert.ok(!inicio.includes("navigate('TareaRapida', { espacioId: undefined })"));
});

test('rápida: un solo campo, destino real visible y guarda compartida', () => {
  const rapida = fuente('src/screens/TareaRapidaScreen.tsx');
  assert.ok(rapida.includes('titulo="Nueva tarea rápida"'));
  assert.ok(rapida.includes('subtitulo="Se guardará en Bandeja de entrada"'));
  assert.ok(rapida.includes('testID="tarea-rapida-guardar"'));
  assert.ok(rapida.includes('crearTareaRapida(t.trim(), espacioId)'));
  assert.ok(rapida.includes('guardaEnvio.intentar(() => guardar.mutate({'));
  assert.ok(rapida.includes('onSubmitEditing={guardarTarea}'));
});

test('Kanban: toque abre detalle, arrastre no, y vacío único sobre columnas', () => {
  const kanban = fuente('src/screens/KanbanScreen.tsx');
  assert.ok(kanban.includes("navigation.navigate('TareaDetalle', { tareaId: tarea.id })"));
  assert.ok(kanban.includes('guardaApertura.iniciarArrastre(tarea.id)'));
  assert.ok(kanban.includes('guardaApertura.finalizarArrastre()'));
  assert.ok(kanban.includes('if (!guardaApertura.puedeAbrir(tarea.id)) return;'));
  assert.ok(kanban.includes('accessibilityHint={deshabilitada ? undefined : \'Mantén pulsado para mover\'}'));
  assert.ok(kanban.includes('testID={`kanban-tarea-${tarea.id}`}'));
  assert.ok(kanban.includes('testID="kanban-vacio-crear"'));
  assert.equal((kanban.match(/kanban-vacio-crear/g) || []).length, 1);
  assert.ok(kanban.includes('deshabilitada={archivado || cambiarEstado.isPending}'));
});

// --- Revisión A-R1…4. Dobles de hooks, NO renderer ni layout nativo. ---------

function pantalla(nombre, params = { proyectoId: 'p1' }) {
  let cursor = 0;
  const slots = [];
  const mutations = [];
  const navegaciones = [];
  const anuncios = [];
  const invalidadas = [];
  const retiradas = [];
  const alerts = [];
  const cacheEntries = [];
  const ediciones = [];
  const guarda = acciones.crearGuardaContexto(params.proyectoId ?? `rapida:${params.espacioId ?? 'personal'}`);
  guarda.alMontar();
  guarda.alEnfocar();
  const proyecto = { id: 'p1', espacioId: 's1', nombre: 'Proyecto', archivado: false,
    miembros: [], progreso: 0, esBandejaDeEntrada: false };
  const consulta = (data, error) => ({ data, error, isError: !!error, isSuccess: !error,
    isLoading: false, isPending: false, refetch() {} });
  const queries = {
    tarea: consulta({ id: 't1', proyectoId: 'p1', titulo: 'Original', descripcion: null,
      prioridad: 'MEDIA', estado: 'PENDIENTE', fechaLimite: null, fechaFinalizacion: null,
      responsable: null, etiquetas: [], tareaPadreId: null, subtareasDetalle: [] }),
    proyecto: consulta(proyecto), espacio: consulta({ id: 's1', miRol: 'ADMINISTRADOR' }),
    espacios: consulta({ pages: [{ datos: [{ id: 'personal', esPersonal: true }], meta: { total: 1 } }] }),
    tareas: consulta({ datos: [], pages: [{ datos: [], meta: { total: 0 } }], meta: { total: 0 } }),
    etiquetas: consulta({ datos: [] }), progreso: consulta(null), 'bandeja-total': consulta(null),
  };
  const react = {
    useCallback: (fn) => fn,
    useEffect() {}, // Solo transiciones explícitas de handlers; no simula scheduler React.
    useMemo: (fn) => fn(),
    useRef: (initial) => {
      const i = cursor++;
      return slots[i] ??= { current: initial };
    },
    useState: (initial) => {
      const i = cursor++;
      if (!(i in slots)) slots[i] = typeof initial === 'function' ? initial() : initial;
      return [slots[i], (value) => { slots[i] = typeof value === 'function' ? value(slots[i]) : value; }];
    },
  };
  const navigation = Object.fromEntries(['goBack', 'replace', 'navigate', 'push'].map((name) =>
    [name, (...args) => navegaciones.push([name, ...args])]));
  const queryClient = {
    setQueryData: (key, updater) => { queries[key[0]].data = updater(queries[key[0]].data); },
    invalidateQueries: (arg) => {
      invalidadas.push(plain(arg));
      for (const entry of cacheEntries) {
        if (arg.queryKey.every((part, i) => JSON.stringify(part) === JSON.stringify(entry.queryKey[i]))) {
          entry.invalidada = true;
        }
      }
    },
    removeQueries: (arg) => retiradas.push(plain(arg)),
  };
  const deps = {
    react,
    'react/jsx-runtime': { jsx: (type, props) => ({ type, props }), jsxs: (type, props) => ({ type, props }) },
    'react-native': { AccessibilityInfo: { announceForAccessibility: (msg) => anuncios.push(msg) },
      Alert: { alert: (...args) => alerts.push(args) }, Platform: { OS: 'android' } },
    '@expo/vector-icons': {},
    '@react-navigation/native': { useNavigation: () => navigation, useRoute: () => ({ params: host.params }),
      useFocusEffect: (effect) => { host.limpiarFoco = effect(); } },
    '@tanstack/react-query': {
      useQueryClient: () => queryClient,
      useQuery: ({ queryKey }) => queries[queryKey[0]] ?? consulta(null),
      useInfiniteQuery: () => queries.tareas,
      useMutation: (options) => {
        const i = cursor++;
        let entry = mutations.find((m) => m.index === i);
        if (!entry) {
          entry = { index: i, state: { isPending: false, isError: false, reset() {} }, enviados: [] };
          mutations.push(entry);
        }
        entry.options = options;
        entry.state.mutate = (variables) => entry.enviados.push(variables);
        return entry.state;
      },
    },
    'react-native-safe-area-context': { useSafeAreaInsets: () => ({ bottom: 24 }) },
    '../api/tareas': { crearTareaRapida: async (titulo, espacioId) => ({ titulo, espacioId }), actualizarTarea: async (id, input) => {
      ediciones.push({ id, input: plain(input) });
      return { id, proyectoId: 'p1', ...input };
    } }, '../api/proyectos': {}, '../api/etiquetas': {}, '../api/espacios': {},
    '../api/client': { mensajeDeError: () => 'Error' }, '../api/tokenStorage': { getTokenVersion: () => 1 }, '../theme/colors': { colors: {} },
    '../lib/fechaEntrada': fecha, '../lib/accionesProyecto': acciones, '../lib/cacheTareas': cache,
    '../lib/recurrenciaTarea': recurrencia,
    '../lib/jerarquiaTareas': jerarquia,
    '../hooks/useEspacios': { useEspacios: () => ({ ...queries.espacios,
      espacios: queries.espacios.data?.pages.flatMap((page) => page.datos) ?? [] }) },
    '../lib/useGuardaContexto': { useGuardaContexto: () => guarda },
    '../lib/format': { formatFechaCorta: (valor) => valor },
    '../lib/comentariosLectura': { accesoComentariosDenegado: () => false },
    '../auth/AuthContext': { useAuth: () => ({ usuario: { nombre: 'Prueba' } }) },
    '../../assets/Logo.png': 'logo',
  };
  for (const component of ['ScreenHeader', 'FormField', 'FechaLimiteField', 'PickerModal', 'PrimaryButton', 'ErrorBanner',
    'RecurrenciaField', 'ProximaTarea', 'PrioridadBadge', 'ProgresoBar', 'TareaItem', 'TareaGrupo', 'EmptyState', 'TareaFab', 'ComentariosSection', 'AdjuntosSection', 'CapturaBandeja', 'NombreEspacioForm', 'InvitacionesAcceso', 'NotificacionesAcceso', 'GestionProyecto', 'FichaProyecto', 'MoverTarea', 'SelectorEtiquetasTarea', 'SelectorResponsableTarea', 'CrearSubtareaForm']) {
    const valor = { [component]: component, SubtareasSinPadre: 'SubtareasSinPadre', PRIORIDAD_ORDEN: ['MEDIA'] };
    deps[`../components/${component}`] = valor;
    deps[`./${component}`] = valor;
  }
  const host = { params, queries, mutations, navegaciones, anuncios, invalidadas, retiradas, alerts, guarda, cacheEntries, ediciones };
  host.api = deps['../api/tareas'];
  const module = load(['TareasContent', 'CapturaBandeja'].includes(nombre) ? `components/${nombre}` : `screens/${nombre}`, deps);
  host.render = (props) => {
    cursor = 0;
    host.tree = module[nombre](props);
    // Ejecutar explícitamente el formulario interno real. No es renderer React:
    // ni efectos, ni reconciliación/key, ni componentes nativos se simulan.
    if (nombre === 'TareaDetalleScreen' && typeof host.tree.type === 'function') {
      host.tree = host.tree.type(host.tree.props);
    }
    return host;
  };
  host.find = (predicate) => {
    function walk(node) {
      if (!node || typeof node !== 'object') return undefined;
      if (node.props && predicate(node)) return node;
      return Object.values(node).map(walk).find(Boolean);
    }
    return walk(host.tree);
  };
  host.id = (id) => host.find((node) => node.props.testID === id);
  return host;
}

test('RF12 resumen de subtarea muestra prioridad y vencida del servidor, conserva apertura en archivado', () => {
  for (const vencida of [true, false]) {
    const h = pantalla('TareaDetalleScreen', { tareaId: 't1' });
    h.queries.proyecto.data.archivado = true;
    h.queries.tarea.data.subtareasDetalle = [{ id: 'sub1', titulo: 'Paso', estado: 'PENDIENTE',
      prioridad: 'URGENTE', vencida, fechaLimite: null, responsable: null }];
    h.render();
    const fila = h.find(n => n.props.accessibilityLabel === 'Abrir subtarea Paso');
    const contenido = JSON.stringify(fila);
    assert.match(contenido, /"prioridad":"URGENTE"/);
    assert.equal(contenido.includes('Vencida'), vencida);
    fila.props.onPress();
    assert.deepEqual(plain(h.navegaciones), [['push', 'TareaDetalle', { tareaId: 'sub1' }]]);
    assert.equal(h.mutations.flatMap(m => m.enviados).length, 0);
  }
});

test('RF12 API real con fetch simulado → jerarquía → etiquetas legibles en raíz y subtarea, sin IDs visibles', async () => {
  const etiquetas = [{ id: 'etiqueta-interna', nombre: 'Entrega final', color: '#ffffff' },
    { id: 'otra-interna', nombre: 'Revisión', color: '#000000' }];
  responderFetch = async () => respuesta(200, { datos: [
    { id: 'padre', titulo: 'Principal', proyectoId: 'p1', tareaPadreId: null, estado: 'PENDIENTE', prioridad: 'MEDIA', etiquetas, subtareas: 1 },
    { id: 'hija', titulo: 'Paso', proyectoId: 'p1', tareaPadreId: 'padre', estado: 'HECHA', prioridad: 'ALTA', etiquetas: [etiquetas[1]], subtareas: 0 },
  ], meta: { pagina: 1, totalPaginas: 1, total: 2 } });
  const api = apiTareas();
  const datos = await api.listarTareasProyecto('p1');
  const grupo = jerarquia.organizarTareas(datos.datos).grupos[0];
  const { TareaItem } = load('components/TareaItem', {
    'react/jsx-runtime': { jsx: (type, props) => ({ type, props }), jsxs: (type, props) => ({ type, props }) },
    'react-native': { View: 'View', Text: 'Text', Pressable: 'Pressable' },
    '@expo/vector-icons': { Ionicons: 'Ionicons' }, '../theme/colors': { colors: {} },
    '../lib/format': { formatFechaLimite: x => x }, './PrioridadBadge': { PrioridadBadge: 'PrioridadBadge' },
  });
  function texts(node) {
    if (!node || typeof node !== 'object') return [];
    return [node.type === 'Text' ? node.props.children : null, ...Object.values(node).flatMap(texts)].flat().filter(x => typeof x === 'string');
  }
  for (const fila of [grupo.padre, ...grupo.hijos]) {
    let abierta;
    const tree = TareaItem({ tarea: fila, soloLectura: true, onAbrir: t => abierta = t.id, onCambiarEstado: () => assert.fail('Sin escritura') });
    const visibles = texts(tree).join(' ');
    for (const etiqueta of fila.etiquetas) assert.ok(visibles.includes(etiqueta.nombre));
    assert.ok(!visibles.includes('interna'));
    tree.props.children[1].props.onPress(); assert.equal(abierta, fila.id);
  }
  for (const etiquetas of [undefined, []]) {
    const tree = TareaItem({ tarea: { ...grupo.hijos[0], etiquetas }, onCambiarEstado() {} });
    assert.ok(!texts(tree).join(' ').includes('Revisión'));
  }
});

function enviarAlta(host) {
  host.render();
  host.id('tarea-crear-titulo').props.onChangeText('Nueva');
  host.render();
  host.id('tarea-crear-guardar').props.onPress();
  return host.mutations[0].enviados.at(-1);
}

test('alta principal espera la creación de etiqueta y envía la selección confirmada', () => {
  const h = pantalla('CrearTareaScreen', { proyectoId: 'p1' });
  h.render(); h.id('tarea-crear-titulo').props.onChangeText('Nueva'); h.render();
  const guardarAnterior = h.id('tarea-crear-guardar');
  const selector = h.find(node => node.type === 'SelectorEtiquetasTarea');
  const terminar = selector.props.onInicio();
  guardarAnterior.props.onPress(); assert.equal(h.mutations[0].enviados.length, 0);
  h.render(); assert.equal(h.id('tarea-crear-guardar').props.deshabilitado, true);
  h.find(node => node.type === 'SelectorEtiquetasTarea').props.onSeleccionar(['etiqueta-1']); terminar();
  h.render(); h.id('tarea-crear-guardar').props.onPress();
  assert.deepEqual(plain(h.mutations[0].enviados[0].input.etiquetas), ['etiqueta-1']);
});

// Solo el flujo consecutivo: dobles de hooks/refs y callbacks, sin Android ni red.
function escribirRapida(h, titulo) {
  h.render(); h.id('tarea-rapida-titulo').props.onChangeText(titulo); h.render();
}

test('quickflow: Bandeja usa captura directa sin cambiar Inicio ni el cierre manual', () => {
  assert.match(fuente('src/components/TareasContent.tsx'), /<CapturaBandeja/);
  assert.match(fuente('src/screens/HomeScreen.tsx'), /navigate\('TareaRapida', \{ espacioId: espacioPersonal.id \}\)/);
  assert.match(fuente('src/screens/TareaRapidaScreen.tsx'), /<ScreenHeader titulo="Nueva tarea rápida"/);
});

test('quickflow: cliente mantiene un POST autenticado individual por título sin bulk', async () => {
  llamadas.length = 0;
  responderFetch = async () => respuesta(201, { id: `t${llamadas.length}`, proyectoId: 'inbox' });
  const api = apiTareas();
  for (const titulo of ['Uno', 'Dos', 'Tres']) await api.crearTareaRapida(titulo, 's1');
  assert.equal(llamadas.length, 3);
  llamadas.forEach(({ url, init }, i) => {
    assert.equal(url, 'https://example.invalid/api/v1/tareas/rapida');
    assert.equal(init.method, 'POST');
    assert.equal(init.headers.Authorization, 'Bearer token-de-prueba');
    assert.deepEqual(JSON.parse(init.body), { titulo: ['Uno', 'Dos', 'Tres'][i], espacioId: 's1' });
  });
});

test('quickflow: tres éxitos individuales limpian solo título, enfocan y refrescan lista sin salir', async () => {
  const h = pantalla('TareaRapidaScreen', { espacioId: 's1', origen: 'bandeja' });
  let focos = 0;
  h.cacheEntries.push({ queryKey: ['tareas', 'bandeja:s1', {}], invalidada: false });
  for (const titulo of ['Una', 'Dos', 'Tres']) {
    escribirRapida(h, titulo);
    h.id('tarea-rapida-titulo').props.ref.current = { focus: () => focos++ };
    h.id('tarea-rapida-guardar').props.onPress();
    const m = h.mutations[0], op = m.enviados.at(-1);
    assert.deepEqual(plain(await m.options.mutationFn(op)), { titulo, espacioId: 's1' });
    assert.equal(h.id('tarea-rapida-titulo').props.value, titulo); // Sin éxito anticipado.
    m.options.onSuccess({ id: titulo, proyectoId: 'inbox-s1' }, op);
    h.render();
    assert.equal(h.id('tarea-rapida-titulo').props.value, '');
    assert.equal(h.id('tarea-rapida-guardar').props.disabled, true);
  }
  assert.equal(h.mutations[0].enviados.length, 3);
  assert.equal(h.mutations[0].options.retry, false);
  assert.equal(focos, 3);
  assert.equal(h.anuncios.length, 3);
  assert.equal(h.navegaciones.length, 0);
  assert.equal(h.cacheEntries[0].invalidada, true);
});

test('quickflow: vacíos y botón/teclado simultáneos no producen POST duplicados', () => {
  const h = pantalla('TareaRapidaScreen', { espacioId: 's1', origen: 'bandeja' });
  escribirRapida(h, '   ');
  h.id('tarea-rapida-guardar').props.onPress();
  h.id('tarea-rapida-titulo').props.onSubmitEditing();
  assert.equal(h.mutations[0].enviados.length, 0);
  escribirRapida(h, 'Idea');
  h.id('tarea-rapida-titulo').props.onSubmitEditing();
  h.id('tarea-rapida-guardar').props.onPress();
  assert.equal(h.mutations[0].enviados.length, 1);
  h.mutations[0].state.isPending = true; h.render();
  assert.deepEqual(plain(h.id('tarea-rapida-guardar').props.accessibilityState), { disabled: true, busy: true });
  assert.equal(h.id('tarea-rapida-titulo').props.submitBehavior, 'submit');
});

test('quickflow: un éxito no borra un borrador editado después de enviar, aun con texto igual', () => {
  const h = pantalla('TareaRapidaScreen', { espacioId: 's1', origen: 'bandeja' });
  escribirRapida(h, 'Idea'); h.id('tarea-rapida-guardar').props.onPress();
  const op = h.mutations[0].enviados[0];
  escribirRapida(h, 'Otro'); escribirRapida(h, 'Idea');
  h.mutations[0].options.onSuccess({ id: 't1' }, op); h.render();
  assert.equal(h.id('tarea-rapida-titulo').props.value, 'Idea');
  h.id('tarea-rapida-guardar').props.onPress();
  assert.equal(h.mutations[0].enviados.length, 2);
});

for (const statusCode of [400, 429, 500]) {
  test(`quickflow: error ${statusCode} conserva texto/mensaje sin éxito ni retry automático`, () => {
    const h = pantalla('TareaRapidaScreen', { espacioId: 's1', origen: 'bandeja' });
    escribirRapida(h, 'Borrador'); h.id('tarea-rapida-guardar').props.onPress();
    const m = h.mutations[0], error = { statusCode };
    Object.assign(m.state, { isPending: false, isError: true, error });
    m.options.onError(error, m.enviados[0]); h.render();
    assert.equal(h.id('tarea-rapida-titulo').props.value, 'Borrador');
    assert.ok(h.find((n) => n.props.children === acciones.mensajeErrorEscritura(error, 'Error')));
    assert.equal(h.anuncios.length, 0); assert.equal(h.navegaciones.length, 0);
    assert.equal(m.enviados.length, 1);
    if (statusCode === 500) {
      h.id('tarea-rapida-guardar').props.onPress();
      assert.equal(m.enviados.length, 1);
    } else {
      h.id('tarea-rapida-guardar').props.onPress();
      assert.equal(m.enviados.length, 2); // Solo intento manual confirmado.
    }
  });
}

for (const statusCode of [403, 404]) {
  test(`quickflow: ${statusCode} retira contenido protegido incluso con espacio cacheado`, () => {
    const h = pantalla('TareaRapidaScreen', { espacioId: 's1', origen: 'bandeja' });
    escribirRapida(h, 'Privado'); h.id('tarea-rapida-guardar').props.onPress();
    h.mutations[0].options.onError({ statusCode }, h.mutations[0].enviados[0]); h.render();
    assert.equal(h.id('tarea-rapida-titulo'), undefined);
    assert.equal(h.id('tarea-rapida-guardar'), undefined);
    assert.equal(h.anuncios.length, 0);
  });
}

for (const caso of ['otro espacio', 'salir y volver', 'desmontar']) {
  test(`quickflow: resultado tardío tras ${caso} invalida sin borrar, enfocar ni navegar`, () => {
    const h = pantalla('TareaRapidaScreen', { espacioId: 's1', origen: 'bandeja' });
    escribirRapida(h, 'Origen'); h.id('tarea-rapida-guardar').props.onPress();
    const op = h.mutations[0].enviados[0]; let focos = 0;
    h.id('tarea-rapida-titulo').props.ref.current = { focus: () => focos++ };
    if (caso === 'otro espacio') {
      h.params = { espacioId: 's2', origen: 'bandeja' }; h.guarda.cambiarContexto('s2');
      h.render(); h.render();
    } else if (caso === 'desmontar') h.guarda.alDesmontar();
    else { h.guarda.alDesenfocar(); h.guarda.alEnfocar(); }
    escribirRapida(h, 'Nuevo');
    h.mutations[0].options.onSuccess({ id: 't1' }, op); h.render();
    assert.equal(h.id('tarea-rapida-titulo').props.value, 'Nuevo');
    assert.equal(focos, 0); assert.equal(h.navegaciones.length, 0); assert.equal(h.anuncios.length, 0);
    assert.ok(h.invalidadas.some((x) => x.queryKey[0] === 'tareas'));
    h.mutations[0].options.onError({ statusCode: 404 }, op); h.render();
    assert.equal(h.id('tarea-rapida-titulo').props.value, 'Nuevo');
  });
}

test('quickflow: Inicio y otros orígenes mantienen retorno previo tras éxito confirmado', () => {
  const h = pantalla('TareaRapidaScreen', { espacioId: 'personal' });
  escribirRapida(h, 'Inicio'); h.id('tarea-rapida-guardar').props.onPress();
  assert.equal(h.navegaciones.length, 0);
  h.mutations[0].options.onSuccess({ id: 't1' }, h.mutations[0].enviados[0]);
  assert.deepEqual(plain(h.navegaciones), [['goBack']]);
});

test('A-R1: rápida desplaza contenido, conserva taps/submit y reserva zona segura Android', () => {
  const codigo = fuente('src/screens/TareaRapidaScreen.tsx');
  assert.match(codigo, /behavior=\{Platform.OS === 'ios' \? 'padding' : 'height'\}/);
  assert.match(codigo, /<ScrollView[\s\S]*?keyboardShouldPersistTaps="handled"/);
  assert.match(codigo, /paddingBottom: 48 \+ insets.bottom/);
  assert.match(codigo, /onSubmitEditing=\{guardarTarea\}/);
  assert.match(codigo, /submitBehavior="submit"/);
  assert.match(codigo, /disabled: bloqueado/);
});

for (const statusCode of [403, 404]) {
  test(`A-R2: alta ${statusCode} retira formulario y bloquea POST aun con GET cacheado exitoso`, () => {
    const h = pantalla('CrearTareaScreen');
    const operacion = enviarAlta(h);
    assert.equal(h.mutations[0].enviados.length, 1);
    h.mutations[0].options.onError({ statusCode }, operacion);
    h.render();
    assert.ok(h.id('crear-tarea-acceso-perdido'));
    assert.equal(h.id('tarea-crear-guardar'), undefined);
    assert.equal(h.id('tarea-crear-titulo'), undefined);
    assert.ok(h.retiradas.some((x) => JSON.stringify(x.queryKey) === '["proyecto","p1"]'));
    assert.ok(h.invalidadas.some((x) => x.queryKey[0] === 'espacios'));
    assert.equal(h.navegaciones.length, 0); // No éxito ni atribución de borrado.
    h.find((n) => n.props.accessibilityLabel === 'Volver').props.onPress();
    assert.deepEqual(plain(h.navegaciones), [['navigate', 'Principal', { screen: 'Inicio' }]]);
  });
}

test('A-R2: refetch denegado con data antigua no ofrece alta ni contenido en Proyecto/lista', () => {
  for (const nombre of ['ProyectoScreen', 'TareasContent', 'CrearTareaScreen']) {
    for (const statusCode of [403, 404]) {
      const h = pantalla(nombre);
      Object.assign(h.queries.proyecto, { isError: true, isSuccess: false, error: { statusCode } });
      h.render({ modo: 'proyecto', proyectoId: 'p1' });
      assert.equal(h.id('proyecto-nueva-tarea'), undefined);
      assert.equal(h.id('tarea-crear-guardar'), undefined);
      assert.equal(h.id('proyecto-eliminar'), undefined);
      assert.equal(h.find(node => node.type === 'FichaProyecto'), undefined);
      assert.equal(h.find(node => node.type === 'GestionProyecto'), undefined);
    }
  }
});

test('A-R2: fallo de red conserva borrador, muestra incertidumbre y no reintenta POST', () => {
  const h = pantalla('CrearTareaScreen');
  const op = enviarAlta(h);
  h.mutations[0].options.onError(new Error('red'), op);
  h.render();
  assert.equal(h.id('tarea-crear-titulo').props.value, 'Nueva');
  assert.equal(h.id('tarea-crear-guardar').props.deshabilitado, true);
  h.id('tarea-crear-guardar').props.onPress();
  assert.equal(h.mutations[0].enviados.length, 1);
  assert.equal(h.retiradas.length, 0);
});

test('A-R3: una captura no revive tras volver ni tras cambiar proyecto y regresar', () => {
  const g = acciones.crearGuardaContexto('p1');
  g.alMontar(); g.alEnfocar();
  const antesDeSalir = g.capturar();
  assert.equal(antesDeSalir(), true);
  g.alDesenfocar(); g.alEnfocar();
  assert.equal(antesDeSalir(), false);
  const antesDeCambiar = g.capturar();
  g.cambiarContexto('p2'); g.cambiarContexto('p1');
  assert.equal(antesDeCambiar(), false);
  const antesDeDesmontar = g.capturar();
  g.alDesmontar();
  assert.equal(antesDeDesmontar(), false);
});

for (const caso of ['atrás', 'otro proyecto', 'salir y volver']) {
  test(`A-R3: alta tardía tras ${caso} invalida origen pero no navega/anuncia`, () => {
    const h = pantalla('CrearTareaScreen');
    const op = enviarAlta(h);
    if (caso === 'otro proyecto') {
      h.params = { proyectoId: 'p2' };
      h.guarda.cambiarContexto('p2');
      h.render(); // TanStack puede usar los callbacks de la última renderización.
    } else {
      h.guarda.alDesenfocar();
      if (caso === 'salir y volver') h.guarda.alEnfocar();
      else h.guarda.alDesmontar();
    }
    h.mutations[0].options.onSuccess({ id: 't1' }, op);
    assert.equal(h.navegaciones.length, 0);
    assert.equal(h.anuncios.length, 0);
    assert.ok(h.invalidadas.some((x) => JSON.stringify(x.queryKey) === '["proyecto","p1"]'));
    assert.ok(!h.invalidadas.some((x) => JSON.stringify(x.queryKey) === '["proyecto","p2"]'));
  });
}

test('A-R3: rápida tardía refresca Bandeja sin goBack/anuncio; teclado y botón comparten guarda', () => {
  const h = pantalla('TareaRapidaScreen', { espacioId: 's1' }).render();
  h.id('tarea-rapida-titulo').props.onChangeText('Idea'); h.render();
  h.id('tarea-rapida-titulo').props.onSubmitEditing();
  h.id('tarea-rapida-guardar').props.onPress();
  assert.equal(h.mutations[0].enviados.length, 1);
  const op = h.mutations[0].enviados[0];
  assert.equal(op.espacioId, 's1');
  h.guarda.alDesenfocar();
  h.mutations[0].options.onSuccess({}, op);
  assert.equal(h.navegaciones.length, 0);
  assert.equal(h.anuncios.length, 0);
  assert.ok(h.invalidadas.some((x) => x.queryKey[0] === 'bandeja-total'));
});

test('A-R3: cancelar Alert no envía; confirmar tras salir no envía; DELETE tardío no navega', () => {
  const h = pantalla('ProyectoScreen').render();
  h.id('proyecto-eliminar').props.onPress();
  const botones = h.alerts[0][2];
  assert.equal(botones[0].text, 'Cancelar');
  assert.equal(botones[0].onPress, undefined);
  assert.equal(h.mutations[0].enviados.length, 0);
  h.guarda.alDesenfocar(); botones[1].onPress();
  assert.equal(h.mutations[0].enviados.length, 0);
  h.guarda.alEnfocar(); h.id('proyecto-eliminar').props.onPress();
  h.alerts[1][2][1].onPress();
  const op = h.mutations[0].enviados[0];
  h.guarda.alDesenfocar();
  h.mutations[0].options.onSuccess(undefined, op);
  assert.equal(h.navegaciones.length, 0);
  assert.ok(h.retiradas.some((x) => JSON.stringify(x.queryKey) === '["proyecto","p1"]'));
});

test('A-R4: Inicio pendiente/error con datos cacheados no abre rápida; listo pasa ID definido', () => {
  const h = pantalla('HomeScreen');
  Object.assign(h.queries.espacios, { isSuccess: false, isPending: true, isLoading: true });
  h.render();
  let fab = h.id('inicio-tarea-rapida');
  assert.equal(fab.props.deshabilitado, true);
  assert.equal(fab.props.cargando, true);
  fab.props.onPress();
  assert.equal(h.navegaciones.length, 0);
  Object.assign(h.queries.espacios, { isPending: false, isError: true, isLoading: false });
  h.render(); h.id('inicio-tarea-rapida').props.onPress();
  assert.equal(h.navegaciones.length, 0);
  Object.assign(h.queries.espacios, { isSuccess: true, isError: false });
  h.render(); fab = h.id('inicio-tarea-rapida');
  assert.equal(fab.props.deshabilitado, false);
  fab.props.onPress();
  assert.deepEqual(plain(h.navegaciones), [['navigate', 'TareaRapida', { espacioId: 'personal' }]]);
});

test('A-R3: hook enlaza montaje, foco React Navigation y captura generacional', () => {
  const codigo = fuente('src/lib/useGuardaContexto.ts');
  assert.match(codigo, /useFocusEffect\(/);
  assert.match(codigo, /guarda.alDesenfocar\(\)/);
  assert.match(codigo, /guarda.alDesmontar\(\)/);
  assert.match(codigo, /guarda.cambiarContexto\(clave\)/);
  assert.match(codigo, /navigation.isFocused\(\) && vigente\(\)/);
});

test('A-R3: éxito vigente conserva navegación/anuncio y cache; errores tardíos no contaminan otro proyecto', () => {
  const actual = pantalla('CrearTareaScreen');
  const opActual = enviarAlta(actual);
  actual.mutations[0].options.onSuccess({ id: 't1' }, opActual);
  assert.deepEqual(plain(actual.navegaciones), [['replace', 'TareaDetalle', { tareaId: 't1' }]]);
  assert.deepEqual(actual.anuncios, ['Tarea creada']);

  for (const error of [{ statusCode: 403 }, { statusCode: 404 }, new Error('red')]) {
    const h = pantalla('CrearTareaScreen');
    const anterior = enviarAlta(h);
    h.params = { proyectoId: 'p2' };
    h.guarda.cambiarContexto('p2');
    h.render(); h.render(); // Repetición explícita tras ajuste de estado, no scheduler.
    h.id('tarea-crear-titulo').props.onChangeText('Borrador del nuevo proyecto');
    h.render();
    h.mutations[0].options.onError(error, anterior);
    h.render();
    assert.equal(h.id('crear-tarea-acceso-perdido'), undefined);
    assert.equal(h.id('tarea-crear-titulo').props.value, 'Borrador del nuevo proyecto');
    assert.equal(h.id('tarea-crear-guardar').props.deshabilitado, false);
    assert.equal(h.navegaciones.length, 0);
  }
});

// --- A9: invalidación tras EDITAR en el formulario real, con queries dobles. --

test('fecha nativa: alta conserva serialización UTC y vacío opcional sin envío al elegir/quitar', () => {
  const h = pantalla('CrearTareaScreen').render();
  h.id('tarea-crear-titulo').props.onChangeText('Nueva');
  h.find((n) => n.type === 'FechaLimiteField').props.onChange('2024-02-29'); h.render();
  assert.equal(h.mutations[0].enviados.length, 0);
  h.id('tarea-crear-guardar').props.onPress();
  assert.equal(h.mutations[0].enviados[0].input.fechaLimite, '2024-02-29T00:00:00.000Z');
  const empty = pantalla('CrearTareaScreen').render();
  empty.id('tarea-crear-titulo').props.onChangeText('Sin fecha');
  empty.find((n) => n.type === 'FechaLimiteField').props.onChange(''); empty.render();
  empty.id('tarea-crear-guardar').props.onPress();
  assert.equal('fechaLimite' in empty.mutations[0].enviados[0].input, false);
});

test('fecha nativa: edición envía solo fecha modificada o null al quitar, únicamente al guardar', () => {
  for (const value of ['2024-02-29', '']) {
    const h = pantalla('TareaDetalleScreen', { tareaId: 't1' });
    h.queries.tarea.data.fechaLimite = '2026-12-31T00:00:00.000Z'; h.render();
    const field = h.find((n) => n.type === 'FechaLimiteField');
    assert.equal(field.props.value, '2026-12-31');
    field.props.onChange(value); h.render();
    assert.equal(h.mutations[0].enviados.length, 0);
    h.find((n) => n.props.accessibilityLabel === 'Guardar cambios').props.onPress();
    assert.deepEqual(plain(h.mutations[0].enviados[0].cambios), {
      fechaLimite: value ? '2024-02-29T00:00:00.000Z' : null,
    });
  }
});

test('fecha nativa: confirmar fecha original no añade PATCH; pendiente/solo lectura bloquean el campo', () => {
  const h = pantalla('TareaDetalleScreen', { tareaId: 't1' });
  h.queries.tarea.data.fechaLimite = '2026-12-31T00:00:00.000Z'; h.render();
  h.find((n) => n.type === 'FechaLimiteField').props.onChange('2026-12-31'); h.render();
  assert.equal(h.find((n) => n.props.accessibilityLabel === 'Guardar cambios').props.disabled, true);
  h.find((n) => n.props.label === 'Título').props.onChangeText('Otro título'); h.render();
  h.find((n) => n.props.accessibilityLabel === 'Guardar cambios').props.onPress();
  assert.deepEqual(plain(h.mutations[0].enviados[0].cambios), { titulo: 'Otro título' });
  h.mutations[0].state.isPending = true; h.render();
  assert.equal(h.find((n) => n.type === 'FechaLimiteField').props.disabled, true);
  h.mutations[0].state.isPending = false; h.queries.proyecto.data.archivado = true; h.render();
  assert.equal(h.find((n) => n.type === 'FechaLimiteField').props.disabled, true);
  const create = pantalla('CrearTareaScreen').render();
  create.mutations[0].state.isPending = true; create.render();
  assert.equal(create.find((n) => n.type === 'FechaLimiteField').props.disabled, true);
});

function enviarEdicion(h) {
  h.render();
  h.find((n) => n.props.label === 'Título').props.onChangeText('Título editado');
  h.render();
  h.find((n) => n.props.accessibilityLabel === 'Guardar cambios').props.onPress();
  return h.mutations[0].enviados.at(-1);
}

// Experimento de recurrencia: hooks/JSX y transporte dobles; sin calendario calculado en cliente.
const mensual = { frecuencia: 'MENSUAL', zonaHoraria: 'America/New_York', diaAncla: 31, horaAncla: '10:30:00.000' };
function detalleRecurrente() {
  const h = pantalla('TareaDetalleScreen', { tareaId: 't1' });
  Object.assign(h.queries.tarea.data, { recurrencia: mensual, fechaLimite: '2026-02-28T15:30:00.000Z' });
  return h.render();
}
function seleccionarRepeticion(h, frecuencia) {
  h.find(n => n.type === 'RecurrenciaField').props.onChange({ frecuencia, zonaHoraria: 'America/Guayaquil' }); h.render();
}
function guardarDetalle(h) {
  h.find(n => n.props.accessibilityLabel === 'Guardar cambios').props.onPress(); return h.mutations[0].enviados.at(-1);
}
test('recurrencia crear: sin configurar conserva POST antiguo y no envía NO_REPETIR/zona', () => {
  const h = pantalla('CrearTareaScreen').render(); enviarAlta(h);
  assert.deepEqual(plain(h.mutations[0].enviados[0].input), { titulo: 'Nueva' });
});
test('recurrencia crear: elegir no escribe; activar requiere fecha elegida, ISO offset y zona explícita', () => {
  for (const frecuencia of ['DIARIA','SEMANAL','MENSUAL']) {
    const h = pantalla('CrearTareaScreen').render();
    h.id('tarea-crear-titulo').props.onChangeText('Revisión'); seleccionarRepeticion(h, frecuencia);
    assert.match(h.find(n => n.type === 'RecurrenciaField').props.error, /Elige una fecha/);
    assert.equal(h.id('tarea-crear-guardar').props.deshabilitado, true);
    h.id('tarea-crear-guardar').props.onPress(); assert.equal(h.mutations[0].enviados.length, 0);
    h.find(n => n.type === 'FechaLimiteField').props.onChange('2026-01-31'); h.render();
    assert.equal(h.mutations[0].enviados.length, 0);
    const send = h.id('tarea-crear-guardar').props.onPress; send(); send();
    assert.equal(h.mutations[0].enviados.length, 1);
    assert.deepEqual(plain(h.mutations[0].enviados[0].input), { titulo:'Revisión', fechaLimite:'2026-01-31T00:00:00.000Z', recurrencia: frecuencia, zonaHoraria: 'America/Guayaquil' });
    assert.equal(h.mutations[0].options.retry, false);
  }
});
test('recurrencia editar: título/etiquetas no reenvían fecha, zona ni metadata; conserva ancla31 de febrero', () => {
  const h = detalleRecurrente(); const op = enviarEdicion(h);
  assert.deepEqual(plain(op.cambios), { titulo:'Título editado' });
  assert.equal(h.queries.tarea.data.recurrencia.diaAncla, 31);
  assert.equal(h.queries.tarea.data.fechaLimite,'2026-02-28T15:30:00.000Z');
  h.render();
  assert.equal(h.find(n => n.type === 'RecurrenciaField').props.disabled, true);
});
test('recurrencia editar: fecha explícitamente distinta reinicia anclas sólo en servidor; misma fecha omite campo', () => {
  const h = detalleRecurrente(); h.find(n => n.type === 'FechaLimiteField').props.onChange('2026-02-28'); h.render();
  assert.equal(h.find(n => n.props.accessibilityLabel === 'Guardar cambios').props.disabled, true);
  h.find(n => n.type === 'FechaLimiteField').props.onChange('2026-03-20'); h.render();
  assert.deepEqual(plain(guardarDetalle(h).cambios), { fechaLimite: '2026-03-20T00:00:00.000Z' });
});
test('recurrencia: refetch concurrente no convierte controles fecha/regla intactos en PATCH de reversión', () => {
  const h = detalleRecurrente();
  h.queries.tarea.data = { ...h.queries.tarea.data,fechaLimite:'2026-03-31T14:30:00.000Z',recurrencia:{...mensual,frecuencia:'SEMANAL'} };
  assert.deepEqual(plain(enviarEdicion(h).cambios),{ titulo:'Título editado' });
  const legacy=pantalla('TareaDetalleScreen',{tareaId:'t1'}).render();
  legacy.queries.tarea.data={...legacy.queries.tarea.data,fechaLimite:'2026-01-31T15:30:00.000Z',recurrencia:mensual};
  assert.deepEqual(plain(enviarEdicion(legacy).cambios),{ titulo:'Título editado' });
});
test('recurrencia: tras confirmar edición de fecha/regla siguiente guardado ordinario no reenvía anclas', () => {
  const h=detalleRecurrente();seleccionarRepeticion(h,'DIARIA');h.find(n=>n.type==='FechaLimiteField').props.onChange('2026-03-01');h.render();
  const op=guardarDetalle(h),m=h.mutations[0];
  m.options.onSuccess({...h.queries.tarea.data,fechaLimite:'2026-03-01T00:00:00.000Z',recurrencia:{...mensual,frecuencia:'DIARIA',zonaHoraria:'America/Guayaquil'}},op);
  m.options.onSettled(null,null,op);h.render();
  assert.deepEqual(plain(enviarEdicion(h).cambios),{titulo:'Título editado'});
});
test('recurrencia editar: cambiar regla usa zona dispositivo; desactivar sólo enum y nunca zona', () => {
  for (const frecuencia of ['DIARIA','SEMANAL','NO_REPETIR']) {
    const h = detalleRecurrente(); seleccionarRepeticion(h, frecuencia);
    assert.equal(h.mutations[0].enviados.length,0);
    assert.deepEqual(plain(guardarDetalle(h).cambios), { recurrencia: frecuencia, ...(frecuencia !== 'NO_REPETIR' ? { zonaHoraria:'America/Guayaquil' } : {}) });
  }
});
test('recurrencia editar: quitar fecha no desactiva silenciosamente; No repetir permite ambos cambios juntos', () => {
  const h = detalleRecurrente(); h.find(n => n.type === 'FechaLimiteField').props.onChange(''); h.render();
  assert.match(h.find(n => n.type === 'RecurrenciaField').props.error, /No repetir/);
  assert.equal(h.find(n => n.props.accessibilityLabel === 'Guardar cambios').props.disabled,true);
  guardarDetalle(h); assert.equal(h.mutations[0].enviados.length,0);
  seleccionarRepeticion(h,'NO_REPETIR');
  assert.deepEqual(plain(guardarDetalle(h).cambios), { fechaLimite:null, recurrencia:'NO_REPETIR' });
});
test('recurrencia editar: legacy activado sin editar fecha original conserva hora/offset y omite fecha PATCH', () => {
  const h = pantalla('TareaDetalleScreen', { tareaId:'t1' }); h.queries.tarea.data.fechaLimite='2026-01-31T15:30:00.000Z'; h.render();
  seleccionarRepeticion(h,'MENSUAL');
  assert.deepEqual(plain(guardarDetalle(h).cambios), { recurrencia:'MENSUAL',zonaHoraria:'America/Guayaquil' });
});
test('recurrencia editar: subtarea no presenta control ni manda campos extra, incluso si DTO trae metadata', () => {
  const h = pantalla('TareaDetalleScreen', { tareaId:'t1' }); h.queries.tarea.data.tareaPadreId='padre'; h.queries.tarea.data.recurrencia=mensual; h.render();
  assert.equal(h.find(n => n.type === 'RecurrenciaField'),undefined);
  assert.equal(h.find(n => n.type === 'ProximaTarea'),undefined);
  assert.deepEqual(plain(enviarEdicion(h).cambios), { titulo:'Título editado' });
});
test('recurrencia editar: 400 conserva selección, incierto bloquea reenvío y nunca guarda sin regla', () => {
  for (const statusCode of [400,0,408,503]) {
    const h = detalleRecurrente(); seleccionarRepeticion(h,'DIARIA'); const op=guardarDetalle(h);
    h.mutations[0].options.onError({statusCode},op); h.mutations[0].options.onSettled(null,null,op); h.render();
    assert.equal(h.find(n => n.type === 'RecurrenciaField').props.valor.frecuencia,'DIARIA');
    assert.equal(h.find(n => n.props.children === 'Cambios guardados'),undefined);
    assert.equal(h.mutations[0].enviados.length,1);
    if (statusCode !== 400) { guardarDetalle(h); assert.equal(h.mutations[0].enviados.length,1); }
  }
});
test('recurrencia editar: servidor viejo que ignora regla no confirma éxito ni genera fallback', async () => {
  const h = detalleRecurrente(); seleccionarRepeticion(h,'DIARIA'); const op=guardarDetalle(h);
  await assert.rejects(h.mutations[0].options.mutationFn(op), /No se pudo confirmar/);
  assert.equal(h.ediciones.length,1); assert.equal(h.invalidadas.length,0);
});
test('recurrencia crear: 400/timeout conserva regla, nunca reenvía sin extensión ni navega', () => {
  for (const statusCode of [400,0,503]) {
    const h = pantalla('CrearTareaScreen').render(); seleccionarRepeticion(h,'DIARIA');
    h.find(n=>n.type==='FechaLimiteField').props.onChange('2026-12-31'); const op = enviarAlta(h);
    h.mutations[0].options.onError({statusCode},op); h.render();
    assert.equal(h.find(n=>n.type==='RecurrenciaField').props.valor.frecuencia,'DIARIA');
    assert.equal(h.navegaciones.length,0); assert.equal(h.mutations[0].enviados.length,1);
    if(statusCode!==400) {h.id('tarea-crear-guardar').props.onPress();assert.equal(h.mutations[0].enviados.length,1);}
  }
});
test('recurrencia crear: respuesta legacy que ignora regla es incierta; respuesta exacta confirma', async () => {
  const h=pantalla('CrearTareaScreen').render(); seleccionarRepeticion(h,'DIARIA');
  h.find(n=>n.type==='FechaLimiteField').props.onChange('2026-12-31'); const op=enviarAlta(h); let count=0;
  h.api.crearTarea=async()=>{count++;return {id:'nueva'};};
  await assert.rejects(h.mutations[0].options.mutationFn(op),/No se pudo confirmar/); assert.equal(count,1);
  h.api.crearTarea=async()=>({id:'nueva',recurrencia:{frecuencia:'DIARIA',zonaHoraria:'America/Guayaquil'}});
  assert.equal((await h.mutations[0].options.mutationFn(op)).id,'nueva');
  assert.equal(h.navegaciones.length,0);
});
test('recurrencia: enlace siguiente se mantiene tras desactivar ocurrencia original ya hecha', () => {
  const h = detalleRecurrente(); Object.assign(h.queries.tarea.data,{ estado:'HECHA',proximaTareaId:'next' }); h.render();
  seleccionarRepeticion(h,'NO_REPETIR');
  assert.equal(h.find(n => n.type === 'ProximaTarea').props.tareaId,'next');
  assert.deepEqual(plain(guardarDetalle(h).cambios),{ recurrencia:'NO_REPETIR' });
});
test('recurrencia: estado HECHA usa sólo endpoint actual, bloqueo concurrente y sin POST para siguiente', async () => {
  const h = detalleRecurrente(); const calls=[];
  h.api.cambiarEstadoTarea=async (...a) => { calls.push(a); return h.queries.tarea.data; };
  const elegir = h.find(n => n.type === 'PickerModal' && n.props.titulo === 'Estado').props.onSeleccionar;
  elegir('HECHA'); elegir('HECHA');
  const m=h.mutations[1]; assert.equal(m.enviados.length,1); assert.equal(m.options.retry,false);
  assert.equal(h.mutations[0].enviados.length,0);
  await m.options.mutationFn(m.enviados[0]); assert.deepEqual(calls,[['t1','HECHA']]);
  h.render(); assert.equal(h.find(n => n.type === 'RecurrenciaField').props.disabled,true);
  m.options.onError({statusCode:503},m.enviados[0]); m.options.onSettled(null,null,m.enviados[0]); h.render();
  h.find(n => n.type === 'PickerModal' && n.props.titulo === 'Estado').props.onSeleccionar('HECHA'); assert.equal(m.enviados.length,1);
});
test('RF12 detalle: reemplaza conjunto completo de etiquetas solo al guardar; doble PATCH bloqueado', () => {
  const h = pantalla('TareaDetalleScreen', { tareaId: 't1' });
  h.queries.tarea.data.etiquetas = [{ id: 'e-fuera', nombre: 'Actual fuera de página' }];
  h.render();
  const selector = h.find(n => n.type === 'SelectorEtiquetasTarea');
  assert.deepEqual(plain(selector.props.actuales), h.queries.tarea.data.etiquetas);
  selector.props.onSeleccionar(['e-nueva']); h.render();
  assert.equal(h.invalidadas.length,0); assert.equal(h.mutations[0].enviados.length,0);
  const send = h.find(n => n.props.accessibilityLabel === 'Guardar cambios').props.onPress; send(); send();
  assert.equal(h.mutations[0].enviados.length,1);
  const op = h.mutations[0].enviados[0]; assert.deepEqual(plain(op.cambios), { etiquetas: ['e-nueva'] });
  h.mutations[0].options.onError({ statusCode: 400 }, op); h.mutations[0].options.onSettled(null,null,op); h.render();
  assert.deepEqual(plain(h.find(n => n.type === 'SelectorEtiquetasTarea').props.seleccionadas), ['e-nueva']);
  h.find(n => n.type === 'SelectorEtiquetasTarea').props.onSeleccionar([]); h.render();
  h.find(n => n.props.accessibilityLabel === 'Guardar cambios').props.onPress();
  assert.deepEqual(plain(h.mutations[0].enviados[1].cambios), { etiquetas: [] });
});
test('RF12 detalle: alta de etiqueta bloquea guardar; archivado conserva consulta sin cambios', () => {
  const h = pantalla('TareaDetalleScreen', { tareaId: 't1' }).render();
  h.find(n => n.props.label === 'Título').props.onChangeText('Borrador'); h.render();
  const finish = h.find(n => n.type === 'SelectorEtiquetasTarea').props.onInicio(); h.render();
  assert.equal(h.find(n => n.props.accessibilityLabel === 'Guardar cambios').props.disabled,true);
  finish(); h.render(); assert.equal(h.find(n => n.props.accessibilityLabel === 'Guardar cambios').props.disabled,false);
  h.queries.proyecto.data.archivado = true; h.render();
  assert.equal(h.find(n => n.type === 'SelectorEtiquetasTarea').props.disabled,true);
  assert.equal(h.find(n => n.type === 'CrearSubtareaForm'), undefined);
});
test('RF12 responsables: alta usa miembro de espacio aunque no esté en proyecto', () => {
  const h = pantalla('CrearTareaScreen', { proyectoId:'p1' }).render();
  const select = h.find(n => n.type === 'SelectorResponsableTarea');
  assert.equal(select.props.espacioId,'s1'); assert.equal(select.props.proyectoId,'p1');
  select.props.onSeleccionar({ id:'u-espacio',nombre:'Nombre elegido',email:'e@invalid.test' });
  h.id('tarea-crear-titulo').props.onChangeText('Nueva'); h.render(); h.id('tarea-crear-guardar').props.onPress();
  assert.equal(h.mutations[0].enviados[0].input.responsableId,'u-espacio');
});
test('RF12 responsables: tarea y subtarea existentes cambian/asignan/desasignan null al guardar', () => {
  for (const subtarea of [false,true]) for (const valor of [null,{ id:'u2',nombre:'Otra persona',email:'otra@invalid.test' }]) {
    const h = pantalla('TareaDetalleScreen', { tareaId:'t1' });
    h.queries.tarea.data.responsable = { id:'u1',nombre:'Actual',email:'actual@invalid.test' };
    h.queries.tarea.data.tareaPadreId = subtarea ? 'padre' : null; h.render();
    const selector = h.find(n => n.type === 'SelectorResponsableTarea'); assert.equal(selector.props.valor.nombre,'Actual');
    selector.props.onSeleccionar(valor); h.render(); assert.equal(h.mutations[0].enviados.length,0);
    h.find(n => n.props.accessibilityLabel === 'Guardar cambios').props.onPress();
    assert.deepEqual(plain(h.mutations[0].enviados[0].cambios),{ responsableId:valor?.id ?? null });
  }
});
test('RF12 abre detalle de subtarea por su identidad para editar responsable; RF16 no cambia otros filtros', () => {
  const h = pantalla('TareaDetalleScreen', { tareaId:'t1' });
  h.queries.tarea.data.subtareasDetalle = [{ id:'sub1',titulo:'Paso',estado:'PENDIENTE',responsable:{ nombre:'Ana' } }];
  h.render(); h.find(n => n.props.accessibilityLabel === 'Abrir subtarea Paso').props.onPress();
  assert.deepEqual(plain(h.navegaciones),[['push','TareaDetalle',{ tareaId:'sub1' }]]);
  const lista = pantalla('TareasContent').render({ modo:'proyecto',proyectoId:'p1' });
  lista.find(n => n.type === 'SelectorResponsableTarea').props.onSeleccionar({ id:'u2',nombre:'Ana' });
  lista.render({ modo:'proyecto',proyectoId:'p1' });
  assert.equal(lista.find(n => n.type === 'SelectorResponsableTarea').props.valor.nombre,'Ana');
});

test('A9: claves de edición usan origen y las claves reales de calendario/Bandeja', () => {
  assert.deepEqual(plain(acciones.clavesInvalidacionTrasEditarTarea({ tareaId: 't1', proyectoId: 'p1', espacioId: 's1' })), [
    ['tarea', 't1'], ['tareas'], ['proyecto', 'p1'], ['progreso', 'p1'], ['proyectos'],
    ['proyecto-bandeja', 'p1'], ['bandeja-total', 's1'], ['calendario', 's1'],
  ]);
  const calendario = fuente('src/screens/CalendarioScreen.tsx');
  const lista = fuente('src/components/TareasContent.tsx');
  assert.ok(calendario.includes("queryKey: ['calendario', espacioId, desdeUTC, hastaUTC, zona]"));
  assert.ok(lista.includes("['proyecto-bandeja', bandejaProyectoId]"));
});

test('A9: Guardar ejecuta PATCH de cambios y refresca filtros/lista/Kanban/proyecto/progreso/calendario/Bandeja', async () => {
  const h = pantalla('TareaDetalleScreen', { tareaId: 't1' });
  const filtros = { q: 'original', prioridad: 'ALTA', responsableId: 'u1' };
  const claves = [
    ['tarea', 't1'], ['tareas', 'proyecto:p1', filtros],
    ['tareas', 'proyecto:p1', { kanban: true }], ['tareas', 'bandeja:s1', { estado: 'PENDIENTE' }],
    ['proyecto', 'p1'], ['progreso', 'p1'], ['proyectos', 's1'], ['proyecto-bandeja', 'p1'],
    ['bandeja-total', 's1'], ['calendario', 's1', '2026-12-01', '2026-12-31'],
    ['calendario', 's1', '2026-11-30', '2026-12-06'],
  ];
  const datos = { datos: ['respuesta-backend-previa'], progreso: 42 };
  h.cacheEntries.push(...claves.map((queryKey) => ({ queryKey, data: datos, invalidada: false })));
  const copiaClaves = plain(claves);
  const op = enviarEdicion(h);
  assert.equal(op.tareaId, 't1'); assert.equal(op.proyectoId, 'p1'); assert.equal(op.espacioId, 's1');
  const resultado = await h.mutations[0].options.mutationFn(op);
  assert.deepEqual(h.ediciones, [{ id: 't1', input: { titulo: 'Título editado' } }]);
  assert.equal(h.invalidadas.length, 0); // No actualiza antes de éxito backend.
  h.mutations[0].options.onSuccess(resultado, op);
  assert.ok(h.cacheEntries.every((entry) => entry.invalidada));
  assert.ok(h.cacheEntries.every((entry) => entry.data === datos)); // Sin métricas ni datos optimistas.
  assert.deepEqual(plain(claves), copiaClaves); // No borra ni modifica filtros del listado.
  assert.equal(h.invalidadas.length, 8);
  assert.equal(h.navegaciones.length, 0);
  assert.equal(h.retiradas.length, 0);
});

test('A9: edición tardía conserva tarea/proyecto/espacio originales con callbacks nuevos, sin navegar', () => {
  const h = pantalla('TareaDetalleScreen', { tareaId: 't1' });
  const op = enviarEdicion(h);
  h.params = { tareaId: 't2' };
  h.queries.tarea.data = { ...h.queries.tarea.data, id: 't2', proyectoId: 'p2' };
  h.queries.proyecto.data = { ...h.queries.proyecto.data, id: 'p2', espacioId: 's2' };
  h.render(); // El callback actual ya ve otro contexto; las variables conservan el origen.
  h.mutations[0].options.onSuccess({ id: 't1', proyectoId: 'p1' }, op);
  assert.deepEqual(h.invalidadas.map((entry) => entry.queryKey), plain(acciones.clavesInvalidacionTrasEditarTarea(op)));
  assert.ok(!JSON.stringify(h.invalidadas).includes('p2'));
  assert.ok(!JSON.stringify(h.invalidadas).includes('s2'));
  assert.ok(!JSON.stringify(h.invalidadas).includes('t2'));
  h.render();
  assert.equal(h.find((n) => n.props.children === 'Cambios guardados'), undefined);
  assert.equal(h.navegaciones.length, 0);
});

test('A9: proyecto pendiente o ajeno bloquea escritura; invalidación sin espacio conserva prefijo seguro', () => {
  for (const proyecto of [null, { id: 'p-anterior', espacioId: 's-ajeno', miembros: [] }]) {
    const h = pantalla('TareaDetalleScreen', { tareaId: 't1' });
    h.queries.proyecto.data = proyecto;
    h.render();
    assert.equal(h.find((n) => n.props.label === 'Título').props.editable, false);
    assert.equal(h.find((n) => n.props.accessibilityLabel === 'Guardar cambios'), undefined);
    assert.equal(h.mutations[0].enviados.length, 0);
    const claves = plain(acciones.clavesInvalidacionTrasEditarTarea({ tareaId: 't1', proyectoId: 'p1' }));
    assert.ok(claves.some(key => JSON.stringify(key) === '["calendario"]'));
    assert.ok(claves.some(key => JSON.stringify(key) === '["proyecto-bandeja","p1"]'));
    assert.ok(!JSON.stringify(claves).includes('s-ajeno'));
    assert.equal(h.navegaciones.length, 0);
  }
});

function captura() {
  const h = pantalla('CapturaBandeja', { espacioId: 's1' });
  h.props = { espacioId: 's1', habilitada: true, onAccesoPerdido: () => h.revocado = true };
  h.dibujar = () => h.render(h.props);
  h.escribir = (t) => { h.id('bandeja-captura-titulo').props.onChangeText(t); h.dibujar(); };
  h.enviar = () => { h.id('bandeja-captura-agregar').props.onPress(); return h.mutations[0].enviados.at(-1); };
  h.dibujar();
  return h;
}

test('integrada: fija antes del scroll, lista presente y sin autofocus/reenfoque', () => {
  const fuenteLista = fuente('src/components/TareasContent.tsx');
  const c = fuente('src/components/CapturaBandeja.tsx');
  assert.ok(fuenteLista.indexOf('<CapturaBandeja') < fuenteLista.indexOf('<FlatList'));
  assert.ok(!c.includes('autoFocus') && !c.includes('.focus('));
  const h = captura(); let blurs = 0;
  h.id('bandeja-captura-titulo').props.ref.current = { blur: () => blurs++ };
  h.limpiarFoco(); h.dibujar();
  assert.equal(blurs, 1);
  assert.equal(h.id('bandeja-captura-titulo').props.submitBehavior, 'submit');
});

test('integrada: vacío disabled, doble envío botón/teclado y reset solo tras éxito', async () => {
  const h = captura();
  assert.equal(h.id('bandeja-captura-agregar').props.disabled, true);
  h.escribir('   '); h.enviar(); assert.equal(h.mutations[0].enviados.length, 0);
  h.escribir('  Una idea  ');
  h.id('bandeja-captura-titulo').props.onSubmitEditing(); h.enviar();
  const m = h.mutations[0], op = m.enviados[0];
  assert.equal(m.enviados.length, 1);
  assert.deepEqual(plain(await m.options.mutationFn(op)), { titulo: 'Una idea', espacioId: 's1' });
  assert.equal(h.id('bandeja-captura-titulo').props.value, '  Una idea  ');
  assert.equal(h.invalidadas.length, 0);
  m.state.isPending = true; h.dibujar();
  assert.deepEqual(plain(h.id('bandeja-captura-agregar').props.accessibilityState), { disabled: true, busy: true });
  m.state.isPending = false; m.options.onSuccess({}, op); h.dibujar();
  assert.equal(h.id('bandeja-captura-titulo').props.value, '');
  assert.equal(h.navegaciones.length, 0);
  assert.ok(h.invalidadas.some((x) => x.queryKey[0] === 'tareas'));
  assert.equal(m.options.retry, false);
  h.escribir('Otra'); h.enviar(); assert.equal(m.enviados.length, 2);
});

test('integrada: éxito conserva nuevo borrador, incluso idéntico, y captura espacio original', async () => {
  const h = captura(); h.escribir('Idea'); const op = h.enviar();
  h.escribir('Nueva'); h.escribir('Idea');
  h.mutations[0].options.onSuccess({}, op); h.dibujar();
  assert.equal(h.id('bandeja-captura-titulo').props.value, 'Idea');
  assert.equal(op.espacioId, 's1'); h.enviar();
  assert.equal(h.mutations[0].enviados.length, 2);
});

test('integrada: detalle/retorno no revive intención ni impide captura futura', () => {
  const h = captura(); h.escribir('Origen'); const op = h.enviar();
  h.guarda.alDesenfocar(); h.guarda.alEnfocar(); h.escribir('Nuevo');
  h.mutations[0].options.onSuccess({}, op); h.dibujar();
  assert.equal(h.id('bandeja-captura-titulo').props.value, 'Nuevo');
  h.enviar(); assert.equal(h.mutations[0].enviados.length, 2);
  assert.equal(h.navegaciones.length, 0);
});

test('integrada: captura confirmada tarde no se reenvía accidentalmente al retornar', () => {
  const h = captura(); h.escribir('Origen'); const op = h.enviar();
  h.guarda.alDesenfocar(); h.guarda.alEnfocar();
  h.mutations[0].options.onSuccess({}, op); h.dibujar();
  assert.equal(h.id('bandeja-captura-titulo').props.value, 'Origen');
  h.enviar(); assert.equal(h.mutations[0].enviados.length, 1);
  h.escribir('Otra'); h.enviar(); assert.equal(h.mutations[0].enviados.length, 2);
});

for (const statusCode of [400, 429, 500, 0]) {
  test(`integrada: error ${statusCode} conserva texto y mensaje, incertidumbre bloquea incluso tarde`, () => {
    const h = captura(); h.escribir('Borrador'); const op = h.enviar();
    h.guarda.alDesenfocar(); h.guarda.alEnfocar();
    h.mutations[0].options.onError({ statusCode }, op); h.dibujar();
    assert.equal(h.id('bandeja-captura-titulo').props.value, 'Borrador');
    assert.ok(h.find((n) => n.props.children === acciones.mensajeErrorEscritura({ statusCode }, 'Error')));
    h.escribir('Nuevo'); h.enviar();
    assert.equal(h.mutations[0].enviados.length, [0, 500].includes(statusCode) ? 1 : 2);
  });
}

for (const statusCode of [403, 404]) {
  test(`integrada: ${statusCode} de POST tardío revoca host y bloquea envío`, () => {
    const h = captura(); h.escribir('Privado'); const op = h.enviar();
    h.guarda.alDesenfocar(); h.guarda.alEnfocar();
    h.mutations[0].options.onError({ statusCode }, op); h.dibujar();
    assert.equal(h.revocado, true);
    h.enviar(); assert.equal(h.mutations[0].enviados.length, 1);
  });
}

test('integrada: gate exige Bandeja real y espacio confirmado, no cache fallida', () => {
  const h = pantalla('TareasContent');
  h.queries.espacio.data = { id: 'personal', esPersonal: true };
  const props = { modo: 'bandeja', espacioId: 'personal' };
  const c = () => h.find((n) => n.type === 'CapturaBandeja');
  h.render(props); assert.equal(c().props.habilitada, false);
  h.queries.tareas.data.pages[0].meta.proyectoId = 'inbox';
  h.queries['proyecto-bandeja'] = { ...h.queries.proyecto, data: {
    id: 'inbox', espacioId: 'personal', esBandejaDeEntrada: true, archivado: false, miembros: [],
  } };
  h.render(props); assert.equal(c().props.habilitada, true);
  h.queries.tareas.isError = true; h.queries.tareas.isSuccess = false;
  h.render(props); assert.equal(c().props.habilitada, false);
  h.queries.tareas.error = { statusCode: 404 };
  h.render(props); assert.equal(c(), undefined); assert.ok(h.id('tareas-acceso-perdido'));
});

test('integrada: cambio de espacio/desmontaje descarta respuesta para UI; éxito invalida caché', () => {
  const origen = captura(); origen.escribir('Original'); const op = origen.enviar();
  origen.guarda.alDesmontar();
  const destino = captura(); destino.props.espacioId = 's2'; destino.dibujar(); destino.escribir('Otro espacio');
  origen.mutations[0].options.onSuccess({}, op);
  origen.mutations[0].options.onError({ statusCode: 404 }, op);
  destino.dibujar();
  assert.equal(destino.id('bandeja-captura-titulo').props.value, 'Otro espacio');
  assert.equal(destino.revocado, undefined); assert.equal(origen.revocado, undefined);
  assert.ok(origen.invalidadas.some((x) => x.queryKey[0] === 'tareas'));
});

test('integrada: filtros existentes sobreviven a render/retorno y no prometen fila visible', () => {
  const h = pantalla('TareasContent'); const props = { modo: 'bandeja', espacioId: 'personal' };
  h.render(props);
  h.find((n) => n.props.accessibilityLabel === 'Buscar tareas').props.onChangeText('filtro ajeno');
  h.render(props); h.guarda.alDesenfocar(); h.guarda.alEnfocar(); h.render(props);
  assert.equal(h.find((n) => n.props.accessibilityLabel === 'Buscar tareas').props.value, 'filtro ajeno');
  assert.ok(h.find((n) => typeof n.props.renderItem === 'function'));
  const c = fuente('src/components/CapturaBandeja.tsx');
  assert.match(c, /La lista conserva tus filtros/);
  assert.ok(!c.includes('setQueryData') && !c.includes('navigate('));
});
