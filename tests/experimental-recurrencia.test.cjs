// Fixtures/hooks/JSX en memoria: sin renderer nativo, HTTP real ni PostgreSQL.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const ts = require('typescript');
const plain = x => JSON.parse(JSON.stringify(x));
const jsx = { jsx: (type, props) => ({type,props}), jsxs: (type, props) => ({type,props}) };
function load(file,deps) {
  const exports={};
  vm.runInNewContext(ts.transpileModule(fs.readFileSync(`src/${file}`, 'utf8'), {compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2020,jsx:ts.JsxEmit.ReactJSX}}).outputText,
    {exports,require:n=>{assert.ok(n in deps,n);return deps[n];}});
  return exports;
}
const rec = load('lib/recurrenciaTarea.ts',{'./miDia':{resolverZonaMiDia:()=> 'America/Guayaquil'}});
test('reglas de entrada: ausencia/no repetir compatibles, sin zona si desactivada, metadata nunca enviada',()=>{
  assert.deepEqual(plain(rec.prepararRecurrencia(undefined,{frecuencia:'NO_REPETIR'},null)),{campos:{},error:null});
  const original={frecuencia:'MENSUAL',zonaHoraria:'America/New_York',diaAncla:31,horaAncla:'10:30:00.000'};
  assert.deepEqual(plain(rec.prepararRecurrencia(original,{frecuencia:'MENSUAL'},'2026-02-28T15:30:00.000Z')),{campos:{},error:null});
  assert.deepEqual(plain(rec.prepararRecurrencia(original,{frecuencia:'NO_REPETIR',zonaHoraria:'America/Guayaquil'},null).campos),{recurrencia:'NO_REPETIR'});
  assert.deepEqual(plain(rec.prepararRecurrencia(original,{frecuencia:'DIARIA'},null,true)),{campos:{},error:null});
});
test('activar rechaza fecha sin offset, ausente o zona inválida, no pone defaults',()=>{
  for (const fecha of [null,'2026-01-31','2026-01-31T10:30:00']) assert.ok(rec.prepararRecurrencia(undefined,{frecuencia:'DIARIA',zonaHoraria:'America/Guayaquil'},fecha).error);
  for (const zonaHoraria of [null,undefined,'-05:00','invalida/zona']) assert.ok(rec.prepararRecurrencia(undefined,{frecuencia:'DIARIA',zonaHoraria},'2026-01-31T10:30:00-05:00').error);
  assert.equal(rec.prepararRecurrencia(undefined,{frecuencia:'DIARIA',zonaHoraria:'America/Guayaquil'},'2026-01-31T10:30:00-05:00').error,null);
});
test('respuesta sin extensión no acredita guardado; no hay fallback silencioso',()=>{
  rec.verificarRecurrenciaGuardada({},{});
  for (const tarea of [{},{recurrencia:{frecuencia:'NO_REPETIR'}},{recurrencia:{frecuencia:'DIARIA',zonaHoraria:'UTC'}}])
    assert.throws(()=>rec.verificarRecurrenciaGuardada({recurrencia:'DIARIA',zonaHoraria:'America/Guayaquil'},tarea),/No se pudo confirmar/);
  rec.verificarRecurrenciaGuardada({recurrencia:'NO_REPETIR'},{recurrencia:{frecuencia:'NO_REPETIR'}});
});
test('transporte POST/PATCH exacto conserva campos opcionales; HECHA sólo envía estado',async()=>{
  const calls=[];
  const api=load('api/tareas.ts',{'./client':{request:async(...a)=>{calls.push(plain(a));return {};}},'./espacios':{}});
  const input={titulo:'Revisar',fechaLimite:'2026-01-31T15:30:00.000Z',recurrencia:'MENSUAL',zonaHoraria:'America/Guayaquil'};
  await api.crearTarea('p1',input);await api.actualizarTarea('t1',{recurrencia:'NO_REPETIR'});await api.cambiarEstadoTarea('t1','HECHA');
  assert.deepEqual(calls,[['/proyectos/p1/tareas',{method:'POST',body:input}],['/tareas/t1',{method:'PATCH',body:{recurrencia:'NO_REPETIR'}}],['/tareas/t1/estado',{method:'PATCH',body:{estado:'HECHA'}}]]);
});
const all = x => !x || typeof x!=='object' ? [] : [x,...Object.values(x).flatMap(all)];
function proxima() {
  const calls=[]; let options,version=1;
  const q={isSuccess:true,isError:false,isPending:false,data:{id:'next',titulo:'Revisión de presupuesto',estado:'PENDIENTE'},refetch:()=>calls.push(['refetch'])};
  class ApiRequestError extends Error { constructor(statusCode){super();this.statusCode=statusCode;} }
  const C=load('components/ProximaTarea.tsx',{'react/jsx-runtime':jsx,'react-native':{Pressable:'Pressable',Text:'Text',View:'View'},
    '@tanstack/react-query':{useQuery:o=>{options=o;return q;}},'@react-navigation/native':{useNavigation:()=>({push:(...a)=>calls.push(a)})},
    '../api/tareas':{obtenerTarea:id=>calls.push(['get',id])},'../api/client':{ApiRequestError},'../lib/recurrenciaTarea':rec,'../api/tokenStorage':{getTokenVersion:()=>version}}).ProximaTarea;
  return {render:()=>C({tareaId:'next'}),q,calls,ApiRequestError,get options(){return options;},session:()=>version++};
}
test('próxima consulta GET existente, muestra nombre y explicación por ocurrencia; enlace al detalle',()=>{
  const h=proxima(),tree=h.render(); h.options.queryFn();
  assert.deepEqual(h.calls,[['get','next']]); assert.equal(h.options.retry,false);
  assert.ok(JSON.stringify(tree).includes(rec.avisoProximaTarea));
  all(tree).find(n=>n.props?.accessibilityLabel==='Abrir siguiente tarea: Revisión de presupuesto').props.onPress();
  assert.deepEqual(plain(h.calls.at(-1)),['TareaDetalle',{tareaId:'next'}]);
  h.q.data.estado='HECHA'; assert.match(JSON.stringify(h.render()),/sigue su enlace hasta la pendiente/);
});
test('404 próxima borrada/ajena y error transitorio son honestos, sin éxito ni cancelación global',()=>{
  for(const status of [404,503]) {
    const h=proxima(); h.q.isError=true; h.q.error=new h.ApiRequestError(status);
    const tree=h.render(); assert.equal(all(tree).some(n=>n.props?.accessibilityLabel?.startsWith('Abrir siguiente')),false);
    assert.match(JSON.stringify(tree),/No se ha detenido su repetición/);
    if(status===404) assert.match(JSON.stringify(tree),/ya no está disponible o no tienes acceso/);
    all(tree).find(n=>n.props?.accessibilityLabel==='Consultar siguiente tarea otra vez').props.onPress(); assert.deepEqual(h.calls,[['refetch']]);
  }
});
test('enlace capturado antes de cambiar sesión no navega',()=>{
  const h=proxima(),tree=h.render(); h.session();
  all(tree).find(n=>n.props?.accessibilityLabel?.startsWith('Abrir siguiente')).props.onPress(); assert.equal(h.calls.length,0);
});
test('selector reutiliza cuatro opciones, no autoenvía y respeta bloqueo incluso callback previo',()=>{
  const changes=[],slots=[];let i=0,disabled=false;
  const C=load('components/RecurrenciaField.tsx',{react:{useLayoutEffect:fn=>fn(),useState:v=>{const n=i++;if(!(n in slots))slots[n]=v;return [slots[n],v=>slots[n]=v];},useRef:v=>{const n=i++;return slots[n]??={current:v};}},
    'react/jsx-runtime':jsx,'react-native':{View:'View',Pressable:'Pressable',Text:'Text',findNodeHandle:()=>null,AccessibilityInfo:{}},'../lib/recurrenciaTarea':rec,'./PickerModal':{PickerModal:'PickerModal'}}).RecurrenciaField;
  const render=()=>{i=0;return C({valor:{frecuencia:'NO_REPETIR'},onChange:v=>changes.push(v),disabled,error:null});};
  let tree=render(); const picker=()=>all(tree).find(n=>n.type==='PickerModal');
  assert.deepEqual(plain(picker().props.opciones.map(o=>o.etiqueta)),['No repetir','Diariamente','Semanalmente','Mensualmente']);
  assert.equal(changes.length,0); picker().props.onSeleccionar('DIARIA');
  assert.deepEqual(plain(changes),[{frecuencia:'DIARIA',zonaHoraria:'America/Guayaquil'}]);
  const callbackAnterior = picker().props.onSeleccionar;
  disabled=true;tree=render(); picker().props.onSeleccionar('MENSUAL'); assert.equal(changes.length,1);
  callbackAnterior('SEMANAL'); assert.equal(changes.length,1);
  assert.equal(all(tree).find(n=>n.type==='Pressable').props.disabled,true);
});
test('tarea rápida y creación subtarea no importan controles ni payload de recurrencia',()=>{
  for(const f of ['screens/TareaRapidaScreen.tsx','components/CapturaBandeja.tsx','components/CrearSubtareaForm.tsx']) assert.doesNotMatch(fs.readFileSync(`src/${f}`,'utf8'),/RecurrenciaField|zonaHoraria|recurrencia:/);
});
