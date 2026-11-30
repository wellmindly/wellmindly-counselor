# WellMindly Counselor Portal

Counselor portal for counselor.wellmindly.com: availability, sessions, session notes, student history and profile.
React 19, TypeScript, Vite and Tailwind v4. It talks to the `wellmindly-backend` API.

## Run locally

```bash
npm ci
cp .env.example .env   # optional
npm run dev            # http://localhost:5174
npm run lint
npm run build          # output in dist/
```

The backend runs on http://localhost:5000 by default; set `VITE_API_URL` to change it. Use test data only, never production credentials.

## Deploy

A push to `main` builds the app and publishes it to S3 and CloudFront through GitHub Actions. See `CLAUDE.md` for details.
