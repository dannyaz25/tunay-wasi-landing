// Formulario "Datos de mi finca". Se usa en dos sitios:
// - en el panel lateral que abre el paso "Datos de mi finca" del inicio (caficultor sin verificar);
// - en la página /mi-finca, a la que se llega desde el menú "Mi Finca".
// Guarda en one_usuarios/{id}.caficultor (región y altitud marcan el paso como listo en el inicio).
import React, { useState } from 'react'
import { db } from '../../../../shared/firebase'
import { doc, updateDoc } from 'firebase/firestore'
import { useCaficultorContext } from './CafLayout'

export const REGIONES_FINCA = ['Amazonas', 'Ayacucho', 'Cajamarca', 'Cusco', 'Huánuco', 'Junín', 'Pasco', 'Piura', 'Puno', 'San Martín', 'Ucayali']

export const CERTIFICACIONES_FINCA: Record<string, string> = {
  organico: 'Orgánico · SENASA',
  comercio_justo: 'Comercio Justo · FLO',
  rainforest: 'Rainforest Alliance',
  utz: 'UTZ Certified',
}

const inpStyle: React.CSSProperties = {
  width: '100%', padding: '9px 12px', borderRadius: 9,
  border: '1px solid var(--tw-border)', background: 'var(--tw-bg)',
  color: 'var(--tw-text)', fontSize: 16, fontFamily: 'Montserrat, sans-serif',
  boxSizing: 'border-box', outline: 'none', marginBottom: 10,
}
const inpLabel: React.CSSProperties = {
  fontSize: 9, fontWeight: 700, color: 'var(--tw-text-muted)',
  textTransform: 'uppercase', letterSpacing: '.07em', display: 'block', marginBottom: 4,
}
const selectStyle: React.CSSProperties = { ...inpStyle, cursor: 'pointer' }

interface Props {
  /** se llama después de guardar bien (por ejemplo, para cerrar el panel) */
  onSaved?: () => void
}

export const FincaForm: React.FC<Props> = ({ onSaved }) => {
  const { caficultor, setCaficultor, caficultorId, isDemo, toast } = useCaficultorContext()

  const [fNombre,      setFNombre]      = useState(caficultor?.nombreFinca ?? '')
  const [fRegion,      setFRegion]      = useState(caficultor?.region ?? '')
  const [fDistrito,    setFDistrito]    = useState(caficultor?.distrito ?? '')
  const [fAltitud,     setFAltitud]     = useState(caficultor?.altitudMsnm ? String(caficultor.altitudMsnm) : '')
  const [fVariedades,  setFVariedades]  = useState(caficultor?.variedades ?? '')
  const [fHectareas,   setFHectareas]   = useState(caficultor?.hectareas ? String(caficultor.hectareas) : '')
  const [fCertif,      setFCertif]      = useState(caficultor?.certificacion ?? '')
  const [fDescripcion, setFDescripcion] = useState(caficultor?.historia ?? '')
  const [guardando,    setGuardando]    = useState(false)

  // Si su región no está en la lista (por ejemplo, la escribió en la app), se sigue mostrando.
  const regiones = fRegion && !REGIONES_FINCA.includes(fRegion) ? [fRegion, ...REGIONES_FINCA] : REGIONES_FINCA

  async function guardarFinca() {
    if (!fRegion) { toast('Elige la región de tu finca', 'error'); return }
    if (!(Number(fAltitud) > 0)) { toast('Indica la altitud de tu finca en msnm', 'error'); return }
    setGuardando(true)
    try {
      // El nombre de la finca va en caficultor.nombreFinca: antes sobrescribía el nombre de la persona
      // y, si quedaba vacío, Firestore rechazaba el guardado por el valor undefined.
      const cambios = {
        region: fRegion,
        distrito: fDistrito.trim(),
        altitudMsnm: Number(fAltitud) || 0,
        historia: fDescripcion.trim(),
        nombreFinca: fNombre.trim(),
        variedades: fVariedades.trim(),
        hectareas: Number(fHectareas) || 0,
        certificacion: fCertif,
      }
      if (!isDemo) {
        await updateDoc(doc(db, 'one_usuarios', caficultorId), Object.fromEntries(
          Object.entries(cambios).map(([k, v]) => [`caficultor.${k}`, v])))
      }
      setCaficultor(prev => prev ? { ...prev, ...cambios } : prev)
      toast('Datos de la finca guardados', 'ok')
      onSaved?.()
    } catch (e) {
      console.error('guardarFinca', e)
      toast('No se pudieron guardar los datos de la finca', 'error')
    } finally {
      setGuardando(false)
    }
  }

  return (
    <div>
      <label style={inpLabel} htmlFor="finca-nombre">Nombre de la finca</label>
      <input id="finca-nombre" style={inpStyle} value={fNombre} onChange={e => setFNombre(e.target.value)} placeholder="Ej: Finca El Mirador" />

      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
        <div>
          <label style={inpLabel} htmlFor="finca-region">Región</label>
          <select id="finca-region" style={selectStyle} value={fRegion} onChange={e => setFRegion(e.target.value)}>
            <option value="">Seleccionar</option>
            {regiones.map(r => <option key={r} value={r}>{r}</option>)}
          </select>
        </div>
        <div>
          <label style={inpLabel} htmlFor="finca-altitud">Altitud (msnm)</label>
          <input id="finca-altitud" style={inpStyle} type="number" inputMode="numeric" value={fAltitud} onChange={e => setFAltitud(e.target.value)} placeholder="Ej: 1900" />
        </div>
      </div>

      <label style={inpLabel} htmlFor="finca-distrito">Distrito</label>
      <input id="finca-distrito" style={inpStyle} value={fDistrito} onChange={e => setFDistrito(e.target.value)} placeholder="Ej: San Gabán" />

      <label style={inpLabel} htmlFor="finca-ha">Área cultivada (hectáreas)</label>
      <input id="finca-ha" style={inpStyle} type="number" step="0.1" inputMode="decimal" value={fHectareas} onChange={e => setFHectareas(e.target.value)} placeholder="Ej: 4.5" />

      <label style={inpLabel} htmlFor="finca-variedades">Variedades principales</label>
      <input id="finca-variedades" style={inpStyle} value={fVariedades} onChange={e => setFVariedades(e.target.value)} placeholder="Ej: Caturra, Bourbon, Geisha" />

      <label style={inpLabel} htmlFor="finca-certif">Certificaciones (opcional)</label>
      <select id="finca-certif" style={selectStyle} value={fCertif} onChange={e => setFCertif(e.target.value)}>
        <option value="">Sin certificación aún</option>
        {Object.entries(CERTIFICACIONES_FINCA).map(([id, nombre]) => <option key={id} value={id}>{nombre}</option>)}
      </select>

      <label style={inpLabel} htmlFor="finca-descripcion">Descripción breve (para tu perfil)</label>
      <textarea
        id="finca-descripcion"
        style={{ ...inpStyle, resize: 'vertical', minHeight: 70 }}
        value={fDescripcion}
        onChange={e => setFDescripcion(e.target.value)}
        placeholder="Cuéntale a los compradores sobre tu finca y tu café..."
        rows={3}
      />

      <button
        onClick={guardarFinca}
        disabled={guardando}
        style={{
          width: '100%', padding: '11px 20px', borderRadius: 11, border: 'none',
          background: 'var(--tw-terra)', color: '#fff',
          fontSize: 12, fontWeight: 700, cursor: guardando ? 'not-allowed' : 'pointer',
          fontFamily: 'Montserrat, sans-serif', opacity: guardando ? .6 : 1, marginTop: 4,
        }}
      >
        {guardando ? 'Guardando...' : 'Guardar datos de finca'}
      </button>
    </div>
  )
}

export default FincaForm
