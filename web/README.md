# Web app

Next.js, TypeScript and Tailwind. Start with the [README of the project](../README.md).

```bash
npm run dev         # http://localhost:3000
npm run lint
npm run typecheck
npm run build
```

- Server Components read the data, and Server Actions change it. Each action checks the user again.
- `src/lib/job-link.ts` recognises repeated links like `agents/src/job_agents/search/pages.py` does. If one changes, the other must change too.
- `src/lib/database.types.ts` describes the database. Update it after a migration.
