# Salud Vital: esqueleto, tarifas y citas (Juan Camilo)

Requisitos: Node.js 18+ y PostgreSQL 15+.

## Puesta en marcha
1. En `app/`: copiar `.env.example` como `.env` y poner usuario y clave de su PostgreSQL.
2. `cd app && npm install && npm run db:reset` (crea la base y corre los scripts de `sql/` en orden).
3. `npm start` y abrir http://localhost:3000

Usuarios de prueba (definidos en `USUARIOS` del `.env`):
administrador `admin / admin123`, recepcionista `recepcion / recep123`, directivo `direccion / direc123`.

## Estructura
- `sql/02_citas.sql`, `sql/99_foreign_keys_citas.sql`, `sql/05_datos_prueba_citas.sql`: módulo de tarifas y citas.
- `sql/00_dev_tablas_temporales.sql` y `sql/00b_dev_descuento.sql`: SOLO desarrollo (paciente, medico, convenio, descuento). No van en la entrega.
- `sql/04_facturacion.sql`, `99_foreign_keys_facturacion.sql`, `05_datos_prueba_facturacion.sql`: módulo de Santiago, sin cambios.
- `app/server.js`, `db.js`, `rol.js`, `routes/auth.js`: esqueleto (conexión, login por rol, menú).
- `app/routes/citas.js` y `app/public/citas.html`: API y pantalla de tarifas y citas.
- `app/public/index.html`: login y menú. `app/public/facturacion.html` es la pantalla de Santiago (antes `index.html`).
- `app/scripts/db-reset.js`: orden de ejecución en la constante `ORDEN`.

## Integración con Santiago
- Copiar su `routes/facturacion.js` a `app/routes/`. `server.js` lo monta solo si existe.
- Su pantalla manda el rol en el encabezado `x-rol`: dejar `ALLOW_X_ROL=1` mientras tanto.
  Con `0`, solo funcionan las sesiones del login.
- Su `subtotal_consulta` debe salir de `cita.costo_aplicado`.

## Pendiente con otros módulos
- `medico`: la app usa `medico(id_medico, nombre_completo)`; ajustar a la tabla real de Sergio.
- `paciente`: la app busca por `tipo_documento` y `numero_documento` (función `buscarPaciente` de `citas.js`).
- Horario del médico (HU9) y filtro por especialidad (HU11, HU16): se integran con `03_medicos.sql`.
- Al llegar `01_pacientes.sql` y `03_medicos.sql`: agregarlos a `ORDEN` y quitar `00` y `00b`.
