# Sentinel AI — Manual Backup and Restore Runbook

Status: **Prepared, not executed**  
Applies to: Supabase Free project `vceqmqwszvisvxxbgbfs`  
Safety rule: This runbook does not authorize a live export, off-site upload, project creation, or restore. Obtain owner approval for the destination and handling of account/security data before running it.

## 1. What the Free plan does and does not provide

Supabase's current Free-plan guidance says automatic daily database backups are not provided. Free projects must create their own logical exports with the Supabase CLI. Pro, Team, and Enterprise plans receive automatic daily backups; PITR is a paid add-on. Do not upgrade a plan as part of this runbook.

Official references:
- https://supabase.com/kb/faqs/platform/free-plan-backups
- https://supabase.com/docs/guides/platform/backups
- https://supabase.com/docs/guides/platform/migrating-within-supabase/backup-restore

## 2. Scope and exclusions

A database dump is not a complete platform backup. Supabase documents that database backups do not include Storage object bytes; they include only database metadata. A migration to a new project also requires separate handling for Storage objects/settings, Edge Functions, Auth settings/API keys, Realtime settings, database extensions/settings, and integrations.

For Sentinel AI, record and separately protect (without putting values in Git or chat):
- Database roles, schema, migration history, and application data.
- Storage object files and bucket policies/configuration.
- Auth configuration, OAuth provider settings, redirect URLs, and email templates.
- Edge Functions, scheduled jobs, webhook configuration, and external integrations.
- Vercel environment configuration and deployment/rollback identifiers.
- DNS/domain configuration, if/when a custom domain is approved.

Never commit SQL dumps, database URLs, passwords, service-role keys, OAuth secrets, refresh tokens, or exported personal data to this repository.

## 3. Preflight — trusted execution environment required

The owner currently works from a mobile phone and does not have a computer. **A personal computer is not an absolute requirement**, but a phone browser by itself is not enough to safely perform and verify the complete CLI export and isolated restore.

Possible execution options:
- A trusted computer operated by the owner; or
- An owner-approved managed cloud workstation/shell that supports the required Supabase CLI and PostgreSQL tooling, offers private encrypted storage, and has a clearly verified no-charge/free usage path.

A cloud workstation is only a possible alternative, not yet verified or configured for this project. Do not create or start one, enable billing, install an unfamiliar mobile terminal app, or enter database credentials into an untrusted service without the owner's explicit approval. If no trusted no-cost environment is available, leave this gate pending; do not improvise a partial export and call it a backup.

Before execution:
1. Confirm the exact project ref is `vceqmqwszvisvxxbgbfs` (Sentinel AI main), not the separate Auth test project.
2. Confirm the export destination is private, encrypted at rest, access-controlled, and approved by the owner. Do not use a public GitHub repository, public bucket, or an unapproved third-party drive.
3. Confirm the chosen environment has the Supabase CLI and Docker/Postgres prerequisites needed by the current CLI workflow.
4. Check the installed CLI syntax first:
   ```sh
   supabase --version
   supabase db dump --help
   ```
5. Obtain a database connection string from the Supabase Dashboard's Connect panel. Prefer a connection mode supported by the chosen environment/network. Keep the password only in a local secret manager or protected shell environment; never paste it into chat or commit it.

## 4. Create a manual logical export

Set `SUPABASE_DB_URL` in a protected shell session. Do not hardcode the connection string in scripts or shell history.

Run the three separate exports documented by Supabase:

```sh
supabase db dump --remote="$SUPABASE_DB_URL" -f roles.sql --role-only
supabase db dump --remote="$SUPABASE_DB_URL" -f schema.sql
supabase db dump --remote="$SUPABASE_DB_URL" -f data.sql --use-copy --data-only -x "storage.buckets_vectors" -x "storage.vector_indexes"
```

Before considering the export valid:
- Confirm all three commands exit successfully.
- Confirm the files are non-empty and have plausible sizes.
- Calculate SHA-256 checksums and store the checksum manifest beside the encrypted backup.
- Encrypt the files before transferring them off the execution environment.
- Record UTC export time, project ref, CLI version, operator, and file checksums in a private backup manifest (not in this public repository).
- Confirm the encrypted backup can be decrypted by the authorized owner before deleting any temporary local plaintext copies.

## 5. Isolated restore rehearsal — never restore over Production

1. Obtain explicit owner approval to create/use a separate disposable Supabase project. Do not create one automatically.
2. Restore into that isolated empty project using the current official Supabase CLI restore procedure. Read the current official guide before execution; do not assume a command copied from an older CLI release remains valid.
3. Reconfigure separately any Auth, Storage, Edge Function, Realtime, extension, integration, and project settings that are not carried by the logical database dump.
4. Verify schema and migration history, row counts, RLS enablement/policies, indexes, functions, triggers, and application-level ownership isolation.
5. Verify Storage object bytes separately; a database dump alone is not proof that uploaded files were backed up.
6. Run Sentinel AI's isolated Auth and account-data E2E suites against the restored test project only, using test accounts and non-production credentials.
7. Record restore duration, validation results, omissions, and recovery-point age in the private manifest.

Do not point Production Vercel at the rehearsal project. Do not restore into the live project. Do not overwrite or delete the original project or existing backups.

## 6. Completion criteria

This gate may be marked complete only after:
- Owner-approved encrypted off-site destination exists.
- Manual logical export succeeds and checksum verification passes.
- Any separately required Storage object export is completed and verified.
- A restore into an isolated project succeeds.
- Auth/RLS/application smoke tests pass on the isolated restore.
- Owner confirms the backup can be accessed and decrypted.

Until then, status remains **PENDING — runbook prepared; no backup or restore executed**.

## 7. Official documentation

- Free-plan backup policy: https://supabase.com/kb/faqs/platform/free-plan-backups
- Backup types and exclusions: https://supabase.com/docs/guides/platform/backups
- CLI export and restore workflow: https://supabase.com/docs/guides/platform/migrating-within-supabase/backup-restore
- CLI `db dump` reference: https://supabase.com/docs/reference/cli/supabase-config
