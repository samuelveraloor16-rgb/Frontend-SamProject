const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const ts = require('typescript');
const entries = [['HomeScreen', 'INICIO'], ['MiDiaScreen', 'MI_DIA'], ['EspacioScreen', 'ESPACIO'], ['ProyectoScreen', 'PROYECTO'], ['TareaDetalleScreen', 'TAREA']];
for (const [name, tipo] of entries) test(`${name} declara entrada contextual ${tipo}`, () => {
  const code = fs.readFileSync(`src/screens/${name}.tsx`, 'utf8');
  const source = ts.createSourceFile(`${name}.tsx`, code, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  let found = false;
  function visit(node) {
    if (ts.isCallExpression(node) && ts.isPropertyAccessExpression(node.expression) && node.expression.name.text === 'navigate'
      && node.arguments[0] && ts.isStringLiteral(node.arguments[0]) && node.arguments[0].text === 'Chat') {
      const params = node.arguments[1];
      if (params && ts.isObjectLiteralExpression(params)) {
        const vista = params.properties.find(p => ts.isPropertyAssignment(p) && p.name.getText(source) === 'vista');
        if (vista && ts.isObjectLiteralExpression(vista.initializer)) {
          const value = vista.initializer.properties.find(p => ts.isPropertyAssignment(p) && p.name.getText(source) === 'tipo');
          if (value && ts.isStringLiteral(value.initializer) && value.initializer.text === tipo) found = true;
        }
      }
    }
    ts.forEachChild(node, visit);
  }
  visit(source); assert.equal(found, true);
});
test('entradas contextuales comprueban flag explícito', () => {
  for (const name of ['EspacioScreen', 'ProyectoScreen', 'TareaDetalleScreen']) {
    const code = fs.readFileSync(`src/screens/${name}.tsx`, 'utf8');
    assert.match(code, /asistenteActivo\s*===\s*true/); assert.match(code, /isFetchedAfterMount/);
  }
});
