# RobotManagement.Web

Lightweight React + TypeScript (Vite) dashboard for the RobotManagement API.

## Development

1. Start the API (`dotnet run` in `../RobotManagement`, listens on http://localhost:5142).
2. `npm install`
3. `npm run dev` and open the printed URL. Requests to `/api` are proxied to the API by Vite, so no CORS setup is needed in development.

## Scripts

- `npm run dev` - Vite dev server with the `/api` proxy
- `npm test` - unit/component tests (Vitest + Testing Library, jsdom)
- `npm run build` - type-check and production build to `dist/`
- `npm run lint` - oxlint
