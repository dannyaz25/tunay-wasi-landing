// firestore.rules contra el emulador: los interruptores de configurations/features (plan de
// interruptores de funciones). Sin documento valen los valores por defecto del lanzamiento:
// cotizaciones, muestras, chat del pedido y seguro de carga apagados.
import { test, before, after, beforeEach } from 'node:test'
import { readFileSync } from 'node:fs'
import { initializeTestEnvironment, assertSucceeds, assertFails } from '@firebase/rules-unit-testing'
import { doc, setDoc, getDoc, deleteDoc, addDoc, collection } from 'firebase/firestore'

const emulador = process.env.FIRESTORE_EMULATOR_HOST
const opciones = { skip: !emulador && 'sin emulador' }
let env

before(async () => {
  if (!emulador) return
  env = await initializeTestEnvironment({
    projectId: 'demo-interruptores',
    firestore: { rules: readFileSync(new URL('../../../firestore.rules', import.meta.url), 'utf8') },
  })
})
after(async () => { await env?.cleanup() })

const como = uid => env.authenticatedContext(uid).firestore()
const admin = () => env.authenticatedContext('jefe', { email: 'tunaywasi@gmail.com', email_verified: true }).firestore()
const FEATURES = ['configurations', 'features']

beforeEach(async () => {
  if (!emulador) return
  await env.clearFirestore()
  await env.withSecurityRulesDisabled(async c => {
    const db = c.firestore()
    await setDoc(doc(db, 'one_usuarios', 'compra'), { uid: 'compra', rol: 'buyer_b2b', empresa: { estadoAprobacion: 'APPROVED' } })
    await setDoc(doc(db, 'one_usuarios', 'casa'), { uid: 'casa', rol: 'buyer_b2c' })
    await setDoc(doc(db, 'one_pedidos', 'P1'), { negocioId: 'compra', caficultorIds: ['caf'], pagoStatus: 'pendiente', logisticaStatus: 'preparando' })
  })
})

/** null = sin documento; si no, los campos del documento. */
async function interruptores(valores) {
  await env.withSecurityRulesDisabled(async c => {
    const ref = doc(c.firestore(), ...FEATURES)
    if (valores === null) await deleteDoc(ref)
    else await setDoc(ref, valores)
  })
}

/** Corre `crear` sin documento y con el interruptor en false (debe fallar) y en true (debe pasar). */
async function soloConInterruptor(nombre, crear) {
  await interruptores(null)
  await assertFails(crear('sin-doc'))
  await interruptores({ [nombre]: false })
  await assertFails(crear('apagado'))
  await interruptores({ [nombre]: 'true' })   // un texto no es booleano: vale el por defecto
  await assertFails(crear('texto'))
  await interruptores({ [nombre]: true })
  await assertSucceeds(crear('encendido'))
}

test('configurations/features: se lee sin sesión y nadie lo escribe desde la app', opciones, async () => {
  await interruptores({ b2b: true })
  await assertSucceeds(getDoc(doc(env.unauthenticatedContext().firestore(), ...FEATURES)))
  await assertFails(setDoc(doc(como('compra'), ...FEATURES), { muestras: true }))
  await assertFails(setDoc(doc(admin(), ...FEATURES), { muestras: true }))
})

test('cotizaciones: solo se crean con el interruptor encendido', opciones, async () => {
  await soloConInterruptor('cotizaciones', id => setDoc(doc(como('compra'), 'one_cotizaciones', id), {
    negocioId: 'compra', caficultorId: 'caf', productoId: 'L1', estado: 'ENVIADA', rondas: [], rondaActual: 1,
  }))
})

test('muestras: solo se piden con el interruptor encendido', opciones, async () => {
  await soloConInterruptor('muestras', id => setDoc(doc(como('compra'), 'one_muestras', id), {
    empresaId: 'compra', caficultorId: 'caf', productoId: 'L1', estado: 'solicitada',
  }))
})

test('chat del pedido: las partes escriben solo con el interruptor encendido; el admin siempre', opciones, async () => {
  await soloConInterruptor('chatPedido', id => setDoc(doc(como('compra'), 'one_mensajes', id), {
    pedidoId: 'P1', autorId: 'compra', texto: 'Hola', createdAt: new Date().toISOString(),
  }))
  await soloConInterruptor('chatPedido', id => setDoc(doc(como('caf'), 'one_pedidos', 'P1', 'mensajes', id), {
    autorId: 'caf', texto: 'Hola',
  }))
  await interruptores(null)
  await assertSucceeds(addDoc(collection(admin(), 'one_mensajes'), { pedidoId: 'P1', autorId: 'jefe', texto: 'Aviso' }))
  await assertSucceeds(addDoc(collection(admin(), 'one_pedidos', 'P1', 'mensajes'), { autorId: 'jefe', texto: 'Aviso' }))
  // Los mensajes que ya existen se siguen leyendo
  await assertSucceeds(getDoc(doc(como('compra'), 'one_mensajes', 'encendido')))
})

// Pedido B2B de checkout por S/ 600 (sobre el umbral de S/ 500 del seguro)
const SUBTOTAL = 60000
const SEGURO = 600
function pedido(uid, rol, { conSeguro = false } = {}) {
  return {
    negocioId: uid, rolComprador: rol, nombreLocal: 'Local', distritoLocal: 'Lima',
    items: [{ productoId: 'L1', caficultorId: 'caf', presentacion: '1kg', qty: 1, unitCents: SUBTOTAL, subtotalCents: SUBTOTAL }],
    caficultorIds: ['caf'],
    subtotalCents: SUBTOTAL, deliveryCents: 0,
    totalCents: SUBTOTAL + (conSeguro ? SEGURO : 0),
    ...(conSeguro ? { seguroCargaCents: SEGURO, seguroCarga: { pct: 1, montoCents: SEGURO, estado: 'PENDIENTE' } } : {}),
    metodoPago: 'transferencia', pagoStatus: 'pendiente', logisticaStatus: 'preparando', recepcionConfirmada: false,
  }
}
const crearPedido = (uid, rol, id, extra) => setDoc(doc(como(uid), 'one_pedidos', id), pedido(uid, rol, extra))

test('seguro de carga apagado (sin documento o en false): ningún pedido nuevo lo lleva', opciones, async () => {
  for (const valores of [null, { seguroCarga: false }]) {
    await interruptores(valores)
    await assertFails(crearPedido('compra', 'buyer_b2b', 'B2B-con', { conSeguro: true }))
    await assertSucceeds(crearPedido('compra', 'buyer_b2b', `B2B-sin-${valores ? 'f' : 'n'}`))
    await assertSucceeds(crearPedido('casa', 'buyer_b2c', `B2C-sin-${valores ? 'f' : 'n'}`))
  }
})

test('seguro de carga encendido: el pedido B2B sobre el umbral lo lleva, como antes', opciones, async () => {
  await interruptores({ seguroCarga: true })
  await assertSucceeds(crearPedido('compra', 'buyer_b2b', 'B2B-con', { conSeguro: true }))
  await assertFails(crearPedido('compra', 'buyer_b2b', 'B2B-sin'))
  // Al consumidor nunca se le cobra seguro
  await assertSucceeds(crearPedido('casa', 'buyer_b2c', 'B2C-sin'))
  await assertFails(crearPedido('casa', 'buyer_b2c', 'B2C-con', { conSeguro: true }))
})
