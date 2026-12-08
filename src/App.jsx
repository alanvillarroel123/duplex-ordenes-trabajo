import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { sb, q, OPEN, EST, fd, hh, otn, addD, PASOS, PLBL } from './lib.js'
import Detalle from './Detalle.jsx'
import NuevaOrden from './NuevaOrden.jsx'
import { Clientes, Usuarios, Inventario, Mantenimientos, Impuestos } from './Admin.jsx'

export const Chip = ({ e }) => <span className={'chip e' + EST.indexOf(e)}>{e}</span>
export const Cita = ({ o }) => o.cita_fecha
  ? <>{fd(o.cita_fecha)} · {hh(o.cita_hora)}{!o.cita_confirmada && <> <span className="flag">por confirmar</span></>}</>
  : <span className="sub">Sin cita</span>
export function Pasos({ o }) {
  if (o.estado === 'Cancelada') return <p className="sub">Orden cancelada</p>
  const i = PASOS.indexOf(o.estado === 'En pausa' ? 'En curso' : o.estado)
  return <div className="steps">{PLBL.map((l, j) =>
    <div key={l} className={j < i ? 'd' : j === i ? 'c' : ''}><i /><span>{j === i && o.estado === 'En pausa' ? 'En pausa' : l}</span></div>)}</div>
}

function Login() {
  const [modo, setModo] = useState('entrar'), [err, setErr] = useState(''), [msg, setMsg] = useState(''), [cargando, setCargando] = useState(false)
  async function enviar(e) {
    e.preventDefault(); setErr(''); setMsg(''); setCargando(true)
    const f = new FormData(e.target), email = f.get('email'), password = f.get('password')
    try {
      if (modo === 'entrar') await q(sb.auth.signInWithPassword({ email, password }))
      else if (modo === 'crear') {
        await q(sb.auth.signUp({ email, password, options: { data: { nombre: f.get('nombre') } } }))
        setMsg('Cuenta creada. Si te llega un correo de confirmación, ábrelo y luego entra. Duplex activará tu acceso.')
      } else {
        await q(sb.auth.resetPasswordForEmail(email, { redirectTo: location.origin }))
        setMsg('Te enviamos un correo para cambiar la contraseña.')
      }
    } catch (x) { setErr(traducir(x.message)) } finally { setCargando(false) }
  }
  return <div className="login">
    <img src="/logo.webp" alt="Duplex Telecomunicaciones" className="logo" />
    <h1>Órdenes de trabajo</h1>
    <p className="sub">{modo === 'crear' ? 'Crea tu cuenta para solicitar trabajos y seguirlos.' : modo === 'olvido' ? 'Escribe tu correo y te enviamos un enlace.' : 'Entra con tu correo y contraseña.'}</p>
    {err && <div className="err">{err}</div>}{msg && <div className="err">{msg}</div>}
    <form onSubmit={enviar}>
      {modo === 'crear' && <label>Tu nombre<input name="nombre" required autoComplete="name" /></label>}
      <label>Correo<input name="email" type="email" required autoComplete="email" /></label>
      {modo !== 'olvido' && <label>Contraseña<input name="password" type="password" required minLength={8} autoComplete={modo === 'crear' ? 'new-password' : 'current-password'} /></label>}
      <button className="pri" disabled={cargando}>{modo === 'entrar' ? 'Entrar' : modo === 'crear' ? 'Crear cuenta' : 'Enviar enlace'}</button>
    </form>
    <p className="row" style={{ marginTop: 12 }}>
      {modo !== 'entrar' && <button className="lnk" onClick={() => setModo('entrar')}>Ya tengo cuenta</button>}
      {modo !== 'crear' && <button className="lnk" onClick={() => setModo('crear')}>Crear una cuenta</button>}
      {modo !== 'olvido' && <button className="lnk" onClick={() => setModo('olvido')}>Olvidé mi contraseña</button>}
    </p>
  </div>
}
export const traducir = m => /Invalid login/i.test(m) ? 'Correo o contraseña incorrectos.' : /already registered/i.test(m) ? 'Ese correo ya tiene una cuenta.' : /Failed to fetch|NetworkError/i.test(m) ? 'Sin conexión. Inténtalo cuando tengas señal.' : m

const CACHE = 'duplex-ot-cache'
export default function App() {
  const [sesion, setSesion] = useState(undefined)
  const [yo, setYo] = useState(null), [cfg, setCfg] = useState(null)
  const [ordenes, setOrdenes] = useState([]), [tecnicos, setTecnicos] = useState([]), [clientes, setClientes] = useState([])
  const [sel, setSel] = useState(null), [tab, setTab] = useState('ord'), [nueva, setNueva] = useState(null)
  const [err, setErr] = useState(''), [online, setOnline] = useState(navigator.onLine), [tick, setTick] = useState(0)
  const [toast, setToast] = useState('')
  const aviso = useCallback(t => { setToast(t); clearTimeout(aviso.t); aviso.t = setTimeout(() => setToast(''), 3500) }, [])

  useEffect(() => {
    sb.auth.getSession().then(({ data }) => setSesion(data.session))
    const { data } = sb.auth.onAuthStateChange((_e, s) => setSesion(s))
    const on = () => setOnline(true), off = () => setOnline(false)
    addEventListener('online', on); addEventListener('offline', off)
    return () => { data.subscription.unsubscribe(); removeEventListener('online', on); removeEventListener('offline', off) }
  }, [])

  const cargar = useCallback(async () => {
    if (!sesion) return
    try {
      const p = await q(sb.from('perfiles').select('*').eq('id', sesion.user.id).single())
      setYo(p); setCfg(await q(sb.from('config').select('*').single()))
      const [o, t, c] = await Promise.all([
        q(sb.from('ordenes').select('*, cliente:clientes(id,nombre,contacto,celular,direccion,nit), tecnico:perfiles!tecnico_id(id,nombre)').order('creada_en', { ascending: false })),
        q(sb.from('perfiles').select('id,nombre,activo,especialidad,celular').eq('rol', 'tecnico').order('nombre')),
        q(sb.from('clientes').select('*').order('nombre'))
      ])
      setOrdenes(o); setTecnicos(t); setClientes(c); setErr('')
      try { localStorage.setItem(CACHE, JSON.stringify({ yo: p, o, t, c })) } catch { }
    } catch (x) {
      // Sin señal: mostrar lo último que se cargó en este equipo
      try { const k = JSON.parse(localStorage.getItem(CACHE)); if (k && k.yo.id === sesion.user.id) { setYo(k.yo); setOrdenes(k.o); setTecnicos(k.t); setClientes(k.c) } } catch { }
      setErr(traducir(x.message))
    }
    setTick(n => n + 1)
  }, [sesion])

  useEffect(() => { cargar() }, [cargar])
  useEffect(() => { if (online) cargar() }, [online])
  // Cambios en vivo: si otra persona actualiza una orden o escribe en la bitácora, se recarga
  const espera = useRef()
  useEffect(() => {
    if (!sesion) return
    const ch = sb.channel('cambios')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'ordenes' }, () => { clearTimeout(espera.current); espera.current = setTimeout(cargar, 400) })
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'bitacora' }, () => { clearTimeout(espera.current); espera.current = setTimeout(cargar, 400) })
      .subscribe()
    return () => { sb.removeChannel(ch) }
  }, [sesion, cargar])

  const visibles = useMemo(() => ordenes, [ordenes])
  useEffect(() => { if (!visibles.some(o => o.id === sel)) setSel((visibles.find(OPEN) || visibles[0] || {}).id || null) }, [visibles])

  if (sesion === undefined) return <p className="empty" style={{ padding: 24 }}>Cargando…</p>
  if (!sesion) return <Login />
  if (!yo) return <main>{err ? <div className="err">{err}</div> : <p className="empty">Cargando…</p>}</main>

  const rol = yo.rol, o = ordenes.find(x => x.id === sel)
  const pendiente = !yo.activo || (rol === 'cliente' && !yo.cliente_id)
  const ctx = { yo, rol, cfg, setCfg, ordenes, tecnicos, clientes, cargar, aviso, online }
  const T = [['ord', 'Órdenes'], ['cli', 'Clientes'], ['man', 'Mantenimientos'], ['inv', 'Inventario'], ['usu', 'Usuarios y técnicos'], ['cfg', 'Impuestos']]
  const admin = { cli: Clientes, man: Mantenimientos, inv: Inventario, usu: Usuarios, cfg: Impuestos }[tab]

  return <>
    {!online && <div className="off">Sin conexión. Ves lo último cargado; para guardar cambios necesitas señal.</div>}
    <header className="top">
      <div className="brand"><img className="logo" src="/logo.webp" alt="Duplex Telecomunicaciones" /><h1>Órdenes de trabajo</h1></div>
      <div className="ctl"><span className="who">{yo.nombre} · {rol === 'oficina' ? 'Oficina' : rol === 'tecnico' ? 'Técnico' : 'Cliente'}</span><button onClick={() => sb.auth.signOut()}>Salir</button></div>
    </header>
    <main>
      {err && online && <div className="err">{err}</div>}
      {pendiente ? <p className="empty">Tu cuenta está creada. Duplex debe activarla y vincularla a tu empresa; te avisaremos.</p> : <>
        {rol === 'oficina' && <nav className="tabs">{T.map(([v, l]) => <button key={v} aria-pressed={tab === v} onClick={() => setTab(v)}>{l}</button>)}</nav>}
        {rol === 'oficina' && tab !== 'ord' ? React.createElement(admin, { ctx, abrirNueva: setNueva }) :
          <div className="split">
            <div>{rol === 'oficina' ? <ListaOficina ctx={ctx} sel={sel} setSel={setSel} nueva={() => setNueva('')} /> :
              rol === 'tecnico' ? <Agenda ctx={ctx} sel={sel} setSel={setSel} /> :
                <MisTrabajos ctx={ctx} sel={sel} setSel={setSel} nueva={() => setNueva('')} />}</div>
            <div className="det" id="det">{o ? <Detalle key={o.id} o={o} ctx={ctx} tick={tick} /> : <p className="empty">Elige una orden para ver su ficha.</p>}</div>
          </div>}
      </>}
    </main>
    {nueva !== null && <NuevaOrden ctx={ctx} cliente={nueva} cerrar={id => { setNueva(null); if (id) { setTab('ord'); setSel(id) } }} />}
    {toast && <div id="toast" role="status" style={{ display: 'block' }}>{toast}</div>}
  </>
}

function ListaOficina({ ctx, sel, setSel, nueva }) {
  const [F, setF] = useState({ q: '', est: 'abiertas', tec: '', pri: '', hoy: false })
  const A = ctx.ordenes.filter(OPEN), t = addD(0)
  const k = [['abiertas', 'Abiertas', A.length], ['sin', 'Sin técnico', A.filter(o => !o.tecnico_id).length, 1], ['hoy', 'Citas de hoy', A.filter(o => o.cita_fecha === t).length], ['conf', 'Esperan conformidad', A.filter(o => o.estado === 'Terminada').length, 1]]
  const qq = F.q.trim().toLowerCase(), pr = { Alta: 0, Media: 1, Baja: 2 }
  const L = ctx.ordenes.filter(o => (F.est === 'todas' || (F.est === 'abiertas' ? OPEN(o) : o.estado === F.est)) && (!F.tec || (F.tec === 'none' ? !o.tecnico_id : o.tecnico_id === F.tec)) && (!F.pri || o.prioridad === F.pri) && (!F.hoy || o.cita_fecha === t)
    && (!qq || [otn(o), o.titulo, o.tipo, o.direccion, o.cliente?.nombre, o.tecnico?.nombre].join(' ').toLowerCase().includes(qq)))
    .sort((a, b) => OPEN(b) - OPEN(a) || pr[a.prioridad] - pr[b.prioridad] || b.creada_en.localeCompare(a.creada_en))
  const kpi = v => setF({ q: '', est: v === 'conf' ? 'Terminada' : 'abiertas', tec: v === 'sin' ? 'none' : '', pri: '', hoy: v === 'hoy' })
  const sucio = F.q || F.est !== 'abiertas' || F.tec || F.pri || F.hoy
  return <>
    <div className="kpis">{k.map(([v, l, n, hot]) => <button key={v} className={hot && n ? 'hot' : ''} onClick={() => kpi(v)}><span className="num">{n}</span>{l}</button>)}</div>
    <div className="bar"><h2>Órdenes</h2><button className="pri" onClick={nueva}>+ Nueva orden</button></div>
    <div className="filt">
      <input className="q" type="search" placeholder="Buscar por cliente, dirección, n.º…" value={F.q} onChange={e => setF({ ...F, q: e.target.value })} aria-label="Buscar" />
      <select value={F.est} onChange={e => setF({ ...F, est: e.target.value })} aria-label="Estado"><option value="abiertas">Abiertas</option><option value="todas">Todas</option>{EST.map(e => <option key={e}>{e}</option>)}</select>
      <select value={F.tec} onChange={e => setF({ ...F, tec: e.target.value })} aria-label="Técnico"><option value="">Todo técnico</option><option value="none">Sin asignar</option>{ctx.tecnicos.map(x => <option key={x.id} value={x.id}>{x.nombre}</option>)}</select>
      <select value={F.pri} onChange={e => setF({ ...F, pri: e.target.value })} aria-label="Prioridad"><option value="">Toda prioridad</option><option>Alta</option><option>Media</option><option>Baja</option></select>
    </div>
    <p className="note">{L.length} orden{L.length === 1 ? '' : 'es'}. {sucio && <button className="lnk" onClick={() => kpi('abiertas')}>Quitar filtros</button>}</p>
    {L.length ? <table className="stack"><thead><tr><th>N.º</th><th>Trabajo</th><th>Técnico</th><th>Cita</th><th>Estado</th></tr></thead><tbody>
      {L.map(o => <tr key={o.id} tabIndex={0} className={o.id === sel ? 'on' : ''} data-act="sel" onClick={() => setSel(o.id)} onKeyDown={e => e.key === 'Enter' && setSel(o.id)}>
        <td className="id" data-l="N.º">{otn(o)}</td><td data-l="Trabajo">{o.titulo}<span className="sub">{o.cliente?.nombre}{o.prioridad === 'Alta' && <> · <b className="low">Alta</b></>}</span></td>
        <td data-l="Técnico">{o.tecnico ? o.tecnico.nombre : <span className="flag">Sin asignar</span>}</td><td data-l="Cita"><Cita o={o} /></td><td data-l="Estado"><Chip e={o.estado} /></td></tr>)}
    </tbody></table> : <p className="empty">Ninguna orden coincide con los filtros.</p>}
  </>
}

function Agenda({ ctx, sel, setSel }) {
  const A = ctx.ordenes.filter(o => OPEN(o) && o.estado !== 'Terminada').sort((a, b) => ((a.cita_fecha || 'z') + (a.cita_hora || '')).localeCompare((b.cita_fecha || 'z') + (b.cita_hora || '')))
  let last = null; const out = []
  for (const o of A) {
    const g = o.cita_fecha || ''
    if (g !== last) { out.push(<div key={'d' + g} className="day">{g ? fd(g) : 'Sin cita'}</div>); last = g }
    out.push(<div key={o.id} className={'ag' + (o.id === sel ? ' on' : '')} tabIndex={0} onClick={() => setSel(o.id)} onKeyDown={e => e.key === 'Enter' && setSel(o.id)}>
      <div className="num">{o.cita_hora ? hh(o.cita_hora) : '—'}</div>
      <div><b>{o.titulo}</b><span className="sub">{o.cliente?.nombre} · {o.direccion}</span>
        <div className="row" style={{ marginTop: 4 }}><Chip e={o.estado} /><span className={'pr ' + o.prioridad}>{o.prioridad}</span><span className="sub">{otn(o)}</span></div></div></div>)
  }
  return <><div className="bar"><h2>Mi agenda</h2></div>{out.length ? out : <p className="empty">No tienes trabajos pendientes.</p>}</>
}

function MisTrabajos({ ctx, sel, setSel, nueva }) {
  const L = [...ctx.ordenes].sort((a, b) => OPEN(b) - OPEN(a) || b.creada_en.localeCompare(a.creada_en)), wa = ctx.cfg?.whatsapp
  return <>
    <div className="bar"><h2>Mis trabajos</h2><button className="pri" onClick={nueva}>+ Solicitar un trabajo</button></div>
    {wa && <p className="note">¿Dudas? WhatsApp de Duplex: <a href={'https://wa.me/' + wa} target="_blank" rel="noopener">+{wa.slice(0, 3)} {wa.slice(3)}</a></p>}
    {L.length ? L.map(o => <div key={o.id} className={'card' + (o.id === sel ? ' on' : '')} tabIndex={0} onClick={() => setSel(o.id)} onKeyDown={e => e.key === 'Enter' && setSel(o.id)}>
      <div className="row" style={{ justifyContent: 'space-between' }}><b>{o.titulo}</b><Chip e={o.estado} /></div>
      <span className="sub">{otn(o)} · <Cita o={o} /></span><Pasos o={o} />
      {o.cot_estado === 'Enviada' ? <span className="flag">Revisa la cotización</span> : o.estado === 'Terminada' ? <span className="flag">Aprueba el cierre</span> : null}
    </div>) : <p className="empty">Aún no tienes solicitudes.</p>}
  </>
}
