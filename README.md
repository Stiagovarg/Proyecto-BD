# Centro Médico Salud Vital

Proyecto de Bases de Datos: aplicación web para administrar un centro médico (pacientes y convenios, citas y turnos, médicos y horarios, y facturación).

## Integrantes

| Nombre | Código | Módulo | Historias de usuario |
|---|---|---|---|
| John Freddy Hurtado | 2559863 | Pacientes, aseguradoras y convenios | HU 1-6 |
| Juan Camilo García Solarte | 2559819 | Tarifas y citas | HU 7-12 |
| Sergio Alejandro Quintero Bolívar | 2559869 | Médicos, especialidades y horarios | HU 13-18 |
| Santiago Alfonso Vargas Espitia | 2559962 | Servicios adicionales y facturación | HU 19-24 |

**Enlace del video:** https://youtu.be/mPCIF7K-k-M

## ¿De qué se trata?

- **Pacientes:** registro, consulta y actualización de pacientes (afiliados, particulares o por convenio), aseguradoras, empresas, convenios y descuentos.
- **Citas:** costo de cada tipo de consulta, agendamiento, llegada del paciente, atención sin cita por turnos e informes.
- **Médicos:** médicos, especialidades, consultorios, horarios, disponibilidad y ocupación.
- **Facturación:** servicios adicionales, costo de la consulta, facturas, pagos, deudas y consolidado mensual.

**Tecnologías:** PostgreSQL, Node.js con Express, HTML, CSS y JavaScript. La base de datos se consulta con SQL escrito a mano (driver `pg`, sin ORM).

## Requisitos

- [Node.js](https://nodejs.org) 18 o superior.
- [PostgreSQL](https://www.postgresql.org/download/) 15 o superior, con el servicio encendido. Anote la clave del usuario `postgres` que define al instalarlo.

## Cómo abrir el proyecto

1. Descomprima el proyecto y abra una terminal en la carpeta `app`:

   ```bash
   cd Proyecto-BD/app
   ```

2. Cree el archivo de configuración `.env` a partir del ejemplo. Si ya existe un `.env`, solo revíselo.

   ```bash
   copy .env.example .env      # Windows
   cp .env.example .env        # Linux o Mac
   ```

3. Abra `.env` y escriba su clave de PostgreSQL en `PGPASSWORD` (y ajuste `PGUSER` o `PGPORT` si son distintos).

4. Instale las dependencias:

   ```bash
   npm install
   ```

5. Cree la base de datos con las tablas y los datos de prueba:

   ```bash
   npm run db:reset
   ```

   Cuando lo pida, escriba `salud_vital` para confirmar. **Este comando borra todo lo que haya en esa base.** Úselo la primera vez o cuando quiera volver a los datos iniciales.

6. Inicie la aplicación:

   ```bash
   npm start
   ```

7. Abra **http://localhost:3000** en el navegador. Para apagarla, presione `Ctrl + C` en la terminal.

Las siguientes veces solo necesita `npm start`.

## Usuarios de prueba

| Usuario | Clave | Perfil |
|---|---|---|
| `admin` | `admin123` | Administrador |
| `recepcion` | `recep123` | Recepcionista |
| `direccion` | `direc123` | Directivo |

Se cambian en la variable `USUARIOS` del `.env`.

## Cómo usar la aplicación

Inicie sesión y elija una opción del menú. Lo que aparece depende del perfil. Para cambiar de usuario, vuelva al menú y use **Cerrar sesión**.

### Administrador

- **Aseguradoras y convenios:** crear, editar y eliminar aseguradoras; crear empresas y convenios; definir descuentos por tipo de consulta.
- **Costos de consulta:** escriba el nuevo valor y presione **Guardar costo**. Las citas ya agendadas conservan su costo anterior.
- **Médicos y horarios:** registrar y editar médicos, especialidades, consultorios y horarios.

### Recepcionista

- **Pacientes:** registrar, consultar, actualizar y ver descuentos. Todo paciente necesita al menos un teléfono. Según la categoría:
  - *afiliado:* aseguradora, número de afiliación y régimen.
  - *convenio:* convenio vigente y carné empresarial.
  - *particular:* no pide datos adicionales.
- **Citas y atención sin cita:**
  - *Agendar cita:* documento del paciente, médico, tipo de consulta, fecha y hora. La fecha debe ser futura y la cita debe caber en el horario del médico.
  - *Registrar llegada:* busque al paciente y confirme. Solo muestra citas de **hoy**.
  - *Atención sin cita:* asigne un turno (prioridad 1 es la más alta) y luego presione **Iniciar atención**. Solo salen médicos que estén en su horario en ese momento y sin otra atención en curso.
  - *Finalizar o cancelar:* busque al paciente. Solo una cita *en curso* se puede finalizar; las agendadas o en curso se pueden cancelar.
- **Médicos y horarios:** consultar médicos, horarios y franjas libres por especialidad y fecha.
- **Facturación:** busque al paciente, elija una cita y use las pestañas:
  1. *Cargar servicios:* agrega exámenes, vacunas, terapias, etc.
  2. *Costo total:* consulta + servicios - descuento del convenio.
  3. *Emitir factura:* solo para citas finalizadas.
  4. *Pagos:* efectivo, tarjeta o transferencia; permite pagos parciales.
  5. *Deudas:* registra y consulta saldos pendientes.

### Directivo

- **Informes de citas:** citas de un paciente y tasa de cancelación.
- **Médicos y horarios:** especialidades con sus servicios y ocupación por médico.
- **Consolidado de servicios:** en la pantalla de facturación, cambie el selector **Perfil** (arriba) a **Directivo** y consulte por mes y año.

Las pantallas de facturación no tienen botón de menú: use el botón "Atrás" del navegador.

## Datos de prueba

| Documento | Paciente | Categoría |
|---|---|---|
| CC 1001 | Ana Pérez | Convenio vigente |
| CC 1002 | Luis Gómez | Afiliado |
| CC 1003 | Marta Ruiz | Convenio vencido |

| Médico | Horario |
|---|---|
| Dra. Elena Rojas | Lunes y martes, 08:00-12:00 |
| Dr. Carlos Mejía | Lunes 14:00-18:00 y miércoles 08:00-12:00 |
| Dra. Laura Gil | Viernes, 08:00-16:00 |

**Recorrido rápido de facturación:** entre como `recepcion`, abra *Facturación*, busque `CC 1001`, elija la cita finalizada, cargue un servicio, emita la factura y registre el pago.

## Estructura del proyecto

```
app/
  server.js          Arranque del servidor
  db.js              Conexión a PostgreSQL
  rol.js             Inicio de sesión y permisos
  routes/            API de cada módulo
  public/            Pantallas (HTML)
  scripts/db-reset.js  Crea la base y ejecuta los scripts SQL en orden
sql/
  01 a 04            Tablas, vistas y triggers de cada módulo
  05 y 05b           Datos de prueba
  99                 Llaves foráneas y reglas entre módulos
```

El orden de ejecución de los scripts está en la constante `ORDEN` de `app/scripts/db-reset.js`.

## Problemas frecuentes

| Mensaje o síntoma | Solución |
|---|---|
| `password authentication failed` | Revise `PGUSER` y `PGPASSWORD` en `.env`. |
| `ECONNREFUSED` | PostgreSQL está apagado o el puerto de `PGPORT` es otro. |
| `Falta PGDATABASE en .env` | No existe `app/.env` o está incompleto. |
| `EADDRINUSE` | El puerto 3000 está ocupado: cambie `PORT` en `.env`. |
| No hay médicos disponibles | Está fuera de los horarios de atención. Cree un horario para hoy con `admin`. |
| "Su perfil no tiene permiso" | Entre con el usuario correcto; en facturación revise el selector **Perfil**. |
