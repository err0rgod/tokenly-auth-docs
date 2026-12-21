# Exceptions

Every exception raised by tokenly-auth inherits from `TokenlyError`, which itself inherits from `ValueError`. Existing `except ValueError` handlers keep working unchanged, while new code can catch precise error types and inspect structured attributes such as `retry_after`.

## Hierarchy

```
ValueError
└── TokenlyError
    ├── InvalidTokenError
    ├── ExpiredTokenError
    ├── RevokedTokenError
    ├── RateLimitExceeded        (carries retry_after)
    ├── InvalidCredentialsError
    ├── AccountLockedError
    ├── RefreshTokenReuseError
    ├── ExpiredOtpError
    └── InsufficientScopeError   (carries required and missing sets)
```

| Exception | Raised when |
|---|---|
| `InvalidTokenError` | A token is missing, malformed, fails signature verification, has the wrong audience or issuer, or is not yet valid. |
| `ExpiredTokenError` | A JWT's `exp` has passed, or a refresh session's `expires_at` has passed. |
| `RevokedTokenError` | An `is_revoked` callback reports the token as revoked. |
| `RateLimitExceeded` | A rate limit is exceeded (raising-style `check_limit`). Carries `retry_after` in seconds. |
| `InvalidCredentialsError` | Credentials fail structural policy rules, a wrong old password is given to `reset_password`, or a wrong OTP is presented. |
| `AccountLockedError` | An account lock timestamp lies in the future (`verify_password`), or an OTP record's attempt budget is spent. |
| `RefreshTokenReuseError` | A stale or foreign refresh token is presented to `rotate`. |
| `ExpiredOtpError` | An OTP is presented at or after its `expires_at`. |
| `InsufficientScopeError` | A token lacks required scopes or roles. Carries `required` and `missing` sets. |

## Which functions raise which errors

| Function / method | Errors |
|---|---|
| `verify_password` | `AccountLockedError` |
| `reset_password` | `InvalidCredentialsError` |
| `JWTHandler.create_jwt` | `InvalidTokenError` (reserved-claim collision in `extra_claims`) |
| `JWTHandler.verify_jwt` | `ExpiredTokenError`, `InvalidTokenError`, `InsufficientScopeError`, `RevokedTokenError` |
| `RefreshManager.rotate` | `RefreshTokenReuseError`, `ExpiredTokenError` |
| `RateLimiter.check_limit` | `RateLimitExceeded` |
| `require_auth` wrapper | `InvalidTokenError` (missing token), plus everything `verify_jwt` raises |
| `extract_bearer_token` | `InvalidTokenError` |
| `validate_password` / `validate_username` / `validate_creds_structure` | `InvalidCredentialsError` |
| `verify_otp` | `AccountLockedError`, `ExpiredOtpError`, `InvalidCredentialsError` (in that check order) |

Note: `RateLimiter.check()` and `verify_password()` never raise for the "expected failure" case; they report it as `allowed=False` and `False` respectively.

## Catching examples

`TokenlyError` subclasses `ValueError`, so legacy handlers keep working while new code can be precise:

```python
from tokenly_auth import InvalidTokenError, TokenlyError

try:
    raise InvalidTokenError("bad token")
except ValueError:
    print("caught by a legacy except ValueError")

try:
    raise InvalidTokenError("bad token")
except TokenlyError:
    print("caught by the tokenly base class")
```

A typical authentication boundary distinguishes expiry from invalidity:

```python
from tokenly_auth import ExpiredTokenError, InvalidTokenError, JWTHandler

handler = JWTHandler(SECRET_KEY="a-long-random-secret-at-least-32-bytes")
token = handler.create_jwt(sub="user_id_123")["access_token"]

try:
    payload = handler.verify_jwt(token)
except ExpiredTokenError:
    pass  # 401: ask the client to refresh
except InvalidTokenError:
    pass  # 401: reject the request
else:
    assert payload["sub"] == "user_id_123"
```

## RefreshTokenReuseError is deliberately separate

`RefreshTokenReuseError` is a **direct `TokenlyError` subclass**, not an `InvalidTokenError` subclass. A generic `except InvalidTokenError` around authentication code therefore cannot swallow theft detection; you must handle reuse explicitly:

```python
from tokenly_auth import InvalidTokenError, RefreshTokenReuseError, TokenlyError

try:
    raise RefreshTokenReuseError("stale token presented after rotation")
except InvalidTokenError:
    raise AssertionError("theft detection must never land here")
except TokenlyError:
    print("caught as a distinct TokenlyError subclass")
```

See [Refresh rotation](refresh-rotation.md) for the full reuse-detection flow.

## Structured attributes

Two errors carry machine-readable attributes in addition to their messages:

- `RateLimitExceeded.retry_after`: seconds to wait before retrying (`None` when the limiter cannot provide an estimate).
- `InsufficientScopeError.required` and `.missing`: the demanded scopes/roles and the subset the token did not carry, as sets.

```python
from tokenly_auth import InsufficientScopeError, RateLimitExceeded

rate_exc = RateLimitExceeded("slow down", retry_after=60)
assert rate_exc.retry_after == 60

scope_exc = InsufficientScopeError(
    "missing", required={"read:payments", "write:payments"}, missing={"write:payments"}
)
assert scope_exc.required == {"read:payments", "write:payments"}
assert scope_exc.missing == {"write:payments"}
```

Catch the specific type and read the attribute instead of parsing message strings.

## Next steps

- [JWT](jwt.md): the full error mapping for token verification.
- [Rate limiting](rate-limiting.md): `RateLimitExceeded` vs the non-raising `check()`.
- [OTP](otp.md): the fail-closed error order of `verify_otp`.
