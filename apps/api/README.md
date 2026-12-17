# Exchange API — Identity and Access Foundation

## Access-token configuration

Set `ACCESS_TOKEN_SECRET` to a randomly generated secret with at least 32 bytes of entropy. Example:

```sh
openssl rand -base64 48
```

Do not commit real secrets or reuse the SMTP ingestion secret.

## Protecting an API route

Use both guards on routes that require an authenticated user:

```ts
@UseGuards(AccessTokenGuard, PermissionsGuard)
@RequirePermissions('mailbox:read')
@Get('mailboxes')
listMailboxes(@CurrentPrincipal() principal: AuthenticatedPrincipal) {
  // Always pass principal.organizationId to tenant-scoped data access.
}
```

The access-token guard validates HS256 signature, issuer, audience, expiry, and tenant/session claims. It then checks the backing database session, user, and organization on every request. Revoked, expired, suspended, or deleted identities are rejected. Role permissions are resolved from the database; clients cannot grant themselves roles or permissions through token claims.

The permissions guard requires every declared permission (AND semantics). Do not use a user-supplied organization header as tenant identity.

## Authentication endpoints

The authentication controller is mounted at `/auth`:

| Method | Route | Purpose |
|---|---|---|
| POST | `/auth/login` | Tenant-scoped email/password login; returns a 15-minute access token |
| POST | `/auth/refresh` | Rotates the opaque refresh token stored in an HttpOnly cookie |
| POST | `/auth/logout` | Revokes the current session and clears the refresh cookie |
| GET | `/auth/me` | Returns the active user and database-resolved roles/permissions |
| POST | `/auth/mfa/enroll` | Creates an encrypted TOTP enrollment secret and otpauth URI |
| POST | `/auth/mfa/verify-enrollment` | Confirms TOTP and returns ten one-time recovery codes |
| POST | `/auth/mfa/disable` | Requires the current password plus TOTP or an unused recovery code |

### Security behavior

- Password hashes use Argon2id. Demo seed passwords are never hard-coded.
- Five consecutive failed password or MFA verification attempts trigger a 15-minute account lock and revoke active sessions.
- Access tokens are HS256, tenant/session-bound, and expire after 15 minutes.
- Refresh tokens contain a random 256-bit secret; only their SHA-256 hashes are stored. Refresh rotates the token on every use. Reuse of an old token revokes the session.
- Browser refresh tokens are sent only in an HttpOnly, Secure-in-production, SameSite=Strict cookie scoped to `/auth`. Refresh also validates the request Origin against `WEB_ORIGIN`.
- MFA uses TOTP (RFC 6238), AES-256-GCM encrypted secrets, one-time TOTP time-step enforcement to prevent code replay, and ten 128-bit recovery codes stored as hashes.
- When a tenant enforces MFA, users without MFA receive a restricted setup token that can access only the MFA enrollment and verification endpoints.
- MFA cannot be disabled while the organization enforces it. Disabling MFA revokes all of the user's active sessions.
- Authentication and security events are written to the tenant-scoped audit log.

### Required secrets

- `ACCESS_TOKEN_SECRET`: at least 32 random bytes; generate with `openssl rand -base64 48`.
- `MFA_ENCRYPTION_KEY`: exactly 32 random bytes encoded as Base64; generate with `openssl rand -base64 32`.
- `WEB_ORIGIN`: exact browser application origin used by CORS and refresh-origin validation.

For demo seeding, set `DEMO_SEED_PASSWORD` to a unique password with at least 12 characters. The seed hashes it with Argon2id and leaves demo MFA disabled so the user can enroll through the normal flow. Do not use demo credentials in production.

### API response notes

The refresh token is deliberately omitted from JSON responses for browser clients; it is delivered as an HttpOnly cookie. Store access tokens only in memory where possible. The API does not currently expose password-reset, registration, or native-client refresh-token transport endpoints.


## Mailbox API foundation

All mailbox routes require a valid bearer access token. The tenant identifier is taken from the authenticated principal, never from request-body input.

| Method | Route | Purpose |
|---|---|---|
| GET | `/mailboxes` | List mailboxes owned by the user or explicitly delegated to them |
| GET | `/mailboxes/:mailboxId/folders` | List folders after mailbox access validation |
| GET | `/mailboxes/:mailboxId/messages` | List messages, optionally filtered by `folderId`; page size is limited to 100 |
| POST | `/mailboxes/:mailboxId/messages/drafts` | Create a draft in the mailbox Drafts folder |
| PATCH | `/mailboxes/:mailboxId/messages/:messageId` | Update read state and the current user's flag |

Mailbox reads require ownership or an explicit mailbox permission in the same organization. Draft creation additionally requires ownership or a write-capable permission (`FULL_ACCESS`, `SEND_AS`, or `SEND_ON_BEHALF`); `READ_ONLY` delegates cannot create drafts. Message flags are stored per user. Attachment object keys are not exposed by message-list responses.

This phase establishes persisted mailbox, folder, message, draft, read-state, and flag operations. SMTP submission, attachment upload/download, message move/delete, search, and full-text indexing remain separate implementation phases.
