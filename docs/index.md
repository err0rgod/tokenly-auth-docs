# Tokenly Auth

**Database-agnostic authentication primitives for Python: Argon2id password hashing, JWTs, refresh-token rotation, rate limiting, validation, and one-time passwords, with zero ORM opinions.**

These docs cover **tokenly-auth 2.0.0**. Upgrading from 1.x? See the [migration guide](migration.md).

## Installation

```bash
pip install tokenly-auth
```

Requires Python 3.9+. Dependencies: `pyjwt` and `argon2-cffi`. Nothing else.

## Why database-agnostic?

Most Python auth libraries want to own your database. They ship an ORM model, a migration, a `User` table, and an opinion about your schema. Tokenly Auth takes the opposite approach: **it does the cryptography and gives you the result.** You own the schema, the query, and the storage decision.

- **Pure functions and value objects.** Hashing, token creation, rotation, and validation take plain arguments and return plain data.
- **The caller owns storage.** Every hash, token identifier, session, and counter is yours to persist wherever you like: Postgres, MongoDB, Redis, or a file.
- **Zero-I/O modules.** The refresh, OTP, HTTP, and policy modules perform no file, database, or network access at all.
- **A toolkit, not a framework.** No `User` model, no signup endpoints, no middleware lock-in. Adopt one primitive at a time.

Read the full reasoning in [Architecture](architecture.md).

## Quick start

```python
from tokenly_auth import (
    JWTHandler,
    RefreshManager,
    hash_password,
    verify_password,
)

# 1. Hash and verify passwords with Argon2id
hashed = hash_password("correct horse battery staple")
assert verify_password("correct horse battery staple", hashed)

# 2. Issue and verify JWT access tokens
handler = JWTHandler(SECRET_KEY="change-me-to-a-long-random-secret")
tokens = handler.create_jwt(sub="user-123", scopes=["read:profile"])
payload = handler.verify_jwt(tokens["access_token"], required_scopes=["read:profile"])
assert payload["sub"] == "user-123"

# 3. Rotate refresh sessions with reuse detection
manager = RefreshManager()
session = manager.new_session(sub="user-123", days=7)
rotated = manager.rotate(session, session.raw_token)
assert rotated.family_id == session.family_id
```

## Guides

- [Passwords](passwords.md): Argon2id hashing, verification, resets, and transparent rehash upgrades.
- [JWT](jwt.md): access tokens with claims, scopes, roles, and revocation callbacks.
- [Refresh rotation](refresh-rotation.md): rotate-on-every-use refresh sessions with theft detection.
- [Rate limiting](rate-limiting.md): storage-agnostic counters with real `X-RateLimit-*` headers.
- [Middleware](middleware.md): `require_auth` and framework-neutral bearer-token extraction.
- [Validators](validators.md): configurable password and username policies.
- [OTP](otp.md): one-time passwords with TTL and attempt lockout.
- [Exceptions](exceptions.md): the typed error hierarchy rooted at `TokenlyError`.
- [Storage](storage.md): PEP 544 protocols for plugging in your own backends.
- [Architecture](architecture.md): the database-agnostic philosophy and security model.
- [Migration](migration.md): moving from the 1.x API to 2.0.0.
