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
