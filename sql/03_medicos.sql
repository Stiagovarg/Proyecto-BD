-- =====================================================
-- Proyecto: Centro Médico Salud Vital
-- Archivo: 03_medicos.sql
-- Módulo: Médicos, especialidades y horarios (HU 13-18)
-- Responsable: Sergio Alejandro Quintero Bolívar
-- Motor: PostgreSQL 15+
-- Orden de ejecución: 3 de 5 (la FK hacia servicio_adicional
-- está en 99_foreign_keys_medicos.sql)
-- =====================================================

-- ---------- TABLAS ----------

CREATE TABLE especialidad (
    id_especialidad INT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    nombre          VARCHAR(80)  NOT NULL,
    descripcion     VARCHAR(250),
    activo          BOOLEAN      NOT NULL DEFAULT TRUE,
    CONSTRAINT uq_especialidad_nombre UNIQUE (nombre)
);

CREATE TABLE consultorio (
    id_consultorio INT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    numero         VARCHAR(10) NOT NULL,
    piso           SMALLINT    NOT NULL,
    activo         BOOLEAN     NOT NULL DEFAULT TRUE,
    CONSTRAINT uq_consultorio_numero UNIQUE (numero),
    CONSTRAINT ck_consultorio_piso   CHECK (piso > 0)
);

CREATE TABLE medico (
    id_medico            INT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    registro_profesional VARCHAR(30)  NOT NULL,
    nombre_completo      VARCHAR(120) NOT NULL,
    id_especialidad      INT          NOT NULL,
    id_consultorio       INT,
    id_supervisor        INT,
    activo               BOOLEAN      NOT NULL DEFAULT TRUE,
    CONSTRAINT uq_medico_registro    UNIQUE (registro_profesional),
    CONSTRAINT uq_medico_consultorio UNIQUE (id_consultorio),        -- relación 1:1 del MER
    CONSTRAINT ck_medico_supervisor  CHECK (id_supervisor <> id_medico),
    CONSTRAINT fk_medico_especialidad FOREIGN KEY (id_especialidad)
        REFERENCES especialidad (id_especialidad) ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT fk_medico_consultorio FOREIGN KEY (id_consultorio)
        REFERENCES consultorio (id_consultorio) ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT fk_medico_supervisor FOREIGN KEY (id_supervisor)
        REFERENCES medico (id_medico) ON DELETE SET NULL ON UPDATE CASCADE
);

-- Teléfono es multivalorado en el MER
CREATE TABLE medico_telefono (
    id_medico INT         NOT NULL,
    telefono  VARCHAR(20) NOT NULL,
    CONSTRAINT pk_medico_telefono PRIMARY KEY (id_medico, telefono),
    CONSTRAINT fk_telefono_medico FOREIGN KEY (id_medico)
        REFERENCES medico (id_medico) ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE TABLE horario (
    id_horario  INT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    id_medico   INT         NOT NULL,
    dia_semana  VARCHAR(12) NOT NULL,
    hora_inicio TIME        NOT NULL,
    hora_fin    TIME        NOT NULL,
    CONSTRAINT ck_horario_dia CHECK (dia_semana IN
        ('lunes','martes','miercoles','jueves','viernes','sabado','domingo')),
    CONSTRAINT ck_horario_rango CHECK (hora_fin > hora_inicio),
    CONSTRAINT fk_horario_medico FOREIGN KEY (id_medico)
        REFERENCES medico (id_medico) ON DELETE RESTRICT ON UPDATE CASCADE
);

-- Servicios vinculados a cada especialidad (HU17)
CREATE TABLE especialidad_servicio (
    id_especialidad INT NOT NULL,
    id_servicio     INT NOT NULL,            -- FK en 99_foreign_keys_medicos
    CONSTRAINT pk_especialidad_servicio PRIMARY KEY (id_especialidad, id_servicio),
    CONSTRAINT fk_espserv_especialidad FOREIGN KEY (id_especialidad)
        REFERENCES especialidad (id_especialidad) ON DELETE CASCADE ON UPDATE CASCADE
);

-- ---------- REGLAS DE NEGOCIO (triggers) ----------

-- HU15: un médico no tiene dos horarios que se crucen el mismo día
CREATE FUNCTION fn_horario_sin_cruce() RETURNS trigger AS $$
BEGIN
    IF EXISTS (
        SELECT 1 FROM horario h
        WHERE h.id_medico = NEW.id_medico
          AND h.dia_semana = NEW.dia_semana
          AND h.id_horario <> NEW.id_horario
          AND NEW.hora_inicio < h.hora_fin
          AND NEW.hora_fin > h.hora_inicio
    ) THEN
        RAISE EXCEPTION 'El médico ya tiene un horario que se cruza el día % entre % y %.',
            NEW.dia_semana, NEW.hora_inicio, NEW.hora_fin;
    END IF;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_horario_sin_cruce
BEFORE INSERT OR UPDATE ON horario
FOR EACH ROW EXECUTE FUNCTION fn_horario_sin_cruce();
