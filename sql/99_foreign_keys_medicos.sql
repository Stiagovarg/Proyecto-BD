-- =====================================================
-- Archivo: 99_foreign_keys_medicos.sql
-- FK de médicos hacia tablas de otros módulos.
-- Se ejecuta AL FINAL, cuando ya existe servicio_adicional.
-- =====================================================

ALTER TABLE especialidad_servicio
    ADD CONSTRAINT fk_espserv_servicio FOREIGN KEY (id_servicio)
        REFERENCES servicio_adicional (id_servicio) ON DELETE RESTRICT ON UPDATE CASCADE;

-- HU9: la cita agendada debe caber completa en un horario del médico.
-- Solo revisa citas 'agendada': la atención sin cita (HU11) nace 'en curso'.
CREATE FUNCTION fn_cita_dentro_de_horario() RETURNS trigger AS $$
DECLARE
    v_dia VARCHAR(12);
    v_fin TIMESTAMP;
BEGIN
    v_dia := (ARRAY['lunes','martes','miercoles','jueves','viernes','sabado','domingo'])
             [EXTRACT(ISODOW FROM NEW.fecha_hora_programada)::int];

    SELECT NEW.fecha_hora_programada + make_interval(mins => duracion_minutos)
      INTO v_fin
      FROM tipo_consulta
     WHERE id_tipo_consulta = NEW.id_tipo_consulta;

    IF NOT EXISTS (
        SELECT 1 FROM horario h
        WHERE h.id_medico = NEW.id_medico
          AND h.dia_semana = v_dia
          AND NEW.fecha_hora_programada >= NEW.fecha_hora_programada::date + h.hora_inicio
          AND v_fin <= NEW.fecha_hora_programada::date + h.hora_fin
    ) THEN
        RAISE EXCEPTION 'La cita está fuera del horario de atención del médico (día %).', v_dia;
    END IF;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_cita_dentro_de_horario
BEFORE INSERT OR UPDATE OF id_medico, fecha_hora_programada, id_tipo_consulta ON cita
FOR EACH ROW WHEN (NEW.estado_cita = 'agendada')
EXECUTE FUNCTION fn_cita_dentro_de_horario();

-- HU11: solo se asigna un médico activo y dentro de su horario
CREATE FUNCTION fn_turno_medico_disponible() RETURNS trigger AS $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM medico m JOIN horario h USING (id_medico)
        WHERE m.id_medico = NEW.id_medico AND m.activo
          AND h.dia_semana = (ARRAY['lunes','martes','miercoles','jueves','viernes','sabado','domingo'])
              [EXTRACT(ISODOW FROM LOCALTIMESTAMP)::int]
          AND LOCALTIME >= h.hora_inicio AND LOCALTIME < h.hora_fin
    ) THEN
        RAISE EXCEPTION 'El médico no está disponible en este momento.';
    END IF;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_turno_medico_disponible
BEFORE INSERT OR UPDATE OF id_medico ON turno
FOR EACH ROW WHEN (NEW.estado_turno = 'asignado')
EXECUTE FUNCTION fn_turno_medico_disponible();
