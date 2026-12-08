# YourF1 CRM

This CRM uses Next.js, PostgreSQL, Prisma and a separate Socket.IO process for staff chat and presence.

## Local setup

1. Install the locked dependencies with `npm ci`.
2. Copy `.env.example` to `.env`. Set the database connection, exact public CRM origin and secrets. Use independent random keys for authentication, encryption and realtime. Keep encryption keys with the backups needed to restore encrypted records.
3. Generate the client with `npx prisma generate --config prisma7.config.ts`. The database owner can apply pending migrations to the intended database with `npx prisma migrate deploy --config prisma7.config.ts`.
4. Run `npm run dev` to start Next.js and realtime together. Run `npm test -- --maxWorkers=1` for the tests and `npm run lint` for lint checks.

## Deployment

Build with `npm run build`. Supervise both `npm start` and `npm run realtime`. Keep the tsx executable available to the realtime process. See [realtime deployment](realtime/README.md) for the public socket and private listener configuration. Serve the CRM over HTTPS. Configure the reverse proxy to overwrite forwarded headers, omit ticket and webhook credentials from access logs, and accept a 17 MiB request body for the largest supported multipart upload. Store uploads on persistent storage and back them up alongside the database.

Before deploying the account changes, back up the database and apply pending migrations in a maintenance window. The session cleanup migration removes old sessions for disabled staff and corrects inconsistent accounts. If a staff record already shows Active but login is blocked, an authorized administrator can save Active again and ask the employee to sign in. The development admin setup script is scheduled for removal by the owner before launch.

See [project status](docs/PROJECT-STATUS.md) for security findings and remaining verification.
