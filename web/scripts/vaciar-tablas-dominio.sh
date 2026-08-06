#!/usr/bin/env bash
# Vacia las tablas de dominio de `talacea` antes de una corrida reproducible.
#
# Ni `cargarMaestra` ni `ingestar` vacian `paciente`, `episodio` ni `hito`
# (solo staging, que es un espejo del archivo). Sin este paso, dos corridas
# sucesivas se apilan sobre las mismas tablas de dominio: el upsert por clave
# natural actualiza lo que coincide, pero cualquier fila de mas que una corrida
# genere queda de la corrida anterior y ninguna instantanea la detecta, porque
# el diff se hace sobre el estado final, no sobre lo que cada corrida escribio.
#
# Orden: `hito` e `incidencia` antes que `episodio`, `episodio` antes que
# `paciente`, y `fuente` al final porque `hito` e `incidencia` la referencian.
# Las claves foraneas obligan este orden sin CASCADE.
set -euo pipefail

RAIZ="$(cd "$(dirname "$0")/.." && pwd)"
COMPOSE="docker compose -f $RAIZ/docker-compose.yml"

$COMPOSE exec -T db psql -U talacea -d talacea -c "
  DELETE FROM hito;
  DELETE FROM incidencia;
  DELETE FROM episodio;
  DELETE FROM paciente;
  DELETE FROM fuente;
"

echo "Tablas de dominio de talacea vaciadas (hito, incidencia, episodio, paciente, fuente)."
