
----------- INSERT DIM FECHAS ---------
CREATE OR REPLACE PROCEDURE bi.actualizar_dim_fechas()
LANGUAGE SQL AS $$

WITH fechas_origen AS (
    SELECT fecha_incorporacion::DATE AS fecha FROM bi.dim_colaboradores
    UNION ALL SELECT fecha_baja::DATE FROM bi.dim_colaboradores
    UNION ALL SELECT fecha_inicio_proyecto::DATE FROM bi.dim_proyectos
    UNION ALL SELECT fecha_fin_proyecto::DATE FROM bi.dim_proyectos
    UNION ALL SELECT id_fecha_inicio::DATE FROM bi.fact_asignaciones
    UNION ALL SELECT id_fecha_fin::DATE FROM bi.fact_asignaciones
    UNION ALL SELECT id_mes::DATE FROM bi.fact_registro_horas
    UNION ALL SELECT id_fecha_corte::DATE FROM bi.fact_calidad_datos
    UNION ALL SELECT CURRENT_DATE
    UNION ALL SELECT CURRENT_DATE + 90
),

rango_fechas AS (
    SELECT DATE_TRUNC('year', MIN(fecha))::DATE AS fecha_minima,
           (DATE_TRUNC('year', MAX(fecha)) + INTERVAL '1 year' - INTERVAL '1 day')::DATE AS fecha_maxima
    FROM fechas_origen WHERE fecha IS NOT NULL
),

calendario AS (
    SELECT GENERATE_SERIES(fecha_minima, fecha_maxima, INTERVAL '1 day')::DATE AS fecha
    FROM rango_fechas
)

INSERT INTO bi.dim_fechas (
    id_fecha, dia, dia_semana, es_dia_habil, semana_anio,
    mes, nombre_mes, trimestre, semestre, anio
)

SELECT fecha, EXTRACT(DAY FROM fecha)::INT,
    CASE EXTRACT(DOW FROM fecha)
        WHEN 0 THEN 'Domingo' WHEN 1 THEN 'Lunes' WHEN 2 THEN 'Martes'
        WHEN 3 THEN 'Miércoles' WHEN 4 THEN 'Jueves'
        WHEN 5 THEN 'Viernes' WHEN 6 THEN 'Sábado'
    END,
    CASE WHEN EXTRACT(ISODOW FROM fecha) BETWEEN 1 AND 5 THEN 1 ELSE 0 END,
    EXTRACT(WEEK FROM fecha)::INT, EXTRACT(MONTH FROM fecha)::INT,
    CASE EXTRACT(MONTH FROM fecha)
        WHEN 1 THEN 'Enero' WHEN 2 THEN 'Febrero' WHEN 3 THEN 'Marzo'
        WHEN 4 THEN 'Abril' WHEN 5 THEN 'Mayo' WHEN 6 THEN 'Junio'
        WHEN 7 THEN 'Julio' WHEN 8 THEN 'Agosto' WHEN 9 THEN 'Septiembre'
        WHEN 10 THEN 'Octubre' WHEN 11 THEN 'Noviembre' WHEN 12 THEN 'Diciembre'
    END,
    EXTRACT(QUARTER FROM fecha)::INT,
    CASE WHEN EXTRACT(MONTH FROM fecha) BETWEEN 1 AND 6 THEN 1 ELSE 2 END,
    EXTRACT(YEAR FROM fecha)::INT
FROM calendario
ON CONFLICT (id_fecha) DO NOTHING;

$$;

---------------------
CALL bi.actualizar_dim_fechas();

------------------------------
-- VINCULACIÓN DE FECHAS EN LAS DIMENSIONES
ALTER TABLE bi.dim_colaboradores
ADD CONSTRAINT fk_colaborador_fecha_incorporacion
    FOREIGN KEY (fecha_incorporacion)
    REFERENCES bi.dim_fechas(id_fecha),
ADD CONSTRAINT fk_colaborador_fecha_baja
    FOREIGN KEY (fecha_baja)
    REFERENCES bi.dim_fechas(id_fecha);


ALTER TABLE bi.dim_proyectos
ADD CONSTRAINT fk_proyecto_fecha_inicio
    FOREIGN KEY (fecha_inicio_proyecto)
    REFERENCES bi.dim_fechas(id_fecha),
ADD CONSTRAINT fk_proyecto_fecha_fin
    FOREIGN KEY (fecha_fin_proyecto)
    REFERENCES bi.dim_fechas(id_fecha);


ALTER TABLE bi.fact_asignaciones
ADD CONSTRAINT fk_asignacion_fecha_inicio
    FOREIGN KEY (id_fecha_inicio)
    REFERENCES bi.dim_fechas(id_fecha),
ADD CONSTRAINT fk_asignacion_fecha_fin
    FOREIGN KEY (id_fecha_fin)
    REFERENCES bi.dim_fechas(id_fecha);


ALTER TABLE bi.fact_registro_horas
ADD CONSTRAINT fk_registro_horas_mes
    FOREIGN KEY (id_mes)
    REFERENCES bi.dim_fechas(id_fecha);


ALTER TABLE bi.fact_calidad_datos
ADD CONSTRAINT fk_calidad_fecha_corte
    FOREIGN KEY (id_fecha_corte)
    REFERENCES bi.dim_fechas(id_fecha);