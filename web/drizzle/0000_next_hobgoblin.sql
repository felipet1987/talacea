CREATE TABLE "corrida" (
	"id" uuid PRIMARY KEY NOT NULL,
	"agente" varchar(30) NOT NULL,
	"estado" varchar(20) NOT NULL,
	"session_id" varchar(100),
	"iniciada_en" timestamp with time zone NOT NULL,
	"terminada_en" timestamp with time zone,
	"costo_usd" double precision,
	"error" text
);
--> statement-breakpoint
CREATE TABLE "episodio" (
	"id" uuid PRIMARY KEY NOT NULL,
	"paciente_id" uuid NOT NULL,
	"especialidad" varchar(200) NOT NULL,
	"establecimiento" varchar(150) NOT NULL,
	"fecha_ingreso" date NOT NULL,
	"es_ges" boolean NOT NULL,
	"plazo_ges_dias" integer,
	"fecha_ultimo_movimiento" date NOT NULL,
	"estado_ruta" varchar(50) NOT NULL,
	"codigo_diagnostico" varchar(20),
	"diagnostico" text,
	"sospecha_diag" text,
	"motivo_resumen" text,
	"prioridad" varchar(50),
	"estado_revision" varchar(60),
	"origen_dato" varchar(50),
	"usuario_creacion" varchar(60),
	"fecha_creacion_registro" date,
	"usuario_ultima_modificacion" varchar(60),
	"clave_maestra" varchar(400)
);
--> statement-breakpoint
CREATE TABLE "evento_corrida" (
	"id" uuid PRIMARY KEY NOT NULL,
	"corrida_id" uuid NOT NULL,
	"orden" integer NOT NULL,
	"tipo" varchar(30) NOT NULL,
	"contenido" text NOT NULL,
	"creado_en" timestamp with time zone NOT NULL
);
--> statement-breakpoint
CREATE TABLE "fuente" (
	"id" uuid PRIMARY KEY NOT NULL,
	"nombre" varchar(100) NOT NULL,
	"slug" varchar(100) NOT NULL,
	"etiqueta" varchar(150) NOT NULL,
	"detalle" text NOT NULL,
	"salud" varchar(20) NOT NULL,
	"ultima_lectura" timestamp with time zone,
	"registros_leidos" integer NOT NULL,
	CONSTRAINT "fuente_nombre_key" UNIQUE("nombre")
);
--> statement-breakpoint
CREATE TABLE "hito" (
	"id" uuid PRIMARY KEY NOT NULL,
	"episodio_id" uuid NOT NULL,
	"tipo" varchar(50) NOT NULL,
	"fecha" date,
	"fuente_id" uuid NOT NULL,
	"observacion" text,
	CONSTRAINT "uq_hito_episodio_tipo_fuente" UNIQUE("episodio_id","tipo","fuente_id")
);
--> statement-breakpoint
CREATE TABLE "incidencia" (
	"id" uuid PRIMARY KEY NOT NULL,
	"fuente_id" uuid NOT NULL,
	"episodio_id" uuid,
	"corrida_id" uuid,
	"motivo" text NOT NULL,
	"estado" varchar(20) NOT NULL
);
--> statement-breakpoint
CREATE TABLE "paciente" (
	"id" uuid PRIMARY KEY NOT NULL,
	"nombre" varchar(200) NOT NULL,
	"rut" varchar(20) NOT NULL,
	"edad_rango" varchar(20) NOT NULL,
	"prevision" varchar(50),
	"telefono" varchar(30),
	"comuna" varchar(100),
	"region" varchar(100),
	"sexo" varchar(10)
);
--> statement-breakpoint
CREATE TABLE "propuesta" (
	"id" uuid PRIMARY KEY NOT NULL,
	"episodio_id" uuid NOT NULL,
	"corrida_id" uuid,
	"agente" varchar(30) NOT NULL,
	"motivo" text NOT NULL,
	"accion_propuesta" text NOT NULL,
	"accion_aprobada" text,
	"nota" text,
	"estado" varchar(20) NOT NULL,
	"resolutor" varchar(100),
	"resuelta_en" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "tabla_maestra_tipo" (
	"row_id" serial PRIMARY KEY NOT NULL,
	"clave_natural" text NOT NULL,
	"rut_paciente" text,
	"nombre_paciente" text,
	"telefono_contacto" text,
	"codigo_diagnostico" text,
	"diagnostico" text,
	"sospecha_diag" text,
	"motivo_resumen" text,
	"prioridad" text,
	"ges" text,
	"especialidad_destino" text,
	"estado_revision" text,
	"fecha_ingreso_lista" date,
	"fecha_ultima_actualizacion" date,
	"dias_en_espera" integer,
	"alerta_vencimiento" text,
	"establecimiento_origen" text,
	"comuna_paciente" text,
	"region" text,
	"sexo" integer,
	"edad_rango" text,
	"prevision" integer,
	"origen_dato" text,
	"usuario_creacion" text,
	"fecha_creacion_registro" date,
	"usuario_ultima_modificacion" text
);
--> statement-breakpoint
ALTER TABLE "episodio" ADD CONSTRAINT "episodio_paciente_id_paciente_id_fk" FOREIGN KEY ("paciente_id") REFERENCES "public"."paciente"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "evento_corrida" ADD CONSTRAINT "evento_corrida_corrida_id_corrida_id_fk" FOREIGN KEY ("corrida_id") REFERENCES "public"."corrida"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "hito" ADD CONSTRAINT "hito_episodio_id_episodio_id_fk" FOREIGN KEY ("episodio_id") REFERENCES "public"."episodio"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "hito" ADD CONSTRAINT "hito_fuente_id_fuente_id_fk" FOREIGN KEY ("fuente_id") REFERENCES "public"."fuente"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "incidencia" ADD CONSTRAINT "incidencia_fuente_id_fuente_id_fk" FOREIGN KEY ("fuente_id") REFERENCES "public"."fuente"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "incidencia" ADD CONSTRAINT "incidencia_episodio_id_episodio_id_fk" FOREIGN KEY ("episodio_id") REFERENCES "public"."episodio"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "incidencia" ADD CONSTRAINT "incidencia_corrida_id_corrida_id_fk" FOREIGN KEY ("corrida_id") REFERENCES "public"."corrida"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "propuesta" ADD CONSTRAINT "propuesta_episodio_id_episodio_id_fk" FOREIGN KEY ("episodio_id") REFERENCES "public"."episodio"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "propuesta" ADD CONSTRAINT "propuesta_corrida_id_corrida_id_fk" FOREIGN KEY ("corrida_id") REFERENCES "public"."corrida"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "ix_corrida_agente" ON "corrida" USING btree ("agente");--> statement-breakpoint
CREATE INDEX "ix_episodio_paciente_id" ON "episodio" USING btree ("paciente_id");--> statement-breakpoint
CREATE INDEX "ix_episodio_especialidad" ON "episodio" USING btree ("especialidad");--> statement-breakpoint
CREATE INDEX "ix_episodio_prioridad" ON "episodio" USING btree ("prioridad");--> statement-breakpoint
CREATE UNIQUE INDEX "ix_episodio_clave_maestra" ON "episodio" USING btree ("clave_maestra");--> statement-breakpoint
CREATE INDEX "ix_evento_corrida_corrida_id" ON "evento_corrida" USING btree ("corrida_id");--> statement-breakpoint
CREATE UNIQUE INDEX "ix_fuente_slug" ON "fuente" USING btree ("slug");--> statement-breakpoint
CREATE INDEX "ix_hito_episodio_id" ON "hito" USING btree ("episodio_id");--> statement-breakpoint
CREATE INDEX "ix_hito_fuente_id" ON "hito" USING btree ("fuente_id");--> statement-breakpoint
CREATE INDEX "ix_incidencia_fuente_id" ON "incidencia" USING btree ("fuente_id");--> statement-breakpoint
CREATE INDEX "ix_incidencia_estado" ON "incidencia" USING btree ("estado");--> statement-breakpoint
CREATE UNIQUE INDEX "ix_paciente_rut" ON "paciente" USING btree ("rut");--> statement-breakpoint
CREATE INDEX "ix_propuesta_episodio_id" ON "propuesta" USING btree ("episodio_id");--> statement-breakpoint
CREATE INDEX "ix_propuesta_estado" ON "propuesta" USING btree ("estado");--> statement-breakpoint
CREATE UNIQUE INDEX "ix_tabla_maestra_tipo_clave_natural" ON "tabla_maestra_tipo" USING btree ("clave_natural");