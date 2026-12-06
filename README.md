# RobotManagement

A small full-stack app for managing a fleet of robots. You can add robots, give each one a model (A, B or C), and switch them online or offline from a web dashboard.

- **Backend:** ASP.NET Core Web API on .NET 10 with EF Core and SQLite
- **Frontend:** React 19, TypeScript and Vite. No UI libraries; the robot images are hand-drawn SVGs.
- **Packaging:** one Docker container that serves both the API and the dashboard

## Features

- Dashboard with a card for each robot, showing its model drawing (A rover, B biped, C arm), status and temperature
- Add, edit and delete robots, with validation in both the browser and the API
- An online/offline switch on every card, updated instantly and undone if the request fails
- Total, online and offline counts, with filters for All, Online and Offline
- A REST API that rejects invalid input, plus a `/healthz` endpoint
- Tests: an xUnit suite for the backend and a Vitest + Testing Library suite for the frontend

## Quick start with Docker

You need [Docker Desktop](https://www.docker.com/products/docker-desktop/) or Docker Engine with Compose v2.

```bash
git clone https://github.com/lkm34/RobotManagement.git
cd RobotManagement

# First run only: create a new, empty database
ROBOTS_REQUIRE_EXISTING_DB=false docker compose up -d --build
```

Open **http://localhost:8080** and click **Add robot**.

Every run after that:

```bash
docker compose up -d      # start
docker compose stop       # stop
```

- **Your data persists.** The SQLite database lives in a Docker volume named `robotmanagement_robot-data`, so it survives restarts and rebuilds.
- ⚠️ **Don't run `docker compose down -v`.** The `-v` flag deletes that volume, and every robot with it.
- **Why the first-run flag?** Normally the container refuses to start if its database is missing, rather than quietly starting with an empty one. That protects you if the volume is ever lost. The `ROBOTS_REQUIRE_EXISTING_DB=false` flag is only needed to create the database the first time.
- **Only your machine can reach it.** The app listens on `127.0.0.1` only, so other devices on your network can't open it.
- **Admin account:** on the first run, create it by adding `ROBOTS_ADMIN_EMAIL=you@example.com ROBOTS_ADMIN_PASSWORD='at-least-12-chars'` in front of the command above. Afterwards, start without those variables.

## Run locally for development

You need:
- [.NET 10 SDK](https://dotnet.microsoft.com/download)
- [Node.js 24](https://nodejs.org/) with npm

Run the API and the dashboard in two terminals.

```bash
# Terminal 1: API on http://localhost:5142
cd RobotManagement
dotnet run
```

```bash
# Terminal 2: dashboard on http://localhost:5173
cd RobotManagement.Web
npm install
npm run dev
```

Before the first run, create your login (the password needs at least 12 characters):

```bash
cd RobotManagement
dotnet user-secrets set Auth:BootstrapAdmin:Email you@example.com
dotnet user-secrets set Auth:BootstrapAdmin:Password 'your-long-password'
```

Open **http://localhost:5173**. Vite sends `/api` requests on to the API, so no CORS setup is needed. The API creates `RobotManagement/robots.db` on first start and applies database migrations automatically.

## Tests

```bash
# Backend: run from the repository root
dotnet test

# Frontend: type check, tests, production build and lint
cd RobotManagement.Web
npx tsc -b && npm test && npm run build && npm run lint
```

## API

Robot endpoints are under `/api/robots` and require a login (`POST /api/auth/login` with `{ email, password }` sets a cookie; also `POST /api/auth/logout`, `GET /api/auth/me` and `POST /api/auth/change-password`). A robot looks like this:

```json
{ "id": 1, "name": "Walker", "model": "Model B", "modelType": "B", "isOnline": true, "operatingTemperature": 38.5 }
```

| Method | Route | Body | Result |
|---|---|---|---|
| GET | `/api/robots` | | 200, all robots |
| GET | `/api/robots/online` | | 200, online robots |
| GET | `/api/robots/{id}` | | 200 or 404 |
| POST | `/api/robots` | `{ name, model, operatingTemperature, modelType? }` | 201, the created robot |
| PUT | `/api/robots/{id}` | `{ name, model, modelType, operatingTemperature }` | 204, 400 or 404 |
| PATCH | `/api/robots/{id}/status` | `{ isOnline }` | 204, 400 or 404 |
| DELETE | `/api/robots/{id}` | | 204 or 404 |
| GET | `/healthz` | | 200 `Healthy` |

Validation rules:
- `name`: 2 to 100 characters.
- `modelType`: `"A"`, `"B"` or `"C"`, as a string. Numbers are rejected.
- `operatingTemperature`: from -50 to 200.

`PUT` never changes `isOnline`. Use `PATCH .../status` for that. Invalid requests return a 400 with a standard error body that lists the problem for each field.

## Project structure

```
├── RobotManagement/          ASP.NET Core API (controllers, services, EF Core, migrations)
├── RobotManagement.Tests/    xUnit tests
├── RobotManagement.Web/      React + TypeScript + Vite dashboard
├── Dockerfile                Multi-stage build: dashboard, then API, then a small runtime image
├── compose.yaml              One service, a named volume for SQLite, localhost only
├── CSharpCrashCourse.sln     Solution containing the API and the tests
└── CLAUDE.md, .claude/       Project instructions and subagents for Claude Code
```

## Limitations

- **Single user, local use.** Login uses ASP.NET Core Identity with a cookie, but there is no sign-up, no roles and no antiforgery tokens yet. Run it only on your own machine; hosting it publicly would need HTTPS and CSRF protection.
- **SQLite is single-instance.** Only one copy of the app can use the database at a time. Hosting it for many users would mean moving to a database server such as PostgreSQL.
