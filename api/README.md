# Harbor Support — API

NestJS + TypeScript backend for the multi-company support ticket system.
All setup, environment, seeding, testing, and deployment instructions live in
the [root README](../README.md) — this file is only a pointer.

Quick start (see root README for details):

```bash
cp .env.example .env        # set DATABASE_URL, JWT_SECRET, PORT, APP_ORIGIN
npm install
npx prisma migrate dev      # create/apply migrations on the dev database
npx prisma db seed          # idempotent demo users (Company A + Company B)
npm run start:dev           # http://localhost:4000/health
```
