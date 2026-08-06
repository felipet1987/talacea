#!/usr/bin/env bash
# Rehace talacea_test aplicando las migraciones de drizzle/, no `push`.
#
# La fase 1 construyo esa base con `drizzle-kit push`, que no registra
# migraciones: quedaba sin forma de aplicar una migracion nueva. Este script la
# deja administrada por migraciones, que es lo que la fase 2 necesita al generar
# la suya. La base `talacea` sigue bajo Alembic hasta la fase 6.
set -euo pipefail

RAIZ="$(cd "$(dirname "$0")/.." && pwd)"
COMPOSE="docker compose -f $RAIZ/docker-compose.yml"
URL="postgres://talacea:talacea@localhost:5433/talacea_test"

$COMPOSE exec -T db psql -U talacea -c "DROP DATABASE IF EXISTS talacea_test;"
$COMPOSE exec -T db psql -U talacea -c "CREATE DATABASE talacea_test;"

DATABASE_URL="$URL" npx drizzle-kit migrate

echo "talacea_test rehecha desde drizzle/."
