import React, { useState } from 'react'
import { sb, q, TIPOS, addD } from './lib.js'
import { traducir } from './App.jsx'

export default function NuevaOrden({ ctx, cliente, cerrar }) {
  const { rol, yo, clientes, cargar, aviso } = ctx, cl = rol === 'cliente'
  const ini = clientes.find(c => c.id === (cl ? yo.cliente_id : cliente)) || clientes[0] || {}
  const [cid, setCid] = useState(ini.id || ''), [dir, setDir] = useState(ini.direccion || ''), [err, setErr] = useState(''), [ocupado, setOcupado] = useState(false)
  async function enviar(e) {
    e.preventDefault(); setErr(''); setOcupado(true)
    const f = new FormData(e.target), g = k => (f.get(k) || '').toString().trim()
    try {
      const fila = { cliente_id: cl ? yo.cliente_id : cid, titulo: g('tit'), tipo: g('tipo'), prioridad: g('pri') || 'Media', direccion: dir, descripcion: g('desc'), creada_por: yo.id }
      if (g('f')) Object.assign(fila, { cita_fecha: g('f'), cita_hora: g('h') || '09:00', cita_confirmada: !cl })
      const o = await q(sb.from('ordenes').insert(fila).select('id,numero').single())
      await q(sb.from('bitacora').insert({ orden_id: o.id, autor: yo.id, autor_nombre: cl ? (clientes.find(c => c.id === yo.cliente_id)?.nombre || yo.nombre) : 'Oficina', texto: cl ? 'Solicitud creada' : 'Orden creada' }))
      await cargar(); aviso(`OT-${o.numero} creada`); cerrar(o.id)
    } catch (x) { setErr(traducir(x.message)) } finally { setOcupado(false) }
  }
  return <div className="modal"><div><form className="vb" onSubmit={enviar}>
    <h2>{cl ? 'Solicitar un trabajo' : 'Nueva orden de trabajo'}</h2>
    {err && <div className="err">{err}</div>}
    {!cl && <label>Cliente<select value={cid} required onChange={e => { setCid(e.target.value); setDir(clientes.find(c => c.id === e.target.value)?.direccion || '') }}>
      {clientes.map(c => <option key={c.id} value={c.id}>{c.nombre}</option>)}</select></label>}
    {!cl && !clientes.length && <p className="note">Primero crea un cliente en la pestaña Clientes.</p>}
    <label>¿Qué necesitas?<input name="tit" required placeholder="Ej.: Instalar 4 puntos de red en recepción" /></label>
    <div className="g2"><label>Tipo de trabajo<select name="tipo">{TIPOS.map(t => <option key={t}>{t}</option>)}</select></label>
      <label>{cl ? '¿Es urgente?' : 'Prioridad'}<select name="pri"><option>Media</option><option>Alta</option><option>Baja</option></select></label></div>
    <label>Dirección del trabajo (Santa Cruz)<input value={dir} onChange={e => setDir(e.target.value)} required placeholder="Ej.: 3er anillo, Av. Alemana" /></label>
    <label>Detalle<textarea name="desc" placeholder="Describe el problema o lo que se necesita" /></label>
    <div className="g2"><label>Fecha preferida (opcional)<input type="date" name="f" min={addD(0)} /></label><label>Hora preferida<input type="time" name="h" defaultValue="09:00" /></label></div>
    <div className="row"><button className="pri" disabled={ocupado}>{cl ? 'Enviar solicitud' : 'Crear orden'}</button><button type="button" onClick={() => cerrar(null)}>Cancelar</button></div>
  </form></div></div>
}
