-- Datos de prueba del módulo 1 (antes de 05_datos_prueba_citas.sql)
BEGIN;
INSERT INTO aseguradora (nit, nombre, telefono) VALUES ('900000001-1','Aseguradora Demo','6022000000');
INSERT INTO empresa (nit, razon_social) VALUES ('900000002-2','Empresa Demo S.A.S.');
INSERT INTO convenio (id_empresa, nombre, fecha_inicio, fecha_fin, beneficios)
VALUES (1,'Convenio vigente', CURRENT_DATE - 365, CURRENT_DATE + 365, 'Prioridad en agendamiento'),
(1,'Convenio vencido', CURRENT_DATE - 730, CURRENT_DATE - 30, NULL);
INSERT INTO paciente (tipo_documento, numero_documento, primer_nombre, primer_apellido,
                      fecha_nacimiento, ciudad, barrio, calle, categoria) VALUES
('CC','1001','Ana','Pérez','1995-03-10','Tuluá','Centro','Cra 1 # 2-3','convenio'),
('CC','1002','Luis','Gómez','1988-07-22','Tuluá','Centro','Cl 4 # 5-6','afiliado'),
('CC','1003','Marta','Ruiz','1990-01-15','Tuluá','Centro','Cl 7 # 8-9','convenio');
INSERT INTO telefono_paciente VALUES (1,'3000000001'), (2,'3000000002'), (3,'3000000003');
INSERT INTO afiliado (id_paciente, id_aseguradora, numero_afiliacion, regimen) VALUES (2,1,'AF-001','contributivo');
INSERT INTO convenio_empresa (id_paciente, id_convenio, carnet_empresarial) VALUES (1,1,'EMP-001'), (3,2,'EMP-002');
COMMIT;
