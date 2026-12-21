-- =====================================================
-- SOLO DESARROLLO: tablas mínimas de otros módulos para probar facturación y citas.
-- NO va en el PDF ni en la entrega. Se reemplaza por 01_pacientes.sql y
-- 03_medicos.sql cuando John y Sergio terminen (mismos nombres de columna).
-- tipo_consulta y cita ya no están aquí: son del módulo 02_citas.sql.
-- =====================================================

CREATE TABLE paciente (
    id_paciente      INT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    tipo_documento   VARCHAR(3)   NOT NULL,
    numero_documento VARCHAR(20)  NOT NULL,
    nombre_completo  VARCHAR(120) NOT NULL,
    UNIQUE (tipo_documento, numero_documento)
);
CREATE TABLE medico (
    id_medico       INT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    nombre_completo VARCHAR(120) NOT NULL
);
CREATE TABLE convenio (
    id_convenio  INT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    nombre       VARCHAR(100) NOT NULL,
    fecha_inicio DATE NOT NULL,
    fecha_fin    DATE NOT NULL
);
CREATE TABLE convenio_empresa (
    id_paciente INT PRIMARY KEY REFERENCES paciente,
    id_convenio INT NOT NULL REFERENCES convenio
);

INSERT INTO paciente (tipo_documento, numero_documento, nombre_completo) VALUES
 ('CC','1001','Ana Pérez (convenio vigente)'),
 ('CC','1002','Luis Gómez (sin convenio)'),
 ('CC','1003','Marta Ruiz (convenio vencido)');
INSERT INTO medico (nombre_completo) VALUES ('Dra. Elena Rojas'), ('Dr. Carlos Mejía');
INSERT INTO convenio (nombre, fecha_inicio, fecha_fin) VALUES
 ('Convenio vigente',  CURRENT_DATE - 365, CURRENT_DATE + 365),
 ('Convenio vencido',  CURRENT_DATE - 730, CURRENT_DATE - 30);
INSERT INTO convenio_empresa (id_paciente, id_convenio) VALUES (1,1),(3,2);
