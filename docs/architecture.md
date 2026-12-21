# Architecture

The design philosophy behind tokenly-auth 2.0.0: a toolkit of correct security primitives, not a framework that wants to own your stack.

## Database-agnostic by design

Most Python auth libraries ship an ORM model, a migration, a `User` table, and an opinion about your schema. If your users already live somewhere else (a legacy Postgres, MongoDB, Redis, a multi-tenant setup, an internal service), you end up fighting the library instead of using it.

Tokenly Auth takes the opposite approach: **it does the cryptography and gives you the result.** You own the schema, the query, and the storage decision. Every public function takes plain arguments and returns plain data; nothing in the library knows or cares where you persist it.

| | Tokenly Auth | Framework-coupled solutions |
|---|---|---|
| Database / ORM | none, you choose | SQLAlchemy, SQLModel, Django ORM |
| Framework | any (FastAPI, Flask, Django, Starlette, Litestar, bare WSGI) | usually one |
| What you get | hashing, JWTs, refresh rotation, rate limiting, validation | the above plus models and endpoints |
| Upgrade path | adopt it one primitive at a time | all-or-nothing |

It is a toolkit, not a framework. If you want a batteries-included `User` model with signup endpoints, use a full-stack package. If you already have users stored somewhere and need the security primitives to be correct, this is for you.

## Zero-I/O modules

The refresh, OTP, HTTP, and policy modules perform **no file, database, or network access at all**. The remaining modules only touch the outside world through objects you hand them:

- [Refresh rotation](refresh-rotation.md): `RefreshManager` creates and rotates `RefreshSession` value objects. You persist `token_hash`, `jti`, `family_id`, and the timestamps.
- [OTP](otp.md): `hash_otp` / `verify_otp` work on an `OtpRecord` you store, and you increment `attempts`.
- [Middleware](middleware.md): `extract_bearer_token` parses a header string; `require_auth` wraps your function. No request objects, no framework imports.
- [Validators](validators.md): policies are frozen dataclasses; validation is pure computation over strings.
- [JWT](jwt.md): revocation is a callback (`is_revoked(payload) -> bool`) over your own store, never a built-in blacklist.
- [Rate limiting](rate-limiting.md): counters live in a [`RateLimitStore`](storage.md) you provide, so the limiter works over Redis, SQL, or anything else without code changes.

Raw secrets are never logged: `RefreshSession.raw_token` is excluded from `repr`, OTP codes are hashed immediately, and raw refresh tokens exist only in memory until you hash them.

## What the library does not do

Being explicit is part of being trustworthy:

- It does **not** store anything. No database, no cache, no files.
- It does **not** manage sessions. Refresh rotation is a helper; the state machine is yours.
- It does **not** call your mailer, SMS gateway, or OAuth provider. OTP delivery is your transport.
- It does **not** decide revocation. The `jti` claim is exposed so you can blacklist it in your own store.

If you find a gap, that boundary is deliberate: the library's job is to make the cryptography correct and the contracts small.

## Adopting it one primitive at a time

Because nothing is coupled to storage or a framework, you can adopt tokenly-auth incrementally:

1. Start with [password hashing](passwords.md) on your existing login route. The `$argon2id$` hashes are self-describing, and `verify_and_rehash` upgrades old hashes transparently on login.
2. Add [JWT issuing](jwt.md) at your token endpoint, or keep your session cookies and only use `JWTHandler` for internal service-to-service calls.
3. Turn on [refresh rotation](refresh-rotation.md) when you are ready to persist session state.
4. Add [rate limiting](rate-limiting.md) in front of credential endpoints, with `InMemoryRateLimitStore` in dev and a Redis-backed store in production.
5. Layer in [validators](validators.md), [OTP](otp.md), and [middleware](middleware.md) wherever they replace hand-rolled code.

Each step stands alone; none of them requires the others.

## Naming

The project is called **Tokenly Auth**. The 1.x line shipped under a name that tied it to one web framework, which no longer reflects what the library is: the 2.0.0 API is framework-neutral, and so is the name. If you are upgrading from that era, the [migration guide](migration.md) maps every old name to its 2.0.0 equivalent.

## Next steps

- [Storage](storage.md): the PEP 544 protocols that make the storage boundary concrete.
- [Exceptions](exceptions.md): the typed error hierarchy that keeps failures precise.
- [Migration](migration.md): moving an existing 1.x integration to 2.0.0.
