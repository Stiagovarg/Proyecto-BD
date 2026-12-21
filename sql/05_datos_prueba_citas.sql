-- =====================================================
-- Datos de prueba del módulo de tarifas y citas
-- (ejecutar después de 99_foreign_keys_citas.sql y antes de los datos de facturación)
-- Las citas 1 a 5 conservan los mismos ids y pacientes que usa facturación:
--   1 y 2 finalizadas, 3 agendada, 4 finalizada (paciente con convenio vencido), 5 en curso.
-- La cita 6 está cancelada y comparte médico y hora con la cita 3: el cupo queda libre.
-- =====================================================

INSERT INTO tipo_consulta (nombre, descripcion, costo_base, duracion_minutos) VALUES
 ('General',       'Consulta de medicina general',        60000,  30),
 ('Especializada', 'Consulta con médico especialista',   120000,  45),
 ('Odontológica',  'Consulta de odontología',             80000,  40),
 ('Urgencias',     'Atención de urgencias',              150000,  30);

INSERT INTO cita (id_paciente, id_medico, id_tipo_consulta, fecha_hora_programada, hora_llegada, estado_cita) VALUES
 (1, 1, 1, now() - interval '2 hours', now() - interval '2 hours', 'finalizada'),
 (2, 2, 2, now() - interval '3 hours', now() - interval '3 hours', 'finalizada'),
 (1, 1, 2, now() + interval '1 day',   NULL,                       'agendada'),
 (3, 2, 1, now() - interval '1 day',   now() - interval '1 day',   'finalizada'),
 (2, 1, 1, now() - interval '1 hour',  now() - interval '1 hour',  'en curso'),
 (2, 1, 3, now() + interval '1 day',   NULL,                       'cancelada');

INSERT INTO turno (id_paciente, id_medico, prioridad, estado_turno) VALUES
 (2, NULL, 3, 'en espera'),
 (3, 2,    2, 'asignado');
