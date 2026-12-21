# Rate limiting

A storage-agnostic rate limiter for brute-force and abuse protection. The limiter itself holds no state: every counter lives in a backend you provide through the [`RateLimitStore` protocol](storage.md), so limits are shared across processes when your store is shared.

## RateLimiter

`RateLimiter(storage_client, max_requests=10, window=60)`

- `storage_client`: any object implementing `incr(key) -> int` and `expire(key, seconds)` (a `RateLimitStore`).
- `max_requests`: maximum requests allowed within the window.
- `window`: time window in seconds.

## check

`check(identifier, action='login') -> RateLimitResult`

Increments the counter and reports the outcome as a value object. **`check()` never raises for limit excess**; inspect `result.allowed` instead.

`RateLimitResult` fields:

| Field | Meaning |
|---|---|
| `allowed` | `True` while the request is within the limit. |
| `limit` | The configured `max_requests`. |
| `used` | Requests consumed in the current window, including this one. |
| `remaining` | Requests still available in the window; never negative. |
| `reset_after` | Seconds until the current window expires. |
| `key` | The storage key: `ratelimit:{action}:{identifier}`. |

```python
from tokenly_auth import InMemoryRateLimitStore, RateLimiter

limiter = RateLimiter(storage_client=InMemoryRateLimitStore(), max_requests=2, window=60)

first = limiter.check(identifier="203.0.113.7", action="login")
assert first.allowed is True
assert first.used == 1
assert first.remaining == 1
assert first.key == "ratelimit:login:203.0.113.7"

limiter.check("203.0.113.7", action="login")
third = limiter.check("203.0.113.7", action="login")  # over the limit
assert third.allowed is False
assert third.remaining == 0
```

### headers

`result.headers() -> dict`

Renders the result as HTTP rate limit headers with string values:

- `X-RateLimit-Limit`: the configured limit.
- `X-RateLimit-Remaining`: requests still available.
- `X-RateLimit-Reset`: seconds until the window resets (delta-seconds, matching `Retry-After`; not an epoch timestamp).
- `Retry-After`: equal to `reset_after`, present **only** when the request was not allowed.

```python
from tokenly_auth import InMemoryRateLimitStore, RateLimiter

limiter = RateLimiter(storage_client=InMemoryRateLimitStore(), max_requests=1, window=60)
limiter.check("203.0.113.7")
blocked = limiter.check("203.0.113.7")

headers = blocked.headers()
assert headers["X-RateLimit-Limit"] == "1"
assert headers["X-RateLimit-Remaining"] == "0"
assert headers["X-RateLimit-Reset"] == str(blocked.reset_after)
assert headers["Retry-After"] == str(blocked.reset_after)
```

Return these headers with a `429 Too Many Requests` response when `allowed` is `False`.

## check_limit

`check_limit(identifier, action='login') -> int`

The raising variant: same counter semantics as `check()`, returns the current request count (`used`) while under the limit, and raises `RateLimitExceeded` once the limit is exceeded. The exception carries a `retry_after` attribute set to the limiter's window in seconds.

```python
from tokenly_auth import InMemoryRateLimitStore, RateLimiter, RateLimitExceeded

limiter = RateLimiter(storage_client=InMemoryRateLimitStore(), max_requests=1, window=60)

used = limiter.check_limit("203.0.113.7", action="login")
assert used == 1

try:
    limiter.check_limit("203.0.113.7", action="login")
except RateLimitExceeded as exc:
    assert exc.retry_after == 60
```

## Key derivation and window behavior

Each `(action, identifier)` pair gets its own counter under the key `ratelimit:{action}:{identifier}`, so login attempts and password resets can be limited independently. The window works like this:

1. Every `check()` increments the counter via the store's `incr(key)`.
2. When the increment returns `1` (first hit of a new window), the limiter calls `expire(key, window)` so the counter disappears when the window ends.
3. `reset_after` comes from the store's `ttl(key)` when the store provides one and returns a positive integer; otherwise it falls back to the configured `window`.

## InMemoryRateLimitStore

`InMemoryRateLimitStore` ships as a reference implementation for tests and demos (all examples above use it). It is **not for production**: counters live in a single process, memory growth is unbounded, and state is lost on restart. Production deployments should implement `RateLimitStore` over a shared backend such as Redis; see [Storage](storage.md) for the protocol and a complete Redis example.

## Next steps

- [Storage](storage.md): implement `RateLimitStore` over your own backend.
- [Exceptions](exceptions.md): `RateLimitExceeded` and its `retry_after` attribute.
