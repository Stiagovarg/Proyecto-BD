// Módulo 3: médicos, especialidades, consultorios y horarios (HU 13-18)
const router = require('express').Router();
const pool = require('../db');
const { requireRol, sesionDe } = require('../rol');
const A = ['administrador'], T = ['administrador', 'recepcionista', 'directivo'];
const DIA = "(ARRAY['lunes','martes','miercoles','jueves','viernes','sabado','domingo'])";

function error(res, e) {
  const msg = { 23505: 'Ya existe un registro con ese dato (nombre, número, registro o consultorio).', 23503: 'Tiene datos asociados o la referencia no existe.' }[e.code];
  if (msg || e.code === 'P0001') return res.status(409).json({ error: msg || e.message });
  if (/^2[23]/.test(e.code)) return res.status(400).json({ error: 'Revise los datos: falta alguno o no es válido.' });
  console.error(e); res.status(500).json({ error: 'Error interno.' });
}
const v = (x) => (x === undefined || x === '' ? null : x);
function sql(metodo, url, roles, texto, campos = []) {
  router[metodo](url, requireRol(...roles), async (req, res) => {
    const d = { ...req.query, ...req.body, ...req.params };
    try { res.json((await pool.query(texto, campos.map((c) => v(d[c])))).rows); } catch (e) { error(res, e); }
  });
}

// Catálogos
sql('get', '/especialidades', T, 'SELECT id_especialidad AS id, nombre, descripcion, activo FROM especialidad ORDER BY nombre');
sql('post', '/especialidades', A, 'INSERT INTO especialidad (nombre, descripcion) VALUES ($1,$2) RETURNING *', ['nombre', 'descripcion']);
sql('put', '/especialidades/:id', A, `UPDATE especialidad SET nombre=COALESCE($2,nombre), descripcion=COALESCE($3,descripcion),
  activo=COALESCE($4,activo) WHERE id_especialidad=$1 RETURNING *`, ['id', 'nombre', 'descripcion', 'activo']);
sql('get', '/servicios', T, 'SELECT id_servicio AS id, nombre_servicio AS nombre FROM servicio_adicional ORDER BY 2');
sql('post', '/vinculos', A, 'INSERT INTO especialidad_servicio VALUES ($1,$2) RETURNING *', ['id_especialidad', 'id_servicio']);
sql('get', '/consultorios', T, 'SELECT id_consultorio AS id, numero AS nombre, piso, activo FROM consultorio ORDER BY numero');
sql('post', '/consultorios', A, 'INSERT INTO consultorio (numero, piso) VALUES ($1,$2) RETURNING *', ['numero', 'piso']);

// HU13
sql('get', '/medicos', T, `SELECT m.id_medico AS id, m.nombre_completo AS nombre, m.registro_profesional AS registro,
  e.nombre AS especialidad, c.numero AS consultorio, s.nombre_completo AS supervisor, m.activo,
  (SELECT string_agg(telefono, ', ') FROM medico_telefono t WHERE t.id_medico=m.id_medico) AS telefonos
  FROM medico m JOIN especialidad e USING (id_especialidad)
  LEFT JOIN consultorio c USING (id_consultorio) LEFT JOIN medico s ON s.id_medico=m.id_supervisor
  WHERE $1::text IS NULL OR m.nombre_completo ILIKE '%'||$1||'%' OR m.registro_profesional=$1 ORDER BY 2`, ['buscar']);
// Médico y teléfono se guardan juntos en una sola sentencia
sql('post', '/medicos', A, `WITH m AS (INSERT INTO medico (registro_profesional, nombre_completo, id_especialidad, id_consultorio, id_supervisor)
  VALUES ($1,$2,$3,$4,$5) RETURNING id_medico)
  INSERT INTO medico_telefono SELECT id_medico, $6 FROM m RETURNING *`,
  ['registro', 'nombre', 'id_especialidad', 'id_consultorio', 'id_supervisor', 'telefono']);
sql('put', '/medicos/:id', A, `UPDATE medico SET nombre_completo=COALESCE($2,nombre_completo), id_especialidad=COALESCE($3,id_especialidad),
  id_consultorio=COALESCE($4,id_consultorio), id_supervisor=COALESCE($5,id_supervisor), activo=COALESCE($6,activo)
  WHERE id_medico=$1 RETURNING *`, ['id', 'nombre', 'id_especialidad', 'id_consultorio', 'id_supervisor', 'activo']);
sql('post', '/telefonos', A, 'INSERT INTO medico_telefono VALUES ($1,$2) RETURNING *', ['id_medico', 'telefono']);

// HU15
sql('get', '/horarios', T, `SELECT h.id_horario AS id, m.nombre_completo AS medico, dia_semana, hora_inicio, hora_fin
  FROM horario h JOIN medico m USING (id_medico) ORDER BY 2, array_position(${DIA}, dia_semana::text), 4`);
sql('post', '/horarios', A, 'INSERT INTO horario (id_medico, dia_semana, hora_inicio, hora_fin) VALUES ($1,$2,$3,$4) RETURNING *', ['id_medico', 'dia', 'inicio', 'fin']);
sql('put', '/horarios/:id', A, `UPDATE horario SET dia_semana=COALESCE($2,dia_semana), hora_inicio=COALESCE($3,hora_inicio),
  hora_fin=COALESCE($4,hora_fin) WHERE id_horario=$1 RETURNING *`, ['id', 'dia', 'inicio', 'fin']);
sql('delete', '/horarios/:id', A, 'DELETE FROM horario WHERE id_horario=$1 RETURNING *', ['id']);

// HU16: franjas libres = horario menos citas
sql('get', '/disponibles', ['recepcionista'], `SELECT m.nombre_completo AS medico, c.numero AS consultorio, l.libres
  FROM medico m JOIN horario h ON h.id_medico=m.id_medico AND h.dia_semana=${DIA}[EXTRACT(ISODOW FROM $2::date)::int]
  LEFT JOIN consultorio c USING (id_consultorio)
  CROSS JOIN LATERAL (SELECT string_agg(to_char(lower(r),'HH24:MI')||'-'||to_char(upper(r),'HH24:MI'), ', ') AS libres
    FROM unnest(tsmultirange(tsrange($2::date+h.hora_inicio, $2::date+h.hora_fin)) - COALESCE((
      SELECT range_agg(tsrange(x.fecha_hora_programada, x.fecha_hora_programada+make_interval(mins=>t.duracion_minutos)))
      FROM cita x JOIN tipo_consulta t USING (id_tipo_consulta)
      WHERE x.id_medico=m.id_medico AND x.estado_cita<>'cancelada'), '{}'::tsmultirange)) r) l
  WHERE m.activo AND m.id_especialidad=$1 AND l.libres IS NOT NULL ORDER BY 1`, ['id_especialidad', 'fecha']);
// HU17
sql('get', '/oferta', ['directivo'], `SELECT e.nombre AS especialidad, e.activo,
  (SELECT count(*) FROM medico m WHERE m.id_especialidad=e.id_especialidad AND m.activo) AS medicos_activos,
  (SELECT string_agg(s.nombre_servicio, ', ') FROM especialidad_servicio x JOIN servicio_adicional s USING (id_servicio)
   WHERE x.id_especialidad=e.id_especialidad) AS servicios
  FROM especialidad e WHERE $1::boolean IS NULL OR e.activo=$1 ORDER BY 1`, ['activo']);
// HU18
sql('get', '/ocupacion', ['directivo'], `WITH p AS (SELECT h.id_medico, SUM(EXTRACT(EPOCH FROM h.hora_fin-h.hora_inicio))/3600 AS horas
    FROM generate_series($1::date, $2::date, interval '1 day') d
    JOIN horario h ON h.dia_semana=${DIA}[EXTRACT(ISODOW FROM d)::int] GROUP BY 1),
  o AS (SELECT c.id_medico, SUM(t.duracion_minutos)/60.0 AS horas FROM cita c JOIN tipo_consulta t USING (id_tipo_consulta)
    WHERE c.estado_cita IN ('en curso','finalizada') AND c.fecha_hora_programada::date BETWEEN $1 AND $2 GROUP BY 1)
  SELECT m.nombre_completo AS medico, round(p.horas,2) AS horas_disponibles, round(COALESCE(o.horas,0),2) AS horas_ocupadas,
    round(100*COALESCE(o.horas,0)/p.horas,1) AS porcentaje
  FROM medico m JOIN p USING (id_medico) LEFT JOIN o USING (id_medico)
  WHERE $3::int IS NULL OR m.id_especialidad=$3 ORDER BY 4 DESC`, ['desde', 'hasta', 'id_especialidad']);
module.exports = router;
