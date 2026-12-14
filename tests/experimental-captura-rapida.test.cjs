// Experimental y determinista: reglas en el dispositivo, sin IA, sin red y sin
// renderer nativo. Los módulos se cargan tal cual (TypeScript real) y los
// componentes se recorren como árbol JSX con hooks simulados estables.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const ts = require('typescript');

/** Carga un módulo TS y sus imports relativos; otro `intl` simula dispositivos. */
function loader(intl = Intl) {
  const cache = new Map();
  const load = (file) => {
    if (cache.has(file)) return cache.get(file);
    const exports = {};
    const contexto = {
      exports,
      Date,
      require: (name) => load(path.join(path.dirname(file), name + '.ts')),
    };
    if (intl !== null) contexto.Intl = intl;
    else contexto.Intl = undefined;
    vm.runInNewContext(
      ts.transpileModule(fs.readFileSync(file, 'utf8'), {
        compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
      }).outputText,
      contexto,
    );
    cache.set(file, exports);
    return exports;
  };
  return load;
}

/** Componente TSX con dependencias explícitas: aquí sí se simulan hooks y red. */
function componente(file, deps) {
  const exports = {};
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
      Intl,
      Date,
      require: (name) => {
        assert.ok(name in deps, `dependencia no simulada: ${name}`);
        return deps[name];
      },
    },
  );
  return exports;
}

const load = loader();
const captura = load('src/lib/capturaRapida.ts');
const fechas = load('src/lib/fechas.ts');
const HOY = '2026-12-13';

// Los objetos nacen en otro contexto `vm`: se copian al contexto de prueba para
// poder comparar en profundidad sin depender del prototipo del realm.
const plano = (valor) => JSON.parse(JSON.stringify(valor));
const interpretar = (texto, hoy = HOY) => plano(captura.interpretarCaptura(texto, hoy));
const payload = (titulo, fechaCivil, prioridad, zona) =>
  plano(captura.construirPayloadCaptura({ titulo, fechaCivil, prioridad }, zona));

test('texto natural: título depurado, fecha relativa y prioridad solo explícita', () => {
  assert.deepEqual(interpretar('Comprar leche mañana prioridad alta'), {
    titulo: 'Comprar leche',
    prioridad: 'ALTA',
    fecha: { civil: '2026-12-14', original: 'mañana', tipo: 'MANANA' },
    avisos: [],
  });
  assert.deepEqual(interpretar('Comprar pan hoy prioridad baja'), {
    titulo: 'Comprar pan',
    prioridad: 'BAJA',
    fecha: { civil: '2026-12-13', original: 'hoy', tipo: 'HOY' },
    avisos: [],
  });
  assert.deepEqual(interpretar('Estudiar pasado mañana'), {
    titulo: 'Estudiar',
    prioridad: null,
    fecha: { civil: '2026-12-15', original: 'pasado mañana', tipo: 'PASADO_MANANA' },
    avisos: [],
  });
  // La interpretación nunca añade destino ni responsable: solo estas cuatro claves.
  assert.deepEqual(Object.keys(interpretar('Comprar leche mañana')).sort(), [
    'avisos',
    'fecha',
    'prioridad',
    'titulo',
  ]);
});

test('prioridad: una palabra suelta se conserva en el título, sin adivinar', () => {
  for (const texto of ['Revisar presión alta', 'Tarea con velocidad alta', 'Comprar alta']) {
    const r = interpretar(texto);
    assert.equal(r.prioridad, null, texto);
    assert.equal(r.titulo, texto);
    assert.deepEqual(r.avisos, []);
  }
  // La forma explícita sí se reconoce, también en minúsculas y con otra caja.
  assert.equal(interpretar('comprar pan prioridad Alta').prioridad, 'ALTA');
  assert.equal(interpretar('comprar pan prioridad Alta').titulo, 'comprar pan');
  assert.equal(interpretar('Comprar pan prioridad media').prioridad, 'MEDIA');
});

test('prioridades contradictorias: no se aplica ninguna y se avisa', () => {
  const r = interpretar('Comprar pan prioridad alta prioridad baja');
  assert.equal(r.prioridad, null);
  assert.equal(r.titulo, 'Comprar pan prioridad alta prioridad baja');
  assert.match(r.avisos.join(' '), /más de una prioridad/);
});

test('«mañana» como parte del día no se convierte en fecha', () => {
  for (const texto of ['Revisar por la mañana', 'Preparar la mañana', 'Quedar una mañana']) {
    const r = interpretar(texto);
    assert.equal(r.fecha, null, texto);
    assert.equal(r.titulo, texto);
  }
  // Y las tareas que sí dicen «mañana» como día siguiente la conservan.
  assert.equal(interpretar('Llamar mañana').fecha.civil, '2026-12-14');
});

test('fechas explícitas admitidas: dd/mm, con año de 2 o 4 cifras y «D de mes»', () => {
  const casos = [
    ['Entregar 15/12', 'Entregar', '2026-12-15'],
    ['Entregar 15/12/2026', 'Entregar', '2026-12-15'],
    ['Entregar 15/12/26', 'Entregar', '2026-12-15'],
    ['Entregar 15/12/2027', 'Entregar', '2027-12-15'],
    ['Reunión el 25 de diciembre de 2026', 'Reunión', '2026-12-25'],
    ['Entregar 20 de diciembre', 'Entregar', '2026-12-20'],
    ['Estudiar para el examen del 20/12', 'Estudiar para el examen', '2026-12-20'],
    ['Pagar hasta el 31/12', 'Pagar', '2026-12-31'],
  ];
  for (const [texto, titulo, civil] of casos) {
    const r = interpretar(texto);
    assert.equal(r.titulo, titulo, texto);
    assert.equal(r.fecha?.civil, civil, texto);
    assert.equal(r.fecha?.tipo, 'EXPLICITA', texto);
    assert.deepEqual(r.avisos, [], texto);
  }
});

test('fecha imposible o ya pasada: se conserva el texto y se avisa, sin inventar fecha', () => {
  const invalida = interpretar('Entregar 31/02');
  assert.equal(invalida.fecha, null);
  assert.equal(invalida.titulo, 'Entregar 31/02');
  assert.match(invalida.avisos.join(' '), /no es una fecha válida/);

  // Horizonte documentado: año civil actual, sin traslado automático al siguiente.
  for (const [texto, aviso] of [
    ['Pagar el 01/12', /«01\/12» ya pasó/],
    ['Entregar 15 de enero', /«15 de enero» ya pasó/],
    ['Entrega el 10/01/2025', /«10\/01\/2025» ya pasó/],
  ]) {
    const r = interpretar(texto);
    assert.equal(r.fecha, null, texto);
    assert.equal(r.titulo, texto, texto);
    assert.match(r.avisos.join(' '), aviso, texto);
  }
});

test('fechas contradictorias: ninguna se aplica y el texto se conserva íntegro', () => {
  for (const texto of ['Llamar hoy y mañana', 'Llamar 20/12 y 21/12']) {
    const r = interpretar(texto);
    assert.equal(r.fecha, null, texto);
    assert.equal(r.titulo, texto);
    assert.match(r.avisos.join(' '), /fechas distintas/);
  }
});

test('texto que solo indicaba fecha o prioridad no se usa como título inventado', () => {
  for (const texto of ['mañana', 'prioridad alta', 'pasado mañana']) {
    const r = interpretar(texto);
    assert.equal(r.titulo, texto, texto);
    assert.equal(r.fecha, null, texto);
    assert.match(r.avisos.join(' '), /solo indicaba fecha o prioridad/);
  }
});

test('sin fecha útil en el calendario: no se interpreta nada y se pide la fecha a mano', () => {
  const r = interpretar('Comprar leche mañana', '2026-02-30');
  assert.equal(r.titulo, 'Comprar leche mañana');
  assert.equal(r.fecha, null);
  assert.equal(r.prioridad, null);
  assert.match(r.avisos.join(' '), /No pudimos determinar el día de hoy/);
  assert.deepEqual(interpretar(''), { titulo: '', prioridad: null, fecha: null, avisos: [] });
});

test('payload exacto del POST existente: fin del día civil en la zona IANA, sin offsets fijos', () => {
  assert.deepEqual(payload('Comprar leche', '2026-12-14', 'MEDIA', 'America/Guayaquil'), {
    input: { titulo: 'Comprar leche', fechaLimite: '2026-12-15T04:59:59.999Z' },
    errorTitulo: null,
    errorFecha: null,
  });
  // MEDIA es el valor por defecto del backend: no viaja. ALTA/BAJA sí.
  assert.deepEqual(payload('Comprar leche', '2026-12-14', 'ALTA', 'UTC'), {
    input: { titulo: 'Comprar leche', prioridad: 'ALTA', fechaLimite: '2026-12-14T23:59:59.999Z' },
    errorTitulo: null,
    errorFecha: null,
  });
  // Sin fecha no se envía la clave: el backend la deja vacía.
  const sinFecha = payload('  Comprar leche  ', '', 'BAJA', 'UTC');
  assert.deepEqual(sinFecha, {
    input: { titulo: 'Comprar leche', prioridad: 'BAJA' },
    errorTitulo: null,
    errorFecha: null,
  });
  assert.equal('fechaLimite' in sinFecha.input, false);
});

test('fin del día correcto con DST, 25 h y zonas al este del meridiano', () => {
  const casos = [
    ['2026-03-29', 'Europe/Madrid', '2026-03-29T21:59:59.999Z'], // entra el horario de verano
    ['2026-10-25', 'Europe/Madrid', '2026-10-25T22:59:59.999Z'], // día de 25 h
    ['2026-12-13', 'UTC', '2026-12-13T23:59:59.999Z'],
    ['2026-12-14', 'America/New_York', '2026-12-15T04:59:59.999Z'],
    ['2026-12-31', 'Pacific/Kiritimati', '2026-12-31T09:59:59.999Z'],
    ['2026-01-01', 'Pacific/Kiritimati', '2026-01-01T09:59:59.999Z'],
  ];
  for (const [civil, zona, esperado] of casos) {
    const iso = fechas.finDiaAIso(civil, zona);
    assert.equal(iso, esperado, `${civil} ${zona}`);
    // Mismo día civil, última hora visible: nunca el inicio del día ni la víspera.
    assert.equal(fechas.claveDia(iso, zona), civil, `${civil} ${zona}`);
    assert.match(fechas.formatFechaHora(iso, zona), /23:59/, `${civil} ${zona}`);
    assert.ok(Date.parse(iso) > 0);
  }
  // Un día imposible o mal formado no recibe hora inventada.
  for (const valor of ['2026-02-30', '', 'no', '2026-12-13T00:00:00Z', null]) {
    assert.equal(fechas.finDiaAIso(valor, 'UTC'), null, String(valor));
  }
});

test('vista previa inválida no produce cuerpo: título y fecha se explican', () => {
  assert.deepEqual(payload('', '', 'MEDIA', 'UTC'), {
    input: null,
    errorTitulo: 'El título es obligatorio.',
    errorFecha: null,
  });
  assert.deepEqual(payload('Comprar', '2026-02-30', 'MEDIA', 'UTC'), {
    input: null,
    errorTitulo: null,
    errorFecha: 'La fecha elegida no es válida. Elige otra o quítala.',
  });
  assert.deepEqual(payload('   ', '2026-12-20', 'ALTA', 'UTC'), {
    input: null,
    errorTitulo: 'El título es obligatorio.',
    errorFecha: null,
  });
});

test('zona real obligatoria: abreviatura, offset o Intl ausente no se sustituyen', () => {
  assert.match(fechas.zonaIanaExplicita(), /^(UTC|.+\/.+)$/);
  const falsa = (zona, falla) => ({
    DateTimeFormat: function (_locale, options) {
      if (options && falla) throw new RangeError('Invalid time zone specified: ' + zona);
      return { resolvedOptions: () => ({ timeZone: zona }) };
    },
  });
  for (const [zona, falla] of [
    ['EST', false],
    ['+05:00', false],
    ['No/Existe', true],
    [undefined, false],
    ['', false],
  ]) {
    assert.equal(loader(falsa(zona, falla))('src/lib/fechas.ts').zonaIanaExplicita(), null, String(zona));
  }
  // Un motor sin Intl tampoco recibe una zona por aproximación.
  assert.equal(loader(null)('src/lib/fechas.ts').zonaIanaExplicita(), null);
});

test('envío solo con zona, destino y vista previa válidos', () => {
  const base = {
    zona: 'Europe/Madrid',
    espacioId: 'espacio',
    proyectoId: 'proyecto',
    proyectoDisponible: true,
    errorTitulo: null,
    errorFecha: null,
    enviando: false,
    resultadoIncierto: false,
  };
  assert.equal(captura.puedeEnviarCaptura(base), true);
  for (const cambio of [
    { zona: null },
    { espacioId: null },
    { proyectoId: null },
    { proyectoDisponible: false },
    { errorTitulo: 'El título es obligatorio.' },
    { errorFecha: 'La fecha elegida no es válida. Elige otra o quítala.' },
    { enviando: true },
    { resultadoIncierto: true },
  ]) {
    assert.equal(captura.puedeEnviarCaptura({ ...base, ...cambio }), false, JSON.stringify(cambio));
  }
});

test('destino: solo proyectos visibles y no archivados', () => {
  const visibles = plano(
    captura.proyectosSeleccionables([
      { id: 'a', archivado: false },
      { id: 'b', archivado: true },
      { id: 'c', archivado: false },
    ]),
  );
  assert.deepEqual(
    visibles.map((p) => p.id),
    ['a', 'c'],
  );
  assert.deepEqual(plano(captura.proyectosSeleccionables([])), []);
});

// Árbol JSX: los componentes de función se expanden como haría React.
const jsx = (type, props, key) => ({ type, props: props || {}, key });
const todos = (n) => {
  if (n === null || n === undefined || typeof n === 'boolean') return [];
  if (typeof n !== 'object') return [n];
  if (Array.isArray(n)) return n.flatMap(todos);
  if (typeof n.type === 'function') return [n, ...todos(n.type(n.props))];
  const { children, ...resto } = n.props ?? {};
  return [n, ...Object.values(resto).flatMap(todos), ...todos(children)];
};
const buscar = (arbol, etiqueta) => todos(arbol).find((n) => n?.props?.accessibilityLabel === etiqueta);
const textos = (arbol) =>
  todos(arbol)
    .filter((n) => typeof n === 'string' || typeof n === 'number')
    .join(' ');

class ApiRequestError extends Error {
  constructor(statusCode) {
    super('API');
    this.statusCode = statusCode;
  }
}

function selector() {
  const ranuras = { estado: [], ref: [], efectos: [], deps: [] };
  let cursor = 0;
  let pendientes = [];
  const react = {
    useLayoutEffect(fn, deps) {
      const i = cursor++;
      const previas = ranuras.deps[i];
      const cambio =
        !previas ||
        deps === undefined ||
        deps.length !== previas.length ||
        deps.some((valor, k) => !Object.is(valor, previas[k]));
      if (!cambio) return;
      ranuras.deps[i] = deps;
      pendientes.push(fn);
    },
    useRef(inicial) {
      const i = cursor++;
      if (!(i in ranuras.ref)) ranuras.ref[i] = { current: inicial };
      return ranuras.ref[i];
    },
    useState(inicial) {
      const i = cursor++;
      if (!(i in ranuras.estado)) {
        ranuras.estado[i] = typeof inicial === 'function' ? inicial() : inicial;
      }
      return [
        ranuras.estado[i],
        (valor) => {
          ranuras.estado[i] = typeof valor === 'function' ? valor(ranuras.estado[i]) : valor;
        },
      ];
    },
  };
  const espacios = {
    espacios: [],
    isPending: false,
    isError: false,
    error: null,
    hasNextPage: false,
    isFetchingNextPage: false,
    refetch: () => refetches.push('espacios'),
    fetchNextPage: () => refetches.push('siguiente-espacios'),
  };
  const proyectos = {
    data: { pages: [] },
    isPending: false,
    isSuccess: true,
    isError: false,
    error: null,
    hasNextPage: false,
    isFetchingNextPage: false,
    refetch: () => refetches.push('proyectos'),
    fetchNextPage: () => refetches.push('siguiente-proyectos'),
  };
  const refetches = [];
  const cambios = [];
  const perdidos = [];
  let opciones = null;
  const PickerModal = ({ visible, opciones: lista, onSeleccionar }) =>
    visible
      ? {
          type: 'View',
          props: {
            children: [...lista].map((opcion) => ({
              type: 'Pressable',
              props: {
                accessibilityLabel: `Opción ${opcion.etiqueta}`,
                onPress: () => onSeleccionar(opcion.valor),
              },
            })),
          },
        }
      : null;
  const { SelectorDestinoCaptura } = componente('src/components/SelectorDestinoCaptura.tsx', {
    react,
    'react/jsx-runtime': { jsx, jsxs: jsx },
    'react-native': { ActivityIndicator: 'ActivityIndicator', Pressable: 'Pressable', Text: 'Text', View: 'View' },
    '@expo/vector-icons': { Ionicons: 'Ionicons' },
    '@tanstack/react-query': {
      useInfiniteQuery: (o) => {
        opciones = o;
        return proyectos;
      },
    },
    '../api/proyectos': { listarProyectos: () => undefined },
    '../api/client': { mensajeDeError: () => 'sin conexión' },
    '../hooks/useEspacios': { useEspacios: () => espacios },
    '../lib/accionesProyecto': load('src/lib/accionesProyecto.ts'),
    '../lib/capturaRapida': captura,
    './PickerModal': { PickerModal },
    '../theme/colors': { colors: {} },
  });
  const props = {
    espacioId: null,
    proyectoId: null,
    onEspacio: (id) => cambios.push(['espacio', id]),
    onProyecto: (id) => cambios.push(['proyecto', id]),
    disabled: false,
    onAccesoPerdido: () => perdidos.push('acceso'),
  };
  const render = () => {
    cursor = 0;
    pendientes = [];
    const arbol = SelectorDestinoCaptura(props);
    const porEjecutar = pendientes;
    pendientes = [];
    porEjecutar.forEach((fn) => fn());
    return arbol;
  };
  return {
    render,
    props,
    cambios,
    perdidos,
    refetches,
    espacios,
    proyectos,
    PickerModal,
    get opciones() {
      return opciones;
    },
  };
}

const proyectoA = { id: 'pA', nombre: 'Proyecto A', espacioId: 'A', archivado: false, esBandejaDeEntrada: false };
const bandejaA = { id: 'bA', nombre: 'Bandeja A', espacioId: 'A', archivado: false, esBandejaDeEntrada: true };
const archivadoA = { id: 'x', nombre: 'Archivado de A', espacioId: 'A', archivado: true, esBandejaDeEntrada: false };
const proyectoB = { id: 'pB', nombre: 'Proyecto B', espacioId: 'B', archivado: false, esBandejaDeEntrada: false };

test('selector: el proyecto depende del espacio y excluye archivados y otros espacios', () => {
  const h = selector();
  h.espacios.espacios = [
    { id: 'A', nombre: 'Equipo A' },
    { id: 'B', nombre: 'Equipo B' },
  ];
  h.proyectos.data = { pages: [{ datos: [proyectoA, bandejaA, archivadoA, proyectoB] }] };

  let arbol = h.render();
  // Sin espacio no se puede elegir proyecto y la consulta ni se habilita.
  assert.equal(buscar(arbol, 'Elegir proyecto').props.accessibilityState.disabled, true);
  assert.equal(h.opciones.enabled, false);
  assert.deepEqual(plano(h.opciones.queryKey), ['proyectos', null, 'captura-destino']);
  assert.equal(h.opciones.retry, false);

  buscar(arbol, 'Elegir espacio').props.onPress();
  arbol = h.render();
  assert.ok(buscar(arbol, 'Opción Equipo A'));
  buscar(arbol, 'Opción Equipo A').props.onPress();
  assert.deepEqual(h.cambios, [
    ['espacio', 'A'],
    ['proyecto', null],
  ]);

  h.props.espacioId = 'A';
  arbol = h.render();
  assert.equal(h.opciones.enabled, true);
  assert.deepEqual(plano(h.opciones.queryKey), ['proyectos', 'A', 'captura-destino']);
  assert.equal(buscar(arbol, 'Elegir proyecto').props.accessibilityState.disabled, false);

  buscar(arbol, 'Elegir proyecto').props.onPress();
  arbol = h.render();
  const opciones = todos(arbol)
    .filter((n) => n?.props?.accessibilityLabel?.startsWith('Opción '))
    .map((n) => n.props.accessibilityLabel);
  assert.deepEqual(opciones, ['Opción Proyecto A', 'Opción Bandeja A']);

  buscar(arbol, 'Opción Proyecto A').props.onPress();
  assert.deepEqual(h.cambios.at(-1), ['proyecto', 'pA']);

  h.props.proyectoId = 'bA';
  arbol = h.render();
  assert.match(textos(arbol), /Bandeja de entrada del espacio/);
});

test('selector: respuesta de otro espacio no selecciona ni habilita el proyecto', () => {
  const h = selector();
  h.espacios.espacios = [
    { id: 'A', nombre: 'Equipo A' },
    { id: 'B', nombre: 'Equipo B' },
  ];
  // Datos del espacio A que llegan cuando ya se eligió B.
  h.proyectos.data = { pages: [{ datos: [proyectoA] }] };
  h.props.espacioId = 'B';
  let arbol = h.render();
  assert.ok(!buscar(arbol, 'Elegir proyecto')?.props?.accessibilityState?.disabled);
  buscar(arbol, 'Elegir proyecto').props.onPress();
  arbol = h.render();
  assert.deepEqual(
    todos(arbol)
      .filter((n) => n?.props?.accessibilityLabel?.startsWith('Opción '))
      .map((n) => n.props.accessibilityLabel),
    [],
    'ningún proyecto del espacio anterior se ofrece',
  );

  // Un callback retenido de A tampoco selecciona dentro de B.
  const antes = selector();
  antes.espacios.espacios = [{ id: 'A', nombre: 'Equipo A' }];
  antes.proyectos.data = { pages: [{ datos: [proyectoA] }] };
  antes.props.espacioId = 'A';
  let arbolA = antes.render();
  buscar(arbolA, 'Elegir proyecto').props.onPress();
  arbolA = antes.render();
  const seleccionarA = buscar(arbolA, 'Opción Proyecto A').props.onPress;
  antes.props.espacioId = 'B';
  antes.proyectos.data = { pages: [{ datos: [proyectoB] }] };
  antes.render();
  seleccionarA();
  assert.deepEqual(antes.cambios, [], 'la selección tardía de otro espacio se descarta');
  // Y con el formulario bloqueado tampoco.
  antes.props.espacioId = 'B';
  antes.props.disabled = true;
  antes.render();
  seleccionarA();
  assert.deepEqual(antes.cambios, []);
});

test('selector: acceso perdido no se presenta como lista vacía ni reintenta solo', () => {
  const h = selector();
  h.espacios.espacios = [{ id: 'A', nombre: 'Equipo A' }];
  h.props.espacioId = 'A';
  h.proyectos.isError = true;
  h.proyectos.isSuccess = false;
  h.proyectos.error = new ApiRequestError(403);
  let arbol = h.render();
  assert.match(textos(arbol), /ya no está disponible o no tienes acceso/);
  assert.ok(!buscar(arbol, 'Reintentar proyectos'));
  assert.equal(buscar(arbol, 'Elegir proyecto').props.accessibilityState.disabled, true);
  assert.deepEqual(h.perdidos, ['acceso']);
  h.render();
  assert.deepEqual(h.perdidos, ['acceso'], 'se avisa una sola vez por caída');

  // Un fallo de red no revoca permisos: se explica y se ofrece reintento manual.
  const red = selector();
  red.espacios.espacios = [{ id: 'A', nombre: 'Equipo A' }];
  red.props.espacioId = 'A';
  red.proyectos.isError = true;
  red.proyectos.isSuccess = false;
  red.proyectos.error = new ApiRequestError(0);
  arbol = red.render();
  assert.match(textos(arbol), /No pudimos cargar los proyectos/);
  assert.deepEqual(red.perdidos, []);
  buscar(arbol, 'Reintentar proyectos').props.onPress();
  assert.deepEqual(red.refetches, ['proyectos'], 'reintento solo por acción de la persona');
});

test('selector: espacios no disponibles o vacíos no fingen un destino', () => {
  const h = selector();
  h.espacios.isError = true;
  h.espacios.error = new ApiRequestError(500);
  let arbol = h.render();
  assert.match(textos(arbol), /No pudimos cargar tus espacios/);
  buscar(arbol, 'Reintentar espacios').props.onPress();
  assert.deepEqual(h.refetches, ['espacios']);

  const vacio = selector();
  vacio.espacios.isPending = true;
  arbol = vacio.render();
  assert.equal(buscar(arbol, 'Elegir espacio').props.accessibilityState.disabled, true);
  assert.match(textos(arbol), /Cargando espacios/);
});

test('pantalla: vista previa editable, guardas de envío y sin inferencia de destino', () => {
  const src = fs.readFileSync('src/screens/CapturaRapidaScreen.tsx', 'utf8');
  // Un único POST existente, con el cuerpo construido por las reglas puras.
  assert.match(src, /import \{ crearTarea, type CrearTareaInput \} from '\.\.\/api\/tareas'/);
  assert.match(src, /crearTarea\(operacion\.proyectoId, operacion\.input\)/);
  assert.match(src, /construirPayloadCaptura\(\{ titulo, fechaCivil, prioridad \}, zona\)/);
  assert.match(src, /puedeEnviarCaptura\(\{/);
  // Nunca responsable, nunca destino deducido del texto.
  assert.doesNotMatch(src, /responsableId/);
  assert.doesNotMatch(src, /proyectoId: '|espacioId: '/, 'ningún destino fijo');
  // Nada se envía sin tocar «Guardar tarea»; el resultado incierto no se repite.
  assert.match(src, /retry: false/);
  assert.match(src, /crearGuardaEnvio/);
  assert.match(src, /resultadoIncierto\(error\)/);
  assert.match(src, /Ya comprobé el proyecto, permitir otro intento/);
  assert.match(src, /No confirmamos si la tarea se creó/);
  // Ningún proveedor de IA, ninguna sugerencia probabilística.
  assert.doesNotMatch(src, /openai|groq|anthropic|asistente|function calling/i);
  // La edición manual de la vista previa no se pisa con el texto.
  assert.match(src, /Actualizar vista previa/);
  assert.match(src, /editado && texto !== textoAplicado/);
  // Zona real obligatoria con explicación, sin zona fija de respaldo.
  assert.match(src, /zonaIanaExplicita/);
  assert.match(src, /Zona horaria no disponible/);
  assert.doesNotMatch(src, /America\/Guayaquil|ZONA_PREDETERMINADA/);
});

test('pantalla: fin de día explicado en la vista previa y fecha opcional', () => {
  const src = fs.readFileSync('src/screens/CapturaRapidaScreen.tsx', 'utf8');
  assert.match(src, /nota=\{`Se enviará el último instante del día en \$\{zona\}/);
  assert.match(src, /23:59:59\.999/);
  const campo = fs.readFileSync('src/components/FechaLimiteField.tsx', 'utf8');
  assert.match(campo, /nota\?\.|\{nota \?\?/);
  assert.match(campo, /inicio en \$\{zonaDispositivo\(\)\}/, 'el resto de formularios no cambia');
});

test('entradas: Inicio y Mi día abren la captura sin tocar la tarea rápida RF-13', () => {
  const home = fs.readFileSync('src/screens/HomeScreen.tsx', 'utf8');
  assert.match(home, /testID="inicio-captura-rapida"/);
  assert.match(home, /navigation\.navigate\('CapturaRapida'\)/);
  // RF-13 sigue intacta: el acceso rápido a la Bandeja conserva su destino y su testID.
  assert.match(home, /testID="inicio-tarea-rapida"/);
  assert.match(home, /navigation\.navigate\('TareaRapida', \{ espacioId: espacioPersonal\.id \}\)/);

  const midia = fs.readFileSync('src/screens/MiDiaScreen.tsx', 'utf8');
  assert.match(midia, /Captura rápida de tarea/);
  assert.match(midia, /navigate\('CapturaRapida'\)/);

  const nav = fs.readFileSync('src/navigation/AppNavigator.tsx', 'utf8');
  assert.match(nav, /name="CapturaRapida"\s+component=\{CapturaRapidaScreen\}\s+options=\{\{ presentation: 'modal' \}\}/);
  assert.match(nav, /name="TareaRapida"/, 'la tarea rápida RF-13 sigue registrada');

  // La tarea rápida experimental de la Bandeja no importa las reglas de captura:
  // mantiene su flujo de dos toques y su propio formulario.
  const rapida = fs.readFileSync('src/screens/TareaRapidaScreen.tsx', 'utf8');
  assert.doesNotMatch(rapida, /capturaRapida|CapturaRapida|interpretarCaptura/);
  assert.match(rapida, /crearTareaRapida|construirCrearTareaInput/);
});

test('documentación experimental presente y sin promesas de IA', () => {
  const doc = fs.readFileSync('docs/EXPERIMENTAL_CAPTURA_RAPIDA.md', 'utf8');
  assert.match(doc, /sin IA/);
  assert.match(doc, /America\/Guayaquil|zona IANA/);
  assert.match(doc, /POST existente/);
  assert.match(doc, /\/proyectos\/:proyectoId\/tareas/);
  assert.match(doc, /año civil/);
  const matriz = fs.readFileSync('docs/MATRIZ_EXPERIMENTAL_CAPTURA_RAPIDA.md', 'utf8');
  assert.match(matriz, /DST/);
  assert.match(matriz, /node --test tests/);
});
