// Interruptores de funciones (plan "Plan de interruptores de funciones de TunayWasi").
// Un solo documento `configurations/features` con un booleano por función. Si el documento no
// existe, aún no cargó o le falta un campo, vale el valor por defecto de aquí. La app Android usa
// exactamente los mismos valores por defecto, y firestore.rules repite los que le tocan.
//
// Este archivo no importa nada (ni Firebase ni React) para poder probarlo con `node --test`.

export type FeatureONE =
  | 'wasi'
  | 'cotizaciones'
  | 'muestras'
  | 'seguroCarga'
  | 'chatPedido'
  | 'favoritos'
  | 'pagoTarjeta'
  | 'b2b'

export type FeaturesONE = Record<FeatureONE, boolean>

/** Valores al lanzar: todo apagado salvo B2B. */
export const FEATURES_POR_DEFECTO: Readonly<FeaturesONE> = Object.freeze({
  wasi: false,
  cotizaciones: false,
  muestras: false,
  seguroCarga: false,
  chatPedido: false,
  favoritos: false,
  pagoTarjeta: false,
  b2b: true,
})

export const FEATURES_ONE = Object.keys(FEATURES_POR_DEFECTO) as FeatureONE[]

/**
 * Combina el contenido del documento con los valores por defecto. Solo se toma un campo si es
 * booleano: cualquier otra cosa (texto, número, null, campo ausente) deja el valor por defecto.
 */
export function combinarFeatures(datos: unknown): FeaturesONE {
  const fuente = datos !== null && typeof datos === 'object' ? (datos as Record<string, unknown>) : {}
  const resultado = { ...FEATURES_POR_DEFECTO }
  for (const clave of FEATURES_ONE) {
    const valor = fuente[clave]
    if (typeof valor === 'boolean') resultado[clave] = valor
  }
  return resultado
}
