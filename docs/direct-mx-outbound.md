# Direct-MX outbound delivery

## Delivery path

1. SMTP AUTH clients submit on port 587. Credentials are accepted only after TLS is active.
2. The mail-server validates the RFC 5322 From address against the authenticated mailbox and posts the parsed message to the internal web queue endpoint with an HMAC signature.
3. The web endpoint verifies the signature and mailbox ownership, then commits the message, recipient records, attachment metadata and one `MailDelivery` row per SMTP envelope recipient in a PostgreSQL transaction.
4. The worker claims each queued recipient row with a compare-and-set update (`QUEUED -> SENDING`). Concurrent workers cannot claim the same row.
5. The worker resolves the recipient domain's MX records, sorts them by preference and tries the next MX only when a connection cannot be established. If the domain has no MX RRset, it applies the RFC 5321 implicit-MX fallback using A/AAAA records. A Null MX is treated as a permanent no-mail destination.
6. SMTP delivery uses port 25, the configured FQDN as EHLO/HELO, bounded DNS/connection/greeting/socket timeouts, certificate validation and opportunistic STARTTLS. DKIM signing is enabled when `DKIM_DOMAIN` and `DKIM_PRIVATE_KEY` are configured.

## Durable queue and recipient outcomes

- `MailDelivery` is the durable per-recipient queue and audit record.
- Each recipient is delivered in its own SMTP envelope. A successful recipient is recorded as `ACCEPTED_BY_MTA`; it is never retried because another recipient failed.
- Temporary SMTP 4xx and network failures are re-queued with bounded exponential backoff and jitter. Permanent 5xx responses become `BOUNCED`.
- A worker lease that expires after a crash is re-queued. SMTP cannot provide exactly-once delivery if the remote server accepted DATA but the worker lost the final response before committing the database update. Retries are therefore at-least-once and reuse the stable RFC 5322 Message-ID; a duplicate is still possible in that narrow ambiguity window.
- The Sent Items move happens after all recipient rows are terminal and at least one recipient was accepted by an MX.

## What the status means

`ACCEPTED_BY_MTA` means the destination MX returned a successful SMTP completion response after accepting the message data. It does **not** prove inbox placement, spam-folder placement, or that a user read the message. Final delivery confirmation requires a trustworthy DSN/bounce or recipient-side signal; DSN processing is not implemented by this change.

## Attachments

Authenticated SMTP submissions persist attachment bytes under `ATTACHMENTS_STORAGE_DIR`. The Coolify compose mounts the same named volume into web and worker containers. The worker rejects quarantined attachments and refuses to send if an attachment cannot be read. The internal signed submission payload is capped at 7 MB to stay below the web route's buffered request limit.

## Required production configuration

- Allow outbound TCP/25 from the worker host/network. Many VPS providers block it until explicitly enabled.
- Set `SMTP_HOSTNAME` to the public mail FQDN and publish matching PTR/rDNS for the sending IP.
- Publish valid SPF, DKIM and DMARC records for each sending domain; configure `DKIM_DOMAIN`, `DKIM_SELECTOR` and `DKIM_PRIVATE_KEY`.
- Ensure the sending IP has a stable reputation and is not on relevant blocklists.
- Use the same `INGEST_SHARED_SECRET` for the mail-server and web services.
- Keep the shared `vanguard_attachments_data` volume mounted in both web and worker containers.

## Verification boundary

The unit/integration suite includes a local SMTP server test for recipient-level partial acceptance, MX preference ordering, implicit-MX fallback, Null MX, connection failover, permanent rejection behavior and Bcc envelope privacy. These tests do not establish that the production VPS can reach public MX servers. An external delivery probe must be run only after a working CI runner and production outbound TCP/25 connectivity are available. No production deployment or database migration is performed by this feature branch.
