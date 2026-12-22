// Módulo 1: pacientes, categorías, aseguradoras y convenios (HU 1-6)
const router = require('express').Router();
const pool = require('../db');
const { requireRol } = require('../rol');
const R = requireRol('recepcionista'), A = requireRol('administrador'), RA = requireRol('recepcionista', 'administrador');
const v = (x) => (x === undefined || x === '' ? null : x);
const fallo = (m) => Object.assign(new Error(m), { code: 'P0001' });

// Ejecuta cada petición en una transacción
const ruta = (fn) => async (req, res) => {
  const db = await pool.connect();
  try {
    await db.query('BEGIN');
    const d = { ...req.query, ...req.body, ...req.params };
    const q = async (t, campos = []) => (await db.query(t, campos.map((c) => v(d[c])))).rows;
    const out = await fn(q, d, db);
    await db.query('COMMIT');
    res.json(out);
  } catch (e) {
    await db.query('ROLLBACK');
    const msg = { 23505: 'Ya existe un registro con esa identificación, NIT, carnet o nombre.', 23503: 'Tiene datos asociados o la referencia no existe (una aseguradora con afiliados solo se desactiva).' }[e.code];
    if (msg || e.code === 'P0001') return res.status(409).json({ error: msg || e.message });
    if (/^2[23]/.test(e.code)) return res.status(400).json({ error: 'Revise los datos: falta alguno o no es válido.' });
    console.error(e); res.status(500).json({ error: 'Error interno.' });
  } finally { db.release(); }
};

const DOC = ['tipo_documento', 'numero_documento'];
const DATOS = ['primer_nombre', 'segundo_nombre', 'primer_apellido', 'segundo_apellido', 'fecha_nacimiento', 'correo', 'ciudad', 'barrio', 'calle', 'categoria'];
async function buscar(q) {
  const [p] = await q('SELECT * FROM paciente WHERE tipo_documento=$1 AND numero_documento=$2', DOC);
  if (!p) throw fallo('No existe un paciente con esa identificación.');
  return p;
}
async function categoria(q, d, db, id, cat) {
  if (cat === 'particular') await db.query('INSERT INTO particular (id_paciente) VALUES ($1)', [id]);
  if (cat === 'afiliado') {
    const r = await db.query(`INSERT INTO afiliado (id_paciente, id_aseguradora, numero_afiliacion, regimen)
      SELECT $1, id_aseguradora, $3, $4 FROM aseguradora WHERE id_aseguradora=$2 AND activo`,
      [id, v(d.id_aseguradora), v(d.numero_afiliacion), v(d.regimen)]);
    if (!r.rowCount) throw fallo('Indique una aseguradora activa.');
  }
  if (cat === 'convenio') {
    const r = await db.query(`INSERT INTO convenio_empresa (id_paciente, id_convenio, carnet_empresarial)
      SELECT $1, id_convenio, $3 FROM convenio WHERE id_convenio=$2 AND estado='activo' AND CURRENT_DATE BETWEEN fecha_inicio AND fecha_fin`,
      [id, v(d.id_convenio), v(d.carnet_empresarial)]);
    if (!r.rowCount) throw fallo('Indique un convenio vigente.');
  }
}
const telefono = (q) => q('INSERT INTO telefono_paciente SELECT id_paciente, $3 FROM paciente WHERE tipo_documento=$1 AND numero_documento=$2 ON CONFLICT DO NOTHING', [...DOC, 'telefono']);

// HU1 y HU3
router.post('/registro', R, ruta(async (q, d, db) => {
  const campos = [...DOC, ...DATOS];
  const [p] = await q(`INSERT INTO paciente (${campos}) VALUES (${campos.map((_, i) => '$' + (i + 1))}) RETURNING id_paciente`, campos);
  if (!d.telefono) throw fallo('Se requiere al menos un teléfono.');
  await telefono(q);
  await categoria(q, d, db, p.id_paciente, d.categoria);
  return [p];
}));
// HU2: la identificación no se modifica
router.put('/actualizar', R, ruta(async (q, d, db) => {
  const p = await buscar(q);
  const cambiaCategoria = d.categoria || d.id_aseguradora || d.id_convenio;
  const cat = d.categoria || p.categoria;
  if (cambiaCategoria) for (const t of ['afiliado', 'convenio_empresa', 'particular']) await db.query(`DELETE FROM ${t} WHERE id_paciente=$1`, [p.id_paciente]);
  await db.query(`UPDATE paciente SET correo=COALESCE($2,correo), ciudad=COALESCE($3,ciudad), barrio=COALESCE($4,barrio),
    calle=COALESCE($5,calle), categoria=$6 WHERE id_paciente=$1`, [p.id_paciente, v(d.correo), v(d.ciudad), v(d.barrio), v(d.calle), cat]);
  if (cambiaCategoria) await categoria(q, d, db, p.id_paciente, cat);
  if (d.telefono) {
    if (d.reemplazar_telefonos === 'true') await db.query('DELETE FROM telefono_paciente WHERE id_paciente=$1', [p.id_paciente]);
    await telefono(q);
  }
  return [p];
}));
router.get('/consulta', R, ruta(async (q) => {
  const p = await buscar(q);
  return q(`SELECT nombre_completo AS nombre, categoria, correo, ciudad, barrio, calle,
    (SELECT string_agg(telefono, ', ') FROM telefono_paciente t WHERE t.id_paciente=p.id_paciente) AS telefonos
    FROM paciente p WHERE id_paciente=${Number(p.id_paciente)}`);
}));
// HU4
router.get('/descuentos', R, ruta(async (q) => {
  await buscar(q);
  const filas = await q(`SELECT c.nombre AS convenio, t.nombre AS tipo_consulta, x.porcentaje
    FROM paciente p JOIN convenio_empresa e USING (id_paciente) JOIN convenio c USING (id_convenio)
    JOIN descuento x USING (id_convenio) JOIN tipo_consulta t USING (id_tipo_consulta)
    WHERE p.tipo_documento=$1 AND p.numero_documento=$2 AND c.estado='activo' AND CURRENT_DATE BETWEEN c.fecha_inicio AND c.fecha_fin`, DOC);
  if (!filas.length) throw fallo('El paciente no tiene convenio, está vencido o no tiene descuentos definidos.');
  return filas;
}));

// HU5
router.get('/empresas', RA, ruta((q) => q('SELECT id_empresa AS id, razon_social AS nombre, nit FROM empresa ORDER BY 2')));
router.post('/empresas', A, ruta((q) => q('INSERT INTO empresa (nit, razon_social, telefono, correo) VALUES ($1,$2,$3,$4) RETURNING *', ['nit', 'razon_social', 'telefono', 'correo'])));
router.get('/convenios', RA, ruta((q) => q('SELECT id_convenio AS id, nombre, fecha_inicio::text, fecha_fin::text, estado, beneficios FROM convenio ORDER BY nombre')));
router.post('/convenios', A, ruta((q) => q('INSERT INTO convenio (id_empresa, nombre, fecha_inicio, fecha_fin, beneficios) VALUES ($1,$2,$3,$4,$5) RETURNING *', ['id_empresa', 'nombre', 'fecha_inicio', 'fecha_fin', 'beneficios'])));
router.put('/convenios/:id', A, ruta((q) => q(`UPDATE convenio SET fecha_inicio=COALESCE($2,fecha_inicio), fecha_fin=COALESCE($3,fecha_fin),
  estado=COALESCE($4,estado), beneficios=COALESCE($5,beneficios) WHERE id_convenio=$1 RETURNING *`, ['id', 'fecha_inicio', 'fecha_fin', 'estado', 'beneficios'])));
router.get('/tipos', RA, ruta((q) => q('SELECT id_tipo_consulta AS id, nombre FROM tipo_consulta ORDER BY 1')));
router.post('/descuentos', A, ruta((q) => q(`INSERT INTO descuento (id_convenio, id_tipo_consulta, porcentaje) VALUES ($1,$2,$3)
  ON CONFLICT (id_convenio, id_tipo_consulta) DO UPDATE SET porcentaje=EXCLUDED.porcentaje RETURNING *`, ['id_convenio', 'id_tipo_consulta', 'porcentaje'])));
// HU6
router.get('/aseguradoras', RA, ruta((q) => q('SELECT id_aseguradora AS id, nombre, nit, telefono, activo FROM aseguradora ORDER BY nombre')));
router.post('/aseguradoras', A, ruta((q) => q('INSERT INTO aseguradora (nit, nombre, telefono) VALUES ($1,$2,$3) RETURNING *', ['nit', 'nombre', 'telefono'])));
router.put('/aseguradoras/:id', A, ruta((q) => q('UPDATE aseguradora SET nombre=COALESCE($2,nombre), telefono=COALESCE($3,telefono), activo=COALESCE($4,activo) WHERE id_aseguradora=$1 RETURNING *', ['id', 'nombre', 'telefono', 'activo'])));
router.delete('/aseguradoras/:id', A, ruta((q) => q('DELETE FROM aseguradora WHERE id_aseguradora=$1 RETURNING *', ['id'])));
module.exports = router;
