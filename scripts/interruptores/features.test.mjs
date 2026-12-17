// Prueba de la combinación de interruptores de la web (src/one/featuresBase.ts).
// Node 22.18+ ejecuta el .ts directamente (quita los tipos): `node --test scripts/interruptores/features.test.mjs`.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { combinarFeatures, FEATURES_POR_DEFECTO, FEATURES_ONE } from '../../src/one/featuresBase.ts'

// Los mismos valores que la app Android y que firestore.rules (featureOn)
const ESPERADOS = {
  wasi: false, cotizaciones: false, muestras: false, seguroCarga: false,
  chatPedido: false, favoritos: false, pagoTarjeta: false, b2b: true,
}

test('sin documento, todo queda en los valores por defecto', () => {
  assert.deepEqual(FEATURES_POR_DEFECTO, ESPERADOS)
  assert.deepEqual([...FEATURES_ONE].sort(), Object.keys(ESPERADOS).sort())
  for (const sinDatos of [undefined, null, 'x', 3, []]) assert.deepEqual(combinarFeatures(sinDatos), ESPERADOS)
})

test('un campo booleano reemplaza al valor por defecto; los que faltan se mantienen', () => {
  assert.deepEqual(combinarFeatures({ muestras: true, b2b: false }), { ...ESPERADOS, muestras: true, b2b: false })
  const todo = Object.fromEntries(Object.keys(ESPERADOS).map(k => [k, true]))
  assert.deepEqual(combinarFeatures(todo), todo)
})

test('valores que no son booleanos se ignoran, y los campos desconocidos no aparecen', () => {
  const r = combinarFeatures({ pagoTarjeta: 'true', b2b: 0, wasi: null, chatPedido: 1, otro: true })
  assert.deepEqual(r, ESPERADOS)
  assert.equal('otro' in r, false)
})

test('el resultado no comparte objeto con los valores por defecto', () => {
  const r = combinarFeatures({})
  r.wasi = true
  assert.equal(FEATURES_POR_DEFECTO.wasi, false)
})
