const express = require('express');
const { iniciarSesion, cerrarSesion, sesionDe } = require('../rol');

const router = express.Router();

router.post('/login', (req, res) => {
  const { usuario, clave } = req.body || {};
  const s = iniciarSesion(String(usuario || ''), String(clave || ''));
  if (!s) return res.status(401).json({ error: 'Usuario o clave incorrectos.' });
  res.setHeader('Set-Cookie', `sv_sesion=${s.token}; HttpOnly; SameSite=Strict; Path=/`);
  res.json({ usuario: s.usuario, rol: s.rol });
});

router.post('/logout', (req, res) => {
  cerrarSesion(req);
  res.setHeader('Set-Cookie', 'sv_sesion=; Max-Age=0; Path=/');
  res.json({ ok: true });
});

router.get('/me', (req, res) => {
  const s = sesionDe(req);
  if (!s) return res.status(401).json({ error: 'Sin sesión.' });
  res.json({ usuario: s.usuario, rol: s.rol });
});

module.exports = router;
