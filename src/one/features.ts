// Interruptores de funciones en vivo. Una sola suscripción compartida a `configurations/features`
// (la colección se lee sin sesión y nadie la escribe desde la app). Mientras no carga, o si falla
// la lectura, valen los valores por defecto de featuresBase.ts.
import { useEffect, useState } from 'react'
import { doc, getDoc, onSnapshot } from 'firebase/firestore'
import { db } from '@/shared/firebase'
import { FEATURES_POR_DEFECTO, combinarFeatures } from './featuresBase'
import type { FeaturesONE } from './featuresBase'

export { FEATURES_POR_DEFECTO, combinarFeatures }
export type { FeatureONE, FeaturesONE } from './featuresBase'

const featuresRef = () => doc(db, 'configurations', 'features')

let actuales: FeaturesONE = { ...FEATURES_POR_DEFECTO }
let cargadas = false
const oyentes = new Set<(f: FeaturesONE) => void>()
let suscrito = false

function publicar(f: FeaturesONE) {
  actuales = f
  cargadas = true
  oyentes.forEach(o => o(f))
}

function iniciar() {
  if (suscrito) return
  suscrito = true
  onSnapshot(
    featuresRef(),
    snap => publicar(combinarFeatures(snap.exists() ? snap.data() : undefined)),
    err => {
      // Sin conexión o sin permiso: se quedan los últimos valores (o los por defecto).
      console.warn('[features] No se pudo leer configurations/features', err)
      suscrito = false
    },
  )
}

/** Escucha los cambios. Llama de inmediato con el valor actual. Devuelve la función para dejar de escuchar. */
export function suscribirFeatures(oyente: (f: FeaturesONE) => void): () => void {
  iniciar()
  oyentes.add(oyente)
  oyente(actuales)
  return () => { oyentes.delete(oyente) }
}

/** Último valor conocido (por defecto si aún no cargó). */
export function featuresActuales(): FeaturesONE {
  return actuales
}

/** Ya se leyó el documento al menos una vez (antes de eso valen los valores por defecto). */
export function featuresCargadas(): boolean {
  return cargadas
}

/**
 * Lee el documento en el momento (para decisiones que las reglas vuelven a revisar al escribir,
 * como el seguro de carga de un pedido nuevo). Si falla, devuelve el último valor conocido.
 */
export async function leerFeatures(): Promise<FeaturesONE> {
  try {
    const snap = await getDoc(featuresRef())
    const f = combinarFeatures(snap.exists() ? snap.data() : undefined)
    publicar(f)
    return f
  } catch (err) {
    console.warn('[features] No se pudo leer configurations/features', err)
    return actuales
  }
}

/** Hook: interruptores en vivo. */
export function useFeatures(): FeaturesONE {
  const [f, setF] = useState<FeaturesONE>(actuales)
  useEffect(() => suscribirFeatures(setF), [])
  return f
}
