// Módulo de facturación: HU19 (cargos), HU20 (costo), HU21 (factura),
// HU22 (pagos), HU23 (deudas) y HU24 (consolidado mensual).
const express = require('express');
const pool = require('../db');
const { requireRol } = require('../rol');

const router = express.Router();
const RECEPCION = requireRol('recepcionista');
const DIRECTIVO = requireRol('directivo');

class AppError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}

// Envuelve cada ruta: errores de la aplicación y mensajes de los triggers de PostgreSQL.
const ruta = (fn) => async (req, res) => {
  try {
    res.json(await fn(req, res));
  } catch (e) {
    if (e instanceof AppError) return res.status(e.status).json({ error: e.message });
    if (e.code === 'P0001') return res.status(409).json({ error: e.message });          // RAISE EXCEPTION de los triggers
    if (e.code === '23505') return res.status(409).json({ error: 'Ese registro ya existe.' });
    if (e.code === '23514') return res.status(400).json({ error: 'Algún valor incumple las reglas de la base de datos.' });
    console.error(e);
    res.status(500).json({ error: 'Error interno del servidor.' });
  }
};

// Ejecuta fn dentro de una transacción.
async function transaccion(fn) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const resultado = await fn(client);
    await client.query('COMMIT');
    return resultado;
  } catch (e) {
    await client.query('ROLLBACK');
    throw e;
  } finally {
    client.release();
  }
}

const entero = (v, nombre) => {
  const n = Number(v);
  if (!Number.isInteger(n) || n <= 0) throw new AppError(400, `${nombre} no es válido.`);
  return n;
};

async function buscarPaciente(db, tipo, numero) {
  if (!tipo || !numero) throw new AppError(400, 'Indique el tipo y el número de documento.');
  const { rows } = await db.query(
    `SELECT id_paciente, tipo_documento, numero_documento, nombre_completo
       FROM paciente WHERE tipo_documento = $1 AND numero_documento = $2`, [tipo, numero]);
  if (!rows.length) throw new AppError(404, 'No existe un paciente registrado con ese documento.');
  return rows[0];
}

// Desglose de costos de una cita (HU20). Si la factura ya fue emitida usa los valores congelados.
async function calcularCosto(db, idCita) {
  const { rows } = await db.query(
    `WITH base AS (
       SELECT c.id_cita, c.id_paciente, c.estado_cita, t.nombre AS tipo_consulta, t.costo_base,
              f.id_factura, f.estado_factura, f.subtotal_consulta, f.descuento_convenio,
              (SELECT ds.porcentaje
                 FROM convenio_empresa ce
                 JOIN convenio cv ON cv.id_convenio = ce.id_convenio
                  AND CURRENT_DATE BETWEEN cv.fecha_inicio AND cv.fecha_fin
                 JOIN descuento ds ON ds.id_convenio = cv.id_convenio
                  AND ds.id_tipo_consulta = c.id_tipo_consulta
                WHERE ce.id_paciente = c.id_paciente
                LIMIT 1) AS porcentaje
         FROM cita c
         JOIN tipo_consulta t ON t.id_tipo_consulta = c.id_tipo_consulta
         LEFT JOIN factura f ON f.id_cita = c.id_cita
        WHERE c.id_cita = $1
     ), calc AS (
       SELECT b.*,
              CASE WHEN b.estado_factura IN ('pendiente','pagada')
                   THEN b.subtotal_consulta ELSE b.costo_base END AS consulta,
              COALESCE((SELECT SUM(d.cantidad * d.valor_cobrado)
                          FROM detalle_factura d WHERE d.id_factura = b.id_factura), 0) AS servicios,
              CASE WHEN b.estado_factura IN ('pendiente','pagada')
                   THEN b.descuento_convenio
                   ELSE ROUND(b.costo_base * COALESCE(b.porcentaje, 0) / 100, 2) END AS descuento
         FROM base b
     )
     SELECT id_cita, id_paciente, estado_cita, tipo_consulta, id_factura, estado_factura,
            porcentaje, consulta, servicios, descuento,
            consulta + servicios - descuento AS total
       FROM calc`, [idCita]);
  if (!rows.length) throw new AppError(404, 'La cita no existe.');
  const costo = rows[0];
  const { rows: lineas } = costo.id_factura
    ? await db.query(
        `SELECT d.numero_linea, s.nombre_servicio, d.cantidad, d.valor_cobrado,
                d.cantidad * d.valor_cobrado AS subtotal, d.fecha_hora_cargo
           FROM detalle_factura d JOIN servicio_adicional s USING (id_servicio)
          WHERE d.id_factura = $1 ORDER BY d.numero_linea`, [costo.id_factura])
    : { rows: [] };
  return { ...costo, lineas };
}

// Catálogo de servicios adicionales
router.get('/servicios', RECEPCION, ruta(async () => {
  const { rows } = await pool.query(
    'SELECT id_servicio, nombre_servicio, categoria, valor_unitario FROM servicio_adicional ORDER BY categoria, nombre_servicio');
  return rows;
}));

// Paciente por documento + sus citas
router.get('/paciente', RECEPCION, ruta(async (req) => {
  const paciente = await buscarPaciente(pool, req.query.tipo, req.query.numero);
  const { rows: citas } = await pool.query(
    `SELECT c.id_cita, c.fecha_hora_programada, c.estado_cita, t.nombre AS tipo_consulta,
            f.id_factura, f.estado_factura
       FROM cita c
       JOIN tipo_consulta t ON t.id_tipo_consulta = c.id_tipo_consulta
       LEFT JOIN factura f ON f.id_cita = c.id_cita
      WHERE c.id_paciente = $1
      ORDER BY c.fecha_hora_programada DESC`, [paciente.id_paciente]);
  return { paciente, citas };
}));

// HU20: costo total de una cita
router.get('/costo/:idCita', RECEPCION, ruta(async (req) =>
  calcularCosto(pool, entero(req.params.idCita, 'La cita'))));

// HU19: cargar un servicio adicional a una cita
router.post('/cargos', RECEPCION, ruta(async (req) => {
  const idCita = entero(req.body.id_cita, 'La cita');
  const idServicio = entero(req.body.id_servicio, 'El servicio');
  const cantidad = entero(req.body.cantidad, 'La cantidad');
  await transaccion(async (db) => {
    const { rows: cita } = await db.query('SELECT estado_cita FROM cita WHERE id_cita = $1', [idCita]);
    if (!cita.length) throw new AppError(404, 'La cita no existe.');
    if (cita[0].estado_cita === 'cancelada') throw new AppError(409, 'Una cita cancelada no admite cargos.');
    const { rows: srv } = await db.query('SELECT 1 FROM servicio_adicional WHERE id_servicio = $1', [idServicio]);
    if (!srv.length) throw new AppError(404, 'El servicio no existe en el catálogo.');

    // La factura se abre con el primer cargo (toma el paciente de la cita)
    await db.query(
      `INSERT INTO factura (id_paciente, id_cita)
       SELECT id_paciente, id_cita FROM cita WHERE id_cita = $1
       ON CONFLICT (id_cita) DO NOTHING`, [idCita]);
    const { rows: f } = await db.query(
      'SELECT id_factura FROM factura WHERE id_cita = $1 FOR UPDATE', [idCita]);
    await db.query(
      `INSERT INTO detalle_factura (id_factura, numero_linea, id_servicio, cantidad, valor_cobrado)
       VALUES ($1,
               (SELECT COALESCE(MAX(numero_linea), 0) + 1 FROM detalle_factura WHERE id_factura = $1),
               $2, $3,
               (SELECT valor_unitario FROM servicio_adicional WHERE id_servicio = $2))`,
      [f[0].id_factura, idServicio, cantidad]);
  });
  return calcularCosto(pool, idCita);
}));

// HU21: emitir la factura de una cita finalizada
router.post('/facturas/emitir', RECEPCION, ruta(async (req) => {
  const idCita = entero(req.body.id_cita, 'La cita');
  await transaccion(async (db) => {
    const { rows: cita } = await db.query('SELECT estado_cita FROM cita WHERE id_cita = $1', [idCita]);
    if (!cita.length) throw new AppError(404, 'La cita no existe.');
    if (cita[0].estado_cita !== 'finalizada')
      throw new AppError(409, 'Solo se puede facturar una cita en estado "finalizada".');

    await db.query(
      `INSERT INTO factura (id_paciente, id_cita)
       SELECT id_paciente, id_cita FROM cita WHERE id_cita = $1
       ON CONFLICT (id_cita) DO NOTHING`, [idCita]);
    const { rows: f } = await db.query(
      'SELECT id_factura, estado_factura FROM factura WHERE id_cita = $1 FOR UPDATE', [idCita]);
    if (f[0].estado_factura !== 'abierta')
      throw new AppError(409, 'La factura de esta cita ya fue emitida.');

    const costo = await calcularCosto(db, idCita);   // consulta y descuento vigentes hoy
    await db.query(
      `UPDATE factura
          SET fecha_emision = CURRENT_DATE, estado_factura = 'pendiente',
              subtotal_consulta = $2, descuento_convenio = $3
        WHERE id_factura = $1`, [f[0].id_factura, costo.consulta, costo.descuento]);
  });
  return calcularCosto(pool, idCita);
}));

// Facturas emitidas con saldo de un paciente (para pagos y deudas)
router.get('/facturas/pendientes', RECEPCION, ruta(async (req) => {
  const paciente = await buscarPaciente(pool, req.query.tipo, req.query.numero);
  const { rows } = await pool.query(
    `SELECT r.id_factura, r.id_cita, r.fecha_emision, r.total_factura, r.total_pagado, r.saldo,
            de.id_deuda, de.estado_deuda
       FROM v_factura_resumen r
       LEFT JOIN deuda de ON de.id_factura = r.id_factura
      WHERE r.id_paciente = $1 AND r.estado_factura = 'pendiente'
      ORDER BY r.fecha_emision, r.id_factura`, [paciente.id_paciente]);
  return rows;
}));

// HU22: registrar un pago
router.post('/pagos', RECEPCION, ruta(async (req) => {
  const idFactura = entero(req.body.id_factura, 'La factura');
  const monto = Number(req.body.monto_pago);
  if (!Number.isFinite(monto) || monto <= 0) throw new AppError(400, 'El valor del pago debe ser un número mayor que 0.');
  const metodo = req.body.metodo_pago;
  if (!['efectivo', 'tarjeta', 'transferencia'].includes(metodo)) throw new AppError(400, 'Seleccione un método de pago.');
  const fecha = req.body.fecha_pago || null;
  await pool.query(
    `INSERT INTO pago (id_factura, fecha_pago, monto_pago, metodo_pago)
     VALUES ($1, COALESCE($2::date, CURRENT_DATE), $3, $4)`, [idFactura, fecha, monto, metodo]);
  const { rows } = await pool.query(
    'SELECT id_factura, estado_factura, total_factura, total_pagado, saldo FROM v_factura_resumen WHERE id_factura = $1', [idFactura]);
  return rows[0];
}));

// HU23: registrar la deuda de una factura emitida con saldo
router.post('/deudas', RECEPCION, ruta(async (req) => {
  const idFactura = entero(req.body.id_factura, 'La factura');
  try {
    const { rows } = await pool.query(
      `INSERT INTO deuda (id_factura, monto_pendiente)
       SELECT id_factura, saldo FROM v_factura_resumen
        WHERE id_factura = $1 AND estado_factura = 'pendiente' AND saldo > 0
       RETURNING id_deuda, id_factura, monto_pendiente, fecha_registro, estado_deuda`, [idFactura]);
    if (!rows.length) throw new AppError(409, 'Solo se registra deuda de una factura emitida con saldo pendiente.');
    return rows[0];
  } catch (e) {
    if (e.code === '23505') throw new AppError(409, 'Esa factura ya tiene una deuda registrada.');
    throw e;
  }
}));

// HU23: deudas pendientes de un paciente
router.get('/deudas', RECEPCION, ruta(async (req) => {
  const paciente = await buscarPaciente(pool, req.query.tipo, req.query.numero);
  const { rows } = await pool.query(
    `SELECT de.id_deuda, de.id_factura, de.monto_pendiente, de.fecha_registro, de.estado_deuda
       FROM deuda de JOIN factura f ON f.id_factura = de.id_factura
      WHERE f.id_paciente = $1 AND de.estado_deuda = 'pendiente'
      ORDER BY de.fecha_registro, de.id_deuda`, [paciente.id_paciente]);
  return { paciente, deudas: rows };
}));

// HU24: consolidado mensual de ingresos por servicio y ranking de más solicitados
router.get('/reportes/servicios', DIRECTIVO, ruta(async (req) => {
  const anio = Number(req.query.anio);
  const mes = Number(req.query.mes);
  if (!Number.isInteger(anio) || anio < 2000 || anio > 2100) throw new AppError(400, 'El año no es válido.');
  if (!Number.isInteger(mes) || mes < 1 || mes > 12) throw new AppError(400, 'El mes debe estar entre 1 y 12.');
  const { rows } = await pool.query(
    `SELECT s.id_servicio, s.nombre_servicio, s.categoria,
            COUNT(d.numero_linea)::int AS veces_cargado,
            COALESCE(SUM(d.cantidad * d.valor_cobrado), 0) AS ingresos
       FROM servicio_adicional s
       LEFT JOIN detalle_factura d
              ON d.id_servicio = s.id_servicio
             AND d.fecha_hora_cargo >= make_date($1, $2, 1)
             AND d.fecha_hora_cargo <  make_date($1, $2, 1) + INTERVAL '1 month'
      GROUP BY s.id_servicio, s.nombre_servicio, s.categoria
      ORDER BY veces_cargado DESC, s.nombre_servicio`, [anio, mes]);
  const total = rows.reduce((suma, r) => suma + Number(r.ingresos), 0);
  const hayCargos = rows.some((r) => r.veces_cargado > 0);
  return { anio, mes, servicios: rows, total_general: total, hay_cargos: hayCargos };
}));

module.exports = router;
