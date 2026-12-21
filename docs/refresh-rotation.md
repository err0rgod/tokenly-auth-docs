# Refresh rotation

Rotate-on-every-use refresh sessions with reuse detection. This module performs **zero I/O**: no file, database, or network access. You persist the session fields wherever you like; the library only does the cryptography and the state transitions.

## RefreshSession

`RefreshSession` is a dataclass describing one refresh-token session:

| Field | Meaning |
|---|---|
| `raw_token` | The plain-text token handed to the client **exactly once**. Declared with `repr=False`, so incidental logging of a session can never write the live token to logs. |
| `token_hash` | SHA256 hex digest of `raw_token`. Safe to persist. |
| `jti` | Unique identifier of this specific token generation. |
| `family_id` | Identifier shared by every rotation of the same session. |
| `issued_at` | Timezone-aware UTC creation time. |
| `expires_at` | Timezone-aware UTC expiry time. |
| `sub` | Optional subject (user identifier) the session belongs to. Defaults to `None`. |

Persistence is your responsibility: store `token_hash` (never `raw_token`) alongside `jti`, `family_id`, and the timestamps.

## new_session

`RefreshManager.new_session(sub=None, days=7) -> RefreshSession`

Creates a brand-new session with its own token family:

```python
from tokenly_auth import RefreshManager

manager = RefreshManager()
session = manager.new_session(sub="user_id_123", days=7)

assert session.sub == "user_id_123"
assert session.jti and session.family_id
assert "raw_token" not in repr(session)  # the secret never leaks into logs
```

## rotate

`rotate(session, presented_raw_token, days=7) -> RefreshSession`

Rotates a session: the client presents its current raw token, and on success gets a new session with a fresh `raw_token`, `token_hash`, `jti`, `issued_at`, and `expires_at`, and the **same** `family_id`. The presented token is compared against the stored hash with `hmac.compare_digest`, so the comparison runs in constant time.

```python
from tokenly_auth import RefreshManager, RefreshTokenReuseError

manager = RefreshManager()
session = manager.new_session(sub="user_id_123", days=7)

# Persist session.token_hash with jti + family_id; hand session.raw_token to
# the client exactly once. Every refresh rotates: old raw token in, new
# session out, same family.
rotated = manager.rotate(session, session.raw_token)
assert rotated.family_id == session.family_id
assert rotated.jti != session.jti
assert rotated.raw_token != session.raw_token

# Presenting the stale token afterwards means theft: revoke the whole family.
try:
    manager.rotate(rotated, session.raw_token)  # old token, new stored hash
except RefreshTokenReuseError:
    print("delete every stored session with this family_id")
```

Error behavior:

- `RefreshTokenReuseError`: the presented token does not match the session's stored hash, meaning a stale or foreign token was presented. Treat this as a theft signal and revoke the entire `family_id`. The error is a direct `TokenlyError` subclass, so a generic `except InvalidTokenError` does not swallow theft detection.
- `ExpiredTokenError`: the session's `expires_at` has passed. The reuse check runs first, so an attacker replaying an old token is reported as reuse, not expiry.

```python
from dataclasses import replace
from datetime import datetime, timedelta, timezone

from tokenly_auth import ExpiredTokenError, RefreshManager

manager = RefreshManager()
session = manager.new_session(sub="user_id_123")
expired = replace(session, expires_at=datetime.now(timezone.utc) - timedelta(seconds=1))

try:
    manager.rotate(expired, expired.raw_token)
except ExpiredTokenError:
    print("the session is over; ask the user to log in again")
```

## hash_refresh_token / verify_refresh_token

`hash_refresh_token(raw_refresh_token) -> str` and `verify_refresh_token(raw_token, token_hash) -> bool`

Standalone helpers for the raw-token/hashed-storage pattern. `hash_refresh_token` returns the SHA256 hex digest; `verify_refresh_token` compares a presented token against a stored digest in constant time via `hmac.compare_digest`. Use them when you manage refresh state yourself (for example with the raw token returned by [`JWTHandler.create_jwt`](jwt.md#refresh-tokens)); use `new_session` / `rotate` when you want the full rotation state machine.

```python
from tokenly_auth import RefreshManager

manager = RefreshManager()
session = manager.new_session(sub="user_id_123")

stored_hash = manager.hash_refresh_token(session.raw_token)  # SHA256 hex
assert manager.verify_refresh_token(session.raw_token, stored_hash) is True
assert manager.verify_refresh_token("forged-token", stored_hash) is False
```

## Caller-owns-persistence

A typical storage layout per session row: `token_hash`, `jti`, `family_id`, `issued_at`, `expires_at`, `sub`. On rotation, replace the row (or insert a new one keyed by `jti`) and return the new `raw_token` to the client. On `RefreshTokenReuseError`, delete every row with that `family_id`. On `ExpiredTokenError`, clean up the row and require a fresh login. None of these decisions involve the library doing I/O on your behalf.

## Next steps

- [JWT](jwt.md): minting the access tokens these sessions refresh.
- [Exceptions](exceptions.md): where `RefreshTokenReuseError` sits in the hierarchy and why it is deliberately separate.
