-- =====================================================
-- Proyecto: Centro Médico Salud Vital
-- Archivo: 02_citas.sql
-- Módulo: Tarifas y citas (HU 7-12)
-- Responsable: Juan Camilo García Solarte
-- Motor: PostgreSQL 15+
-- Orden de ejecución: 2 de 5 (las FK hacia paciente y medico
-- están en 99_foreign_keys_citas.sql)
-- =====================================================

-- ---------- TABLAS ----------

CREATE TABLE tipo_consulta (
    id_tipo_consulta INT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    nombre           VARCHAR(50)   NOT NULL,
    descripcion      VARCHAR(200),
    costo_base       NUMERIC(12,2),                      -- NULL = sin costo definido (HU7)
    duracion_minutos INT           NOT NULL DEFAULT 30,
    CONSTRAINT uq_tipo_consulta_nombre UNIQUE (nombre),
    CONSTRAINT ck_tipo_consulta_costo  CHECK (costo_base >= 0),
    CONSTRAINT ck_tipo_consulta_duracion CHECK (duracion_minutos > 0)
);

CREATE TABLE cita (
    id_cita               INT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    id_paciente           INT           NOT NULL,        -- FK en 99_foreign_keys_citas
    id_medico             INT           NOT NULL,        -- FK en 99_foreign_keys_citas
    id_tipo_consulta      INT           NOT NULL,
    fecha_hora_programada TIMESTAMP     NOT NULL,
    fecha_registro        TIMESTAMP     NOT NULL DEFAULT now(),
    hora_llegada          TIMESTAMP,
    estado_cita           VARCHAR(10)   NOT NULL DEFAULT 'agendada',
    observaciones         VARCHAR(500),
    costo_aplicado        NUMERIC(12,2) NOT NULL,        -- lo copia el trigger al agendar (HU8)
    CONSTRAINT fk_cita_tipo_consulta FOREIGN KEY (id_tipo_consulta)
        REFERENCES tipo_consulta (id_tipo_consulta) ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT ck_cita_estado  CHECK (estado_cita IN ('agendada','en curso','finalizada','cancelada')),
    CONSTRAINT ck_cita_llegada CHECK (estado_cita NOT IN ('en curso','finalizada') OR hora_llegada IS NOT NULL),
    CONSTRAINT ck_cita_costo   CHECK (costo_aplicado >= 0)
);

-- HU9: un médico no tiene dos citas en la misma fecha y hora (las canceladas no ocupan el cupo)
CREATE UNIQUE INDEX uq_cita_medico_hora
    ON cita (id_medico, fecha_hora_programada)
    WHERE estado_cita <> 'cancelada';

CREATE INDEX idx_cita_paciente ON cita (id_paciente, fecha_hora_programada);

CREATE TABLE turno (
    id_turno           INT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    id_paciente        INT          NOT NULL,            -- FK en 99_foreign_keys_citas
    id_medico          INT,                              -- FK en 99_foreign_keys_citas; NULL mientras espera
    id_cita            INT,
    fecha_hora_llegada TIMESTAMP    NOT NULL DEFAULT now(),
    prioridad          SMALLINT     NOT NULL DEFAULT 3,
    estado_turno       VARCHAR(12)  NOT NULL DEFAULT 'en espera',
    CONSTRAINT uq_turno_cita UNIQUE (id_cita),
    CONSTRAINT fk_turno_cita FOREIGN KEY (id_cita)
        REFERENCES cita (id_cita) ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT ck_turno_estado    CHECK (estado_turno IN ('en espera','asignado','atendido','cancelado')),
    CONSTRAINT ck_turno_prioridad CHECK (prioridad BETWEEN 1 AND 3),
    CONSTRAINT ck_turno_medico    CHECK (estado_turno NOT IN ('asignado','atendido') OR id_medico IS NOT NULL)
);

-- Orden de atención: prioridad y luego orden de llegada (HU11)
CREATE INDEX idx_turno_cola ON turno (estado_turno, prioridad, fecha_hora_llegada);

-- ---------- REGLAS DE NEGOCIO (triggers) ----------

-- HU7 y HU8: no se agenda con un tipo sin costo; la cita guarda el costo vigente al agendar
CREATE FUNCTION fn_cita_antes_de_insertar() RETURNS trigger AS $$
DECLARE v_costo NUMERIC(12,2);
BEGIN
    SELECT costo_base INTO v_costo FROM tipo_consulta WHERE id_tipo_consulta = NEW.id_tipo_consulta;
    IF v_costo IS NULL THEN
        RAISE EXCEPTION 'El tipo de consulta no tiene costo definido; no se puede agendar con él.';
    END IF;
    NEW.costo_aplicado := v_costo;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_cita_antes_de_insertar
BEFORE INSERT ON cita
FOR EACH ROW EXECUTE FUNCTION fn_cita_antes_de_insertar();

-- HU8: el costo aplicado no se modifica después de agendar
CREATE FUNCTION fn_cita_costo_inmutable() RETURNS trigger AS $$
BEGIN
    RAISE EXCEPTION 'El costo aplicado de una cita no se puede modificar.';
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_cita_costo_inmutable
BEFORE UPDATE OF costo_aplicado ON cita
FOR EACH ROW WHEN (NEW.costo_aplicado IS DISTINCT FROM OLD.costo_aplicado)
EXECUTE FUNCTION fn_cita_costo_inmutable();

-- HU10: transiciones de estado válidas
CREATE FUNCTION fn_cita_cambio_estado() RETURNS trigger AS $$
BEGIN
    IF NEW.estado_cita = OLD.estado_cita THEN
        RETURN NEW;
    END IF;
    IF OLD.estado_cita IN ('finalizada','cancelada') THEN
        RAISE EXCEPTION 'Una cita % no puede cambiar de estado.', OLD.estado_cita;
    END IF;
    IF NEW.estado_cita = 'agendada' THEN
        RAISE EXCEPTION 'Una cita no puede volver al estado agendada.';
    END IF;
    IF NEW.estado_cita = 'finalizada' AND OLD.estado_cita <> 'en curso' THEN
        RAISE EXCEPTION 'Solo una cita en curso puede finalizarse.';
    END IF;
    IF NEW.estado_cita = 'en curso' AND NEW.hora_llegada IS NULL THEN
        NEW.hora_llegada := now();
    END IF;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_cita_cambio_estado
BEFORE UPDATE OF estado_cita ON cita
FOR EACH ROW EXECUTE FUNCTION fn_cita_cambio_estado();

-- Pendiente de integrar con 03_medicos.sql (tablas de Sergio):
--   HU9: la cita debe quedar dentro del horario de atención del médico.
--   HU11: solo se asigna un turno a un médico disponible.
