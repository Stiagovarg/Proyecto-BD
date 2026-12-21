-- =====================================================
-- Datos de prueba del módulo de facturación (ejecutar después de 99_foreign_keys)
-- Las citas 1, 2, 3 y 5 quedan limpias para probar el flujo en vivo.
-- La cita 4 trae cargos de este mes y del mes anterior para el reporte HU24.
-- =====================================================

INSERT INTO servicio_adicional (nombre_servicio, categoria, valor_unitario) VALUES
 ('Hemograma completo','Laboratorio',35000),
 ('Rayos X de tórax','Imagenología',90000),
 ('Sesión de fisioterapia','Fisioterapia',70000),
 ('Vacuna de influenza','Vacunación',55000);

INSERT INTO factura (id_paciente, id_cita) VALUES (3, 4);

INSERT INTO detalle_factura (id_factura, numero_linea, id_servicio, cantidad, valor_cobrado, fecha_hora_cargo) VALUES
 (1,1,1,2,35000, date_trunc('month', now()) + interval '2 days'),
 (1,2,2,1,90000, date_trunc('month', now()) + interval '3 days'),
 (1,3,1,1,35000, date_trunc('month', now()) - interval '10 days'),
 (1,4,4,3,55000, date_trunc('month', now()) - interval '12 days');
