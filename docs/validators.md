# Validators

Configurable structural validation for usernames and passwords. Policies are frozen value objects; the validate functions evaluate **every** rule and raise a single `InvalidCredentialsError` listing all violations, so users see the complete list instead of fixing one rule at a time.

## PasswordPolicy

A frozen dataclass describing the rules a password must satisfy, with these defaults:

| Field | Default | Rule |
|---|---|---|
| `min_length` | `8` | Minimum number of characters. |
| `require_upper` | `True` | At least one uppercase letter. |
| `require_lower` | `True` | At least one lowercase letter. |
| `require_digit` | `True` | At least one decimal digit. |
| `require_symbol` | `True` | At least one character from `symbol_chars`. |
| `symbol_chars` | `DEFAULT_SYMBOL_CHARS` | The characters considered special: `!@#$%^&*()-_=+[]{}|;:,.<>?/`. |

## UsernamePolicy

A frozen dataclass describing the rules a username must satisfy, with these defaults:

| Field | Default | Rule |
|---|---|---|
| `min_length` | `3` | Minimum number of characters. |
| `max_length` | `15` | Maximum number of characters. |
| `allowed_chars` | `"alnum"` | Character-class spec (see below). |

`allowed_chars` treats the token `"alnum"` as every alphanumeric character; every **other** character in the string is additionally allowed verbatim. The default `"alnum"` permits letters and digits only. `"alnum_-"` also permits underscores and hyphens.

## validate_password / validate_username

`validate_password(password, policy=None) -> None` and `validate_username(username, policy=None) -> None`

Both return `None` on success. With `policy=None` they enforce the secure defaults shown above. On failure they raise one `InvalidCredentialsError` whose message joins every violated rule. `None` and empty inputs are treated as `""` and reported as rule violations rather than crashing.

```python
from tokenly_auth import (
    InvalidCredentialsError,
    PasswordPolicy,
    UsernamePolicy,
    validate_password,
    validate_username,
)

validate_password("Tr0ub4dor&3")  # default policy
validate_username("nirbhay")  # default policy: 3-15 alphanumeric
validate_username("nirbhay_k", UsernamePolicy(allowed_chars="alnum_-"))
```

```python
from tokenly_auth import InvalidCredentialsError, validate_password

try:
    validate_password("short")
except InvalidCredentialsError as exc:
    message = str(exc)
    # ONE error listing every violated rule:
    assert "at least 8 characters" in message
    assert "uppercase" in message
    assert "digit" in message
    assert "special character" in message
```

## Custom policies

Relax or tighten individual rules by constructing a policy. Frozen dataclasses make policies cheap, immutable value objects you can build once and reuse.

```python
from tokenly_auth import PasswordPolicy, validate_password

relaxed = PasswordPolicy(min_length=12, require_symbol=False)
validate_password("CorrectHorse1BatteryStaple", relaxed)
```

```python
from tokenly_auth import InvalidCredentialsError, UsernamePolicy, validate_username

try:
    validate_username("no spaces allowed")
except InvalidCredentialsError as exc:
    assert "alphanumeric" in str(exc)
```

## validate_creds_structure

`validate_creds_structure(func)`

A decorator enforcing the **default** policies on a function whose first two arguments are `user_name` and `password`. It also rejects empty credentials up front with `InvalidCredentialsError("Username and password are required")`, then delegates to `validate_username` and `validate_password`. Your function only runs when both pass.

```python
from tokenly_auth import InvalidCredentialsError, validate_creds_structure


@validate_creds_structure
def signup(user_name: str, password: str):
    return f"created {user_name}"


assert signup("nirbhay", "Tr0ub4dor&3") == "created nirbhay"

try:
    signup("ab", "short")
except InvalidCredentialsError:
    print("username and password violations are reported together")
```

The decorator always uses the default policies. When you need custom rules, call `validate_password` / `validate_username` with your own policy objects inside the function instead.

## Next steps

- [Passwords](passwords.md): hash passwords after they pass policy.
- [Exceptions](exceptions.md): `InvalidCredentialsError` in the hierarchy.
