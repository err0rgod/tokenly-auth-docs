# OTP

One-time password utilities: generate numeric codes, hash them for safe storage, and verify presented codes in constant time. The module is deliberately persistence- and transport-free: **tokenly never delivers the code** (your email/SMS provider does) and never stores anything (you persist the `OtpRecord` fields). No I/O happens anywhere in this module, and raw codes are never stored or logged.

## generate_otp

`generate_otp(length=6) -> str`

Generates a string of `length` random decimal digits using a CSPRNG. Leading zeros are possible and significant: **always handle OTPs as strings, never as integers**.

```python
from tokenly_auth import generate_otp

code = generate_otp()
assert len(code) == 6
assert code.isdigit()
```

## hash_otp

`hash_otp(code, ttl_seconds=300, max_attempts=None) -> OtpRecord`

Hashes the plaintext code immediately (SHA-256 hex) and returns an `OtpRecord`, a frozen dataclass:

| Field | Meaning |
|---|---|
| `code_hash` | SHA-256 hex digest of the code. The raw code is never stored. |
| `expires_at` | Timezone-aware expiry instant: now plus `ttl_seconds`. |
| `max_attempts` | Verification attempt limit, copied verbatim from the argument. `None` (the default) disables lockout. |
| `attempts` | Failed verification attempts so far. Starts at `0`; persisted and incremented by you. |

## verify_otp

`verify_otp(code, record) -> bool`

Verifies a presented code against the stored record. Checks run in a fixed **fail-closed order**:

1. `AccountLockedError` when `record.max_attempts` is set and `record.attempts` has already reached it. A locked-out record rejects even the correct code.
2. `ExpiredOtpError` when the current time is at or past `record.expires_at`.
3. `InvalidCredentialsError` when the digest does not match.

An expired code can therefore never be confused with a wrong one. Digests are compared with `hmac.compare_digest`, making the comparison constant-time and resistant to timing attacks. Returns `True` on success.

```python
from dataclasses import replace

from tokenly_auth import (
    AccountLockedError,
    ExpiredOtpError,
    InvalidCredentialsError,
    generate_otp,
    hash_otp,
    verify_otp,
)

code = generate_otp()  # e.g. "048231": deliver it via your own email/SMS provider
record = hash_otp(code, ttl_seconds=300, max_attempts=5)

# Persist record.code_hash (never the raw code), record.expires_at,
# record.max_attempts, and record.attempts.

assert verify_otp(code, record) is True

# Wrong code: verify_otp raises, and you count the attempt so the lockout
# can be enforced. dataclasses.replace keeps the frozen record immutable.
wrong = "000000" if code != "000000" else "111111"
try:
    verify_otp(wrong, record)
except InvalidCredentialsError:
    record = replace(record, attempts=record.attempts + 1)  # persist this

assert record.attempts == 1
```

Lockout is enforced against your persisted `attempts` counter:

```python
from dataclasses import replace

from tokenly_auth import AccountLockedError, generate_otp, hash_otp, verify_otp

code = generate_otp()
record = hash_otp(code, ttl_seconds=300, max_attempts=3)

# Simulate three persisted failed attempts.
record = replace(record, attempts=3)

try:
    verify_otp(code, record)  # even the correct code is now rejected
except AccountLockedError:
    print("issue a new code instead of accepting more guesses")
```

Expiry is deterministic and fail-closed:

```python
from tokenly_auth import ExpiredOtpError, generate_otp, hash_otp, verify_otp

code = generate_otp()
expired_record = hash_otp(code, ttl_seconds=-1)  # already expired

try:
    verify_otp(code, expired_record)
except ExpiredOtpError:
    print("ask for a fresh code")
```

## Why unsalted SHA-256?

The stored hash is unsalted SHA-256 over a 10^6 code space **by design**. At six digits an attacker can enumerate the whole space regardless of salting, so salting buys no real brute-force resistance. The real mitigations are the short TTL and the `max_attempts` lockout, and both are enforced by `verify_otp` as long as you persist `attempts` and honor the errors. Keep `ttl_seconds` short, keep `max_attempts` small, and rate-limit the endpoint that issues codes (see [Rate limiting](rate-limiting.md)).

## Next steps

- [Exceptions](exceptions.md): the three errors `verify_otp` can raise, in order.
- [Storage](storage.md): where the persistence contracts for this style of state live.
