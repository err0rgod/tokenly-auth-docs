# JWT

Signed JWT access tokens with issuer/audience/not-before claims, scopes and roles, and a revocation callback over your own store. All of it lives on one class: `JWTHandler`.

## JWTHandler

`JWTHandler(SECRET_KEY, algorithm='HS256')`

```python
from tokenly_auth import JWTHandler

handler = JWTHandler(SECRET_KEY="a-long-random-secret-at-least-32-bytes")
```

Use a long, random secret and keep it in an environment variable or a secrets manager, never in source control.

## create_jwt

`create_jwt(sub, jwt_mins=15, refresh_days=7, issuer=None, audience=None, not_before=None, scopes=None, roles=None, extra_claims=None) -> dict`

Creates a signed access token plus a raw refresh token, and returns:

```python
{
    "access_token": "<signed JWT>",
    "refresh_token": "<raw, high-entropy token>",
    "refresh_days": 7,
}
```

Every access token carries `sub`, `jti` (a unique token id), `iat`, and `exp`. Optional claims:

- `issuer` and `audience`: emitted as the registered `iss` and `aud` claims.
- `not_before`: the `nbf` claim. Accepts a `datetime` (used as-is) or a `timedelta` (relative to now).
- `scopes` and `roles`: lists of granted authorization strings, emitted as the `scopes` and `roles` claims.
- `extra_claims`: a dict of custom claims merged into the payload.

`extra_claims` can never overwrite a reserved claim. The reserved set is `sub`, `jti`, `iat`, `exp`, `iss`, `aud`, `nbf`, `scopes`, `roles`; a collision raises `InvalidTokenError` instead of silently corrupting the token.

```python
from tokenly_auth import InvalidTokenError, JWTHandler

handler = JWTHandler(SECRET_KEY="a-long-random-secret-at-least-32-bytes")

tokens = handler.create_jwt(
    sub="user_id_123",
    issuer="https://auth.example.com",
    audience="api://payments",
    scopes=["read:payments"],
    roles=["admin"],
    extra_claims={"plan": "pro"},
)
assert set(tokens) == {"access_token", "refresh_token", "refresh_days"}

try:
    handler.create_jwt(sub="user_id_123", extra_claims={"sub": "someone-else"})
except InvalidTokenError:
    print("reserved claims cannot be overwritten")
```

```python
from datetime import timedelta

from tokenly_auth import InvalidTokenError, JWTHandler

handler = JWTHandler(SECRET_KEY="a-long-random-secret-at-least-32-bytes")

# A timedelta is relative to now; a datetime is used as-is.
tokens = handler.create_jwt(sub="user_id_123", not_before=timedelta(seconds=30))

try:
    handler.verify_jwt(tokens["access_token"])
except InvalidTokenError:
    print("token is not valid yet")
```

## verify_jwt

`verify_jwt(token, audience=None, issuer=None, required_scopes=None, required_roles=None, is_revoked=None) -> dict`

Verifies the signature and decodes the token, returning the payload dict:

```python
from tokenly_auth import JWTHandler

handler = JWTHandler(SECRET_KEY="a-long-random-secret-at-least-32-bytes")

tokens = handler.create_jwt(
    sub="user_id_123",
    issuer="https://auth.example.com",
    audience="api://payments",
    scopes=["read:payments"],
)
payload = handler.verify_jwt(
    tokens["access_token"],
    audience="api://payments",
    issuer="https://auth.example.com",
    required_scopes=["read:payments"],
)
assert payload["sub"] == "user_id_123"
assert payload["scopes"] == ["read:payments"]
```

How each check is enforced:

- `audience`, `issuer`, and `nbf` are passed straight to `jwt.decode` and enforced natively by PyJWT.
- `required_scopes` and `required_roles` are checked against the token's `scopes` and `roles` claims after decoding. Missing grants raise `InsufficientScopeError` carrying `required` and `missing` sets, a distinct error you can tell apart from authentication failures.
- `is_revoked` is an optional callback `is_revoked(payload) -> bool` receiving the decoded payload. A truthy result raises `RevokedTokenError`. It stays optional forever: pass `None` (the default) to skip revocation checks.

Error mapping:

| Situation | Error |
|---|---|
| Token expired (`exp` in the past) | `ExpiredTokenError` |
| Wrong signature, malformed token, wrong `aud`, wrong `iss`, or `nbf` not yet reached | `InvalidTokenError` |
| Missing required scopes or roles | `InsufficientScopeError` |
| `is_revoked` callback returns truthy | `RevokedTokenError` |

```python
from tokenly_auth import InsufficientScopeError, JWTHandler

handler = JWTHandler(SECRET_KEY="a-long-random-secret-at-least-32-bytes")
tokens = handler.create_jwt(sub="user_id_123", scopes=["read:payments"])

try:
    handler.verify_jwt(
        tokens["access_token"],
        required_scopes=["read:payments", "write:payments"],
    )
except InsufficientScopeError as exc:
    assert exc.required == {"read:payments", "write:payments"}
    assert exc.missing == {"write:payments"}
```

```python
from tokenly_auth import ExpiredTokenError, InvalidTokenError, JWTHandler

handler = JWTHandler(SECRET_KEY="a-long-random-secret-at-least-32-bytes")

# jwt_mins=-1 creates an already-expired token (for demonstration).
tokens = handler.create_jwt(sub="user_id_123", jwt_mins=-1)
try:
    handler.verify_jwt(tokens["access_token"])
except ExpiredTokenError:
    print("ask the client to refresh")

try:
    handler.verify_jwt("not.a.token")
except InvalidTokenError:
    print("reject the request")

# Wrong audience or issuer is also InvalidTokenError.
scoped = handler.create_jwt(sub="user_id_123", audience="api://payments")
try:
    handler.verify_jwt(scoped["access_token"], audience="api://other")
except InvalidTokenError:
    print("audience mismatch")
```

## Revocation

Revocation is a callback over your own store, so the library stays database-agnostic. The `jti` claim is exposed precisely so you can blacklist it in Redis, SQL, or wherever you keep state:

```python
from tokenly_auth import JWTHandler, RevokedTokenError

handler = JWTHandler(SECRET_KEY="a-long-random-secret-at-least-32-bytes")
tokens = handler.create_jwt(sub="user_id_123")

payload = handler.verify_jwt(tokens["access_token"])
revoked_jtis = {payload["jti"]}  # your Redis set, SQL table, ...

try:
    handler.verify_jwt(
        tokens["access_token"],
        is_revoked=lambda p: p["jti"] in revoked_jtis,
    )
except RevokedTokenError:
    print("token was revoked")
```

See [Storage](storage.md) for the `RevocationStore` protocol and a Redis-backed example.

## Refresh tokens

`create_jwt` also returns a **raw** refresh token. It is a high-entropy random string, shown to the client exactly once, and it must be hashed before storage. Never persist it as-is:

```python
from tokenly_auth import JWTHandler, RefreshManager

handler = JWTHandler(SECRET_KEY="a-long-random-secret-at-least-32-bytes")
tokens = handler.create_jwt(sub="user_id_123")

manager = RefreshManager()
stored = manager.hash_refresh_token(tokens["refresh_token"])  # sha256 hex, safe to persist
```

For full rotate-on-every-use sessions with theft detection, see [Refresh rotation](refresh-rotation.md). For protecting endpoints with these tokens, see [Middleware](middleware.md).
