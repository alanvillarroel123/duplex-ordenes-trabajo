import React, { useCallback, useEffect, useState } from 'react'
import { sb, q, EST, OPEN, dstr, fd, flong, fts, hh, bs, otn, addD, waNum, totales, achicar } from './lib.js'
import { Chip, Cita, Pasos, traducir } from './App.jsx'

const ESTC = { Borrador: 'En preparación', Enviada: 'Enviada · esperando respuesta del cliente', Aprobada: 'Aprobada por el cliente', Rechazada: 'Rechazada por el cliente' }

export default function Detalle({ o, ctx, tick }) {
  const { rol, cfg, tecnicos, cargar, aviso, yo } = ctx
  const [items, setItems] = useState([]), [fotos, setFotos] = useState([]), [log, setLog] = useState([]), [mats, setMats] = useState([]), [inv, setInv] = useState([])
  const [edit, setEdit] = useState(null)   // ítems de cotización en edición (oficina)
  const [nota, setNota] = useState(''), [inf, setInf] = useState(o.informe || ''), [ver, setVer] = useState(null), [rep, setRep] = useState(false), [ocupado, setOcupado] = useState(false)
  const open = OPEN(o), c = o.cliente || {}

  const sub = useCallback(async () => {
    try {
      const [it, ft, lg, om] = await Promise.all([
        q(sb.from('cotizacion_items').select('*').eq('orden_id', o.id).order('posicion')),
        q(sb.from('fotos').select('*').eq('orden_id', o.id).order('creado_en')),
        q(sb.from('bitacora').select('*').eq('orden_id', o.id).order('creado_en', { ascending: false })),
        rol === 'cliente' ? Promise.resolve([]) : q(sb.from('orden_materiales').select('*, material:materiales(nombre,unidad)').eq('orden_id', o.id).order('creado_en'))
      ])
      setItems(it); setLog(lg); setMats(om)
      if (ft.length) {
        const urls = await q(sb.storage.from('fotos').createSignedUrls(ft.map(f => f.ruta), 3600))
        setFotos(ft.map((f, i) => ({ ...f, url: urls[i]?.signedUrl })))
      } else setFotos([])
      if (rol !== 'cliente') setInv(await q(sb.from('materiales').select('*').order('nombre')))
    } catch (x) { aviso(traducir(x.message)) }
  }, [o.id, rol])
  useEffect(() => { sub() }, [sub, tick])
  useEffect(() => { setInf(o.informe || '') }, [o.informe])

  // Ejecuta una acción, muestra el error si falla y recarga
  async function hacer(fn, ok) {
    if (ocupado) return; setOcupado(true)
    try { await fn(); if (ok) aviso(ok); await cargar(); await sub() } catch (x) { aviso(traducir(x.message)) } finally { setOcupado(false) }
  }
  const anotar = t => q(sb.from('bitacora').insert({ orden_id: o.id, autor: yo.id, autor_nombre: rol === 'oficina' ? 'Oficina' : rol === 'cliente' ? (c.nombre || yo.nombre) : yo.nombre, texto: t }))
  const upd = campos => q(sb.from('ordenes').update(campos).eq('id', o.id))

  // ── Oficina ──
  const asignar = id => hacer(async () => {
    await upd({ tecnico_id: id || null, ...(id && o.estado === 'Aprobada' && o.cita_confirmada ? { estado: 'Agendada' } : {}) })
    await anotar(id ? 'Asignada a ' + tecnicos.find(t => t.id === id)?.nombre : 'Sin técnico asignado')
  })
  const cambiarEstado = e => hacer(() => upd({ estado: e }))
  const guardarCita = (f, h) => hacer(async () => {
    if (!f || !h) throw new Error('Elige fecha y hora')
    if (rol === 'oficina') {
      await upd({ cita_fecha: f, cita_hora: h, cita_confirmada: true, ...(o.estado === 'Aprobada' && o.tecnico_id ? { estado: 'Agendada' } : {}) })
      await anotar(`Cita confirmada: ${fd(f)} ${h}`)
    } else await q(sb.rpc('ot_proponer_cita', { o: o.id, f, h }))
  }, rol === 'oficina' ? 'Cita guardada' : 'Horario propuesto')
  async function guardarItems(lista) {
    await q(sb.from('cotizacion_items').delete().eq('orden_id', o.id))
    const filas = lista.filter(i => i.descripcion || +i.precio).map((i, k) => ({ orden_id: o.id, posicion: k, descripcion: i.descripcion, cantidad: +i.cantidad || 0, precio: +i.precio || 0 }))
    if (filas.length) await q(sb.from('cotizacion_items').insert(filas))
    return filas
  }
  const enviarCot = () => hacer(async () => {
    const f = await guardarItems(edit || items); if (!f.length) throw new Error('Agrega al menos un ítem')
    await upd({ cot_estado: 'Enviada', ...(o.estado === 'Nueva' ? { estado: 'Cotizada' } : {}) })
    await anotar(`Cotización enviada al cliente: ${bs(totales(f, o.cot_sin_impuestos, cfg).t)} ${o.cot_sin_impuestos ? 'sin impuestos' : 'con IVA e IT'}`); setEdit(null)
  }, 'Cotización enviada')

  // ── Todos ──
  const subirFotos = files => hacer(async () => {
    const fs = [...files].slice(0, 6)
    for (const f of fs) {
      const b = await achicar(f), ruta = `${o.id}/${crypto.randomUUID()}.jpg`
      await q(sb.storage.from('fotos').upload(ruta, b, { contentType: 'image/jpeg' }))
      await q(sb.from('fotos').insert({ orden_id: o.id, ruta, subido_por: yo.id }))
    }
    if (fs.length) await anotar(`Subió ${fs.length} foto${fs.length > 1 ? 's' : ''}`)
  }, 'Fotos subidas')
  const enviarNota = () => nota.trim() && hacer(async () => { await anotar(nota.trim()); setNota('') })

  const cotEditable = rol === 'oficina' && open && !['Aprobada', 'Enviada'].includes(o.cot_estado)
  const lista = edit || items, T = totales(lista, o.cot_sin_impuestos, cfg)
  const waTxt = `Duplex Telecomunicaciones\nOrden ${otn(o)}: ${o.titulo}\nEstado: ${o.estado}` + (o.cita_fecha ? `\nVisita: ${flong(o.cita_fecha)}, ${hh(o.cita_hora)}` : '') + (o.tecnico ? `\nTécnico: ${o.tecnico.nombre}` : '')
  const waHref = rol === 'cliente' ? `https://wa.me/${cfg?.whatsapp || ''}?text=${encodeURIComponent(`Hola Duplex, consulta sobre la orden ${otn(o)}: ${o.titulo}`)}` : `https://wa.me/${waNum(c.celular)}?text=${encodeURIComponent(waTxt)}`
  const cierre = o.terminada_en ? fd(dstr(new Date(new Date(o.terminada_en).getTime() + (cfg?.dias_cierre || 10) * 864e5))) : ''

  return <>
    <div className="hd"><span className="sub">{otn(o)} · {o.tipo}</span><h2>{o.titulo}</h2>
      <div className="row" style={{ marginTop: 8 }}><Chip e={o.estado} /><span className={'pr ' + o.prioridad}>Prioridad {o.prioridad}</span></div><Pasos o={o} />
      <div className="row" style={{ marginTop: 10 }}>
        <a className="btn wa" href={waHref} target="_blank" rel="noopener">{rol === 'cliente' ? 'Escribir a Duplex por WhatsApp' : 'Avisar por WhatsApp'}</a>
        {['Terminada', 'Cerrada'].includes(o.estado) && <button onClick={() => setRep(true)}>Ver informe</button>}
      </div></div>
    <dl><dt>Cliente</dt><dd>{c.nombre}</dd><dt>Contacto</dt><dd>{c.contacto || '—'}{c.celular && ` · ${c.celular}`}</dd><dt>Dirección</dt><dd>{o.direccion}</dd>
      <dt>Técnico</dt><dd>{o.tecnico?.nombre || 'Sin asignar'}</dd><dt>Cita</dt><dd><Cita o={o} /></dd><dt>Solicitada</dt><dd>{fts(o.creada_en)}</dd><dt>Descripción</dt><dd>{o.descripcion || '—'}</dd></dl>

    {rol === 'oficina' && open && <CitaForm o={o} oficina guardar={guardarCita}>
      <label>Técnico<select value={o.tecnico_id || ''} onChange={e => asignar(e.target.value)}><option value="">Sin asignar</option>{tecnicos.filter(t => t.activo || t.id === o.tecnico_id).map(t => <option key={t.id} value={t.id}>{t.nombre}</option>)}</select></label>
      <label>Estado<select value={o.estado} onChange={e => cambiarEstado(e.target.value)}>{EST.map(e => <option key={e}>{e}</option>)}</select></label>
    </CitaForm>}
    {rol === 'tecnico' && open && (['Aprobada', 'Agendada', 'En pausa', 'En curso'].includes(o.estado)) && <div className="sec"><h3>Acciones</h3><div className="row">
      {['Aprobada', 'Agendada', 'En pausa'].includes(o.estado) && <button className="pri" onClick={() => hacer(() => q(sb.rpc('ot_iniciar', { o: o.id })))}>Iniciar trabajo</button>}
      {o.estado === 'En curso' && <button onClick={() => hacer(async () => { await q(sb.rpc('ot_pausar', { o: o.id, motivo: nota.trim() })); setNota('') })}>Pausar (escribe el motivo en la bitácora)</button>}
    </div></div>}
    {rol === 'cliente' && open && !o.cita_fecha && !['En curso', 'Terminada'].includes(o.estado) && <CitaForm o={o} guardar={guardarCita} />}

    {!(rol === 'cliente' && o.cot_estado === 'Borrador') ? <div className="sec"><h3>Cotización · <span style={{ fontWeight: 600, color: 'var(--mut)' }}>{ESTC[o.cot_estado]}</span></h3>
      {lista.length || cotEditable ? <table className="cot"><thead><tr><th>Descripción</th><th>Cant.</th><th>P. unit.</th><th>Importe</th></tr></thead><tbody>
        {lista.map((i, k) => cotEditable ? <tr key={k}>
          <td><input value={i.descripcion} aria-label="Descripción" onChange={e => setEdit(lista.map((x, j) => j === k ? { ...x, descripcion: e.target.value } : x))} /></td>
          <td><input className="q" type="number" min="0" value={i.cantidad} aria-label="Cantidad" onChange={e => setEdit(lista.map((x, j) => j === k ? { ...x, cantidad: e.target.value } : x))} /></td>
          <td><input className="p" type="number" min="0" step="0.01" value={i.precio} aria-label="Precio unitario" onChange={e => setEdit(lista.map((x, j) => j === k ? { ...x, precio: e.target.value } : x))} /></td>
          <td>{bs(i.cantidad * i.precio)} <button className="lnk" aria-label="Quitar ítem" onClick={() => setEdit(lista.filter((_, j) => j !== k))}>×</button></td></tr>
          : <tr key={k}><td>{i.descripcion}</td><td>{+i.cantidad}</td><td>{bs(i.precio)}</td><td>{bs(i.cantidad * i.precio)}</td></tr>)}
        {o.cot_sin_impuestos ? <tr className="sm f"><td colSpan={4}>Precio sin IVA ni IT</td></tr> : <>
          <tr className="sm f"><td>Subtotal</td><td /><td /><td>{bs(T.s)}</td></tr><tr className="sm"><td>IVA {+cfg?.iva}%</td><td /><td /><td>{bs(T.iva)}</td></tr><tr className="sm"><td>IT {+cfg?.it}%</td><td /><td /><td>{bs(T.it)}</td></tr></>}
        <tr className="tot"><td>Total</td><td /><td /><td>{bs(T.t)}</td></tr></tbody></table> : <p className="sub">Sin ítems todavía.</p>}
      {cotEditable && <>
        <label className="row" style={{ margin: '6px 0 12px', color: 'var(--ink)' }}><input type="checkbox" checked={o.cot_sin_impuestos} onChange={e => hacer(async () => { await upd({ cot_sin_impuestos: e.target.checked }); await anotar(e.target.checked ? 'Cotización sin impuestos' : 'Cotización con IVA e IT') })} /> Quitar IVA e IT de esta cotización</label>
        <div className="row"><button onClick={() => setEdit([...lista, { descripcion: '', cantidad: 1, precio: 0 }])}>+ Agregar ítem</button>
          {!lista.some(i => /relevamiento/i.test(i.descripcion)) && <button onClick={() => setEdit([{ descripcion: 'Visita de relevamiento', cantidad: 1, precio: 0 }, ...lista])}>+ Visita de relevamiento</button>}
          {edit && <button className="dk" onClick={() => hacer(async () => { await guardarItems(edit); setEdit(null) }, 'Cotización guardada')}>Guardar borrador</button>}
          {lista.length > 0 && <button className="pri" onClick={enviarCot}>Enviar al cliente</button>}</div></>}
      {rol === 'cliente' && o.cot_estado === 'Enviada' && <><div className="row"><button className="pri" onClick={() => hacer(() => q(sb.rpc('ot_responder_cotizacion', { o: o.id, aprobar: true })), 'Cotización aprobada')}>Aprobar cotización</button>
        <button onClick={() => hacer(() => q(sb.rpc('ot_responder_cotizacion', { o: o.id, aprobar: false })))}>Rechazar</button></div><p className="note">Si la rechazas, cuéntanos el motivo en los mensajes de abajo.</p></>}
      {rol === 'oficina' && o.cot_estado === 'Enviada' && open && <button className="lnk" onClick={() => hacer(async () => { await upd({ cot_estado: 'Borrador' }); await anotar('Cotización retirada para editar') })}>Retirar y editar</button>}
    </div> : <div className="sec"><h3>Cotización</h3><p className="sub">Estamos preparando tu cotización.</p></div>}

    {rol !== 'cliente' && <Materiales o={o} mats={mats} inv={inv} rol={rol} hacer={hacer} anotar={anotar} />}

    <div className="sec"><h3>Fotos del trabajo</h3>
      {fotos.length ? <div className="fotos">{fotos.map(f => <button key={f.id} onClick={() => setVer(f)}><img src={f.url} alt="Foto del trabajo" loading="lazy" /><span>{fts(f.creado_en)}</span></button>)}</div> : <p className="sub">Aún no hay fotos.</p>}
      {open && <label className="up">+ Subir fotos<input type="file" accept="image/*" multiple onChange={e => subirFotos(e.target.files)} /></label>}
    </div>

    {(o.informe || (rol === 'tecnico' && ['En curso', 'En pausa'].includes(o.estado)) || (rol === 'oficina' && open) || (rol === 'cliente' && o.estado === 'Terminada')) && <div className="sec"><h3>Informe y cierre</h3>
      {rol === 'tecnico' && ['En curso', 'En pausa'].includes(o.estado) ? <>
        <label>Informe del trabajo realizado<textarea value={inf} onChange={e => setInf(e.target.value)} placeholder="Qué se hizo, pruebas, recomendaciones…" /></label>
        <p className="row" style={{ marginTop: 10 }}><button className="pri" onClick={() => hacer(() => q(sb.rpc('ot_terminar', { o: o.id, texto_informe: inf })), 'Trabajo terminado')}>Terminar trabajo</button></p></>
        : rol === 'oficina' && open ? <>
          <label>Informe para el cliente<textarea value={inf} onChange={e => setInf(e.target.value)} placeholder="Lo carga el técnico al terminar; aquí puedes corregirlo" /></label>
          <p className="row" style={{ marginTop: 10 }}><button className="dk" onClick={() => hacer(async () => { await upd({ informe: inf }); await anotar('Informe actualizado') }, 'Informe guardado')}>Guardar informe</button>
            <button onClick={() => hacer(() => upd({ estado: 'Cancelada' }))}>Cancelar orden</button></p>
          {o.estado === 'Terminada' && <p className="note">El cierre lo aprueba el cliente. Si no responde, se cierra sola el {cierre}.</p>}</>
          : o.informe && <div className="inf">{o.informe}</div>}
      {rol === 'cliente' && o.estado === 'Terminada' && <><p className="row" style={{ marginTop: 10 }}>
        <button className="pri" onClick={() => hacer(() => q(sb.rpc('ot_conformidad', { o: o.id, conforme: true, comentario: nota.trim() || null })), 'Gracias. La orden quedó cerrada.')}>Aprobar y cerrar</button>
        <button onClick={() => hacer(async () => { await q(sb.rpc('ot_conformidad', { o: o.id, conforme: false, comentario: nota.trim() || null })); setNota('') })}>Algo quedó pendiente</button></p>
        <p className="note">Si algo quedó pendiente, escríbelo primero abajo. Si no respondes, la orden se cierra sola el {cierre}.</p></>}
      {o.estado === 'Cerrada' && <p className="note">{o.conformidad ? 'Cierre aprobado por el cliente.' : o.cerrada_auto ? `Cerrada sola: ${cfg?.dias_cierre} días sin respuesta del cliente.` : ''}</p>}
    </div>}

    <div className="sec"><h3>{rol === 'cliente' ? 'Seguimiento y mensajes' : 'Bitácora'}</h3>
      <ul className="log">{log.map(l => <li key={l.id}><b>{l.autor_nombre}</b> · {l.texto}<time>{fts(l.creado_en)}</time></li>)}</ul>
      <label>{rol === 'cliente' ? 'Escribir un mensaje' : 'Agregar una nota'}<textarea value={nota} onChange={e => setNota(e.target.value)} /></label>
      <p><button className="dk" onClick={enviarNota}>{rol === 'cliente' ? 'Enviar mensaje' : 'Agregar a la bitácora'}</button></p></div>

    {ver && <div className="modal" onClick={() => setVer(null)}><div><div className="vb"><img src={ver.url} alt="Foto del trabajo" style={{ width: '100%' }} /><button onClick={() => setVer(null)}>Cerrar</button></div></div></div>}
    {rep && <div className="modal"><div><div className="vb">
      <div className="paper"><div className="ph"><img src="/logo.webp" alt="Duplex" /><div><h2>Informe de trabajo</h2><b>{otn(o)}</b><span className="sub">{o.estado === 'Cerrada' ? 'Cerrada' : 'Pendiente de aprobación del cliente'}</span></div></div>
        <dl><dt>Cliente</dt><dd>{c.nombre}{c.nit && ` · NIT ${c.nit}`}{c.contacto && ` · ${c.contacto}`}</dd><dt>Dirección</dt><dd>{o.direccion}</dd><dt>Trabajo</dt><dd>{o.titulo} ({o.tipo})</dd>
          <dt>Fecha de visita</dt><dd>{o.cita_fecha ? `${flong(o.cita_fecha)}, ${hh(o.cita_hora)}` : '—'}</dd><dt>Técnico</dt><dd>{o.tecnico?.nombre || '—'}</dd></dl>
        <h3 style={{ color: '#18284b' }}>Trabajo realizado</h3><p style={{ whiteSpace: 'pre-wrap' }}>{o.informe || '—'}</p>
        {mats.length > 0 && <><h3 style={{ color: '#18284b' }}>Materiales</h3><table><tbody>{mats.map(m => <tr key={m.id}><td>{m.material?.nombre}</td><td className="r">{+m.cantidad} {m.material?.unidad}</td></tr>)}</tbody></table></>}
        {fotos.length > 0 && <><h3 style={{ color: '#18284b', marginTop: 14 }}>Fotos</h3><div className="fotos">{fotos.map(f => <img key={f.id} src={f.url} alt="" />)}</div></>}
        <p><b>Monto cotizado:</b> {bs(totales(items, o.cot_sin_impuestos, cfg).t)} ({o.cot_sin_impuestos ? 'sin impuestos' : 'incluye IVA e IT'})</p>
        <div className="sig">{o.conformidad ? `Aprobado por ${c.nombre}` : o.cerrada_auto ? `Cerrado automáticamente tras ${cfg?.dias_cierre} días sin observaciones del cliente` : 'Aprobación del cliente pendiente'}</div></div>
      <div className="row"><button className="pri" onClick={() => print()}>Imprimir o guardar en PDF</button><button onClick={() => setRep(false)}>Cerrar</button></div>
    </div></div></div>}
  </>
}

function CitaForm({ o, oficina, guardar, children }) {
  const [f, setF] = useState(o.cita_fecha || ''), [h, setH] = useState(hh(o.cita_hora) || '09:00')
  return <div className="sec"><h3>{oficina ? 'Asignación y cita' : 'Proponer horario de visita'}</h3><div className="g2">{children}
    <label>Fecha{oficina ? ' de cita' : ''}<input type="date" value={f} min={oficina ? undefined : addD(0)} onChange={e => setF(e.target.value)} /></label>
    <label>Hora<input type="time" value={h} onChange={e => setH(e.target.value)} /></label></div>
    <button className="dk" onClick={() => guardar(f, h)}>{oficina ? (o.cita_fecha && !o.cita_confirmada ? 'Confirmar cita' : 'Guardar cita') : 'Proponer horario'}</button></div>
}

function Materiales({ o, mats, inv, rol, hacer, anotar }) {
  const [m, setM] = useState(''), [cant, setCant] = useState(1), [compra, setCompra] = useState(false), ed = OPEN(o)
  return <div className="sec"><h3>Materiales usados</h3>
    {mats.length ? <table><tbody>{mats.map(x => <tr key={x.id}><td>{x.material?.nombre}{x.compra_directa && <span className="sub">Compra para este trabajo</span>}</td><td className="r nw">{+x.cantidad} {x.material?.unidad}</td>
      <td className="r">{ed && rol === 'oficina' && <button className="lnk" onClick={() => hacer(async () => { await q(sb.from('orden_materiales').delete().eq('id', x.id)); await anotar(`${x.compra_directa ? 'Sobrante al almacén' : 'Material devuelto'}: ${+x.cantidad} ${x.material?.unidad} ${x.material?.nombre}`) })}>{x.compra_directa ? 'Sobrante al almacén' : 'Devolver'}</button>}</td></tr>)}</tbody></table>
      : <p className="sub">Aún no se registran materiales.</p>}
    {ed && <><div className="g2" style={{ marginTop: 10 }}>
      <label>Material<select value={m} onChange={e => setM(e.target.value)}><option value="">Elegir…</option>{inv.map(i => <option key={i.id} value={i.id}>{i.nombre} (quedan {+i.stock} {i.unidad})</option>)}</select></label>
      <label>Cantidad<input type="number" min="0.01" step="any" value={cant} onChange={e => setCant(e.target.value)} /></label></div>
      <label className="row" style={{ margin: '0 0 10px', color: 'var(--ink)' }}><input type="checkbox" checked={compra} onChange={e => setCompra(e.target.checked)} /> Se compró para este trabajo (no sale del almacén)</label>
      <button className="dk" onClick={() => hacer(async () => { if (!m || !(+cant > 0)) throw new Error('Elige material y cantidad'); await q(sb.rpc('ot_registrar_material', { o: o.id, m, cant: +cant, compra })); setCompra(false) }, 'Material registrado')}>Registrar material</button></>}
  </div>
}
