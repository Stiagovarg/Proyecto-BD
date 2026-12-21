-- Datos de prueba del módulo de médicos (antes de los datos de citas)

INSERT INTO especialidad (nombre, descripcion) VALUES
 ('Medicina general', 'Atención primaria'),
 ('Odontología',      'Salud oral'),
 ('Fisioterapia',     'Rehabilitación física');

INSERT INTO consultorio (numero, piso) VALUES ('101', 1), ('102', 1), ('201', 2);

INSERT INTO medico (registro_profesional, nombre_completo, id_especialidad, id_consultorio) VALUES
 ('RP-001', 'Dra. Elena Rojas', 1, 1),
 ('RP-002', 'Dr. Carlos Mejía', 2, 2);

INSERT INTO medico (registro_profesional, nombre_completo, id_especialidad, id_consultorio, id_supervisor) VALUES
 ('RP-003', 'Dra. Laura Gil', 3, 3, 1);

INSERT INTO medico_telefono (id_medico, telefono) VALUES
 (1, '3001112233'), (1, '6022223344'), (2, '3104445566'), (3, '3207778899');

INSERT INTO horario (id_medico, dia_semana, hora_inicio, hora_fin) VALUES
 (1, 'lunes',     '08:00', '12:00'),
 (1, 'martes',    '08:00', '12:00'),
 (2, 'lunes',     '14:00', '18:00'),
 (2, 'miercoles', '08:00', '12:00'),
 (3, 'viernes',   '08:00', '16:00');
