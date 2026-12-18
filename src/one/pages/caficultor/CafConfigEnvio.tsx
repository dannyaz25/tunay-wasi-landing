import React, { useEffect, useMemo, useRef, useState } from 'react'
import { useCaficultorContext } from './_shared/CafLayout'
import { fetchLogisticaCaficultor, fetchUbigeos, saveLogisticaCaficultor } from '../../service'
import { demoFetchLogisticaCaficultor, demoFetchUbigeos, demoSaveLogisticaCaficultor } from '../../demoService'
import type { AgenciaLogisticaONE, SaveLogisticaInput, UbigeoONE } from '../../types'

// Configuración de envío del caficultor (SHP-03, business-rules §10), igual al mockup
// caficultor-settings.html de tunay-wasi-docs: pestañas "0 · Courier" (origen y agencias) y "1 · Reglas"
// (tiempos de entrega, envío gratis y tarifas, con la vista previa de lo que verá el negocio).
// Se guarda en one_usuarios/{id}.caficultor.logistica y la usa calcularEnvio (src/one/envio.ts) en el checkout.
// La misma pantalla se abre en el panel lateral del inicio (compacto) y en Configuración → Envío.
//
// Origen: catálogo de ubigeos del INEI (src/data/peru-ubigeo-inei.json, 1874 distritos).
// Agencias: las que la colección `ubigeos` tiene para el distrito elegido (con dirección y horario),
// más las de siempre y las que el caficultor agregue a mano.

type Catalogo = Record<string, Record<string, Array<[string, string]>>>

const AGENCIAS_BASE: Array<{ id: string; nombre: string }> = [
  { id: 'olva', nombre: 'Olva Courier' },
  { id: 'shalom', nombre: 'Shalom' },
  { id: 'servientrega', nombre: 'Servientrega' },
]

interface AgenciaForm { activa: boolean; domicilio: boolean; diasMin: string; diasMax: string }
interface AgenciaVista { id: string; nombre: string; direccion?: string; horario?: string; delDistrito: boolean }

const norm = (t: string) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s+/g, ' ').trim()
const slug = (t: string) => norm(t).replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')

// ─── Estilos (clases del mockup pasadas a objetos) ───────────────────────────
const card: React.CSSProperties = { background: 'var(--tw-card)', border: '1px solid var(--tw-border)', borderRadius: 10, padding: 14, marginBottom: 12 }
const cardTitle: React.CSSProperties = { display: 'flex', alignItems: 'center', gap: 8, fontSize: 12, fontWeight: 700, color: 'var(--tw-text)', marginBottom: 12 }
const stepDot = (hecho = false): React.CSSProperties => ({
  width: 20, height: 20, borderRadius: '50%', background: hecho ? 'var(--tw-sage)' : 'var(--tw-terra)', color: '#fff',
  fontSize: 9, fontWeight: 700, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0,
})
const geoLabel: React.CSSProperties = { fontSize: 10, fontWeight: 700, color: 'var(--tw-text-muted)', textTransform: 'uppercase', letterSpacing: '.05em', marginBottom: 5 }
const geoList: React.CSSProperties = { background: 'var(--tw-bg)', border: '1px solid var(--tw-border)', borderRadius: 8, overflowY: 'auto', maxHeight: 210, marginBottom: 10, position: 'relative' }
const configLabel: React.CSSProperties = { fontSize: 10, fontWeight: 700, color: 'var(--tw-text-muted)', marginBottom: 4, display: 'block' }
const configInput: React.CSSProperties = {
  width: '100%', background: 'var(--tw-bg)', border: '1px solid var(--tw-border)', borderRadius: 7, padding: '7px 10px',
  fontSize: 16, color: 'var(--tw-text)', fontFamily: 'Montserrat, sans-serif', outline: 'none', boxSizing: 'border-box',
}
const miniInput: React.CSSProperties = { ...configInput, width: 58, padding: '4px 6px', fontSize: 13, textAlign: 'center', borderRadius: 5 }
const ayuda: React.CSSProperties = { fontSize: 10, color: 'var(--tw-text-muted)', lineHeight: 1.5 }
const btnSage: React.CSSProperties = {
  width: '100%', padding: 11, borderRadius: 9, border: 'none', background: 'var(--tw-sage)', color: '#fff',
  fontSize: 12, fontWeight: 700, fontFamily: 'Montserrat, sans-serif', cursor: 'pointer',
}

// ─── Columna de selección (Departamento / Provincia / Distrito) ──────────────
const GeoColumna: React.FC<{
  titulo: string
  opciones: string[]
  valor: string
  vacio: string
  onElegir: (v: string) => void
}> = ({ titulo, opciones, valor, vacio, onElegir }) => {
  const listaRef = useRef<HTMLDivElement>(null)
  // Deja a la vista la opción elegida al abrir la pantalla con una configuración guardada.
  useEffect(() => {
    const sel = listaRef.current?.querySelector<HTMLElement>('[data-sel="1"]')
    if (sel && listaRef.current) listaRef.current.scrollTop = Math.max(0, sel.offsetTop - 40)
  }, [opciones.length])
  return (
    <div style={{ minWidth: 0 }}>
      <div style={geoLabel}>{titulo}</div>
      <div ref={listaRef} role="listbox" aria-label={titulo} style={geoList}>
        {opciones.length === 0 && <div style={{ ...ayuda, padding: '9px 12px' }}>{vacio}</div>}
        {opciones.map(o => {
          const sel = norm(o) === norm(valor)
          return (
            <div
              key={o} role="option" aria-selected={sel} data-sel={sel ? '1' : undefined}
              onClick={() => onElegir(o)}
              style={{
                display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6, padding: '9px 12px',
                cursor: 'pointer', borderBottom: '1px solid var(--tw-border)', fontSize: 11,
                background: sel ? 'rgba(201,110,75,.06)' : 'transparent',
              }}
            >
              <span style={{ fontWeight: 600, color: sel ? 'var(--tw-terra)' : 'var(--tw-text)' }}>{o}</span>
              {sel && <span style={{ color: 'var(--tw-terra)', fontSize: 11 }}>✓</span>}
            </div>
          )
        })}
      </div>
    </div>
  )
}

// ─── Interruptor pequeño del mockup ───────────────────────────────────────────
const MiniToggle: React.FC<{ checked: boolean; onChange: (v: boolean) => void; label: string }> = ({ checked, onChange, label }) => (
  <button
    type="button" role="switch" aria-checked={checked} aria-label={label} onClick={() => onChange(!checked)}
    style={{ position: 'relative', width: 34, height: 18, borderRadius: 9, border: 'none', padding: 0, cursor: 'pointer', flexShrink: 0, background: checked ? 'var(--tw-sage)' : 'var(--tw-border)', transition: 'background .2s' }}
  >
    <span style={{ position: 'absolute', top: 2, left: 2, width: 14, height: 14, borderRadius: '50%', background: '#fff', transform: checked ? 'translateX(16px)' : 'none', transition: 'transform .2s' }} />
  </button>
)

interface Props {
  /** panel lateral del inicio: una sola columna */
  compacto?: boolean
  /** se llama al guardar la pestaña Reglas (por ejemplo, para cerrar el panel) */
  onSaved?: () => void
}

const TabEnvio: React.FC<Props> = ({ compacto = false, onSaved }) => {
  const { caficultorId, isDemo, toast, caficultor } = useCaficultorContext()
  const [paso, setPaso] = useState<0 | 1>(0)
  const [cargando, setCargando] = useState(true)
  const [guardando, setGuardando] = useState(false)
  const [catalogo, setCatalogo] = useState<Catalogo>({})
  const [ubigeos, setUbigeos] = useState<UbigeoONE[]>([])
  const [depto, setDepto] = useState('')
  const [prov, setProv] = useState('')
  const [dist, setDist] = useState('')
  const [agencias, setAgencias] = useState<Record<string, AgenciaForm>>({})
  const [nombres, setNombres] = useState<Record<string, string>>({})
  const [nuevaAgencia, setNuevaAgencia] = useState('')
  const [gratisAgencia, setGratisAgencia] = useState(false)
  const [gratisAgenciaKg, setGratisAgenciaKg] = useState('5')
  const [gratisDomicilio, setGratisDomicilio] = useState(false)
  const [gratisDomicilioKg, setGratisDomicilioKg] = useState('15')
  const [tarifaAgencia, setTarifaAgencia] = useState('15')
  const [tarifaDomicilio, setTarifaDomicilio] = useState('25')

  useEffect(() => {
    let vivo = true
    Promise.all([
      import('../../../data/peru-ubigeo-inei.json').then(m => (m.default ?? m) as unknown as Catalogo).catch(() => ({} as Catalogo)),
      (isDemo ? demoFetchUbigeos() : fetchUbigeos()).catch(() => [] as UbigeoONE[]),
      isDemo ? demoFetchLogisticaCaficultor(caficultorId) : fetchLogisticaCaficultor(caficultorId),
    ]).then(([cat, ubs, log]) => {
      if (!vivo) return
      setCatalogo(cat)
      setUbigeos(ubs)
      if (!log) return
      setDepto(log.departamento ?? ''); setProv(log.provincia ?? ''); setDist(log.distrito ?? '')
      const form: Record<string, AgenciaForm> = {}
      const ids = new Set([...Object.keys(log.agenciasActivas ?? {}), ...(log.agencias ?? [])])
      for (const id of ids) {
        const det = log.agenciasDetalle?.[id]
        form[id] = {
          activa: log.agenciasActivas?.[id] ?? (log.agencias ?? []).includes(id),
          domicilio: det?.permiteDomicilio ?? log.agenciasPermiteDomicilio?.[id] ?? false,
          diasMin: String(det?.diasMin ?? 2), diasMax: String(det?.diasMax ?? 4),
        }
      }
      setAgencias(form)
      setNombres({ ...(log.agenciasMap ?? {}) })
      if (log.gratisAgenciaActivo !== undefined) setGratisAgencia(log.gratisAgenciaActivo)
      if (log.gratisAgenciaKg !== undefined) setGratisAgenciaKg(String(log.gratisAgenciaKg))
      if (log.gratisDomicilioActivo !== undefined) setGratisDomicilio(log.gratisDomicilioActivo)
      if (log.gratisDomicilioKg !== undefined) setGratisDomicilioKg(String(log.gratisDomicilioKg))
      // Con configuración guardada, tarifa 0 o ausente = flete a coordinar (campo vacío).
      setTarifaAgencia(log.tarifaFijaAgenciaSoles ? String(log.tarifaFijaAgenciaSoles) : '')
      setTarifaDomicilio(log.tarifaFijaDomicilioSoles ? String(log.tarifaFijaDomicilioSoles) : '')
    }).catch(() => toast('No pudimos cargar tu configuración de envío', 'error'))
      .finally(() => { if (vivo) setCargando(false) })
    return () => { vivo = false }
  }, [caficultorId, isDemo]) // eslint-disable-line react-hooks/exhaustive-deps

  // Nombre tal como está en el catálogo (lo guardado puede venir sin tildes o con otras mayúsculas).
  const buscar = (lista: string[], v: string) => lista.find(x => norm(x) === norm(v))
  const departamentos = useMemo(() => Object.keys(catalogo).sort((a, b) => a.localeCompare(b, 'es')), [catalogo])
  const deptoCat = buscar(departamentos, depto)
  const provincias = useMemo(() => deptoCat ? Object.keys(catalogo[deptoCat]).sort((a, b) => a.localeCompare(b, 'es')) : [], [catalogo, deptoCat])
  const provCat = buscar(provincias, prov)
  const distritosCat = useMemo(() => (deptoCat && provCat ? catalogo[deptoCat][provCat] : []), [catalogo, deptoCat, provCat])
  const distritos = useMemo(() => distritosCat.map(([, n]) => n).sort((a, b) => a.localeCompare(b, 'es')), [distritosCat])
  const distCat = distritosCat.find(([, n]) => norm(n) === norm(dist))
  const codigoInei = distCat?.[0]

  // Agencias que la colección `ubigeos` tiene para el distrito (por código INEI o por nombres).
  const agenciasDistrito = useMemo(() => {
    if (!dist) return [] as AgenciaLogisticaONE[]
    const docs = ubigeos.filter(u => (codigoInei && u.id === codigoInei) ||
      (norm(u.departamento ?? '') === norm(depto) && norm(u.provincia ?? '') === norm(prov) && norm(u.distrito ?? '') === norm(dist)))
    const m = new Map<string, AgenciaLogisticaONE>()
    for (const u of docs) for (const a of u.agencias ?? []) if (!m.has(a.id)) m.set(a.id, a)
    return [...m.values()]
  }, [ubigeos, codigoInei, depto, prov, dist])

  const listaAgencias: AgenciaVista[] = useMemo(() => {
    const m = new Map<string, AgenciaVista>()
    for (const a of agenciasDistrito) m.set(a.id, { id: a.id, nombre: a.nombre, direccion: a.direccion, horario: a.horario, delDistrito: true })
    for (const a of AGENCIAS_BASE) if (!m.has(a.id)) m.set(a.id, { ...a, delDistrito: false })
    for (const id of Object.keys(agencias)) if (!m.has(id)) m.set(id, { id, nombre: nombres[id] ?? id, delDistrito: false })
    return [...m.values()]
  }, [agenciasDistrito, agencias, nombres])

  const ag = (id: string): AgenciaForm => agencias[id] ?? { activa: false, domicilio: false, diasMin: '2', diasMax: '4' }
  const setAg = (id: string, cambio: Partial<AgenciaForm>) => setAgencias(prev => ({ ...prev, [id]: { ...(prev[id] ?? { activa: false, domicilio: false, diasMin: '2', diasMax: '4' }), ...cambio } }))
  const activas = listaAgencias.filter(a => ag(a.id).activa)
  const hayDomicilio = activas.some(a => ag(a.id).domicilio)
  const origenTexto = [dist, prov, depto].filter(Boolean).join(', ')

  function agregarAgencia() {
    const nombre = nuevaAgencia.trim()
    if (nombre.length < 2) return
    const existente = listaAgencias.find(a => norm(a.nombre) === norm(nombre))
    const id = existente?.id ?? slug(nombre)
    if (!id) return
    setNombres(prev => ({ ...prev, [id]: existente?.nombre ?? nombre }))
    setAg(id, { activa: true })
    setNuevaAgencia('')
  }

  function validarCourier(): boolean {
    if (!depto.trim() || !prov.trim() || !dist.trim()) { toast('Indica desde dónde envías: departamento, provincia y distrito', 'error'); return false }
    if (!activas.length) { toast('Activa al menos una agencia para que te puedan comprar con envío', 'error'); return false }
    return true
  }

  async function guardar(siguiente: 'reglas' | 'fin') {
    if (!validarCourier()) { setPaso(0); return }
    for (const a of activas) {
      const min = parseInt(ag(a.id).diasMin), max = parseInt(ag(a.id).diasMax)
      if (!(min > 0) || !(max >= min)) { toast(`Revisa los días de entrega de ${a.nombre}`, 'error'); setPaso(1); return }
    }
    const kgA = parseFloat(gratisAgenciaKg), kgD = parseFloat(gratisDomicilioKg)
    const tA = tarifaAgencia.trim() ? parseFloat(tarifaAgencia) : 0
    const tD = tarifaDomicilio.trim() ? parseFloat(tarifaDomicilio) : 0
    if (gratisAgencia && !(kgA > 0)) { toast('Indica desde cuántos kg el envío a agencia es gratis', 'error'); setPaso(1); return }
    if (gratisDomicilio && !(kgD > 0)) { toast('Indica desde cuántos kg el envío a domicilio es gratis', 'error'); setPaso(1); return }
    if (!(tA >= 0) || !(tD >= 0)) { toast('Revisa las tarifas de envío', 'error'); setPaso(1); return }

    const agenciasMap: Record<string, string> = {}
    const agenciasActivas: Record<string, boolean> = {}
    const agenciasPermiteDomicilio: Record<string, boolean> = {}
    const agenciasDetalle: Record<string, AgenciaLogisticaONE> = {}
    for (const a of listaAgencias) {
      const f = ag(a.id)
      agenciasMap[a.id] = a.nombre
      agenciasActivas[a.id] = f.activa
      agenciasPermiteDomicilio[a.id] = f.activa && f.domicilio
      if (f.activa) {
        agenciasDetalle[a.id] = {
          id: a.id, nombre: a.nombre, permiteDomicilio: f.domicilio,
          diasMin: parseInt(f.diasMin), diasMax: parseInt(f.diasMax),
          ...(a.direccion ? { direccion: a.direccion } : {}),
          ...(a.horario ? { horario: a.horario } : {}),
        }
      }
    }
    const input: SaveLogisticaInput = {
      caficultorId,
      ubigeo: codigoInei ?? `${slug(depto)}/${slug(prov)}/${slug(dist)}`,
      departamento: deptoCat ?? depto.trim(), provincia: provCat ?? prov.trim(), distrito: distCat?.[1] ?? dist.trim(),
      agencias: activas.map(a => a.id),
      agenciasMap, agenciasActivas, agenciasPermiteDomicilio, agenciasDetalle,
      gratisAgenciaActivo: gratisAgencia, gratisAgenciaKg: kgA || 5,
      gratisDomicilioActivo: gratisDomicilio, gratisDomicilioKg: kgD || 15,
      tarifaFijaAgenciaSoles: tA, tarifaFijaDomicilioSoles: tD,
    }
    setGuardando(true)
    try {
      if (isDemo) await demoSaveLogisticaCaficultor(input)
      else await saveLogisticaCaficultor(input)
      if (siguiente === 'reglas') {
        toast('Origen y agencias guardados', 'ok')
        setPaso(1)
      } else {
        toast('Configuración de envío guardada', 'ok')
        onSaved?.()
      }
    } catch (e) {
      toast(e instanceof Error ? `No se pudo guardar: ${e.message}` : 'No se pudo guardar', 'error')
    } finally { setGuardando(false) }
  }

  if (cargando) return <p style={ayuda}>Cargando tu configuración de envío…</p>

  // ─── Pestañas 0 · Courier / 1 · Reglas ──────────────────────────────────────
  const pestanas = (
    <div role="tablist" style={{ display: 'flex', marginBottom: 16, border: '1px solid var(--tw-border)', borderRadius: 9, overflow: 'hidden' }}>
      {[{ id: 0 as const, label: '0 · Courier' }, { id: 1 as const, label: '1 · Reglas' }].map((s, i) => {
        const activa = paso === s.id
        const hecha = s.id < paso
        return (
          <button
            key={s.id} type="button" role="tab" aria-selected={activa} onClick={() => setPaso(s.id)}
            style={{
              flex: 1, textAlign: 'center', padding: '7px 4px', fontSize: 10, fontWeight: 700, cursor: 'pointer', border: 'none',
              borderRight: i === 0 ? '1px solid var(--tw-border)' : 'none', fontFamily: 'Montserrat, sans-serif',
              background: activa ? 'var(--tw-terra)' : hecha ? 'rgba(143,175,138,.1)' : 'var(--tw-card)',
              color: activa ? '#fff' : hecha ? 'var(--tw-sage)' : 'var(--tw-text-muted)',
            }}
          >{s.label}</button>
        )
      })}
    </div>
  )

  // ─── Paso 0 · Courier ──────────────────────────────────────────────────────
  const tarjetaOrigen = (
    <div style={{ ...card, marginBottom: compacto ? 12 : 0 }}>
      <div style={cardTitle}><div style={stepDot()}>a</div>Origen</div>
      {departamentos.length > 0 ? (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(130px, 1fr))', gap: 10 }}>
          <GeoColumna titulo="Departamento" opciones={departamentos} valor={depto} vacio="Sin lista"
            onElegir={v => { if (norm(v) !== norm(depto)) { setDepto(v); setProv(''); setDist('') } }} />
          <GeoColumna titulo="Provincia" opciones={provincias} valor={prov} vacio="Elige un departamento"
            onElegir={v => { if (norm(v) !== norm(prov)) { setProv(v); setDist('') } }} />
          <GeoColumna titulo="Distrito" opciones={distritos} valor={dist} vacio="Elige una provincia" onElegir={setDist} />
        </div>
      ) : (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(130px, 1fr))', gap: 10, marginBottom: 10 }}>
          <input style={configInput} value={depto} onChange={e => setDepto(e.target.value)} placeholder="Departamento" aria-label="Departamento" />
          <input style={configInput} value={prov} onChange={e => setProv(e.target.value)} placeholder="Provincia" aria-label="Provincia" />
          <input style={configInput} value={dist} onChange={e => setDist(e.target.value)} placeholder="Distrito" aria-label="Distrito" />
        </div>
      )}
      <div style={{ padding: '8px 10px', background: 'rgba(143,175,138,.06)', border: '1px solid rgba(143,175,138,.15)', borderRadius: 7, fontSize: 10, color: 'var(--tw-sage)' }}>
        📍 Origen: <strong>{dist && prov && depto ? origenTexto : 'elige departamento, provincia y distrito'}</strong>
      </div>
    </div>
  )

  const opcion = (marcada: boolean, texto: string, onClick: () => void, apagada = false) => (
    <div
      role="checkbox" aria-checked={marcada} tabIndex={0} onClick={onClick}
      onKeyDown={e => { if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); onClick() } }}
      style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '7px 12px', borderTop: '1px solid var(--tw-border)', cursor: 'pointer', opacity: apagada ? .55 : 1 }}
    >
      <div style={{ width: 14, height: 14, borderRadius: 3, border: `1.5px solid ${marcada ? 'var(--tw-terra)' : 'var(--tw-border)'}`, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 8, color: 'var(--tw-terra)', flexShrink: 0 }}>{marcada ? '✓' : ''}</div>
      <div style={{ fontSize: 10, lineHeight: 1.4, flex: 1, color: marcada ? 'var(--tw-terra)' : 'var(--tw-text-muted)' }}>{texto}</div>
    </div>
  )

  const tarjetaAgencias = (
    <div style={{ ...card, marginBottom: compacto ? 12 : 0 }}>
      <div style={cardTitle}><div style={stepDot()}>b</div>Agencias y courier</div>
      {!dist && <p style={{ ...ayuda, margin: '0 0 10px' }}>Elige tu distrito para ver las agencias que hay allí.</p>}
      {dist && agenciasDistrito.length === 0 && (
        <p style={{ ...ayuda, margin: '0 0 10px' }}>Aún no tenemos agencias registradas en {dist}. Activa las que usas o agrega la tuya.</p>
      )}
      {listaAgencias.map(a => {
        const f = ag(a.id)
        return (
          <div key={a.id} data-agencia={a.id} style={{ background: 'var(--tw-bg)', border: `1px solid ${f.activa ? 'rgba(201,110,75,.45)' : 'var(--tw-border)'}`, borderRadius: 8, overflow: 'hidden', marginBottom: 6 }}>
            <div
              role="checkbox" aria-checked={f.activa} aria-label={a.nombre} tabIndex={0}
              onClick={() => setAg(a.id, { activa: !f.activa })}
              onKeyDown={e => { if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); setAg(a.id, { activa: !f.activa }) } }}
              style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '9px 12px', cursor: 'pointer' }}
            >
              <div style={{ width: 18, height: 18, borderRadius: '50%', border: `1.5px solid ${f.activa ? 'var(--tw-terra)' : 'var(--tw-border)'}`, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 9, color: 'var(--tw-terra)', flexShrink: 0 }}>{f.activa ? '✓' : ''}</div>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--tw-text)' }}>{a.nombre}</div>
                <div style={{ fontSize: 9, color: 'var(--tw-text-muted)', marginTop: 1 }}>
                  {a.direccion ? [a.direccion, a.horario].filter(Boolean).join(' · ') : 'Dirección por confirmar con la agencia'}
                </div>
              </div>
            </div>
            {opcion(f.activa, 'El comprador recoge en agencia', () => setAg(a.id, { activa: !f.activa }), !f.activa)}
            {opcion(f.activa && f.domicilio, 'También llevo a domicilio',
              () => setAg(a.id, f.activa ? { domicilio: !f.domicilio } : { activa: true, domicilio: true }), !f.activa)}
          </div>
        )
      })}
      <div style={{ display: 'flex', gap: 6, marginTop: 8 }}>
        <input
          style={{ ...configInput, fontSize: 13 }} value={nuevaAgencia} placeholder="Otra agencia o courier"
          aria-label="Otra agencia o courier"
          onChange={e => setNuevaAgencia(e.target.value)}
          onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); agregarAgencia() } }}
        />
        <button type="button" onClick={agregarAgencia} disabled={nuevaAgencia.trim().length < 2}
          style={{ padding: '0 12px', borderRadius: 7, border: '1px solid var(--tw-border)', background: 'transparent', color: 'var(--tw-text)', fontSize: 11, fontWeight: 700, cursor: 'pointer', fontFamily: 'Montserrat, sans-serif', whiteSpace: 'nowrap' }}>
          + Agregar
        </button>
      </div>
    </div>
  )

  const paso0 = (
    <div>
      <div style={{ display: 'grid', gridTemplateColumns: compacto ? '1fr' : 'repeat(auto-fit, minmax(300px, 1fr))', gap: compacto ? 0 : 16, marginBottom: 12 }}>
        {tarjetaOrigen}
        {tarjetaAgencias}
      </div>
      <button type="button" style={{ ...btnSage, opacity: guardando ? .6 : 1, cursor: guardando ? 'wait' : 'pointer' }} disabled={guardando} onClick={() => guardar('reglas')}>
        {guardando ? 'Guardando…' : 'Guardar y continuar →'}
      </button>
    </div>
  )

  // ─── Paso 1 · Reglas ────────────────────────────────────────────────────────
  const reglaFila = (
    titulo: string, sub: string, activo: boolean, setActivo: (v: boolean) => void,
    kg: string, setKg: (v: string) => void, tarifa: string, setTarifa: (v: string) => void, ultima = false,
  ) => (
    <div style={{ padding: '9px 0', borderBottom: ultima ? 'none' : '1px solid var(--tw-border)' }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
        <div>
          <div style={{ fontSize: 11, fontWeight: 600, color: 'var(--tw-text)' }}>{titulo}</div>
          <div style={{ fontSize: 9, color: 'var(--tw-text-muted)', marginTop: 1 }}>{sub}</div>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexShrink: 0 }}>
          <span style={{ fontSize: 9, color: 'var(--tw-text-muted)' }}>Desde</span>
          <input style={miniInput} type="number" min={0} step="0.5" inputMode="decimal" value={kg} onChange={e => setKg(e.target.value)} aria-label={`${titulo}: desde cuántos kg`} />
          <span style={{ fontSize: 9, color: 'var(--tw-text-muted)' }}>kg</span>
          <MiniToggle checked={activo} onChange={setActivo} label={titulo} />
        </div>
      </div>
      <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginTop: 8 }}>
        <span style={{ fontSize: 9, color: 'var(--tw-text-muted)', flex: 1 }}>
          {activo ? 'Si el pedido no llega al mínimo, cobras' : 'Cobras por el envío'}
        </span>
        <span style={{ fontSize: 9, color: 'var(--tw-text-muted)' }}>S/</span>
        <input style={miniInput} type="number" min={0} step="0.5" inputMode="decimal" value={tarifa} placeholder="—" onChange={e => setTarifa(e.target.value)} aria-label={`${titulo}: tarifa en soles`} />
      </div>
    </div>
  )

  const chipAgencia = (() => {
    const t = parseFloat(tarifaAgencia)
    if (gratisAgencia) return { gratis: true, texto: `🚚 Agencia: GRATIS desde ${gratisAgenciaKg || '—'} kg${t > 0 ? ` · si no, S/ ${t}` : ''}` }
    return { gratis: false, texto: t > 0 ? `🚚 Agencia: S/ ${t}` : '🚚 Agencia: flete a coordinar' }
  })()
  const chipDomicilio = (() => {
    const t = parseFloat(tarifaDomicilio)
    const base = t > 0 ? `📦 Domicilio: S/ ${t}` : '📦 Domicilio: flete a coordinar'
    return gratisDomicilio ? `${base} · Gratis desde ${gratisDomicilioKg || '—'} kg` : base
  })()
  const chip = (gratis: boolean, texto: string) => (
    <div style={{
      display: 'flex', alignItems: 'center', gap: 6, padding: '5px 8px', borderRadius: 6, fontSize: 9, fontWeight: 600, marginBottom: 3,
      ...(gratis
        ? { background: 'rgba(143,175,138,.12)', color: 'var(--tw-sage)', border: '1px solid rgba(143,175,138,.2)' }
        : { background: 'rgba(201,110,75,.08)', color: 'var(--tw-terra)', border: '1px solid rgba(201,110,75,.2)' }),
    }}>{texto}</div>
  )

  const vistaPrevia = (
    <div>
      <div style={{ ...card, background: 'var(--tw-bg)' }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10, gap: 8 }}>
          <div style={{ fontSize: 9, fontWeight: 700, color: 'var(--tw-text-muted)', textTransform: 'uppercase', letterSpacing: '.07em' }}>Así verá el negocio:</div>
          <div style={{ fontSize: 8, fontWeight: 700, color: 'var(--tw-terra)', background: 'rgba(201,110,75,.1)', border: '1px solid rgba(201,110,75,.25)', borderRadius: 4, padding: '2px 7px', letterSpacing: '.04em', textTransform: 'uppercase' }}>Ejemplo ilustrativo</div>
        </div>
        <div style={{ background: 'var(--tw-card)', border: '1px dashed var(--tw-border)', borderRadius: 9, padding: 12, marginBottom: 10 }}>
          <div style={{ fontSize: 8, color: 'var(--tw-terra)', fontWeight: 700, marginBottom: 2 }}>{caficultor?.nombreFinca || 'Tu finca'} · {caficultor?.region || 'Tu región'}</div>
          <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--tw-text)', marginBottom: 2 }}>Nombre de tu lote — Bolsa 1 kg</div>
          <div style={{ fontSize: 16, fontWeight: 700, color: 'var(--tw-terra)', marginBottom: 8 }}>S/ XX.XX / kg</div>
          {chip(chipAgencia.gratis, chipAgencia.texto)}
          {hayDomicilio && chip(false, chipDomicilio)}
        </div>
        <div style={{ fontSize: 9, color: 'var(--tw-text-muted)', textAlign: 'center', fontStyle: 'italic' }}>Así aparecerá cualquiera de tus lotes con esta configuración</div>
      </div>
      <div style={{ fontSize: 9, color: 'var(--tw-text-muted)', padding: '9px 12px', background: 'rgba(143,175,138,.06)', border: '1px solid rgba(143,175,138,.15)', borderRadius: 7, lineHeight: 1.5 }}>
        💡 Mantén el mínimo de agencia entre <strong>4 y 6 kg</strong> para maximizar conversión.
      </div>
    </div>
  )

  const paso1 = (
    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 16, alignItems: 'flex-start' }}>
      <div style={{ flex: compacto ? '1 1 100%' : '1 1 360px', minWidth: 0 }}>
        <div style={card}>
          <div style={cardTitle}><div style={stepDot()}>a</div>Tiempos de entrega</div>
          {activas.length === 0 && (
            <p style={{ ...ayuda, margin: 0 }}>
              Activa al menos una agencia en <button type="button" onClick={() => setPaso(0)} style={{ background: 'none', border: 'none', padding: 0, color: 'var(--tw-terra)', fontWeight: 700, cursor: 'pointer', fontSize: 10 }}>0 · Courier</button>.
            </p>
          )}
          {activas.map((a, i) => {
            const f = ag(a.id)
            const ultima = i === activas.length - 1
            return (
              <div key={a.id} style={{ paddingBottom: ultima ? 0 : 10, marginBottom: ultima ? 0 : 10, borderBottom: ultima ? 'none' : '1px solid var(--tw-border)' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 10 }}>
                  <div style={{ width: 36, height: 36, borderRadius: 8, background: 'rgba(201,110,75,.12)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 18, flexShrink: 0 }}>🚚</div>
                  <div>
                    <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--tw-text)' }}>{a.nombre}</div>
                    <div style={{ fontSize: 9, color: 'var(--tw-sage)', marginTop: 1 }}>← activo desde Paso 0{f.domicilio ? ' · también a domicilio' : ''}</div>
                  </div>
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                  <div>
                    <label style={configLabel} htmlFor={`dmin-${a.id}`}>Días mínimos</label>
                    <input id={`dmin-${a.id}`} style={configInput} type="number" min={1} inputMode="numeric" value={f.diasMin} onChange={e => setAg(a.id, { diasMin: e.target.value })} />
                  </div>
                  <div>
                    <label style={configLabel} htmlFor={`dmax-${a.id}`}>Días máximos</label>
                    <input id={`dmax-${a.id}`} style={configInput} type="number" min={1} inputMode="numeric" value={f.diasMax} onChange={e => setAg(a.id, { diasMax: e.target.value })} />
                  </div>
                </div>
              </div>
            )
          })}
        </div>

        <div style={card}>
          <div style={cardTitle}><div style={stepDot()}>2</div>Reglas de envío gratis</div>
          {reglaFila('Envío gratis a agencia', 'Si el pedido alcanza el mínimo', gratisAgencia, setGratisAgencia, gratisAgenciaKg, setGratisAgenciaKg, tarifaAgencia, setTarifaAgencia)}
          {reglaFila('Envío gratis a domicilio', hayDomicilio ? 'Para pedidos grandes' : 'Solo si alguna agencia lleva a domicilio', gratisDomicilio, setGratisDomicilio, gratisDomicilioKg, setGratisDomicilioKg, tarifaDomicilio, setTarifaDomicilio, true)}
          <p style={{ ...ayuda, margin: '8px 0 0' }}>
            Lo que cobras de envío se suma al total del comprador y te llega con el pago del pedido. Si dejas la tarifa vacía,
            el flete se coordina contigo. En pedidos de café verde (B2B) el flete siempre se coordina aparte.
          </p>
        </div>

        <button type="button" style={{ ...btnSage, opacity: guardando ? .6 : 1, cursor: guardando ? 'wait' : 'pointer' }} disabled={guardando} onClick={() => guardar('fin')}>
          {guardando ? 'Guardando…' : 'Guardar configuración'}
        </button>
      </div>
      <div style={{ flex: compacto ? '1 1 100%' : '0 1 280px', minWidth: 0 }}>{vistaPrevia}</div>
    </div>
  )

  return (
    <div style={{ fontFamily: 'Montserrat, sans-serif' }}>
      {pestanas}
      {paso === 0 ? paso0 : paso1}
    </div>
  )
}

export default TabEnvio
