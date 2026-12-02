class D1:
    def __init__(self, binding):
        self.binding = binding

    def _prepare(self, sql, args):
        statement = self.binding.prepare(sql)
        return statement.bind(*args) if args else statement

    async def all(self, sql, *args):
        reply = await self._prepare(sql, args).all()
        return reply.results

    async def first(self, sql, *args):
        row = await self._prepare(sql, args).first()
        return row

    async def run(self, sql, *args):
        await self._prepare(sql, args).run()

    async def batch(self, statements):
        await self.binding.batch([self._prepare(sql, args) for sql, args in statements])
