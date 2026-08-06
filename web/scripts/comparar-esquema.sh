#!/usr/bin/env bash
# Compara el esquema que produce Drizzle contra el que producia Alembic.
#
# No compara los archivos SQL: compara el catalogo de dos bases reales, porque
# dos DDL distintos pueden producir el mismo esquema y al reves. Normaliza el
# volcado quitando lo que no describe la estructura.
set -euo pipefail

# El contenedor de Postgres lo levanta el compose de api/, asi que ese es el
# proyecto de Docker al que pertenece. Apuntar al docker-compose.yml copiado en
# este repositorio seria otro proyecto y no encontraria el contenedor. La copia
# local pasa a mandar recien en la fase 6, cuando se borra api/.
COMPOSE="docker compose -f /Users/muruna/Documents/talacea/api/docker-compose.yml"
CANDIDATA=talacea_drizzle

# talacea_drizzle es una base descartable solo para esta comparacion. Se
# destruye al salir (pase o falle el diff) para no dejar una base temporal
# viva en el Postgres compartido.
trap '$COMPOSE exec -T db psql -U talacea -c "DROP DATABASE IF EXISTS $CANDIDATA;" >/dev/null' EXIT

$COMPOSE exec -T db psql -U talacea -c "DROP DATABASE IF EXISTS $CANDIDATA;"
$COMPOSE exec -T db psql -U talacea -c "CREATE DATABASE $CANDIDATA;"

DATABASE_URL="postgres://talacea:talacea@localhost:5433/$CANDIDATA" \
  npx drizzle-kit migrate

normalizar() {
  # Primero quita por bloque completo (parrafo separado por linea en blanco)
  # las tablas de bookkeeping de cada herramienta: alembic_version (Alembic) y
  # __drizzle_migrations junto con su schema "drizzle" (Drizzle Kit). No son
  # parte del modelo de datos, son responsabilidad de cada migrador y ninguna
  # de las dos existe en la otra herramienta. El grep por linea no alcanza
  # porque las columnas de una tabla multi-linea (id, hash, created_at) no
  # repiten el nombre de tabla en cada linea.
  awk -v RS='' -v ORS='\n\n' \
    '!/alembic_version|__drizzle_migrations|CREATE SCHEMA drizzle;|Schema: drizzle;/' \
    | grep -v -E '^(--|SET |SELECT pg_catalog|\\restrict|\\unrestrict|$)' \
    | sed -E 's/[[:space:]]+$//' \
    | sed -E 's/,$//' \
    | sort
  # La ultima sed quita la coma final de cada linea de columna. El orden de
  # columnas dentro de cada CREATE TABLE difiere entre Drizzle y las
  # migraciones de Alembic (la declaracion en esquema.ts no sigue el mismo
  # orden que el DDL original), asi que la columna que queda ultima en cada
  # version no lleva coma. Sin esto, el sort convertia esa diferencia de
  # posicion en una diferencia textual aunque el conjunto de columnas, sus
  # tipos y su nulabilidad sean identicos. Ninguna otra linea del volcado
  # termina en una coma sola (los enunciados multi-columna cierran con ");"),
  # asi que esto no esconde contenido real.
}

$COMPOSE exec -T db pg_dump -U talacea --schema-only --no-owner --no-privileges \
  "$CANDIDATA" | normalizar > /tmp/candidata.txt
normalizar < docs/esquema-referencia.sql > /tmp/referencia.txt

diff -u /tmp/referencia.txt /tmp/candidata.txt && echo "Los esquemas coinciden."
