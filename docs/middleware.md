# Middleware

Framework-neutral building blocks for protecting endpoints: the `require_auth` decorator for JWT enforcement and `extract_bearer_token` for parsing `Authorization` headers. Neither imports a web framework; you write a three-line adapter for the one you use.

## require_auth

`require_auth(jwt_handler, is_revoked=None)`

Decorates a function so it only runs with a valid access token. The contract:

- The decorated function is called with the **raw token as its first positional argument**.
- On success, the **decoded payload** (not the token) is passed to your function as its first argument, followed by any other arguments.
- A missing or empty token raises `InvalidTokenError` before verification.
- Signature, expiry, claim, and revocation failures propagate the typed errors from [`verify_jwt`](jwt.md#verify_jwt): `InvalidTokenError`, `ExpiredTokenError`, `InsufficientScopeError`, and `RevokedTokenError`.

The optional `is_revoked` callback has the signature `is_revoked(payload) -> bool` and is passed through to `verify_jwt`; a truthy result rejects the token with `RevokedTokenError`. It stays optional forever: omit it to skip revocation checks.

```python
from tokenly_auth import JWTHandler, require_auth

handler = JWTHandler(SECRET_KEY="a-long-random-secret-at-least-32-bytes")


@require_auth(jwt_handler=handler)
def protected_route(payload):
    return f"Hello {payload['sub']}"


tokens = handler.create_jwt(sub="user_id_123")
assert protected_route(tokens["access_token"]) == "Hello user_id_123"
```

```python
from tokenly_auth import InvalidTokenError, JWTHandler, require_auth

handler = JWTHandler(SECRET_KEY="a-long-random-secret-at-least-32-bytes")


@require_auth(jwt_handler=handler)
def protected_route(payload):
    return payload["sub"]


try:
    protected_route("")
except InvalidTokenError:
    print("reject the request: no token")
```

With revocation over your own store:

```python
from tokenly_auth import JWTHandler, RevokedTokenError, require_auth

handler = JWTHandler(SECRET_KEY="a-long-random-secret-at-least-32-bytes")
revoked_jtis = set()  # your Redis set, SQL table, ...


@require_auth(jwt_handler=handler, is_revoked=lambda p: p["jti"] in revoked_jtis)
def protected_route(payload):
    return payload["sub"]


tokens = handler.create_jwt(sub="user_id_123")
payload = handler.verify_jwt(tokens["access_token"])
revoked_jtis.add(payload["jti"])

try:
    protected_route(tokens["access_token"])
except RevokedTokenError:
    print("token was revoked")
```

## extract_bearer_token

`extract_bearer_token(header) -> str`

Extracts the token from a raw `Authorization` header value:

- The `Bearer` scheme is matched **case-insensitively**.
- Extra whitespace around or between the parts is tolerated: `"  BeArEr   abc  "` yields `"abc"`.
- The token itself is returned unchanged.

It raises `InvalidTokenError` when the header is missing or empty, the scheme is not `Bearer`, no token follows the scheme, or extra content trails the token.

```python
from tokenly_auth import InvalidTokenError, extract_bearer_token

assert extract_bearer_token("Bearer abc123") == "abc123"
assert extract_bearer_token("  BeArEr   abc123  ") == "abc123"

for bad_header in (None, "", "Basic abc123", "Bearer", "Bearer abc extra"):
    try:
        extract_bearer_token(bad_header)
    except InvalidTokenError:
        pass  # missing header, wrong scheme, missing token, or trailing content
```

## Wiring into a framework

tokenly-auth never sees your request object. The adapter pattern is always the same: pull the header out of the request, extract the token, pass it to the protected function. A FastAPI example:

```python
from fastapi import FastAPI, Request

from tokenly_auth import JWTHandler, extract_bearer_token, require_auth

app = FastAPI()
handler = JWTHandler(SECRET_KEY="a-long-random-secret-at-least-32-bytes")


@require_auth(jwt_handler=handler)
def get_profile(payload):
    return {"user": payload["sub"]}


@app.get("/profile")
def profile(request: Request):
    token = extract_bearer_token(request.headers.get("Authorization"))
    return get_profile(token)
```

The same three lines work in Flask (`request.headers.get("Authorization")`), Django, Starlette, Litestar, or bare WSGI: only the way you read the header changes.

## Next steps

- [JWT](jwt.md): everything `require_auth` can raise.
- [Storage](storage.md): the `RevocationStore` protocol behind `is_revoked`.
- [Rate limiting](rate-limiting.md): throttle attempts before they reach the decorator.
