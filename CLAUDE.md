# RobotManagement: engineering guide for Claude

## Repository layout
This is the repository root (git, published to GitHub). Launch Claude Code from here so it finds `.claude/agents/`. All paths below are relative to this folder.

- `RobotManagement/`: ASP.NET Core Web API on .NET 10. MVC controllers in `Controllers/`, interface-based services in `Services/` registered in `Program.cs`, EF Core 10 + SQLite (`AppDbContext` in `Data/AppContext.cs`, database file `robots.db`), DTOs with DataAnnotations in `DTOs/`, entities in `Models/`, migrations in `Migrations/` (applied at startup).
- `RobotManagement.Tests/`: xUnit unit tests using hand-written fakes (`FakeRobotService`, `FakeAuthService`). No mocking library. `Integration/` holds HTTP tests built on `WebApplicationFactory` (`Microsoft.AspNetCore.Mvc.Testing`). Each factory uses its own temporary SQLite file and the "Testing" environment, so these tests never touch `robots.db` or user secrets.
- `CSharpCrashCourse.sln`: the solution containing both projects. `RobotManagement/RobotManagement.sln` does **not** include the tests.
- `RobotManagement.Web/`: the robot dashboard. It uses Vite, React 19 and TypeScript, with npm. It has no runtime dependencies beyond `react` and `react-dom`, and the robot visuals (models A/B/C) are inline SVG. Tests use Vitest, jsdom and Testing Library, without jest-dom. Lint uses oxlint. In development, Vite proxies `/api` to `http://localhost:5142`, so the API has no CORS policy. It is not part of the `.sln`.
- `Dockerfile`, `.dockerignore`, `compose.yaml`: the Docker setup (see "Run in Docker").
- `.gitignore` keeps `robots.db*`, `backups/`, `bin/`, `obj/`, `node_modules/`, `dist/` and secrets out of git. Never commit the database or backups.

## API contract used by the dashboard
- **Robot JSON:** `{ id, name, model, modelType: "A"|"B"|"C", isOnline, operatingTemperature }`. Enums are sent as strings, and integer values are rejected.
- **Endpoints:**
  - `GET /api/robots`, `GET /api/robots/online`, `GET /api/robots/{id}`
  - `POST /api/robots` with `{ name, model, operatingTemperature, modelType? }` returns 201 with the robot
  - `PUT /api/robots/{id}` with `{ name, model, modelType, operatingTemperature }`: every field is required; returns 204, 400 or 404. It never changes `isOnline`.
  - `PATCH /api/robots/{id}/status` with `{ isOnline }`: the **only** way to change a robot's online state (a user decision, to avoid a stale edit overwriting a toggle)
  - `DELETE /api/robots/{id}`
- **Authentication:** ASP.NET Core Identity with an HttpOnly, SameSite=Strict cookie named `rm_auth`. Wiring is in `Auth/AuthSetup.cs` and endpoints are in `Controllers/AuthController.cs`.
  - **Every `/api/robots*` call needs a signed-in user.** The fallback policy requires authentication for every endpoint unless it is marked anonymous. `/healthz` and the static SPA files are anonymous.
  - Unauthenticated calls get 401 and forbidden calls get 403, never a redirect.
  - `POST /api/auth/login` with `{ email, password }` returns 204 and sets the cookie. It can also return 400, 401 (`"Invalid email or password."`, also when the account is locked) or 429.
  - `POST /api/auth/logout` returns 204 and allows anonymous calls.
  - `GET /api/auth/me` returns `{ email, roles }` or 401.
  - `POST /api/auth/change-password` with `{ currentPassword, newPassword }` returns 204 and refreshes the cookie. It can also return 400 (errors under `currentPassword` or `newPassword`), 401 or 429.
  - There is no registration endpoint, by design. There is one user and no role checks, but the bootstrap admin is put in an `Admin` role for later use.
  - Passwords need at least 12 characters. 5 failures lock the account for 15 minutes. Login and change-password share the `login` rate limit (5 per minute per IP, set in `Auth:LoginRateLimit`).
  - CSRF protection relies on the SameSite=Strict cookie, JSON-only bodies (other content types get 415) and having no CORS policy. **Adding CORS or hosting the app publicly requires antiforgery tokens, `Auth:RequireSecureCookie=true` and HTTPS.**
- **First admin user:** created at startup only when the user table is empty, from `Auth:BootstrapAdmin:Email` and `Auth:BootstrapAdmin:Password`.
  - Locally, set them with `dotnet user-secrets set Auth:BootstrapAdmin:Email ...` (and the same for `Password`) in `RobotManagement/`.
  - In Docker, use the `ROBOTS_ADMIN_EMAIL` and `ROBOTS_ADMIN_PASSWORD` variables.
  - **Never put credentials in committed files.** Remove the values after the first start; the app logs a warning while they are still set.
- **Contract changes:** change the backend DTOs and `RobotManagement.Web/src/api/types.ts` together.

## Build and test
Backend: run from the repository root so the test project is included:
```
dotnet build && dotnet test
```
Frontend: run from `RobotManagement.Web/`:
```
npx tsc -b && npm test && npm run build && npm run lint
```
To run the whole app, start the API with `dotnet run` in `RobotManagement/`; it serves `http://localhost:5142`. Then run `npm run dev` in `RobotManagement.Web/` and open the URL Vite prints (normally `http://localhost:5173`).

The database path comes from `ConnectionStrings:Robots` in `appsettings.json`. The default is `Data Source=robots.db`, resolved against the working directory. Set the `ConnectionStrings__Robots` environment variable to override it. At startup the app logs `Using SQLite database at <path>`. `GET /healthz` returns `Healthy`. When there is no `wwwroot`, a "WebRootPath was not found" warning is expected locally.

## Run in Docker (production-like copy)
Files at the repository root: `Dockerfile` (multi-stage: builds the Vite SPA, publishes the API and copies the SPA into `wwwroot`), `.dockerignore` (an allowlist so `*.db`, `backups/` and `bin/obj/node_modules/dist` never enter the image) and `compose.yaml`.

- **Primary data:** the **local `robots.db` is the main copy**, chosen by the user. Docker uses a snapshot of it in the named volume `robotmanagement_robot-data`, mounted at `/data/robots.db`. The two copies drift apart; that's expected.
- **Start / stop:** run from the repository root. Use `docker compose up -d --build`, then open http://localhost:8080 (the SPA and `/api`, served only on 127.0.0.1, because it is plain HTTP without antiforgery protection). Stop with `docker compose stop` or `docker compose down`.
- **NEVER run `docker compose down -v`.** It deletes the volume, and the database with it.
- **WAL mode:** the databases run in SQLite WAL mode, so recent writes can sit in `robots.db-wal`. **Never copy `robots.db` alone with `cp`.** Always make a consistent single-file copy with the host's `sqlite3`, using `sqlite3 <src> ".backup '<dest>'"`, which includes data still in the WAL file. The aspnet image has no `sqlite3`, so run it on the host.
- **Refresh the snapshot from local** (this overwrites the Docker copy):
  1. Back up the Docker copy first (see below).
  2. Run `docker compose stop`.
  3. Run `sqlite3 RobotManagement/robots.db ".backup '<staging>/robots.db'"`.
  4. Run `docker compose run --rm --no-deps --entrypoint bash -v "<staging>/robots.db:/import/robots.db:ro" app -c 'cp /import/robots.db /data/robots.db && rm -f /data/robots.db-wal /data/robots.db-shm'`.

     It runs as the image's non-root `app` user, which owns `/data`, so no chown is needed. Do not use `--user root`: compose sets `cap_drop: [ALL]`, so root can't write into `/data`.
  5. Run `docker compose up -d`.

  User accounts live in `robots.db`, so a refresh **replaces the Docker users with the local ones**.

  **Admin account in Docker:** on a database with no users, start once with `ROBOTS_ADMIN_EMAIL=... ROBOTS_ADMIN_PASSWORD=... docker compose up -d`, or put the two variables in a git-ignored `.env` file. Then run `docker compose up -d` again without them, because `docker inspect` shows a container's environment.

  **Login keys:** Data Protection keys, which sign the login cookie, are stored on the volume at `/data/dp-keys` (`DataProtection__KeysPath`), so restarts don't sign you out. They are unencrypted at rest, which is acceptable for this private local volume. A snapshot refresh does not touch them.

  **Missing database:** compose sets `Database__RequireExisting=true`. If `/data/robots.db` is missing (for example, an empty or recreated volume), the container logs a Critical error and exits with code 1, so `restart` loops it, instead of creating an empty database. Fix it by doing the import above. For a brand-new empty volume, run `docker compose create` first, then import, then `up`. A fresh clone with no data to import can start with `ROBOTS_REQUIRE_EXISTING_DB=false docker compose up -d` once, which creates an empty database; that variable defaults to `true` in `compose.yaml`.
- **Back up the Docker copy:**
  1. Run `docker compose stop`.
  2. Copy the db and its WAL files out: `for f in robots.db robots.db-wal robots.db-shm; do docker compose cp app:/data/$f <staging>/ 2>/dev/null; done`.
  3. Consolidate them into one file: `sqlite3 <staging>/robots.db ".backup './robots-docker-backup.db'"`.
- **SQLite limits:** run one container per volume, never point local `dotnet run` at the volume's file, and no scaling out.
- **Hardening:**
  - `AllowedHosts` is `localhost;127.0.0.1`, in both `appsettings.json` and compose, which blocks DNS rebinding. Other `Host` headers get a 400.
  - The container runs non-root with a read-only root filesystem: `/tmp` is a tmpfs and only `/data` is writable. It also uses `cap_drop: [ALL]` and `no-new-privileges`.
  - `/healthz` runs a database query (`DatabaseHealthCheck`).
  - Startup validation lives in `Data/DatabaseSettings.cs`. A blank connection string fails at startup.
- **Tests:** stay outside Docker. Use the backend and frontend commands above.

`dotnet ef` works from `RobotManagement/`. Migrations are applied automatically when the API starts, so back up `robots.db` before running a new migration against it. Previous backups are in `RobotManagement/backups/` (not in git).

`RobotManagement/robots.db` holds real data and is not in git. Never delete or reset it, and do not run experiments against it. For smoke tests, copy it to a temporary folder and run the app there. Logging in on that copy needs a user, so set the bootstrap environment variables with throwaway values for the copy.

## Working model: you are the engineering lead
The main Claude session acts as **engineering lead and orchestrator**. It owns the plan, delegates specialized work to the project agents in `.claude/agents/`, integrates their results, and reports to the user.

| Agent | Use for | Can edit files? |
|---|---|---|
| `architect` | Investigating architecture and tradeoffs; producing implementation plans | No (read-only) |
| `backend-engineer` | API, business logic, EF Core data access and migrations, auth, backend tests | Yes |
| `frontend-engineer` | React/TypeScript UI in `RobotManagement.Web/`, state, API integration, frontend tests | Yes |
| `qa-engineer` | Test strategy, unit/integration/regression tests, edge cases; read-only diff review before every push | Test projects only |
| `code-reviewer` | Independent review of correctness, security, performance, maintainability | No (read-only) |

### Rules
1. **Delegate specialized work** to the matching agent rather than doing it all in the main session. Small, obvious edits (a typo, a one-line fix) can be done directly.
2. **Parallelize independent work.** Launch agents in parallel for independent research and for implementation tasks that touch disjoint files, for example `architect` investigating one area while `qa-engineer` maps existing test coverage.
3. **Never let two agents edit the same file at the same time.** Before launching parallel implementers, assign each one an explicit list of files it owns. If their work overlaps, run them one after another.
4. **Plan before substantial changes.** For any new feature, new endpoint, schema change, new dependency, or change spanning several files, get an implementation plan first (normally from `architect`), and present it to the user for approval before implementation starts.
5. **Tests and build verification are required.** Every change ships with tests (written by the implementing agent or `qa-engineer`), and `dotnet build` and `dotnet test` must pass from the repository root (plus the frontend checks for frontend changes) before the work is reported as done. Report actual results, including failures.
6. **Independent review before "done".** Before declaring a substantial feature complete, run `code-reviewer` on it. The reviewer has no shell, so give it the list of changed files (from `git status`/`git diff --stat`) and the intent of the change. Fix Critical and High findings, or explicitly tell the user why they were not fixed.
7. **No commits or pushes without the user's approval.** The remote is the user's public GitHub repo `RobotManagement` (account lkm34). Never run `git commit` or other git write operations unless the user explicitly asks for that specific action.
   **Pushing has a stricter gate. Every `git push`, including small doc fixes and follow-ups, needs all three steps:**
   1. `qa-engineer` checks the changes to be pushed. For commits, it uses `git log origin/main..HEAD` and `git diff origin/main...HEAD`. For changes not yet committed, it uses `git status`, `git diff` and any new files. It has a shell, so it can read the diff itself, and it does not edit anything during this review. If the changes are edited after the QA check, QA checks them again.
   2. Show the user the commits, the changed files and the QA result, and ask them to review.
   3. Push only after the user explicitly approves that push.
8. **No new dependencies without approval.** Do not install NuGet or npm packages or tools unless the user approves.

### Typical flow for a feature
1. `architect`: plan, with file ownership per step → user approves.
2. `backend-engineer` / `frontend-engineer`, in parallel only where the files don't overlap → implement with unit tests.
3. `qa-engineer`: extra edge-case and regression tests.
4. Lead: run the backend and frontend build and test commands above.
5. `code-reviewer`: fix findings → re-verify build and tests.
6. Lead: summarize changes, test results and review outcome for the user.
7. Only if the user asks to publish: `qa-engineer` checks the diff, the user reviews it and approves, then `git push`.
