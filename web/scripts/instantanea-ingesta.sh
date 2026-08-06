#!/usr/bin/env bash
# Vuelca el estado que produjo una ingesta, en forma comparable.
#
# Ordenado y sin identificadores: los UUID se generan en cada corrida y
# diferirian siempre. Lo que tiene que coincidir es el contenido normalizado.
#
# Esta instantanea no vacia nada: solo lee. Compone bien con
# vaciar-tablas-dominio.sh para comparar dos ingestas, cada una desde tablas de
# dominio vacias (si no se parte vacio, las dos corridas se apilan sobre las
# mismas filas y una fila de mas que solo genere una de las dos queda
# invisible en el diff). Secuencia completa para comparar TypeScript contra
# Python:
#
#   ./scripts/vaciar-tablas-dominio.sh
#   npm run cargar-maestra
#   ./scripts/instantanea-ingesta.sh > /tmp/ts.txt
#   ./scripts/vaciar-tablas-dominio.sh
#   (cd /Users/muruna/Documents/talacea/api && uv run python -m app.ingesta.comando)
#   ./scripts/instantanea-ingesta.sh > /tmp/py.txt
#   diff /tmp/ts.txt /tmp/py.txt
set -euo pipefail

# -P null='∅': sin esto, psql -At imprime NULL como cadena vacia, indistinguible
# de un valor vacio real. Hay NULL genuinos entre las columnas comparadas (98 de
# 500 pacientes tienen prevision NULL); sin la marca, un normalizador que
# escribiera "" donde el original escribe NULL pasaria el diff sin verse.
RAIZ="$(cd "$(dirname "$0")/.." && pwd)"
PSQL="docker compose -f $RAIZ/docker-compose.yml exec -T db psql -U talacea -d talacea -At -P null='∅' -F|"

echo "== pacientes"
$PSQL -c "select rut, nombre, edad_rango, prevision, sexo, telefono, comuna, region
            from paciente order by rut;"
echo "== episodios"
$PSQL -c "select p.rut as paciente_rut, e.clave_maestra, e.especialidad, e.establecimiento,
                 e.fecha_ingreso, e.fecha_ultimo_movimiento, e.es_ges, e.plazo_ges_dias,
                 e.estado_ruta, e.codigo_diagnostico, e.diagnostico, e.sospecha_diag,
                 e.motivo_resumen, e.prioridad, e.estado_revision, e.origen_dato,
                 e.usuario_creacion, e.fecha_creacion_registro, e.usuario_ultima_modificacion
            from episodio e join paciente p on p.id = e.paciente_id
           order by e.clave_maestra;"
echo "== hitos"
$PSQL -c "select e.clave_maestra, h.tipo, h.fecha, f.slug, h.observacion
            from hito h
            join episodio e on e.id = h.episodio_id
            join fuente f on f.id = h.fuente_id
           order by e.clave_maestra, h.tipo, f.slug;"
echo "== incidencias"
$PSQL -c "select f.slug, i.motivo, i.estado
            from incidencia i join fuente f on f.id = i.fuente_id
           order by i.motivo;"
echo "== fuentes"
$PSQL -c "select slug, nombre, etiqueta, detalle, salud, registros_leidos
            from fuente order by slug;"
