# Duplex · Órdenes de trabajo

App web instalable (PWA) para gestionar las órdenes de trabajo de Duplex Telecomunicaciones (Santa Cruz).
Tiene tres tipos de usuario, cada uno con su vista:

- **Oficina**: crea y asigna órdenes, agenda citas, arma cotizaciones (Bs, con IVA e IT desglosados o sin impuestos), controla el inventario, programa mantenimientos y administra clientes y usuarios.
- **Técnico**: ve su agenda, inicia o pausa trabajos, sube fotos, registra los materiales y termina con un informe.
- **Cliente**: solicita trabajos, propone horarios, aprueba la cotización, sigue el avance con fotos y aprueba el cierre.

Si el cliente no aprueba ni observa el informe, la orden se cierra sola a los 10 días (se puede cambiar en «Impuestos y ajustes»).

## Piezas

| Pieza | Servicio | Para qué |
|---|---|---|
| Base de datos, usuarios y fotos | [Supabase](https://supabase.com) | PostgreSQL con permisos por rol, inicio de sesión por correo, almacenamiento de fotos, cambios en vivo |
| Publicación de la app | [Vercel](https://vercel.com) | Sirve la app en internet y la actualiza en cada cambio del repositorio |
| Código | GitHub (este repositorio) | |

Los precios y límites de los planes de cada servicio cambian; revísalos en sus páginas antes de elegir plan.

## Puesta en marcha (una sola vez)

### 1. Supabase
1. Crea una cuenta en supabase.com y un proyecto nuevo. Como región, elige la más cercana a Bolivia que ofrezcan.
2. Abre **SQL Editor → New query**, pega todo el contenido de [`supabase/schema.sql`](supabase/schema.sql) y pulsa **Run**.
3. En **Authentication → URL Configuration**, pon como *Site URL* la dirección que te dé Vercel en el paso 2 (puedes volver a hacerlo después).
4. En **Project Settings → API**, copia la *Project URL* y la clave *anon public*. Las vas a necesitar en el paso 2.
5. (Opcional, recomendado) Para el cierre automático a los 10 días: en **Database → Extensions** activa `pg_cron` y ejecuta en el SQL Editor:
   ```sql
   select cron.schedule('duplex-diario', '0 7 * * *', $$select tareas_diarias()$$);
   ```

### 2. Vercel
1. Crea una cuenta en vercel.com entrando con tu GitHub.
2. **Add New → Project**, importa este repositorio. Vercel detecta que es un proyecto Vite.
3. En **Environment Variables** agrega:
   - `VITE_SUPABASE_URL` = la Project URL de Supabase
   - `VITE_SUPABASE_ANON_KEY` = la clave anon public
4. Pulsa **Deploy**. Al terminar tendrás una dirección del tipo `https://duplex-ordenes-trabajo.vercel.app`. Más adelante puedes conectar un dominio propio en **Settings → Domains**.

### 2b. Alternativa: publicar en el hosting propio (cPanel)
La app se sirve en `https://ot.duplextelecom.com` desde la carpeta `/ot.duplextelecom.com` del cPanel.
1. Genera la carpeta lista: `VITE_SUPABASE_URL=… VITE_SUPABASE_ANON_KEY=… npm run build` (la clave puede ser la *publishable key*).
2. Comprime el contenido de `dist/` (incluye `.htaccess`) y súbelo con el Administrador de archivos a `/ot.duplextelecom.com`; luego «Extract».
3. En Supabase → Authentication → URL Configuration, pon `https://ot.duplextelecom.com` como Site URL.
Cada actualización de la app requiere repetir estos pasos.

### 3. Tu usuario de oficina
1. Abre la app, pulsa **Crear una cuenta** y regístrate con tu correo.
2. En Supabase, **SQL Editor**, ejecuta (cambiando el correo):
   ```sql
   update perfiles set rol = 'oficina' where id = (select id from auth.users where email = 'tu-correo@ejemplo.com');
   ```
3. Vuelve a entrar en la app: ya verás la vista de oficina.

### 4. Técnicos y clientes
- Cada persona crea su cuenta en la app con su correo.
- En la pestaña **Usuarios y técnicos**, les das el rol: «Técnico», o «Cliente» vinculado a su empresa (la empresa se crea antes en **Clientes**).

### Instalar en el celular
Abre la dirección de la app en el navegador del celular y elige **Agregar a la pantalla de inicio** (Android: menú ⋮; iPhone: botón Compartir).

## Desarrollo local
```bash
cp .env.example .env   # y completa los dos valores
npm install
npm run dev
```

## Estado y próximos pasos
- **Sin conexión**: la app se abre sin señal y muestra lo último que se cargó en ese equipo. **Guardar cambios todavía requiere conexión**. Próximo paso: cola de cambios sin conexión que se sincroniza al volver la señal.
- **WhatsApp**: el botón abre WhatsApp con el mensaje ya escrito y la persona lo envía. Los avisos automáticos necesitan la API oficial de WhatsApp Business (número 63482680); sus condiciones y costo están por verificar.
- **Informe en PDF**: «Ver informe → Imprimir o guardar en PDF» usa la impresión del navegador.
- Facturación y contabilidad quedan fuera por ahora (decisión de Duplex).
- No se registran pagos a técnicos (decisión de Duplex).

## Estructura
```
supabase/schema.sql   tablas, permisos por rol (RLS), acciones validadas y tareas diarias
src/App.jsx           sesión, carga de datos, listas de oficina, agenda del técnico y vista del cliente
src/Detalle.jsx       ficha de la orden: cita, cotización, materiales, fotos, informe y bitácora
src/NuevaOrden.jsx    formulario de nueva orden o solicitud
src/Admin.jsx         clientes, usuarios y técnicos, inventario, mantenimientos y ajustes
src/lib.js            conexión a Supabase y utilidades
```
