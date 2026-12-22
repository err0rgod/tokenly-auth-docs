# Passwords

Argon2id password hashing with verification, resets, and transparent parameter upgrades. Hashes are self-describing `$argon2id$` strings: store the returned string in whatever column you like, and future parameter upgrades never invalidate existing hashes.

All functions live at the package top level: `from tokenly_auth import hash_password, ...`.

## hash_password

`hash_password(password, user_id=None) -> str`

Hashes a plain-text password with Argon2id and library-default parameters. `user_id` is optional and only used for audit logging.

```python
from tokenly_auth import hash_password

hashed = hash_password("my_secure_password")
assert hashed.startswith("$argon2id$")
```

## verify_password

`verify_password(password, hash, user_id=None, locked_until=None, failed_attempts=0) -> bool`

Verifies a plain-text password against a stored hash and returns `True` or `False`. It never raises for a wrong password; verification failures return `False`.

Two optional parameters support your own brute-force protection:

- `locked_until`: a timezone-aware `datetime`. When it lies in the future, `verify_password` raises `AccountLockedError` before even looking at the password. You compute and store the lock timestamp; the library enforces it.
- `failed_attempts`: the current failed-attempt count, accepted for 1.x signature compatibility and currently unused: nothing logs it and nothing branches on it. The library does not manage this counter; incrementing and persisting it is your job.

```python
from datetime import datetime, timedelta, timezone

from tokenly_auth import AccountLockedError, hash_password, verify_password

hashed = hash_password("my_secure_password")

assert verify_password("my_secure_password", hashed) is True
assert verify_password("wrong_password", hashed) is False

locked_until = datetime.now(timezone.utc) + timedelta(minutes=10)
try:
    verify_password("my_secure_password", hashed, locked_until=locked_until)
except AccountLockedError:
    print("account is locked; reject the login attempt")
```

## reset_password

`reset_password(old_hash, old_password_plain, new_password, user_id=None) -> str`

Verifies the old password against the stored hash and returns a fresh hash for the new password. Raises `InvalidCredentialsError` when the old password does not match; nothing is re-hashed in that case.

```python
from tokenly_auth import InvalidCredentialsError, hash_password, reset_password, verify_password

hashed = hash_password("old_password")

new_hash = reset_password(hashed, "old_password", "new_password")
assert verify_password("new_password", new_hash)

try:
    reset_password(hashed, "wrong_old_password", "another_password")
except InvalidCredentialsError:
    print("old password did not match; the stored hash stays unchanged")
```

## needs_password_rehash

`needs_password_rehash(stored_hash) -> bool`

Returns `True` when the stored hash was produced with weaker-than-current Argon2 parameters and should be upgraded on the next successful login. Returns `False` when the hash is already current, and also when the string cannot be parsed as an Argon2 hash at all (an unparseable hash is invalid credentials, not an upgrade candidate).

## verify_and_rehash

`verify_and_rehash(password, stored_hash, user_id=None) -> (bool, Optional[str])`

Combines verification and upgrade in one call. It returns a tuple with exactly three possible outcomes:

| Return value | Meaning |
|---|---|
| `(True, new_hash)` | Password is valid and the hash was upgraded. Persist `new_hash`. |
| `(True, None)` | Password is valid and the hash is already current. Nothing to store. |
| `(False, None)` | Password does not match. |

A new hash is only produced when verification succeeds **and** an upgrade is needed. If the account is locked, `verify_password` raises `AccountLockedError` before this function returns.

```python
from tokenly_auth import hash_password, needs_password_rehash, verify_and_rehash

hashed = hash_password("my_secure_password")

# Hashes created with the current parameters need no upgrade.
assert needs_password_rehash(hashed) is False
assert needs_password_rehash("not-a-real-hash") is False

ok, new_hash = verify_and_rehash("my_secure_password", hashed)
assert ok is True and new_hash is None  # already current

ok, new_hash = verify_and_rehash("wrong_password", hashed)
assert ok is False and new_hash is None
```

A typical login flow: call `verify_and_rehash`, and when it returns `(True, new_hash)` with a non-`None` hash, write `new_hash` back to your user row before the next login.

## Next steps

- [Validators](validators.md): enforce password structure before you ever hash one.
- [Exceptions](exceptions.md): `AccountLockedError` and `InvalidCredentialsError` in the hierarchy.
- [Migration](migration.md): the 1.x names for these functions.
