#!/usr/bin/env node
// Borra los datos de prueba de un proyecto Firebase antes del lanzamiento.
//
// Por defecto NO borra nada: solo cuenta lo que borraría. Para borrar hay que pasar
// --aplicar y repetir el id del proyecto en --confirmar (así no se borra el proyecto equivocado).
//
// Qué toca:
//   - Firestore: todas las colecciones de la raíz (con sus subcolecciones), menos las que se conservan.
//   - Auth (--auth): todos los usuarios, menos los correos de --conservar-correos.
//   - Storage (--storage): todos los archivos del bucket.
//
// Se conservan siempre: configurations (comisión, etc.) y padmin_testers (acceso de prueba).
// Se pueden conservar más con --conservar=col1,col2.
//
// Credenciales: GOOGLE_APPLICATION_CREDENTIALS con una cuenta de servicio del proyecto
// (fuera del repo), o `gcloud auth application-default login`.
//
// Ejemplos:
//   node limpiar.mjs --proyecto tunay-wasi --base default
//   node limpiar.mjs --proyecto tunay-wasi --base default --auth --storage --bucket tunay-wasi.firebasestorage.app \
//        --conservar-correos tunaywasi@gmail.com --aplicar --confirmar tunay-wasi
import { initializeApp, applicationDefault } from 'firebase-admin/app'
import { getFirestore } from 'firebase-admin/firestore'
import { getAuth } from 'firebase-admin/auth'
import { getStorage } from 'firebase-admin/storage'

const CONSERVAR_SIEMPRE = ['configurations', 'padmin_testers']

function leerArgs(argv) {
  const a = { conservar: [], conservarCorreos: [] }
  for (let i = 0; i < argv.length; i++) {
    const k = argv[i]
    const v = () => argv[++i]
    if (k === '--proyecto') a.proyecto = v()
    else if (k === '--base') a.base = v()
    else if (k === '--bucket') a.bucket = v()
    else if (k === '--conservar') a.conservar = v().split(',').map(s => s.trim()).filter(Boolean)
    else if (k === '--conservar-correos') a.conservarCorreos = v().split(',').map(s => s.trim().toLowerCase()).filter(Boolean)
    else if (k === '--auth') a.auth = true
    else if (k === '--storage') a.storage = true
    else if (k === '--aplicar') a.aplicar = true
    else if (k === '--confirmar') a.confirmar = v()
    else { console.error(`Argumento desconocido: ${k}`); process.exit(2) }
  }
  return a
}

const args = leerArgs(process.argv.slice(2))
if (!args.proyecto) { console.error('Falta --proyecto (alpaso-app o tunay-wasi).'); process.exit(2) }
if (args.aplicar && args.confirmar !== args.proyecto) {
  console.error(`Para borrar, repite el proyecto: --confirmar ${args.proyecto}`); process.exit(2)
}
if (args.storage && !args.bucket) { console.error('Con --storage falta --bucket.'); process.exit(2) }

const base = (args.base || '').trim() || '(default)'
const conservar = new Set([...CONSERVAR_SIEMPRE, ...args.conservar])
const modo = args.aplicar ? 'BORRANDO' : 'PRUEBA (no se borra nada)'
const emulador = process.env.FIRESTORE_EMULATOR_HOST ? ` · emulador ${process.env.FIRESTORE_EMULATOR_HOST}` : ''
console.log(`Proyecto ${args.proyecto} · base ${base} · ${modo}${emulador}`)

const app = initializeApp({
  projectId: args.proyecto,
  ...(process.env.FIRESTORE_EMULATOR_HOST ? {} : { credential: applicationDefault() }),
  ...(args.bucket ? { storageBucket: args.bucket } : {}),
})

async function contar(ref) {
  const snap = await ref.count().get()
  return snap.data().count
}

async function limpiarFirestore() {
  const db = getFirestore(app, base)
  const cols = await db.listCollections()
  let total = 0
  for (const col of cols.sort((x, y) => x.id.localeCompare(y.id))) {
    const n = await contar(col)
    if (conservar.has(col.id)) { console.log(`  = ${col.id}: ${n} (se conserva)`); continue }
    total += n
    console.log(`  - ${col.id}: ${n} documentos${args.aplicar ? '' : ' (y sus subcolecciones)'}`)
    if (args.aplicar) await db.recursiveDelete(col)
  }
  console.log(`Firestore: ${total} documentos de raíz ${args.aplicar ? 'borrados' : 'por borrar'}.`)
}

async function limpiarAuth() {
  const auth = getAuth(app)
  let token, borrar = [], conservados = 0
  do {
    const r = await auth.listUsers(1000, token)
    for (const u of r.users) {
      if (u.email && args.conservarCorreos.includes(u.email.toLowerCase())) conservados++
      else borrar.push(u.uid)
    }
    token = r.pageToken
  } while (token)
  console.log(`Auth: ${borrar.length} usuarios ${args.aplicar ? 'borrados' : 'por borrar'}, ${conservados} se conservan.`)
  if (args.aplicar) {
    for (let i = 0; i < borrar.length; i += 1000) {
      const r = await auth.deleteUsers(borrar.slice(i, i + 1000))
      if (r.failureCount) console.log(`  ${r.failureCount} no se pudieron borrar`)
    }
  }
}

async function limpiarStorage() {
  const bucket = getStorage(app).bucket()
  const [archivos] = await bucket.getFiles()
  const porCarpeta = {}
  for (const f of archivos) { const c = f.name.split('/')[0]; porCarpeta[c] = (porCarpeta[c] || 0) + 1 }
  for (const [c, n] of Object.entries(porCarpeta)) console.log(`  - ${c}/: ${n} archivos`)
  console.log(`Storage: ${archivos.length} archivos ${args.aplicar ? 'borrados' : 'por borrar'}.`)
  if (args.aplicar) await bucket.deleteFiles({ force: true })
}

await limpiarFirestore()
if (args.auth) await limpiarAuth()
if (args.storage) await limpiarStorage()
if (!args.aplicar) console.log('\nNada se borró. Para borrar: agrega --aplicar --confirmar ' + args.proyecto)
