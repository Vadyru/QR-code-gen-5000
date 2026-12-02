import os
import sqlite3
from contextlib import closing
from pathlib import Path

from application import app


class LocalDatabase:
    def __init__(self, path):
        self.path = path
        with closing(self.connect()) as connection:
            if not connection.execute(
                "SELECT 1 FROM sqlite_master WHERE name = 'projects'"
            ).fetchone():
                connection.executescript(
                    (Path(__file__).parents[1] / "migrations" / "0001_init.sql").read_text()
                )

    def connect(self):
        connection = sqlite3.connect(self.path, timeout=5)
        connection.row_factory = sqlite3.Row
        connection.execute("PRAGMA foreign_keys = ON")
        return connection

    async def all(self, sql, *args):
        with closing(self.connect()) as connection:
            return [dict(row) for row in connection.execute(sql, args)]

    async def first(self, sql, *args):
        with closing(self.connect()) as connection:
            row = connection.execute(sql, args).fetchone()
            return dict(row) if row is not None else None

    async def run(self, sql, *args):
        await self.batch([(sql, args)])

    async def batch(self, statements):
        with closing(self.connect()) as connection, connection:
            for sql, args in statements:
                connection.execute(sql, args)


app.state.local_db = LocalDatabase(os.environ.get("QR_LOCAL_DB", ".qr-dev.sqlite3"))
