// Recrea la base desde cero y ejecuta los scripts SQL en orden.
// Uso: npm run db:reset | npm run db:reset:sin-dev | npm run db:reset -- --yes
require('dotenv').config();
const fs = require('fs');
const path = require('path');
const readline = require('readline');
const { Client } = require('pg');

const ORDEN = [
  '01_pacientes.sql',
  '02_citas.sql',
  '03_medicos.sql',
  '99_foreign_keys_pacientes.sql',
  '99_foreign_keys_citas.sql',
  '05_datos_prueba_medicos.sql',
  '05_datos_prueba_pacientes.sql',
  '05_datos_prueba_citas.sql',
  '05b_datos_prueba_descuento.sql',
  '04_facturacion.sql',
  '99_foreign_keys_facturacion.sql',
  '99_foreign_keys_medicos.sql',
  '05_datos_prueba_facturacion.sql',
  '05b_datos_prueba_especialidad_servicio.sql',
];
const SIN_DEV = []; // ya no hay tablas temporales de desarrollo

const conn = { host: process.env.PGHOST, port: Number(process.env.PGPORT || 5432), user: process.env.PGUSER, password: process.env.PGPASSWORD };
const base = process.env.PGDATABASE;

function preguntar(texto) {
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  return new Promise((ok) => rl.question(texto, (r) => { rl.close(); ok(r); }));
}

(async () => {
  if (!base) throw new Error('Falta PGDATABASE en .env');
  if (!process.argv.includes('--yes')) {
    const r = await preguntar(`Se borrará todo el contenido de "${base}". Escriba el nombre de la base para confirmar: `);
    if (r.trim() !== base) { console.log('Cancelado.'); return; }
  }
  const admin = new Client({ ...conn, database: 'postgres' });
  await admin.connect();
  const existe = await admin.query('SELECT 1 FROM pg_database WHERE datname = $1', [base]);
  if (!existe.rows.length) { await admin.query(`CREATE DATABASE "${base.replace(/"/g, '')}"`); console.log(`Base ${base} creada.`); }
  await admin.end();

  const db = new Client({ ...conn, database: base });
  await db.connect();
  await db.query('DROP SCHEMA public CASCADE; CREATE SCHEMA public;');
  const lista = process.argv.includes('--sin-dev') ? ORDEN.filter((f) => !SIN_DEV.includes(f)) : ORDEN;
  for (const f of lista) {
    await db.query(fs.readFileSync(path.join(__dirname, '..', '..', 'sql', f), 'utf8'));
    console.log('OK ', f);
  }
  await db.end();
})().catch((e) => { console.error('Error:', e.message); process.exit(1); });
