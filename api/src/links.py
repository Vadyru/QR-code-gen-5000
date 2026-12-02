from urllib.parse import quote, unquote_plus, urlsplit, urlunsplit

UTM_KEYS = ("utm_source", "utm_medium", "utm_campaign", "utm_content")


def target_url(value):
    value = value.strip()
    if not value or any(ord(char) <= 32 or ord(char) == 127 for char in value) or "\\" in value:
        raise ValueError("Введите корректную ссылку http:// или https://")
    try:
        parts = urlsplit(value)
        hostname = parts.hostname
        port = parts.port
    except ValueError as error:
        raise ValueError("Введите корректную ссылку http:// или https://") from error
    if (
        parts.scheme not in {"http", "https"} or not hostname
        or parts.username is not None or any(char in hostname for char in "%#/?")
    ):
        raise ValueError("Введите корректную ссылку http:// или https://")
    try:
        host = f"[{hostname}]" if ":" in hostname else hostname.encode("idna").decode("ascii")
    except UnicodeError as error:
        raise ValueError("Введите корректную ссылку http:// или https://") from error
    if port is not None:
        host = f"{host}:{port}"
    normalized = urlunsplit((
        parts.scheme,
        host,
        quote(parts.path or "/", safe="/:@!$&'()*+,;=-._~%"),
        quote(parts.query, safe="!$&'()*+,;=:@/?-._~%[]"),
        quote(parts.fragment, safe="!$&'()*+,;=:@/?-._~%[]"),
    ))
    if len(normalized) > 2048:
        raise ValueError("Ссылка должна содержать не более 2048 символов после кодирования")
    return normalized


def utm_tags(campaign, location, creative, placement):
    fields = {"location": location, "creative": creative, "placement": placement}
    if not any(fields.values()):
        return {}
    def escape_field(value):
        return value.replace("%", "%25").replace("|", "%7C").replace("=", "%3D")

    content = "|".join(f"{key}={escape_field(value)}" for key, value in fields.items() if value)
    return dict(zip(UTM_KEYS, ("qr", "offline", campaign, content)))


def with_utm(target, tags):
    if not tags:
        return target
    parts = urlsplit(target)
    query = [
        pair for pair in parts.query.split("&")
        if pair and unquote_plus(pair.split("=", 1)[0]) not in tags
    ]
    query.extend(f"{key}={quote(value, safe='')}" for key, value in tags.items())
    return urlunsplit(parts._replace(query="&".join(query)))
