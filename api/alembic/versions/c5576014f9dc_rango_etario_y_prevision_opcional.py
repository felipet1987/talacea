"""rango etario y prevision opcional

Revision ID: c5576014f9dc
Revises: a4c17e9b2f30
Create Date: 2026-08-05 16:44:31.621437

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = 'c5576014f9dc'
down_revision: Union[str, Sequence[str], None] = 'a4c17e9b2f30'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """Upgrade schema."""
    # `server_default` temporal: sin el, `NOT NULL` falla contra las filas que
    # ya existen. Se retira despues para que la columna quede como la declara
    # el modelo, con el default viviendo solo del lado de Python.
    op.add_column(
        "paciente",
        sa.Column("edad_rango", sa.String(length=20), nullable=False, server_default=""),
    )
    # El tramo se deriva de la edad que ya estaba, en vez de dejar la columna
    # vacia: 68 pasa a '60-69'. Es la misma decada que la maestra reporta.
    op.execute(
        "UPDATE paciente SET edad_rango = "
        "((edad / 10) * 10)::text || '-' || ((edad / 10) * 10 + 9)::text"
    )
    op.alter_column("paciente", "edad_rango", server_default=None)

    op.alter_column(
        "paciente", "prevision", existing_type=sa.VARCHAR(length=50), nullable=True
    )
    op.drop_column("paciente", "edad")


def downgrade() -> None:
    """Downgrade schema."""
    op.add_column(
        "paciente",
        sa.Column("edad", sa.INTEGER(), autoincrement=False, nullable=False, server_default="0"),
    )
    # Se recupera el limite inferior del tramo: es lo unico que el tramo
    # conserva de la edad original.
    op.execute("UPDATE paciente SET edad = split_part(edad_rango, '-', 1)::int")
    op.alter_column("paciente", "edad", server_default=None)

    op.execute("UPDATE paciente SET prevision = '' WHERE prevision IS NULL")
    op.alter_column(
        "paciente", "prevision", existing_type=sa.VARCHAR(length=50), nullable=False
    )
    op.drop_column("paciente", "edad_rango")
