# Storage

tokenly-auth contains no database code. Instead it defines two [PEP 544](https://peps.python.org/pep-0544/) `runtime_checkable` protocols. You implement them over whatever backend you already run (Redis, SQL, MongoDB, Memcached, anything) and pass the object in. The library duck-types against the methods, so **no inheritance is required**.

## RateLimitStore

The persistence contract for rate limit counters, consumed by [`RateLimiter`](rate-limiting.md). The method names mirror the Redis commands of the same name:

- `incr(key) -> int`: increment the counter stored at `key` and return the new value (`1` on the first hit of a window).
- `expire(key, seconds) -> None`: set `key` to be removed after `seconds` seconds.
- `ttl(key) -> Optional[int]` (optional): seconds until `key` expires, or `None` when unknown. `RateLimiter.check()` uses it, when present, to report accurate `reset_after` values; otherwise it falls back to the configured window.

## RevocationStore

The persistence contract for revoked token identifiers:

- `is_revoked(jti) -> bool`: return `True` when the token identified by `jti` (the JWT `jti` claim) has been revoked and must be rejected.

## Duck typing, verified at runtime

Both protocols are `@runtime_checkable`, so `isinstance` works against them. Any object with the right methods satisfies the protocol, regardless of its class hierarchy:

```python
from tokenly_auth import InMemoryRateLimitStore, RateLimitStore, RevocationStore

assert isinstance(InMemoryRateLimitStore(), RateLimitStore)


class MyRevocationStore:
    def __init__(self):
        self.revoked = set()

    def is_revoked(self, jti: str) -> bool:
        return jti in self.revoked


assert isinstance(MyRevocationStore(), RevocationStore)
```

## InMemoryRateLimitStore

`InMemoryRateLimitStore` ships as a reference implementation of `RateLimitStore` for tests and demos. It implements `incr`, `expire`, and `ttl`, with expiry based on `time.monotonic` and enforced lazily: expired keys are purged the next time they are touched via `incr` or `ttl`.

It is **NOT for production**: counters live in a single process, memory growth is unbounded, and state is lost on restart. Production deployments should implement `RateLimitStore` over a shared backend.

## A custom store, step by step

Here is a minimal dict-based store driving a real `RateLimiter`, showing that two methods are all it takes:

```python
from tokenly_auth import RateLimiter, RateLimitStore


class MyRateLimitStore:
    """A RateLimitStore over your backend (Redis, Valkey, SQL, DynamoDB, ...)."""

    def __init__(self):
        self.counters = {}

    def incr(self, key: str) -> int:
        self.counters[key] = self.counters.get(key, 0) + 1
        return self.counters[key]

    def expire(self, key: str, seconds: int) -> None:
        pass  # schedule removal in your backend (Redis EXPIRE, a SQL job, ...)

    # Optional: ttl(key) -> int | None, used for accurate reset_after values.


assert isinstance(MyRateLimitStore(), RateLimitStore)  # duck typing, no inheritance

limiter = RateLimiter(storage_client=MyRateLimitStore(), max_requests=5, window=60)
result = limiter.check("203.0.113.7")
assert result.allowed is True
```

And a complete production-shaped example over Redis:

```python
import redis

from tokenly_auth import RateLimiter


class RedisRateLimitStore:
    """RateLimitStore over a Redis client."""

    def __init__(self, client: "redis.Redis") -> None:
        self.client = client

    def incr(self, key: str) -> int:
        return self.client.incr(key)

    def expire(self, key: str, seconds: int) -> None:
        self.client.expire(key, seconds)

    def ttl(self, key: str):
        seconds = self.client.ttl(key)
        return seconds if seconds > 0 else None


limiter = RateLimiter(
    storage_client=RedisRateLimitStore(redis.Redis(host="localhost", port=6379)),
    max_requests=10,
    window=60,
)
```

Because this store implements `ttl`, `RateLimitResult.reset_after` reports real Redis expiry times instead of the configured window fallback.

## Plugging in a RevocationStore

A `RevocationStore` answers one question: has this `jti` been revoked? Wire it into `JWTHandler.verify_jwt` or `require_auth` through the `is_revoked` callback, which receives the decoded payload:

```python
from tokenly_auth import JWTHandler, RevokedTokenError

handler = JWTHandler(SECRET_KEY="a-long-random-secret-at-least-32-bytes")


class MyRevocationStore:
    def __init__(self):
        self.revoked = set()  # your Redis set, SQL table, ...

    def is_revoked(self, jti: str) -> bool:
        return jti in self.revoked


store = MyRevocationStore()
tokens = handler.create_jwt(sub="user_id_123")

payload = handler.verify_jwt(tokens["access_token"])
store.revoked.add(payload["jti"])  # e.g. the user logged out

try:
    handler.verify_jwt(
        tokens["access_token"],
        is_revoked=lambda p: store.is_revoked(p["jti"]),
    )
except RevokedTokenError:
    print("revoked tokens are rejected by your own store")
```

The same store drops into `require_auth`:

```python
from tokenly_auth import JWTHandler, require_auth

handler = JWTHandler(SECRET_KEY="a-long-random-secret-at-least-32-bytes")
revoked_jtis = set()  # stand-in for your RevocationStore


@require_auth(jwt_handler=handler, is_revoked=lambda p: p["jti"] in revoked_jtis)
def protected_route(payload):
    return payload["sub"]
```

A Redis-backed `RevocationStore` is one method:

```python
import redis


class RedisRevocationStore:
    def __init__(self, client: "redis.Redis") -> None:
        self.client = client

    def is_revoked(self, jti: str) -> bool:
        return bool(self.client.sismember("revoked-jtis", jti))
```

## Next steps

- [Rate limiting](rate-limiting.md): the `RateLimiter` that consumes `RateLimitStore`.
- [JWT](jwt.md): the `is_revoked` callback in `verify_jwt`.
- [Architecture](architecture.md): why the library draws the storage boundary here.
