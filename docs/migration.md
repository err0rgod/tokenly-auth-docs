# Migration: 1.x to 2.0.0

tokenly-auth 2.0.0 renamed the public API to PEP 8 conventions and introduced a typed exception hierarchy. In 2.x every 1.x name still works: each deprecated name emits **exactly one `DeprecationWarning` per call** and delegates to the canonical equivalent, so existing integrations keep running while you migrate. The deprecated names are removed in **3.0.0** ([err0rgod/tokenly#16](https://github.com/err0rgod/tokenly/issues/16), implemented by [err0rgod/tokenly#20](https://github.com/err0rgod/tokenly/pull/20)): finish the renames below before upgrading, or pin `tokenly-auth<3`.

This is also the page for the old branding: the library formerly known as **FastAPI-Auth** is now Tokenly Auth.

## Rename table

| 1.x name | 2.0.0 name |
|---|---|
| `verifyPassword(...)` | [`verify_password(...)`](passwords.md) |
| `resetPassword(...)` | [`reset_password(...)`](passwords.md) |
| `jwtHandler(SECRET_KEY, ...)` | [`JWTHandler(SECRET_KEY, ...)`](jwt.md) |
| `handler.createJwt(...)` | [`handler.create_jwt(...)`](jwt.md#create_jwt) |
| `handler.verifyJwt(...)` | [`handler.verify_jwt(...)`](jwt.md#verify_jwt) |
| `isBlacklisted` flag on `require_auth` | [`is_revoked` callback](middleware.md) |
| `RateLimiter.maxRequests` | [`RateLimiter.max_requests`](rate-limiting.md) |
| `Security['verify']` | `Security['verify_password']` |
| `Security['reset']` | `Security['reset_password']` |
| `Security['hash']` | `Security['hash_password']` |

The canonical `Security` dict keys map straight to the real functions with no warning; the deprecated `Security['verify']` / `Security['reset']` keys point at the deprecated wrappers so callers still get their `DeprecationWarning`:

```python
from tokenly_auth import Security, hash_password

hashed = hash_password("my_secure_password")
assert Security["verify_password"]("my_secure_password", hashed) is True
assert Security["hash_password"] is hash_password
assert Security["hash"] is hash_password  # 1.x key, same function, no warning
```

## Deprecated names still work in 2.x (and warn)

```python
import warnings

from tokenly_auth import Security, hash_password

hashed = hash_password("my_secure_password")

with warnings.catch_warnings(record=True) as caught:
    warnings.simplefilter("always")
    assert Security["verify"]("my_secure_password", hashed) is True
    deprecated = [w for w in caught if w.category is DeprecationWarning]
    assert len(deprecated) == 1  # exactly one warning per call
```

`jwtHandler` is a subclass of `JWTHandler`, so `isinstance` checks against either name keep working:

```python
import warnings

from tokenly_auth import JWTHandler, jwtHandler

with warnings.catch_warnings(record=True) as caught:
    warnings.simplefilter("always")
    handler = jwtHandler(SECRET_KEY="a-long-random-secret-at-least-32-bytes")
    assert any(w.category is DeprecationWarning for w in caught)

assert isinstance(handler, JWTHandler)
```

The legacy `isBlacklisted` flag (including the 1.x positional style `require_auth(handler, True)`) is still honored: it warns once and rejects every token as revoked. New code should pass an `is_revoked` callback over its own store instead:

```python
import warnings

from tokenly_auth import JWTHandler, RevokedTokenError, require_auth

handler = JWTHandler(SECRET_KEY="a-long-random-secret-at-least-32-bytes")

with warnings.catch_warnings(record=True) as caught:
    warnings.simplefilter("always")

    @require_auth(handler, True)  # legacy positional isBlacklisted flag
    def route(payload):
        return payload

    assert any(w.category is DeprecationWarning for w in caught)

token = handler.create_jwt(sub="user_id_123")["access_token"]
try:
    route(token)
except RevokedTokenError:
    pass  # the legacy flag rejects every token as revoked
```

`RateLimiter.maxRequests` remains readable and writable through the deprecation cycle: assignment warns once and updates `max_requests`:

```python
import warnings

from tokenly_auth import InMemoryRateLimitStore, RateLimiter

limiter = RateLimiter(storage_client=InMemoryRateLimitStore(), max_requests=5, window=60)

with warnings.catch_warnings(record=True) as caught:
    warnings.simplefilter("always")
    assert limiter.maxRequests == 5
    assert any(w.category is DeprecationWarning for w in caught)
```

## Permanent aliases: TokenHandler and SessionManager

`TokenHandler` and `SessionManager` are plain aliases for `JWTHandler` and `RefreshManager`. They emit **no** warning and stay for good:

```python
from tokenly_auth import JWTHandler, RefreshManager, SessionManager, TokenHandler

assert TokenHandler is JWTHandler
assert SessionManager is RefreshManager
```

## Exception compatibility

1.x raised `ValueError` subclasses informally; 2.0.0 formalizes this. `TokenlyError` subclasses `ValueError`, so existing `except ValueError` handlers keep working unchanged while new code can catch precise types:

```python
from tokenly_auth import InvalidTokenError, TokenlyError

assert issubclass(TokenlyError, ValueError)

try:
    raise InvalidTokenError("bad token")
except ValueError:
    pass  # legacy handlers keep working
```

See [Exceptions](exceptions.md) for the full hierarchy, including the new structured attributes (`RateLimitExceeded.retry_after`, `InsufficientScopeError.required` / `.missing`).

## Unchanged in 2.0.0

Two pieces of the 1.x API are not deprecated and work exactly as before:

- `RateLimiter.check_limit(identifier, action='login')`: still the raising-style rate limit check, now complemented by the non-raising [`check()`](rate-limiting.md).
- `validate_creds_structure`: still the decorator enforcing the default credential policies, now complemented by the configurable [`PasswordPolicy` / `UsernamePolicy`](validators.md) objects.

## Suggested upgrade path

1. Upgrade the package and run your test suite with warnings visible (`python -W always` or `filterwarnings = always` in pytest) to find every deprecated call site.
2. Rename call sites using the table above; each rename is behavior-preserving.
3. Replace any `isBlacklisted` usage with an `is_revoked` callback over your revocation store (see [Storage](storage.md)).
4. Optionally adopt the new primitives (`check()`, refresh rotation, OTP, policies) where they replace hand-rolled code; see the [architecture guide](architecture.md) for the incremental adoption path.
