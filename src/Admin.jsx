import React, { useCallback, useEffect, useState } from 'react'
import { sb, q, OPEN, fd, hh, bs, addD } from './lib.js'
import { traducir } from './App.jsx'

// Ejecuta una acción con aviso de error
const usarAccion = aviso => async (fn, ok) => { try { await fn(); if (ok) aviso(ok); return true } catch (x) { aviso(traducir(x.message)); return false } }
const val = (f, k) => (f.get(k) || '').toString().trim()

export function Clientes({ ctx, abrirNueva }) {
  const { clientes, ordenes, cargar, aviso } = ctx, hacer = usarAccion(aviso)
  const [ed, setEd] = useState(null)   // null = nuevo; objeto = editando
  async function guardar(e) {
    e.preventDefault(); const f = new FormData(e.target)
    const d = { nombre: val(f, 'nombre'), nit: val(f, 'nit') || null, contacto: val(f, 'contacto'), celular: val(f, 'celular'), correo: val(f, 'correo'), direccion: val(f, 'direccion') }
    if (await hacer(() => q(ed ? sb.from('clientes').update(d).eq('id', ed.id) : sb.from('clientes').insert(d)), ed ? 'Cliente actualizado' : `${d.nombre} creado`)) { setEd(null); e.target.reset(); cargar() }
  }
  const E = ed || {}
  return <>
    <div className="bar"><h2>Clientes</h2></div>
    <p className="note">{clientes.length} cliente{clientes.length === 1 ? '' : 's'}. El celular se usa para avisarles por WhatsApp. Para que un cliente entre a la app, crea su cuenta y vincúlala en «Usuarios y técnicos».</p>
    <table className="stack"><thead><tr><th>Cliente</th><th>Contacto</th><th>Dirección</th><th className="r">Órdenes</th><th></th></tr></thead><tbody>
      {clientes.map(c => { const O = ordenes.filter(o => o.cliente_id === c.id), a = O.filter(OPEN).length
        return <tr key={c.id} className={ed?.id === c.id ? 'on' : ''}><td data-l="Cliente"><b>{c.nombre}</b>{c.nit && <span className="sub">NIT {c.nit}</span>}</td>
          <td data-l="Contacto">{c.contacto || '—'}{c.celular && <span className="sub nw">{c.celular}</span>}{c.correo && <span className="sub">{c.correo}</span>}</td><td data-l="Dirección">{c.direccion || '—'}</td>
          <td className="r nw" data-l="Órdenes">{a} abierta{a === 1 ? '' : 's'}<span className="sub">{O.length} en total</span></td>
          <td><div className="row" style={{ justifyContent: 'flex-end' }}><button onClick={() => { setEd(c); setTimeout(() => document.getElementById('clibox')?.scrollIntoView({ behavior: 'smooth' })) }}>Editar</button><button onClick={() => abrirNueva(c.id)}>Nueva orden</button></div></td></tr> })}
    </tbody></table>
    <form className="box" id="clibox" key={E.id || 'nuevo'} onSubmit={guardar}><h3>{ed ? `Editar cliente: ${ed.nombre}` : 'Nuevo cliente'}</h3><div className="g4">
      <label>Nombre o razón social *<input name="nombre" required defaultValue={E.nombre} /></label><label>NIT o CI<input name="nit" defaultValue={E.nit || ''} inputMode="numeric" /></label>
      <label>Persona de contacto<input name="contacto" defaultValue={E.contacto} placeholder="Nombre y cargo" /></label><label>Celular (WhatsApp)<input name="celular" defaultValue={E.celular} inputMode="tel" placeholder="Ej.: 7xxxxxxx" /></label>
      <label>Correo<input name="correo" type="email" defaultValue={E.correo} /></label><label>Dirección principal (Santa Cruz)<input name="direccion" defaultValue={E.direccion} /></label></div>
      <div className="row"><button className="dk">{ed ? 'Guardar cambios' : 'Crear cliente'}</button>{ed && <button type="button" onClick={() => setEd(null)}>Cancelar edición</button>}</div></form>
  </>
}

export function Usuarios({ ctx }) {
  const { clientes, aviso, cargar, yo } = ctx, hacer = usarAccion(aviso)
  const [lista, setLista] = useState([])
  const leer = useCallback(async () => { try { setLista(await q(sb.from('perfiles').select('*').order('nombre'))) } catch (x) { aviso(traducir(x.message)) } }, [])
  useEffect(() => { leer() }, [leer])
  const cambiar = (p, d) => hacer(() => q(sb.from('perfiles').update(d).eq('id', p.id))).then(ok => ok && (leer(), cargar()))
  const pend = lista.filter(p => p.rol === 'cliente' && !p.cliente_id)
  return <>
    <div className="bar"><h2>Usuarios y técnicos</h2></div>
    <p className="note">Cada persona crea su cuenta desde la pantalla de entrada con su correo. Aquí le das su rol: a los técnicos, «Técnico»; a los clientes, vincúlalos con su empresa. Desactiva a quien ya no trabaje con Duplex; su historial se conserva.</p>
    {pend.length > 0 && <div className="err">{pend.length} cuenta{pend.length > 1 ? 's' : ''} nueva{pend.length > 1 ? 's' : ''} esperando que la vincules.</div>}
    <table className="stack"><thead><tr><th>Nombre</th><th>Rol</th><th>Empresa (clientes)</th><th>Especialidad y celular (técnicos)</th><th>Activo</th></tr></thead><tbody>
      {lista.map(p => <tr key={p.id}>
        <td data-l="Nombre"><input defaultValue={p.nombre} aria-label="Nombre" onBlur={e => e.target.value !== p.nombre && cambiar(p, { nombre: e.target.value })} /></td>
        <td data-l="Rol"><select value={p.rol} disabled={p.id === yo.id} onChange={e => cambiar(p, { rol: e.target.value })}><option value="cliente">Cliente</option><option value="tecnico">Técnico</option><option value="oficina">Oficina</option></select></td>
        <td data-l="Empresa">{p.rol === 'cliente' ? <select value={p.cliente_id || ''} onChange={e => cambiar(p, { cliente_id: e.target.value || null })}><option value="">Sin vincular</option>{clientes.map(c => <option key={c.id} value={c.id}>{c.nombre}</option>)}</select> : '—'}</td>
        <td data-l="Técnico">{p.rol === 'tecnico' ? <div className="g2" style={{ margin: 0 }}><input defaultValue={p.especialidad || ''} placeholder="Especialidad" aria-label="Especialidad" onBlur={e => e.target.value !== (p.especialidad || '') && cambiar(p, { especialidad: e.target.value })} />
          <input defaultValue={p.celular || ''} placeholder="Celular" aria-label="Celular" inputMode="tel" onBlur={e => e.target.value !== (p.celular || '') && cambiar(p, { celular: e.target.value })} /></div> : '—'}</td>
        <td data-l="Activo"><input type="checkbox" checked={p.activo} disabled={p.id === yo.id} onChange={e => cambiar(p, { activo: e.target.checked })} aria-label="Activo" /></td></tr>)}
    </tbody></table>
  </>
}

export function Inventario({ ctx }) {
  const { aviso } = ctx, hacer = usarAccion(aviso)
  const [lista, setLista] = useState([]), [ing, setIng] = useState({})
  const leer = useCallback(async () => { try { setLista(await q(sb.from('materiales').select('*').order('nombre'))) } catch (x) { aviso(traducir(x.message)) } }, [])
  useEffect(() => { leer() }, [leer])
  async function nuevo(e) {
    e.preventDefault(); const f = new FormData(e.target)
    if (await hacer(() => q(sb.from('materiales').insert({ codigo: val(f, 'codigo') || null, nombre: val(f, 'nombre'), unidad: val(f, 'unidad'), stock: +val(f, 'stock') || 0, minimo: +val(f, 'minimo') || 0 })), 'Material agregado')) { e.target.reset(); leer() }
  }
  const sumar = m => { const n = +ing[m.id]; if (!(n > 0)) return; hacer(() => q(sb.from('materiales').update({ stock: +m.stock + n }).eq('id', m.id)), `+${n} ${m.unidad} de ${m.nombre}`).then(ok => ok && (setIng({ ...ing, [m.id]: '' }), leer())) }
  return <>
    <div className="bar"><h2>Inventario de materiales</h2></div>
    <p className="note">Un solo almacén. Lo que se saca para una orden se descuenta de aquí; lo comprado para un trabajo no, pero el sobrante puede entrar al almacén. En naranja, lo que está bajo el mínimo.</p>
    <table className="stack"><thead><tr><th>Código</th><th>Material</th><th className="r">Stock</th><th className="r">Mínimo</th><th>Ingreso</th></tr></thead><tbody>
      {lista.map(m => <tr key={m.id}><td className="id" data-l="Código">{m.codigo || '—'}</td><td data-l="Material">{m.nombre}</td><td className={'r nw' + (+m.stock < +m.minimo ? ' low' : '')} data-l="Stock">{+m.stock} {m.unidad}</td><td className="r nw" data-l="Mínimo">{+m.minimo} {m.unidad}</td>
        <td data-l="Ingreso"><div className="row" style={{ flexWrap: 'nowrap' }}><input type="number" min="1" style={{ width: '6em' }} placeholder="Cant." aria-label="Cantidad que ingresa" value={ing[m.id] || ''} onChange={e => setIng({ ...ing, [m.id]: e.target.value })} /><button onClick={() => sumar(m)}>Sumar</button></div></td></tr>)}
    </tbody></table>
    {!lista.length && <p className="empty">Aún no hay materiales.</p>}
    <form className="box" onSubmit={nuevo}><h3>Nuevo material</h3><div className="g4"><label>Código<input name="codigo" /></label><label>Nombre *<input name="nombre" required /></label>
      <label>Unidad<select name="unidad"><option value="pza">pieza</option><option value="m">metro</option><option value="rollo">rollo</option><option value="caja">caja</option></select></label>
      <label>Stock inicial<input name="stock" type="number" min="0" defaultValue="0" /></label><label>Mínimo<input name="minimo" type="number" min="0" defaultValue="0" /></label></div><button className="dk">Agregar material</button></form>
  </>
}

export function Mantenimientos({ ctx }) {
  const { clientes, tecnicos, aviso, cargar } = ctx, hacer = usarAccion(aviso)
  const [lista, setLista] = useState([])
  const leer = useCallback(async () => { try { setLista(await q(sb.from('planes').select('*, cliente:clientes(nombre), tecnico:perfiles(nombre)').order('proxima'))) } catch (x) { aviso(traducir(x.message)) } }, [])
  useEffect(() => { leer() }, [leer])
  async function nuevo(e) {
    e.preventDefault(); const f = new FormData(e.target)
    const d = { cliente_id: val(f, 'cliente'), tarea: val(f, 'tarea'), frecuencia_meses: +val(f, 'frec'), proxima: val(f, 'prox'), hora: val(f, 'hora') || '09:00', tecnico_id: val(f, 'tec') || null, precio: +val(f, 'precio') || 0 }
    if (await hacer(() => q(sb.from('planes').insert(d)), 'Plan agregado')) { e.target.reset(); leer() }
  }
  const t = addD(0)
  return <>
    <div className="bar"><h2>Mantenimientos programados</h2></div>
    <p className="note">Visitas fijas por contrato. Cuando se acerca una visita, el plan se marca y tú creas la orden con «Generar orden»; la próxima fecha avanza sola.</p>
    {lista.length ? <table className="stack"><thead><tr><th>Cliente y tarea</th><th>Cada</th><th>Próxima visita</th><th>Técnico</th><th className="r">Precio</th><th></th></tr></thead><tbody>
      {lista.map(p => <tr key={p.id}><td data-l="Cliente"><b>{p.cliente?.nombre}</b><span className="sub">{p.tarea}</span></td><td className="nw" data-l="Cada">{p.frecuencia_meses} {p.frecuencia_meses === 1 ? 'mes' : 'meses'}</td>
        <td className="nw" data-l="Próxima">{fd(p.proxima)} · {hh(p.hora)} {p.proxima < t ? <span className="flag">Vencida</span> : p.proxima <= addD(7) ? <span className="flag">Esta semana</span> : null}</td>
        <td data-l="Técnico">{p.tecnico?.nombre || '—'}</td><td className="r nw" data-l="Precio">{bs(p.precio)}</td>
        <td><div className="row" style={{ justifyContent: 'flex-end' }}><button className={p.proxima <= addD(7) ? 'pri' : ''} onClick={() => hacer(async () => { const n = await q(sb.rpc('plan_generar', { p: p.id })); aviso(`OT-${n} creada`) }).then(ok => ok && (leer(), cargar()))}>Generar orden</button>
          <button className="lnk" onClick={() => hacer(() => q(sb.from('planes').delete().eq('id', p.id)), 'Plan quitado').then(ok => ok && leer())}>Quitar</button></div></td></tr>)}
    </tbody></table> : <p className="empty">No hay planes.</p>}
    <form className="box" onSubmit={nuevo}><h3>Nuevo plan de mantenimiento</h3><div className="g4">
      <label>Cliente<select name="cliente" required>{clientes.map(c => <option key={c.id} value={c.id}>{c.nombre}</option>)}</select></label><label>Tarea *<input name="tarea" required placeholder="Ej.: Mantenimiento de UPS" /></label>
      <label>Cada<select name="frec" defaultValue="3"><option value="1">1 mes</option><option value="2">2 meses</option><option value="3">3 meses</option><option value="6">6 meses</option><option value="12">12 meses</option></select></label>
      <label>Primera visita<input type="date" name="prox" required defaultValue={addD(7)} /></label><label>Hora<input type="time" name="hora" defaultValue="09:00" /></label>
      <label>Técnico<select name="tec"><option value="">Sin asignar</option>{tecnicos.filter(x => x.activo).map(x => <option key={x.id} value={x.id}>{x.nombre}</option>)}</select></label>
      <label>Precio por visita (Bs, sin impuestos)<input type="number" min="0" name="precio" defaultValue="0" /></label></div><button className="dk">Agregar plan</button></form>
  </>
}

export function Impuestos({ ctx }) {
  const { cfg, setCfg, aviso } = ctx, hacer = usarAccion(aviso)
  async function guardar(e) {
    e.preventDefault(); const f = new FormData(e.target)
    const d = { iva: +val(f, 'iva') || 0, it: +val(f, 'it') || 0, dias_cierre: +val(f, 'dias') || 10, whatsapp: val(f, 'wa').replace(/\D/g, '') }
    if (await hacer(() => q(sb.from('config').update(d).eq('id', 1)), 'Configuración guardada')) setCfg({ ...cfg, ...d })
  }
  return <><div className="bar"><h2>Impuestos y ajustes</h2></div>
    <p className="note">El IVA y el IT se suman al subtotal y se muestran desglosados; en cada cotización puedes quitarlos. Revisa las tasas con tu contador.</p>
    <form onSubmit={guardar} style={{ maxWidth: 640 }}><div className="g4">
      <label>IVA (%)<input name="iva" type="number" step="0.01" defaultValue={cfg?.iva} /></label><label>IT (%)<input name="it" type="number" step="0.01" defaultValue={cfg?.it} /></label>
      <label>Cierre automático (días)<input name="dias" type="number" min="1" defaultValue={cfg?.dias_cierre} /></label><label>WhatsApp de Duplex (con 591)<input name="wa" defaultValue={cfg?.whatsapp} /></label></div>
      <button className="dk">Guardar</button></form></>
}
