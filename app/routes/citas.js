// Módulo Tarifas y citas (HU 7-12). Todas las consultas son SQL escrito a mano y parametrizado.
const express = require('express');
const pool = require('../db');
const { requireRol } = require('../rol');

const router = express.Router();
const recep = requireRol('recepcionista');
const admin = requireRol('administrador');
const directivo = requireRol('directivo');
const consulta = requireRol('administrador', 'recepcionista', 'directivo');

// Convierte errores de PostgreSQL en mensajes claros para la pantalla
function responder(res, e) {
  if (e.status) return res.status(e.status).json({ error: e.message, ...e.extra });
  if (e.code === '23505') return res.status(409).json({ error: 'El médico ya tiene una cita en esa fecha y hora.' });
  if (e.code === 'P0001' || e.code === '23514') return res.status(409).json({ error: e.message });
  console.error(e);
  res.status(500).json({ error: 'Error interno del servidor.' });
}
const fallo = (status, message, extra = {}) => Object.assign(new Error(message), { status, extra });
const ruta = (fn) => async (req, res) => { try { await fn(req, res); } catch (e) { responder(res, e); } };

async function buscarPaciente(db, tipo, numero) {
  // Si John entrega otros nombres de columna (tipo_identificacion, numero_identificacion), se cambian solo aquí.
  const r = await db.query(
    `SELECT id_paciente, nombre_completo FROM paciente
     WHERE tipo_documento = $1 AND numero_documento = $2`, [tipo, numero]);
  if (!r.rows.length) throw fallo(404, 'No existe un paciente con esa identificación. Regístrelo antes de continuar.', { ofrecerRegistro: true });
  return r.rows[0];
}

/* ---------- HU7 y HU8: costos por tipo de consulta ---------- */

router.get('/tipos', consulta, ruta(async (req, res) => {
  const r = await pool.query(
    `SELECT id_tipo_consulta, nombre, descripcion, costo_base, duracion_minutos
     FROM tipo_consulta ORDER BY id_tipo_consulta`);
  res.json(r.rows);
}));

router.put('/tipos/:id/costo', admin, ruta(async (req, res) => {
  const bruto = req.body && req.body.costo;
  if (bruto === undefined || bruto === null || String(bruto).trim() === '') throw fallo(400, 'El costo no puede estar vacío.');
  const costo = Number(bruto);
  if (!Number.isFinite(costo)) throw fallo(400, 'El costo debe ser un número.');
  if (costo < 0) throw fallo(400, 'El costo no puede ser negativo.');
  const r = await pool.query(
    `UPDATE tipo_consulta SET costo_base = $1 WHERE id_tipo_consulta = $2
     RETURNING id_tipo_consulta, nombre, costo_base`, [costo, req.params.id]);
  if (!r.rows.length) throw fallo(404, 'Tipo de consulta no encontrado.');
  res.json(r.rows[0]);
}));

/* ---------- Lista de médicos para agendar ---------- */

router.get('/medicos', recep, ruta(async (req, res) => {
  const r = await pool.query('SELECT id_medico, nombre_completo FROM medico ORDER BY nombre_completo');
  res.json(r.rows);
}));

/* ---------- HU9: agendar cita ---------- */

router.post('/', recep, ruta(async (req, res) => {
  const { tipo_documento, numero_documento, id_medico, id_tipo_consulta, fecha_hora } = req.body || {};
  if (!tipo_documento || !numero_documento || !id_medico || !id_tipo_consulta || !fecha_hora) {
    throw fallo(400, 'Paciente, médico, tipo de consulta, fecha y hora son obligatorios.');
  }
  if (!(new Date(fecha_hora) > new Date())) throw fallo(400, 'La cita debe programarse en una fecha y hora futuras.');
  const p = await buscarPaciente(pool, tipo_documento, numero_documento);
  const r = await pool.query(
    `INSERT INTO cita (id_paciente, id_medico, id_tipo_consulta, fecha_hora_programada)
     VALUES ($1, $2, $3, $4)
     RETURNING id_cita, estado_cita, costo_aplicado, fecha_hora_programada`,
    [p.id_paciente, id_medico, id_tipo_consulta, fecha_hora]);
  res.status(201).json({ ...r.rows[0], paciente: p.nombre_completo });
}));

/* ---------- HU10: llegada del paciente ---------- */

router.get('/del-dia', recep, ruta(async (req, res) => {
  const p = await buscarPaciente(pool, req.query.tipo, req.query.numero);
  const r = await pool.query(
    `SELECT c.id_cita, c.fecha_hora_programada, c.estado_cita, t.nombre AS tipo_consulta, m.nombre_completo AS medico
     FROM cita c
     JOIN tipo_consulta t ON t.id_tipo_consulta = c.id_tipo_consulta
     JOIN medico m ON m.id_medico = c.id_medico
     WHERE c.id_paciente = $1 AND c.estado_cita = 'agendada'
       AND c.fecha_hora_programada::date = CURRENT_DATE
     ORDER BY c.fecha_hora_programada`, [p.id_paciente]);
  res.json({ paciente: p.nombre_completo, citas: r.rows,
             mensaje: r.rows.length ? null : 'El paciente no tiene una cita vigente para hoy.' });
}));

// Citas abiertas de un paciente, para finalizarlas o cancelarlas
router.get('/activas', recep, ruta(async (req, res) => {
  const p = await buscarPaciente(pool, req.query.tipo, req.query.numero);
  const r = await pool.query(
    `SELECT c.id_cita, c.fecha_hora_programada, c.estado_cita, t.nombre AS tipo_consulta, m.nombre_completo AS medico
     FROM cita c
     JOIN tipo_consulta t ON t.id_tipo_consulta = c.id_tipo_consulta
     JOIN medico m ON m.id_medico = c.id_medico
     WHERE c.id_paciente = $1 AND c.estado_cita IN ('agendada','en curso')
     ORDER BY c.fecha_hora_programada`, [p.id_paciente]);
  res.json({ paciente: p.nombre_completo, citas: r.rows,
             mensaje: r.rows.length ? null : 'El paciente no tiene citas agendadas ni en curso.' });
}));

router.post('/:id/llegada', recep, ruta(async (req, res) => {
  const r = await pool.query(
    `UPDATE cita SET estado_cita = 'en curso'
     WHERE id_cita = $1 AND estado_cita = 'agendada' AND fecha_hora_programada::date = CURRENT_DATE
     RETURNING id_cita, estado_cita, hora_llegada`, [req.params.id]);
  if (r.rows.length) return res.json(r.rows[0]);
  const c = await pool.query('SELECT estado_cita FROM cita WHERE id_cita = $1', [req.params.id]);
  if (!c.rows.length) throw fallo(404, 'La cita no existe.');
  if (c.rows[0].estado_cita !== 'agendada') throw fallo(409, `Una cita ${c.rows[0].estado_cita} no puede pasar a "en curso".`);
  throw fallo(409, 'La cita no es para hoy; no se registra la llegada.');
}));

router.post('/:id/finalizar', recep, ruta(async (req, res) => {
  const r = await pool.query(
    `UPDATE cita SET estado_cita = 'finalizada' WHERE id_cita = $1
     RETURNING id_cita, estado_cita`, [req.params.id]);
  if (!r.rows.length) throw fallo(404, 'La cita no existe.');
  res.json(r.rows[0]);
}));

router.post('/:id/cancelar', recep, ruta(async (req, res) => {
  const r = await pool.query(
    `UPDATE cita SET estado_cita = 'cancelada' WHERE id_cita = $1
     RETURNING id_cita, estado_cita`, [req.params.id]);
  if (!r.rows.length) throw fallo(404, 'La cita no existe.');
  res.json(r.rows[0]);
}));

/* ---------- HU11: atención sin cita (turnos) ---------- */

// Médicos sin atención en curso ni turno asignado en este momento.
// Pendiente: filtro por especialidad y por horario cuando entregue Sergio (03_medicos.sql).
router.get('/medicos-disponibles', recep, ruta(async (req, res) => {
  const r = await pool.query(
    `SELECT m.id_medico, m.nombre_completo
     FROM medico m
     WHERE m.activo
       AND EXISTS (SELECT 1 FROM horario h WHERE h.id_medico = m.id_medico
             AND h.dia_semana = (ARRAY['lunes','martes','miercoles','jueves','viernes','sabado','domingo'])[EXTRACT(ISODOW FROM LOCALTIMESTAMP)::int]
             AND LOCALTIME >= h.hora_inicio AND LOCALTIME < h.hora_fin)
       AND NOT EXISTS (SELECT 1 FROM cita c WHERE c.id_medico = m.id_medico AND c.estado_cita = 'en curso')
       AND NOT EXISTS (SELECT 1 FROM turno t WHERE t.id_medico = m.id_medico AND t.estado_turno = 'asignado')
     ORDER BY m.nombre_completo`);
  res.json({ medicos: r.rows, mensaje: r.rows.length ? null : 'No hay médicos disponibles. Deje al paciente en espera o sugiera una cita.' });
}));

router.get('/turnos/cola', recep, ruta(async (req, res) => {
  const r = await pool.query(
    `SELECT t.id_turno, p.nombre_completo AS paciente, t.prioridad, t.estado_turno,
            t.fecha_hora_llegada, m.nombre_completo AS medico
     FROM turno t
     JOIN paciente p ON p.id_paciente = t.id_paciente
     LEFT JOIN medico m ON m.id_medico = t.id_medico
     WHERE t.estado_turno IN ('en espera','asignado')
     ORDER BY t.estado_turno DESC, t.prioridad, t.fecha_hora_llegada`);
  res.json(r.rows);
}));

router.post('/turnos', recep, ruta(async (req, res) => {
  const { tipo_documento, numero_documento, id_medico, prioridad } = req.body || {};
  const p = await buscarPaciente(pool, tipo_documento, numero_documento);
  const estado = id_medico ? 'asignado' : 'en espera';
  const r = await pool.query(
    `INSERT INTO turno (id_paciente, id_medico, prioridad, estado_turno)
     VALUES ($1, $2, COALESCE($3, 3), $4)
     RETURNING id_turno, estado_turno, prioridad, fecha_hora_llegada`,
    [p.id_paciente, id_medico || null, prioridad || null, estado]);
  res.status(201).json({ ...r.rows[0], paciente: p.nombre_completo });
}));

router.post('/turnos/:id/asignar', recep, ruta(async (req, res) => {
  if (!req.body || !req.body.id_medico) throw fallo(400, 'Indique el médico.');
  const r = await pool.query(
    `UPDATE turno SET id_medico = $1, estado_turno = 'asignado'
     WHERE id_turno = $2 AND estado_turno = 'en espera'
     RETURNING id_turno, estado_turno`, [req.body.id_medico, req.params.id]);
  if (!r.rows.length) throw fallo(409, 'El turno no existe o ya no está en espera.');
  res.json(r.rows[0]);
}));

// Atender el turno crea una cita en curso, para poder facturar la atención
router.post('/turnos/:id/atender', recep, ruta(async (req, res) => {
  if (!req.body || !req.body.id_tipo_consulta) throw fallo(400, 'Indique el tipo de consulta.');
  const db = await pool.connect();
  try {
    await db.query('BEGIN');
    const t = await db.query(
      `SELECT id_paciente, id_medico FROM turno
       WHERE id_turno = $1 AND estado_turno = 'asignado' FOR UPDATE`, [req.params.id]);
    if (!t.rows.length) throw fallo(409, 'El turno no existe o no tiene médico asignado.');
    const c = await db.query(
      `INSERT INTO cita (id_paciente, id_medico, id_tipo_consulta, fecha_hora_programada, hora_llegada, estado_cita)
       VALUES ($1, $2, $3, now(), now(), 'en curso') RETURNING id_cita`,
      [t.rows[0].id_paciente, t.rows[0].id_medico, req.body.id_tipo_consulta]);
    await db.query(
      `UPDATE turno SET estado_turno = 'atendido', id_cita = $1 WHERE id_turno = $2`,
      [c.rows[0].id_cita, req.params.id]);
    await db.query('COMMIT');
    res.json({ id_turno: Number(req.params.id), id_cita: c.rows[0].id_cita, estado_turno: 'atendido' });
  } catch (e) {
    await db.query('ROLLBACK');
    throw e;
  } finally {
    db.release();
  }
}));

/* ---------- HU12: informes del directivo ---------- */

router.get('/reportes/paciente', directivo, ruta(async (req, res) => {
  const { tipo, numero, desde, hasta } = req.query;
  const p = await buscarPaciente(pool, tipo, numero);
  const r = await pool.query(
    `SELECT c.id_cita, c.fecha_hora_programada, m.nombre_completo AS medico,
            t.nombre AS tipo_consulta, c.estado_cita
     FROM cita c
     JOIN medico m ON m.id_medico = c.id_medico
     JOIN tipo_consulta t ON t.id_tipo_consulta = c.id_tipo_consulta
     WHERE c.id_paciente = $1
       AND ($2::date IS NULL OR c.fecha_hora_programada::date >= $2::date)
       AND ($3::date IS NULL OR c.fecha_hora_programada::date <= $3::date)
     ORDER BY c.fecha_hora_programada DESC`, [p.id_paciente, desde || null, hasta || null]);
  res.json({ paciente: p.nombre_completo, citas: r.rows,
             mensaje: r.rows.length ? null : 'El paciente no tiene citas en el período elegido.' });
}));

router.get('/reportes/cancelacion', directivo, ruta(async (req, res) => {
  const { desde, hasta } = req.query;
  const r = await pool.query(
    `SELECT COUNT(*)::int AS total,
            COUNT(*) FILTER (WHERE estado_cita = 'cancelada')::int AS canceladas
     FROM cita
     WHERE ($1::date IS NULL OR fecha_hora_programada::date >= $1::date)
       AND ($2::date IS NULL OR fecha_hora_programada::date <= $2::date)`, [desde || null, hasta || null]);
  const { total, canceladas } = r.rows[0];
  res.json({ total, canceladas,
             tasa: total ? Math.round((canceladas * 10000) / total) / 100 : 0,
             mensaje: total ? null : 'No hay citas en el período elegido.' });
}));

module.exports = router;
