-- =====================================================
-- Archivo: 99_foreign_keys_citas.sql
-- FK de tarifas y citas hacia tablas de otros módulos.
-- Se ejecuta AL FINAL de los DDL, cuando ya existen paciente y medico.
-- =====================================================

ALTER TABLE cita
    ADD CONSTRAINT fk_cita_paciente FOREIGN KEY (id_paciente)
        REFERENCES paciente (id_paciente) ON DELETE RESTRICT ON UPDATE CASCADE,
    ADD CONSTRAINT fk_cita_medico FOREIGN KEY (id_medico)
        REFERENCES medico (id_medico) ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE turno
    ADD CONSTRAINT fk_turno_paciente FOREIGN KEY (id_paciente)
        REFERENCES paciente (id_paciente) ON DELETE RESTRICT ON UPDATE CASCADE,
    ADD CONSTRAINT fk_turno_medico FOREIGN KEY (id_medico)
        REFERENCES medico (id_medico) ON DELETE RESTRICT ON UPDATE CASCADE;
