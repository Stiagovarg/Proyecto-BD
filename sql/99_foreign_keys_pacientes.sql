-- FK del módulo 1 hacia otros módulos (cuando ya existe tipo_consulta)
ALTER TABLE descuento
    ADD CONSTRAINT fk_descuento_tipo_consulta FOREIGN KEY (id_tipo_consulta)
        REFERENCES tipo_consulta (id_tipo_consulta) ON DELETE RESTRICT ON UPDATE CASCADE;
