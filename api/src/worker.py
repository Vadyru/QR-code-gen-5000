import asgi

from application import app

Default = asgi.entrypoint(app)
