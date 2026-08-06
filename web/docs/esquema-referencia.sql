-- Referencia del esquema producido por las migraciones de Alembic de api/,
-- capturada el 2026-08-05. Antes de volcar hay que dejar la base al dia con
-- las migraciones de Alembic (si no, el volcado sale vacio):
--   alembic upgrade head
-- y recien despues volcar el esquema con:
--   pg_dump -U talacea --schema-only --no-owner --no-privileges talacea
--
-- Existe para verificar que el esquema Drizzle de web/ produce las mismas
-- tablas. Se conserva despues de borrar api/: es el unico registro de cual era
-- el esquema de origen. No se edita a mano.

--
-- PostgreSQL database dump
--

\restrict rNQIisJ4dkyrag3gHcvf7iE33dgK2XFRNshvDLordQpFp3NKmfv0HPJIP0KLUTr

-- Dumped from database version 16.14 (Debian 16.14-1.pgdg13+1)
-- Dumped by pg_dump version 16.14 (Debian 16.14-1.pgdg13+1)

SET statement_timeout = 0;
SET lock_timeout = 0;
SET idle_in_transaction_session_timeout = 0;
SET client_encoding = 'UTF8';
SET standard_conforming_strings = on;
SELECT pg_catalog.set_config('search_path', '', false);
SET check_function_bodies = false;
SET xmloption = content;
SET client_min_messages = warning;
SET row_security = off;

SET default_tablespace = '';

SET default_table_access_method = heap;

--
-- Name: alembic_version; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.alembic_version (
    version_num character varying(32) NOT NULL
);


--
-- Name: corrida; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.corrida (
    id uuid NOT NULL,
    agente character varying(30) NOT NULL,
    estado character varying(20) NOT NULL,
    session_id character varying(100),
    iniciada_en timestamp with time zone NOT NULL,
    terminada_en timestamp with time zone,
    costo_usd double precision,
    error text
);


--
-- Name: episodio; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.episodio (
    id uuid NOT NULL,
    paciente_id uuid NOT NULL,
    especialidad character varying(200) NOT NULL,
    establecimiento character varying(150) NOT NULL,
    fecha_ingreso date NOT NULL,
    es_ges boolean NOT NULL,
    plazo_ges_dias integer,
    fecha_ultimo_movimiento date NOT NULL,
    estado_ruta character varying(50) NOT NULL,
    codigo_diagnostico character varying(20),
    diagnostico text,
    sospecha_diag text,
    motivo_resumen text,
    prioridad character varying(50),
    estado_revision character varying(60),
    origen_dato character varying(50),
    usuario_creacion character varying(60),
    fecha_creacion_registro date,
    usuario_ultima_modificacion character varying(60),
    clave_maestra character varying(400)
);


--
-- Name: evento_corrida; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.evento_corrida (
    id uuid NOT NULL,
    corrida_id uuid NOT NULL,
    orden integer NOT NULL,
    tipo character varying(30) NOT NULL,
    contenido text NOT NULL,
    creado_en timestamp with time zone NOT NULL
);


--
-- Name: fuente; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.fuente (
    id uuid NOT NULL,
    nombre character varying(100) NOT NULL,
    salud character varying(20) NOT NULL,
    ultima_lectura timestamp with time zone,
    registros_leidos integer NOT NULL,
    etiqueta character varying(150) NOT NULL,
    detalle text NOT NULL,
    slug character varying(100) NOT NULL
);


--
-- Name: hito; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.hito (
    id uuid NOT NULL,
    episodio_id uuid NOT NULL,
    tipo character varying(50) NOT NULL,
    fecha date,
    observacion text,
    fuente_id uuid NOT NULL
);


--
-- Name: incidencia; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.incidencia (
    id uuid NOT NULL,
    episodio_id uuid,
    corrida_id uuid,
    motivo text NOT NULL,
    estado character varying(20) NOT NULL,
    fuente_id uuid NOT NULL
);


--
-- Name: paciente; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.paciente (
    id uuid NOT NULL,
    nombre character varying(200) NOT NULL,
    rut character varying(20) NOT NULL,
    prevision character varying(50),
    edad_rango character varying(20) NOT NULL,
    telefono character varying(30),
    comuna character varying(100),
    region character varying(100),
    sexo character varying(10)
);


--
-- Name: propuesta; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.propuesta (
    id uuid NOT NULL,
    episodio_id uuid NOT NULL,
    corrida_id uuid,
    agente character varying(30) NOT NULL,
    motivo text NOT NULL,
    accion_propuesta text NOT NULL,
    accion_aprobada text,
    nota text,
    estado character varying(20) NOT NULL,
    resolutor character varying(100),
    resuelta_en timestamp with time zone
);


--
-- Name: tabla_maestra_tipo; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.tabla_maestra_tipo (
    row_id integer NOT NULL,
    clave_natural text NOT NULL,
    rut_paciente text,
    nombre_paciente text,
    telefono_contacto text,
    codigo_diagnostico text,
    diagnostico text,
    sospecha_diag text,
    motivo_resumen text,
    prioridad text,
    ges text,
    especialidad_destino text,
    estado_revision text,
    fecha_ingreso_lista date,
    fecha_ultima_actualizacion date,
    dias_en_espera integer,
    alerta_vencimiento text,
    establecimiento_origen text,
    comuna_paciente text,
    region text,
    sexo integer,
    edad_rango text,
    prevision integer,
    origen_dato text,
    usuario_creacion text,
    fecha_creacion_registro date,
    usuario_ultima_modificacion text
);


--
-- Name: tabla_maestra_tipo_row_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.tabla_maestra_tipo_row_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: tabla_maestra_tipo_row_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.tabla_maestra_tipo_row_id_seq OWNED BY public.tabla_maestra_tipo.row_id;


--
-- Name: tabla_maestra_tipo row_id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.tabla_maestra_tipo ALTER COLUMN row_id SET DEFAULT nextval('public.tabla_maestra_tipo_row_id_seq'::regclass);


--
-- Name: alembic_version alembic_version_pkc; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.alembic_version
    ADD CONSTRAINT alembic_version_pkc PRIMARY KEY (version_num);


--
-- Name: corrida corrida_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.corrida
    ADD CONSTRAINT corrida_pkey PRIMARY KEY (id);


--
-- Name: episodio episodio_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.episodio
    ADD CONSTRAINT episodio_pkey PRIMARY KEY (id);


--
-- Name: evento_corrida evento_corrida_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.evento_corrida
    ADD CONSTRAINT evento_corrida_pkey PRIMARY KEY (id);


--
-- Name: fuente fuente_nombre_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.fuente
    ADD CONSTRAINT fuente_nombre_key UNIQUE (nombre);


--
-- Name: fuente fuente_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.fuente
    ADD CONSTRAINT fuente_pkey PRIMARY KEY (id);


--
-- Name: hito hito_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.hito
    ADD CONSTRAINT hito_pkey PRIMARY KEY (id);


--
-- Name: incidencia incidencia_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.incidencia
    ADD CONSTRAINT incidencia_pkey PRIMARY KEY (id);


--
-- Name: paciente paciente_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.paciente
    ADD CONSTRAINT paciente_pkey PRIMARY KEY (id);


--
-- Name: propuesta propuesta_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.propuesta
    ADD CONSTRAINT propuesta_pkey PRIMARY KEY (id);


--
-- Name: tabla_maestra_tipo tabla_maestra_tipo_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.tabla_maestra_tipo
    ADD CONSTRAINT tabla_maestra_tipo_pkey PRIMARY KEY (row_id);


--
-- Name: hito uq_hito_episodio_tipo_fuente; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.hito
    ADD CONSTRAINT uq_hito_episodio_tipo_fuente UNIQUE (episodio_id, tipo, fuente_id);


--
-- Name: ix_corrida_agente; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_corrida_agente ON public.corrida USING btree (agente);


--
-- Name: ix_episodio_clave_maestra; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX ix_episodio_clave_maestra ON public.episodio USING btree (clave_maestra);


--
-- Name: ix_episodio_especialidad; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_episodio_especialidad ON public.episodio USING btree (especialidad);


--
-- Name: ix_episodio_paciente_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_episodio_paciente_id ON public.episodio USING btree (paciente_id);


--
-- Name: ix_episodio_prioridad; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_episodio_prioridad ON public.episodio USING btree (prioridad);


--
-- Name: ix_evento_corrida_corrida_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_evento_corrida_corrida_id ON public.evento_corrida USING btree (corrida_id);


--
-- Name: ix_fuente_slug; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX ix_fuente_slug ON public.fuente USING btree (slug);


--
-- Name: ix_hito_episodio_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_hito_episodio_id ON public.hito USING btree (episodio_id);


--
-- Name: ix_hito_fuente_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_hito_fuente_id ON public.hito USING btree (fuente_id);


--
-- Name: ix_incidencia_estado; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_incidencia_estado ON public.incidencia USING btree (estado);


--
-- Name: ix_incidencia_fuente_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_incidencia_fuente_id ON public.incidencia USING btree (fuente_id);


--
-- Name: ix_paciente_rut; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX ix_paciente_rut ON public.paciente USING btree (rut);


--
-- Name: ix_propuesta_episodio_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_propuesta_episodio_id ON public.propuesta USING btree (episodio_id);


--
-- Name: ix_propuesta_estado; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_propuesta_estado ON public.propuesta USING btree (estado);


--
-- Name: ix_tabla_maestra_tipo_clave_natural; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX ix_tabla_maestra_tipo_clave_natural ON public.tabla_maestra_tipo USING btree (clave_natural);


--
-- Name: episodio episodio_paciente_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.episodio
    ADD CONSTRAINT episodio_paciente_id_fkey FOREIGN KEY (paciente_id) REFERENCES public.paciente(id);


--
-- Name: evento_corrida evento_corrida_corrida_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.evento_corrida
    ADD CONSTRAINT evento_corrida_corrida_id_fkey FOREIGN KEY (corrida_id) REFERENCES public.corrida(id);


--
-- Name: hito fk_hito_fuente_id_fuente; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.hito
    ADD CONSTRAINT fk_hito_fuente_id_fuente FOREIGN KEY (fuente_id) REFERENCES public.fuente(id);


--
-- Name: incidencia fk_incidencia_fuente_id_fuente; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.incidencia
    ADD CONSTRAINT fk_incidencia_fuente_id_fuente FOREIGN KEY (fuente_id) REFERENCES public.fuente(id);


--
-- Name: hito hito_episodio_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.hito
    ADD CONSTRAINT hito_episodio_id_fkey FOREIGN KEY (episodio_id) REFERENCES public.episodio(id);


--
-- Name: incidencia incidencia_corrida_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.incidencia
    ADD CONSTRAINT incidencia_corrida_id_fkey FOREIGN KEY (corrida_id) REFERENCES public.corrida(id);


--
-- Name: incidencia incidencia_episodio_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.incidencia
    ADD CONSTRAINT incidencia_episodio_id_fkey FOREIGN KEY (episodio_id) REFERENCES public.episodio(id);


--
-- Name: propuesta propuesta_corrida_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.propuesta
    ADD CONSTRAINT propuesta_corrida_id_fkey FOREIGN KEY (corrida_id) REFERENCES public.corrida(id);


--
-- Name: propuesta propuesta_episodio_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.propuesta
    ADD CONSTRAINT propuesta_episodio_id_fkey FOREIGN KEY (episodio_id) REFERENCES public.episodio(id);


--
-- PostgreSQL database dump complete
--

\unrestrict rNQIisJ4dkyrag3gHcvf7iE33dgK2XFRNshvDLordQpFp3NKmfv0HPJIP0KLUTr

