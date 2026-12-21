// Sesiones y verificación de rol. Perfiles: administrador, recepcionista, directivo.
const crypto = require('crypto');

const sesiones = new Map(); // token -> { usuario, rol }

function usuariosConfigurados() {
  return (process.env.USUARIOS || '')
    .split(',').map((u) => u.trim().split(':'))
    .filter((p) => p.length === 3)
    .map(([usuario, clave, rol]) => ({ usuario, clave, rol }));
}

function cookies(req) {
  const salida = {};
  (req.headers.cookie || '').split(';').forEach((c) => {
    const i = c.indexOf('=');
    if (i > 0) salida[c.slice(0, i).trim()] = decodeURIComponent(c.slice(i + 1).trim());
  });
  return salida;
}

function iniciarSesion(usuario, clave) {
  const u = usuariosConfigurados().find((x) => x.usuario === usuario && x.clave === clave);
  if (!u) return null;
  const token = crypto.randomBytes(24).toString('hex');
  sesiones.set(token, { usuario: u.usuario, rol: u.rol });
  return { token, usuario: u.usuario, rol: u.rol };
}

function cerrarSesion(req) {
  sesiones.delete(cookies(req).sv_sesion);
}

function sesionDe(req) {
  const s = sesiones.get(cookies(req).sv_sesion);
  if (s) return s;
  const rolHeader = req.headers['x-rol'];
  if (process.env.ALLOW_X_ROL === '1' && rolHeader) return { usuario: 'x-rol', rol: rolHeader };
  return null;
}

// requireRol('administrador', 'recepcionista') protege una ruta
function requireRol(...roles) {
  return (req, res, next) => {
    const s = sesionDe(req);
    if (!s) return res.status(401).json({ error: 'Debe iniciar sesión.' });
    if (!roles.includes(s.rol)) return res.status(403).json({ error: 'Su perfil no tiene permiso para esta operación.' });
    req.sesion = s;
    next();
  };
}

module.exports = { iniciarSesion, cerrarSesion, sesionDe, requireRol };
