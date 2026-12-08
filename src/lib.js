import { createClient } from '@supabase/supabase-js'

export const sb = createClient(import.meta.env.VITE_SUPABASE_URL, import.meta.env.VITE_SUPABASE_ANON_KEY)

// Lanza el error de Supabase como excepción para manejarlo con try/catch
export async function q(p) { const { data, error } = await p; if (error) throw error; return data }

export const EST = ['Nueva', 'Cotizada', 'Aprobada', 'Agendada', 'En curso', 'En pausa', 'Terminada', 'Cerrada', 'Cancelada']
export const PASOS = ['Nueva', 'Cotizada', 'Aprobada', 'Agendada', 'En curso', 'Terminada', 'Cerrada']
export const PLBL = ['Solicitud', 'Cotización', 'Aprobada', 'Agendada', 'En curso', 'Terminada', 'Cerrada']
export const TIPOS = ['Instalación de fibra óptica', 'Cableado estructurado', 'Radioenlace', 'Cámaras CCTV', 'Telefonía', 'Redes y Wi‑Fi', 'Paneles solares', 'UPS y bancos de baterías', 'Mantenimiento preventivo', 'Soporte por falla']
export const OPEN = o => o.estado !== 'Cerrada' && o.estado !== 'Cancelada'

const pad = n => String(n).padStart(2, '0')
export const dstr = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
export const addD = n => { const d = new Date(); d.setDate(d.getDate() + n); return dstr(d) }
export const pd = s => { const [a, b, c] = s.split('-').map(Number); return new Date(a, b - 1, c) }
export const fd = s => { if (!s) return ''; if (s === addD(0)) return 'Hoy'; if (s === addD(1)) return 'Mañana'; if (s === addD(-1)) return 'Ayer'; return pd(s).toLocaleDateString('es', { weekday: 'short', day: 'numeric', month: 'short' }) }
export const flong = s => pd(s).toLocaleDateString('es', { weekday: 'long', day: 'numeric', month: 'long' })
export const fts = t => new Date(t).toLocaleString('es', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })
export const hh = t => (t || '').slice(0, 5)
export const bs = n => 'Bs ' + (+n || 0).toLocaleString('es-BO', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
export const otn = o => 'OT-' + o.numero
export const waNum = t => { const d = String(t || '').replace(/\D/g, ''); return d.length === 8 ? '591' + d : d }
export const totales = (items, sinImp, cfg) => {
  const s = items.reduce((a, i) => a + (+i.cantidad || 0) * (+i.precio || 0), 0), k = sinImp ? 0 : 1
  const iva = k * s * (+cfg?.iva || 0) / 100, it = k * s * (+cfg?.it || 0) / 100
  return { s, iva, it, t: s + iva + it }
}

// Reduce una foto a 1280 px de lado mayor en JPEG para ahorrar datos móviles
export function achicar(file, max = 1280) {
  return new Promise((res, rej) => {
    const im = new Image(), u = URL.createObjectURL(file)
    im.onload = () => {
      const s = Math.min(1, max / Math.max(im.width, im.height)), c = document.createElement('canvas')
      c.width = Math.round(im.width * s); c.height = Math.round(im.height * s)
      c.getContext('2d').drawImage(im, 0, 0, c.width, c.height); URL.revokeObjectURL(u)
      c.toBlob(b => b ? res(b) : rej(new Error('No se pudo procesar la imagen')), 'image/jpeg', 0.78)
    }
    im.onerror = rej; im.src = u
  })
}
