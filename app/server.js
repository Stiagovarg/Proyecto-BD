require('dotenv').config();
const express = require('express');
const fs = require('fs');
const path = require('path');

const app = express();
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

app.use('/api/auth', require('./routes/auth'));
app.use('/api/medicos', require('./routes/medicos'));
app.use('/api/pacientes', require('./routes/pacientes'));
app.use('/api/citas', require('./routes/citas'));
// El módulo de facturación de Santiago se monta si su archivo está en routes/
if (fs.existsSync(path.join(__dirname, 'routes', 'facturacion.js'))) {
  app.use('/api/facturacion', require('./routes/facturacion'));
}

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => console.log(`Salud Vital en http://localhost:${PORT}`));
