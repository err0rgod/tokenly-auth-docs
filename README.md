<img src="./public/favicon.svg" alt="Tokenly-Auth" width="48" height="48" />

# Tokenly-Auth Docs

Documentation website for Tokenly-Auth, a database-agnostic authentication and session management utility library for Python.

The docs cover:

- Crypto utilities for password hashing and verification.
- JWT access tokens and refresh token helpers.
- Authentication and rate limiting middleware.
- Username and password validation.
- The database-agnostic architecture behind the library.

## Deployment

Live site: [https://tokenly.nirbhay.me/](https://tokenly.nirbhay.me/)

Hosted on Cloudflare Pages with automatic builds on pushes to `main` and preview deployments for pull requests.

## Local Development

```bash
npm ci
npm run dev
npm run build
```
