"""slug de fuente e hito referenciado por id

Revision ID: a4c17e9b2f30
Revises: 93bf6d92ef80
Create Date: 2026-08-05

Completa el punto 1 de la reconciliacion entre el contrato y la tabla maestra:
`fuente` gana su identidad estable y `hito` deja de referenciar el nombre libre.
Sin esto, renombrar una fuente huerfaniza los hitos que respalda.
"""

from collections.abc import Sequence
from typing import Union

import sqlalchemy as sa

from alembic import op
from app.dominio.slug import slug_desde_nombre

revision: str = "a4c17e9b2f30"
down_revision: Union[str, Sequence[str], None] = "93bf6d92ef80"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """Upgrade schema."""
    conexion = op.get_bind()

    # --- fuente.slug ---
    # Se agrega nulable, se puebla con la misma regla que usara el codigo, y
    # recien despues se endurece. Poblarlo en Python y no con SQL es lo que
    # garantiza que la regla sea una sola: `unaccent` es una extension de
    # Postgres que no esta instalada, y replicar el quitado de acentos a mano
    # en SQL seria un segundo generador que diverge del primero.
    op.add_column("fuente", sa.Column("slug", sa.String(length=100), nullable=True))

    filas = conexion.execute(sa.text("SELECT id, nombre FROM fuente")).fetchall()
    for id_fuente, nombre in filas:
        conexion.execute(
            sa.text("UPDATE fuente SET slug = :slug WHERE id = :id"),
            {"slug": slug_desde_nombre(nombre), "id": id_fuente},
        )

    op.alter_column("fuente", "slug", nullable=False)
    op.create_index(op.f("ix_fuente_slug"), "fuente", ["slug"], unique=True)

    # --- hito.fuente_id ---
    # Mismo procedimiento que uso `incidencia` en la migracion anterior: columna
    # nulable, copia del dato por nombre, y recien entonces NOT NULL. Dejar que
    # `autogenerate` borre y cree pierde las filas existentes.
    op.add_column("hito", sa.Column("fuente_id", sa.UUID(), nullable=True))
    op.execute(
        "UPDATE hito SET fuente_id = fuente.id FROM fuente WHERE fuente.nombre = hito.fuente"
    )

    # Un hito cuyo nombre de fuente no calza con ninguna fila del catalogo no
    # se puede migrar sin inventar el respaldo. Se corta aqui en vez de dejarlo
    # apuntando a cualquier cosa.
    huerfanos = conexion.execute(
        sa.text("SELECT count(*) FROM hito WHERE fuente_id IS NULL")
    ).scalar_one()
    if huerfanos:
        raise RuntimeError(
            f"{huerfanos} hitos citan una fuente que no esta en el catalogo. "
            "Registrar esas fuentes antes de migrar."
        )

    op.alter_column("hito", "fuente_id", nullable=False)
    op.create_index(op.f("ix_hito_fuente_id"), "hito", ["fuente_id"], unique=False)
    op.create_foreign_key("fk_hito_fuente_id_fuente", "hito", "fuente", ["fuente_id"], ["id"])
    op.create_unique_constraint(
        "uq_hito_episodio_tipo_fuente", "hito", ["episodio_id", "tipo", "fuente_id"]
    )
    op.drop_column("hito", "fuente")


def downgrade() -> None:
    """Downgrade schema."""
    op.add_column("hito", sa.Column("fuente", sa.String(length=100), nullable=True))
    op.execute("UPDATE hito SET fuente = fuente.nombre FROM fuente WHERE fuente.id = hito.fuente_id")
    op.alter_column("hito", "fuente", nullable=False)

    op.drop_constraint("uq_hito_episodio_tipo_fuente", "hito", type_="unique")
    op.drop_constraint("fk_hito_fuente_id_fuente", "hito", type_="foreignkey")
    op.drop_index(op.f("ix_hito_fuente_id"), table_name="hito")
    op.drop_column("hito", "fuente_id")

    op.drop_index(op.f("ix_fuente_slug"), table_name="fuente")
    op.drop_column("fuente", "slug")
