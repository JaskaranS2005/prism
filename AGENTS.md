# PRISM — Codex Development Guide

> Persistent project context for Codex and other AI coding agents.
>
> **Source of truth:** The actual repository, Prisma schema/migrations, package configuration, source code, tests, and Git history are authoritative. This document records the intended architecture and known state as of 2026-09-10. If it conflicts with the repository, inspect the repository first.

## 1. Project

PRISM is a civic grievance management system. The current work is focused on the backend API; the frontend is planned for later.

Core flow:

```text
HTTP Request
    ↓
Route
    ↓
Middleware
    ↓
Controller
    ↓
Service
    ↓
Repository
    ↓
Prisma
    ↓
PostgreSQL / Neon
```

Business/resource authorization belongs in services where the resource scope is known. Middleware handles authentication and broad role gates.

## 2. Stack

- Node.js 24
- Express 5
- TypeScript, strict mode
- Prisma 7.10.1 with `@prisma/adapter-pg`
- PostgreSQL / Neon
- JWT authentication
- bcrypt password hashing through the existing password utility
- Zod validation
- Helmet, CORS, compression, Morgan
- ESLint + Prettier
- ESM imports use `.js` extensions where required by the project

Do not replace the stack or introduce major dependencies without a concrete reason.

Prisma 7 uses `backend/prisma.config.ts` for CLI configuration and generates
the client into the ignored `backend/src/generated/prisma/` directory. Run
`npm run db:generate` after a clean install or schema change. The API uses the
pooled `DATABASE_URL` through the PostgreSQL adapter. Prisma CLI commands use
`DIRECT_DATABASE_URL` when it is configured, otherwise `DATABASE_URL`; use
Neon’s direct connection for migrations and seeds.

## 3. Repository Structure

```text
PRISM/
├── AGENTS.md
├── backend/
│   ├── src/
│   │   ├── config/
│   │   ├── lib/
│   │   ├── middleware/
│   │   ├── modules/
│   │   │   ├── auth/
│   │   │   ├── complaints/
│   │   │   └── administration/
│   │   ├── routes/
│   │   ├── types/
│   │   ├── utils/
│   │   ├── app.ts
│   │   └── server.ts
│   ├── prisma/
│   │   ├── schema.prisma
│   │   ├── seed.ts
│   │   └── migrations/
│   ├── package.json
│   └── tsconfig.json
└── frontend/
```

The backend uses **module-based organization**, not global `controllers/`, `services/`, and `repositories/` directories.

Typical module structure:

```text
src/modules/<module>/
    controller.ts
    service.ts
    repository.ts
    validation.ts
    types.ts
    routes.ts
    index.ts
```

Only create files that are actually needed.

## 4. Important Files

Application:

```text
backend/src/app.ts
backend/src/server.ts
```

Routing:

```text
backend/src/routes/index.ts
backend/src/routes/health.routes.ts
```

Authentication:

```text
backend/src/modules/auth/
backend/src/config/jwt.ts
backend/src/utils/password.ts
backend/src/middleware/auth.middleware.ts
backend/src/middleware/authorize.middleware.ts
backend/src/types/express.d.ts
```

Administration:

```text
backend/src/modules/administration/
├── controller.ts
├── service.ts
├── repository.ts
├── validation.ts
├── types.ts
├── scope.ts
├── routes.ts
└── index.ts
```

Complaints:

```text
backend/src/modules/complaints/
```

Database:

```text
backend/prisma/schema.prisma
backend/prisma/seed.ts
backend/prisma/migrations/
```

Always inspect the actual repository before relying on this list.

## 5. Application and Routes

`src/app.ts` currently configures:

```text
disable x-powered-by
helmet
cors
compression
express.json
express.urlencoded
morgan
/api/v1 request correlation via `X-Request-Id`
/api/v1 routes
notFound
errorHandler
```

`src/server.ts` retains the HTTP server and handles `SIGINT`/`SIGTERM` by
closing the listener and disconnecting Prisma before exit.

Main route mounts:

```text
/api/v1/health
/api/v1/health/ready
/api/v1/auth
/api/v1/complaints
/api/v1/administration
/api/v1/notifications
```

Local development backend has been run at:

```text
http://localhost:8000
```

API prefix:

```text
/api/v1
```

`GET /api/v1/health` is a liveness check. `GET /api/v1/health/ready` checks
database connectivity and returns `503` with a generic message when the
backend is not ready.

## 6. Authentication

`authenticate`:

1. Reads `Authorization: Bearer <token>`.
2. Rejects malformed bearer headers with extra or missing segments.
3. Verifies the JWT.
4. Loads the user from the database.
5. Rejects missing users.
6. Rejects inactive users.
7. Loads the user's role.
8. Loads the user's `AdministrativeAssignment`.
9. Attaches user ID, role, and scope to `req.user`.

Successful password authentication atomically updates the user's `lastLoginAt`
timestamp and writes a `USER_LOGIN_SUCCEEDED` audit event.

Successful refresh rotation and logout revocation also write
`USER_TOKEN_REFRESHED` and `USER_LOGGED_OUT` audit events respectively. Token
values and hashes are never included in audit metadata.

Deactivating a government user transactionally revokes that user's active
refresh tokens; reactivation does not restore revoked sessions.

Access tokens are signed and verified with the explicitly pinned `HS256`
algorithm. The role in the token is not trusted for authorization; the current
role is loaded from the database.

`src/types/express.d.ts` currently provides:

```text
req.user.id
req.user.role
req.user.administrativeScope.stateId?
req.user.administrativeScope.districtId?
req.user.administrativeScope.municipalityId?
req.user.administrativeScope.departmentId?
```

Do not trust client-supplied scope for authorization.

Authentication abuse protection is applied before the auth controllers:

```text
POST /api/v1/auth/login     10 requests per 15 minutes per client IP
POST /api/v1/auth/register   5 requests per 15 minutes per client IP
POST /api/v1/auth/refresh   20 requests per 15 minutes per client IP
POST /api/v1/auth/logout    20 requests per 15 minutes per client IP
POST /api/v1/complaints     30 requests per 15 minutes per client IP
PATCH /api/v1/auth/password 5 requests per 15 minutes per client IP
```

Rate-limit responses use the standard `ApiResponse` shape with status `429`
and emit standard `RateLimit-*` headers. The limiter is process-local; a
multi-instance deployment should use a shared store before relying on these
limits as the only abuse-control layer.

Runtime configuration validates ports in the `1..65535` range, PostgreSQL
database URL schemes, JWT durations using units such as `15m` or `7d`, and CORS
origins as HTTP(S) URLs before the application starts. `DIRECT_DATABASE_URL` is
optional at runtime but, when present, must also use a PostgreSQL scheme.
`TRUST_PROXY` defaults to `false` and must be explicitly enabled when the app
is deployed behind a trusted reverse proxy; this controls the client IP used by
rate limiters.

Login responses include an access JWT and an opaque refresh token. Refresh tokens
are stored only as SHA-256 hashes in the `RefreshToken` table, expire according
to `REFRESH_TOKEN_EXPIRES_IN` (default `30d`), and rotate on every successful
`POST /api/v1/auth/refresh` request. Replayed, expired, or inactive-user refresh
tokens are rejected. Expired and revoked rows for the user are pruned
transactionally when a new refresh token is issued.

The auth router sets `Cache-Control: no-store` on all authentication responses
so access and refresh credentials are not cached by clients or intermediaries.

`POST /api/v1/auth/logout` accepts a refresh token and revokes it. Logout is
idempotent for unknown or already-revoked tokens.

`PATCH /api/v1/auth/password` is limited to 5 requests per 15 minutes per
client IP, requires the current password and a replacement
password that follows the strong password policy. It revokes all active refresh
sessions and writes a `USER_PASSWORD_CHANGED` audit event transactionally.
The password-change service also enforces the strong-password schema for direct
service calls, so the HTTP validation layer is not the only enforcement point.

The request-ID middleware preserves a client `X-Request-Id` only when it matches
the bounded safe-character format; otherwise it generates a UUID. The accepted
or generated ID is returned in the response header and attached to
`req.requestId`. Error responses also include the request ID when the middleware
has assigned one, allowing clients to correlate failures with server logs.

The HTTP server applies explicit connection limits: 120 seconds per request,
10 seconds for headers, 5 seconds for keep-alive idle time, and 1,000 requests
per socket. Graceful shutdown has a 10-second fallback that closes remaining
connections if the normal server close does not finish.

## 7. Roles and Administrative Hierarchy

Roles:

```text
SUPER_ADMIN
STATE_ADMIN
DISTRICT_ADMIN
MUNICIPAL_ADMIN
DEPARTMENT_HEAD
OFFICER
CITIZEN
```

Government hierarchy:

```text
SUPER_ADMIN
    ↓
STATE_ADMIN
    ↓
DISTRICT_ADMIN
    ↓
MUNICIPAL_ADMIN
    ↓
DEPARTMENT_HEAD
    ↓
OFFICER
```

`CITIZEN` is outside this government hierarchy.

Creation permissions are exactly one level downward:

```text
SUPER_ADMIN       → STATE_ADMIN
STATE_ADMIN       → DISTRICT_ADMIN
DISTRICT_ADMIN    → MUNICIPAL_ADMIN
MUNICIPAL_ADMIN   → DEPARTMENT_HEAD
DEPARTMENT_HEAD   → OFFICER
```

A creator must not create a higher-level or unrelated/lateral government role.

## 8. Administrative Scope

Administrative hierarchy:

```text
State
  ↓
District
  ↓
Municipality
  ↓
Department
```

`AdministrativeAssignment` can contain:

```text
stateId?
districtId?
municipalityId?
departmentId?
```

Typical assignments:

```text
STATE_ADMIN:
  stateId

DISTRICT_ADMIN:
  stateId + districtId

MUNICIPAL_ADMIN:
  stateId + districtId + municipalityId

DEPARTMENT_HEAD:
  stateId + districtId + municipalityId + departmentId

OFFICER:
  stateId + districtId + municipalityId + departmentId
```

Actual schema relationships are authoritative.

## 9. Scope Authorization

File:

```text
backend/src/modules/administration/scope.ts
```

Central helper:

```text
hasScopeAccess(role, userScope, resourceScope)
```

Current intent:

```text
SUPER_ADMIN       → unrestricted
STATE_ADMIN       → matching state
DISTRICT_ADMIN    → matching district
MUNICIPAL_ADMIN   → matching municipality
DEPARTMENT_HEAD   → matching department
OFFICER           → no administrative management access through this helper
```

Use scope checks for resource-level authorization. Do not duplicate the same logic unnecessarily.

## 10. Government User Creation

Endpoint:

```http
POST /api/v1/administration/users
```

Government-user management endpoints:

```http
GET   /api/v1/administration/users
GET   /api/v1/administration/users/:userId
PATCH /api/v1/administration/users/:userId/status
GET   /api/v1/administration/audit-logs
```

Administrative hierarchy endpoint:

```http
GET   /api/v1/administration/hierarchy
```

It returns active states, districts, municipalities, and departments filtered
to the authenticated government administrator's scope.

The government-user listing accepts bounded pagination query parameters. Page
numbers are limited to 10,000 and page sizes are limited to 100:

```text
role?     STATE_ADMIN, DISTRICT_ADMIN, MUNICIPAL_ADMIN, DEPARTMENT_HEAD, or OFFICER
isActive? true or false
page?      integer from 1 to 10000, default 1
pageSize?  integer from 1 to 100, default 25
```

Role and active-status filters are applied in addition to the authenticated
administrator's scope filter; they cannot broaden the returned user set.

The response contains `items` and a `pagination` object with `page`, `pageSize`,
`total`, and `totalPages`.

The government-user detail endpoint applies the same requester scope rules as
the listing endpoint and returns profile, role, activity, and assignment data
without exposing password hashes. Citizens and government users outside the
requester's scope are not returned.

Audit logs are available only to `SUPER_ADMIN` through the paginated
`/audit-logs` endpoint. Optional filters are `action` and `entityType` (`USER`
or `COMPLAINT`). Other government roles receive `403` rather than an
unscoped audit stream.

Successful government-user creation writes a `GOVERNMENT_USER_CREATED` audit
event in the same transaction as the new user and administrative assignment.
The event records the creator, created user, role, and administrative scope;
passwords and password hashes are never included.

Route protection:

```text
authenticate
    ↓
authorize(
  SUPER_ADMIN,
  STATE_ADMIN,
  DISTRICT_ADMIN,
  MUNICIPAL_ADMIN,
  DEPARTMENT_HEAD
)
    ↓
controller
    ↓
service
```

Validation file:

```text
backend/src/modules/administration/validation.ts
```

Input:

```text
fullName
email
phone
password
role

optional:
stateId
districtId
municipalityId
departmentId
```

Allowed target roles:

```text
STATE_ADMIN
DISTRICT_ADMIN
MUNICIPAL_ADMIN
DEPARTMENT_HEAD
OFFICER
```

Service responsibilities:

1. Validate the requested child role.
2. Check duplicate email.
3. Check duplicate phone.
4. Load the role.
5. Validate required administrative scope.
6. Validate active entities.
7. Validate parent/child relationships.
8. Re-verify that the creator exists, is active, and has the expected role.
9. Derive creator scope from the database assignment rather than trusting
   caller-supplied scope.
10. Hash password.
11. Create user + assignment + audit event transactionally.

The government-user creation and status services accept requester IDs and
expected roles, but no caller-supplied administrative scope. Scope is always
read from the requester's database assignment.

Government-user status changes apply the same database-backed requester
verification: the requester must be active and have the expected role, and the
scope used for authorization is read from the requester's assignment.

Government-user detail reads apply the same protection: the requester must be
an active government user with the expected database role, and detail scope is
derived from the requester's assignment rather than caller-supplied scope.

Administrative hierarchy and government-user list reads also require the
requester's ID. They verify the active database role and derive all scope
filters from the requester's assignment; caller-supplied role and scope values
are not used for authorization.

Audit-log reads also require the requester ID. The service verifies that the
requester is active and is a `SUPER_ADMIN` in the database before returning
audit data, so a lower-level user cannot claim the super-admin role in a direct
service call.

Repository functions include:

```text
findRoleByName
findUserByEmail
findUserByPhone
findStateById
findDistrictById
findMunicipalityById
findDepartmentById
createGovernmentUser
```

`createGovernmentUser` uses a Prisma transaction for:

```text
User
+
AdministrativeAssignment
```

Never store or return plaintext passwords.

Citizen registration and government-user creation share the same strong
password policy: 8-64 characters with uppercase, lowercase, numeric, and
special characters required.

Email input is trimmed and normalized to lowercase, and phone input is
trimmed and validated as a 10-digit Indian mobile number before duplicate
checks and persistence.

## 11. Scope Rules for User Creation

### STATE_ADMIN

Required:

```text
stateId
```

State must exist and be active.

### DISTRICT_ADMIN

Required:

```text
stateId
districtId
```

District must exist, be active, and belong to the selected state.

A STATE_ADMIN can only create one inside their assigned state.

### MUNICIPAL_ADMIN

Required:

```text
stateId
districtId
municipalityId
```

Municipality must exist, be active, and belong to the selected district. District must belong to the selected state.

A DISTRICT_ADMIN can only create one inside their assigned district.

### DEPARTMENT_HEAD

Required:

```text
stateId
districtId
municipalityId
departmentId
```

Department must exist, be active, and belong to the selected municipality. Municipality must belong to the selected district. District must belong to the selected state.

A MUNICIPAL_ADMIN can only create one inside their assigned municipality.

### OFFICER

Required:

```text
stateId
districtId
municipalityId
departmentId
```

Department must exist, be active, and belong to the selected municipality. Municipality must belong to the selected district. District must belong to the selected state.

A DEPARTMENT_HEAD can only create one inside their assigned department.

## 12. Complaint Module

Location:

```text
backend/src/modules/complaints/
```

Complaint statuses currently include:

```text
PENDING
UNDER_REVIEW
IN_PROGRESS
RESOLVED
REJECTED
CLOSED
DISPUTED
REOPENED
```

`ComplaintStatusHistory` includes `cycleNumber`.

Current complaint routes:

```http
GET    /api/v1/complaints/departments (public active directory; optional hierarchy filters)
POST   /api/v1/complaints (CITIZEN only)
GET    /api/v1/complaints/my
GET    /api/v1/complaints/managed
GET    /api/v1/complaints/assigned (OFFICER only; authenticated officer's own queue)
GET    /api/v1/complaints/:id
PATCH  /api/v1/complaints/:id/assign
PATCH  /api/v1/complaints/:id/status
PATCH  /api/v1/complaints/:id/priority
PATCH  /api/v1/complaints/:id/reject
POST   /api/v1/complaints/:id/dispute
PATCH  /api/v1/complaints/:id/reopen
PATCH  /api/v1/complaints/:complaintId/close
GET    /api/v1/complaints/:complaintId/history
```

The citizen complaint list accepts optional `status` and `priority` filters,
plus bounded `page` and `pageSize` query parameters with defaults of 1 and 25,
maximum page 10,000, and maximum page size 100. The filters are always combined with the
authenticated creator's user ID. The service also verifies that the requester
is an active database-backed `CITIZEN`; inactive users and government users
receive `403`. Its response contains `items` and pagination metadata.

Complaint status history accepts the same bounded `page` and `pageSize`
parameters, with the same page bounds, and returns paginated `items` with
pagination metadata.

The managed complaint queue accepts optional `status`, `priority`, `page`, and
`pageSize` query parameters. `priority` accepts `LOW`, `MEDIUM`, `HIGH`, or
`URGENT`. Pagination defaults to page 1 with 25 items, caps page numbers at
10,000, and caps page size at 100. The service requires the authenticated requester ID, verifies
the active database role, and derives the queue scope from the requester's
administrative assignment. The response contains `items` and pagination
metadata.

**Do not change PATCH to PUT or alter paths based on generic documentation. The repository is authoritative.**

## 13. Complaint Scope Authorization

Complaint assignment currently checks:

- complaint exists
- complaint is not CLOSED or REJECTED
- requesting user exists
- requesting user has an appropriate admin role
- target officer exists and is an OFFICER
- complaint scope is derived through:
  `complaint → department → municipality → district → state`
- requester has scope access to complaint
- officer has an administrative assignment
- requester has scope access to officer
- assignment is then performed

Complaint rejection is available to authorized administrators with scope access
through `PATCH /api/v1/complaints/:id/reject`. It accepts a required reason,
rejects only non-terminal complaints, atomically appends `REJECTED` history,
and writes a `COMPLAINT_REJECTED` audit record. Cross-scope administrators are
rejected with `403`.

Complaint closing checks:

- complaint is in the appropriate resolved state
- requester is an authorized administrator
- requester has scope access to complaint

Complaint priority changes are restricted to active administrators with scope
access to the complaint. They accept `LOW`, `MEDIUM`, `HIGH`, or `URGENT`, are
rejected for closed or rejected complaints, and atomically write a
`COMPLAINT_PRIORITY_CHANGED` audit event plus a creator notification.
The priority update also uses an expected current status and priority in its
database predicate, so a concurrent terminal-state transition returns `409`
instead of applying a stale priority change.

Complaint lifecycle mutations use atomic expected-status updates inside the
transaction. If a concurrent request changes the complaint first, the API
returns `409` instead of appending a conflicting status-history entry. This
covers assignment, officer status updates, dispute, reopen, reject, and close
operations. Assignment also requires the complaint to retain the status that
was authorized before writing the officer assignment. Officer status and
reopen updates additionally require the complaint to still be assigned to the
same officer that passed service authorization, preventing stale officers from
mutating after reassignment.
Status updates and reopen operations also verify that the assigned actor is
still an active `OFFICER`, rather than trusting the assignment ID alone.
Assignment, close, reject, and history services likewise reject inactive
administrators/users even when called directly without the HTTP middleware.

Complaint detail and status-history access allow appropriate active complaint
participants: the creator must still have the `CITIZEN` role and the assigned
participant must still have the `OFFICER` role. Participant ID matches alone do
not grant access, and inactive or unknown users are rejected. Authorized
administrators continue to require scope access. Complaint detail reads derive
the administrator role and scope from the database-backed requester rather than
accepting caller-supplied authorization context.

Managed complaint queue reads reject inactive requesters and role-mismatched
direct service calls; caller-supplied role or scope values cannot broaden the
queue.

Disputing a resolved complaint applies the same database-backed requirement:
only the active citizen who created it may dispute it.

Complaint creation is restricted to authenticated `CITIZEN` users at both the
route and service layers. The service also re-checks that the database user is
active and still has the `CITIZEN` role. Government roles and inactive users
authenticate or resolve normally but receive `403` when attempting to create
citizen complaints.

Authentication successes and security-sensitive complaint mutations are also written to `AuditLog` in the
same transaction as the mutation. Current actions include complaint creation,
assignment, status changes, disputes, reopen operations, and closure. Audit
metadata contains the relevant department, officer, status transition, reason,
or cycle information without storing passwords or other credentials.

Complaint assignment and lifecycle changes also create user-scoped
notifications transactionally. Notifications are exposed through:

```http
GET   /api/v1/notifications
GET   /api/v1/notifications/unread-count
PATCH /api/v1/notifications/:notificationId/read
PATCH /api/v1/notifications/read-all
```

These routes require authentication and always filter by the authenticated user
ID. The notification services also verify that the requester is an active
database-backed user. Notification listing supports bounded pagination and an
optional `isRead` filter. Individual or bulk read operations cannot affect
another user's notifications. Individual marking returns `404` when the
notification belongs to another user or does not exist.

Inspect the current service/repository before changing these rules.

## 14. Prisma Schema

Important models include:

```text
Role
User
AdministrativeAssignment
State
District
Municipality
Department
Complaint
ComplaintStatusHistory
```

Important enums:

```text
RoleType:
  SUPER_ADMIN
  STATE_ADMIN
  DISTRICT_ADMIN
  MUNICIPAL_ADMIN
  DEPARTMENT_HEAD
  OFFICER
  CITIZEN

ComplaintStatus:
  PENDING
  UNDER_REVIEW
  IN_PROGRESS
  RESOLVED
  REJECTED
  CLOSED
  DISPUTED
  REOPENED
```

Always inspect:

```text
backend/prisma/schema.prisma
```

before making database changes.

## 15. Seed / Development Data

`backend/prisma/seed.ts` currently seeds:

```text
Roles:
- SUPER_ADMIN
- STATE_ADMIN
- DISTRICT_ADMIN
- MUNICIPAL_ADMIN
- DEPARTMENT_HEAD
- OFFICER
- CITIZEN

State:
- Punjab (PB)

District:
- Ludhiana

Municipality:
- Ludhiana Municipal Corporation

Department:
- Sanitation
```

The Sanitation department is created or upserted under the municipality; the
seed is safe to run against a fresh or already-seeded development database.

The seed does not currently create all government users.

Development database IDs used during manual testing:

```text
Punjab:
fa36a789-e3c5-4d99-b858-56fe1e219ada

Ludhiana:
f45c03f5-d021-4170-8d94-121422602b04

Ludhiana Municipality:
b3af3335-30b2-46ca-9b2d-00e62774572d

Sanitation:
096e2351-6301-4e8c-9f74-9dfb647ed5ea
```

These are development identifiers, not credentials. They may not exist in another database; inspect seed/database first.

## 16. Manual Testing Completed

Successful positive creation flows:

```text
SUPER_ADMIN → STATE_ADMIN
STATE_ADMIN → DISTRICT_ADMIN
DISTRICT_ADMIN → MUNICIPAL_ADMIN
MUNICIPAL_ADMIN → DEPARTMENT_HEAD
DEPARTMENT_HEAD → OFFICER
```

Thus the complete positive government hierarchy has been manually validated.

Also verified:

```text
Missing authentication → 401
Duplicate phone → 409
```

Refresh-token integration coverage verifies login issuance, successful rotation,
database revocation of the previous token, replay rejection, and logout
revocation.

Automated unit checks currently cover authentication failures, request error
mapping, hierarchy role restrictions, administrative scope rules, government
user management scope rules, complaint status transitions, complaint scope
rules, role-authorization middleware behavior, and pagination query bounds. The opt-in database integration suite is
present in both administration and complaint modules and covers cross-scope
creation, hierarchy lookup, user-management, assignment, status, close,
dispute, reopen, history authorization boundaries, complaint audit logging, and
successful-login timestamp updates. Administration integration coverage also
rejects inactive and role-mismatched read requesters. The full thirteen-test
integration suite passes against the local PostgreSQL 15 cluster after applying
migrations and seeding the database; the route-level protected-endpoint
integration tests also pass against the real Express app, including
authenticated citizen and super-administrator allowed/forbidden routes, forged
JWT roles, deactivated-user rejection, invalid/malformed bearer tokens, and
HTTP login/refresh/logout rotation and revocation.
The same route suite covers password rotation, old-password rejection, and
post-change refresh-session invalidation.
The same route suite covers notification ownership, read-all behavior, and
inactive-user rejection, plus citizen complaint creation and complaint-owner
detail access boundaries. It also covers HTTP government-user creation denial
for role escalation, cross-scope targets, and mismatched hierarchy IDs.

An earlier invalid JWT test was caused by using an altered/redacted token. A fresh unmodified token subsequently worked.

The notification migration and Prisma schema require `DATABASE_URL`; Prisma CLI
commands prefer `DIRECT_DATABASE_URL` when it is configured. On 2026-12-01,
all 10 migrations were applied to an isolated, expiring Neon development
branch. The 13-test database integration suite passed against that branch.
The branch is for verification only; no migration was applied to the Neon
production branch. Recreate or refresh the temporary branch before using the
ignored local `backend/.env.neon-dev` configuration after its expiration.

## 17. Progress Dashboard

> This is a rough project-level estimate, not a percentage of lines of code.

```text
PRISM BACKEND
Implementation and automated verification are substantially complete; public
deployment, operational setup, and frontend work remain.
```

### Implemented

```text
[██████████] Backend foundation
[██████████] Express application setup
[██████████] TypeScript strict configuration
[██████████] Prisma/PostgreSQL integration
[██████████] JWT authentication
[██████████] Password hashing
[██████████] Active-user checks
[██████████] Role authorization middleware
[██████████] Administrative hierarchy
[██████████] AdministrativeAssignment
[██████████] Scope loaded into req.user
[██████████] Government user validation
[██████████] Government user creation
[██████████] Scoped government-user listing
[██████████] Scoped government-user status management
[██████████] Scoped administrative hierarchy lookup
[██████████] Hierarchy/child-role rules
[██████████] Administrative scope validation
[██████████] hasScopeAccess()
[██████████] Complaint assignment authorization
[██████████] Complaint close authorization
[██████████] Complaint history authorization
[██████████] Scoped managed complaint queue
[██████████] Bounded complaint and user-list pagination
[██████████] Database readiness health check
[██████████] Atomic complaint lifecycle transitions
[██████████] Complaint mutation audit logging
[██████████] Scoped complaint priority workflow
[██████████] Managed complaint priority filtering
[██████████] Scoped complaint rejection workflow
[██████████] Route and authentication input hardening
[██████████] Successful-login timestamp tracking
[██████████] User-scoped complaint notifications
[██████████] Government-user creation audit logging
[██████████] Scoped government-user detail lookup with requester verification
[██████████] Scoped government-user list filters with requester verification
[██████████] Scoped administrative hierarchy lookup with requester verification
[██████████] Authentication endpoint rate limiting
[██████████] Hashed rotating refresh tokens
[██████████] Validated text input normalization
[██████████] Neon migration verification on an isolated development branch
[██████████] Backend CI workflow for lint, formatting, Prisma, build, and unit tests
[██████████] Container build and separate migration target added
[██████████] Prisma 7 migration with PostgreSQL driver adapter
[██████████] Prisma 7 build, unit tests, and Neon integration suite verification
```

### Manually tested

```text
[██████████] Positive government hierarchy creation
[██████████] Missing-authentication rejection
[██████████] Duplicate-phone validation
```

### In progress / immediate next

```text
[██████████] Negative/security test coverage added and locally executed
[██████████] Cross-scope authorization cases automated and locally executed
[██████████] Role-escalation unit coverage
[██████████] Complaint lifecycle tests cover core transitions and boundaries
[██████████] 60 unit tests pass locally
[██████████] 13 database integration tests pass on isolated Neon development branch
[██████████] GitHub Actions workflow passed on the synchronized branch
```

### Remaining / not yet completed

```text
[░░░░░░░░░░] Additional administration endpoints, subject to evolving requirements
[██████░░░░] Broader complaint workflow hardening
[██████████] Notifications for complaint assignment and lifecycle events
[██████████] Audit logging for government-user and complaint mutations
[████████░░] API hardening
[██████████] Core automated coverage; extend for new endpoints and evolving requirements
[██████░░░░] Production readiness: choose host, deploy, configure secrets, logs, alerts, and backups
[░░░░░░░░░░] Container image build not verified locally because Docker is unavailable
[░░░░░░░░░░] Frontend
```

Dependency maintenance passes build, Prisma validation/generation, unit tests,
and the isolated-Neon integration suite. `npm audit --omit=dev` has no critical
or high findings after pinning Prisma's transitive `effect` dependency to the
first patched 3.22 release. The exact override is recorded in the root
`package.json` and lockfile; recheck it after Prisma dependency updates.

Do not treat every unchecked item as a fixed product requirement; requirements may evolve.

## 18. Immediate Next Milestone

Negative/security testing is complete through both service and HTTP-route
coverage. Core local and isolated-Neon verification is also complete. The next
milestone is to select a hosting provider, run the container build in an
environment with Docker, configure production secrets and operations, and
complete a production-like migration and health-check rehearsal. Continue
broader complaint workflow hardening while preserving the existing
authorization boundaries.

Recommended cases:

1. STATE_ADMIN cannot create higher/lateral roles.
2. STATE_ADMIN cannot create a district admin for a district in another state.
3. DISTRICT_ADMIN cannot create a municipal admin outside its district.
4. MUNICIPAL_ADMIN cannot create a department head outside its municipality.
5. DEPARTMENT_HEAD cannot create an officer outside its department.
6. OFFICER cannot create government users.
7. CITIZEN cannot create government users.
8. Invalid/missing scope IDs are rejected.
9. Parent/child administrative relationships are enforced.

These cases are now covered by automated integration and unit tests. Extend
the same pattern to any new administration or complaint endpoint.

## 19. Security Rules

Always distinguish:

```text
Authentication
    Who are you?

Role authorization
    Are you allowed to perform this category of operation?

Scope authorization
    Are you allowed to perform it on THIS resource?
```

Do not weaken authorization to make a test pass.

Never:

- log passwords
- store plaintext passwords
- return password hashes
- commit JWT/database/API secrets
- trust client scope merely because IDs are valid

## 20. Controllers / Services / Repositories

Controllers should stay thin:

```text
validate input
    ↓
call service
    ↓
return ApiResponse
    ↓
next(error)
```

Complaint resource IDs and government-user status route IDs are validated as
UUIDs in their controllers before service/database access. Malformed route IDs
are therefore returned as request-validation errors rather than Prisma errors.

Services contain business rules and authorization that depends on resources.

Repositories contain Prisma/database operations.

Do not move business logic into repositories just to shorten services.

## 21. Database and Transactions

For multi-step operations that must be atomic, use Prisma transactions.

Current government-user creation is:

```text
transaction:
    create User
    create AdministrativeAssignment
```

Preserve atomicity.

For schema changes:

1. Inspect current schema.
2. Understand relations.
3. Consider existing data.
4. Use the project's migration workflow.
5. Regenerate Prisma Client if required.
6. Run typecheck/build/tests.

Database workflow scripts are available from the repository root and backend
workspace:

```text
npm run db:validate
npm run db:generate
npm run db:migrate:deploy
```

The Prisma CLI requires a database URL. `prisma.config.ts` chooses
`DIRECT_DATABASE_URL` when present and otherwise uses `DATABASE_URL`.

Complaint pagination is backed by compound indexes on creator/department and
creation time, plus complaint-history creation time. The migration is
`20260910120000_add_complaint_pagination_indexes`.

## 22. Error Handling

Use the existing `ApiError` and global error middleware.

Do not introduce unrelated response formats.

Use appropriate status codes such as:

```text
401 authentication failure
403 authorization/scope failure
404 missing resource
409 duplicate unique resource
```

Global error handling maps Prisma unique-constraint errors (`P2002`) to the
same `409` response, covering duplicate races that pass service-level
pre-checks.

## 23. Git Workflow

Current development branch:

```text
develop
```

`main` is intended for stable/production-ready milestones.

Known commits:

```text
feat: add administrative assignments
feat: add administration user management
feat: add complaint scope authorization
```

Use Conventional Commits:

```text
feat:
fix:
docs:
refactor:
test:
chore:
```

Preferred flow:

```text
develop
   ↓
focused change
   ↓
test
   ↓
review
   ↓
stable milestone
   ↓
merge to main
```

Do not merge to `main` merely because code compiles.

## 24. Known Minor Technical Debt

There are still development `console.log()` statements in the seed, error, and server startup paths. ESLint may report these as warnings. Do not mix cleanup into unrelated feature work unless necessary.

Automated test coverage is behind manual verification.

`hasScopeAccess()` currently models the scope level associated with each administrative role. Future requirements may need richer hierarchical/multi-scope authorization; extend it deliberately.

The administration service currently accepts `creatorId` in its signature for future use, even though current logic primarily uses creator role/scope. Do not remove it casually.

## 25. Codex Working Protocol

Before modifying code:

```text
1. Read AGENTS.md.
2. Check git status.
3. Check current branch.
4. Inspect relevant source files.
5. Inspect package.json/scripts.
6. Inspect prisma/schema.prisma for DB-related tasks.
7. Inspect recent git history where design context matters.
8. Identify what is already implemented.
```

For significant changes, first explain:

```text
- current behavior
- missing/problematic behavior
- proposed solution
- files likely to change
- verification plan
```

Then implement only the approved/focused change.

After implementation:

```text
- run relevant build/typecheck
- run lint
- run tests
- perform manual API verification if needed
- report what changed
- report what was actually tested
- report remaining concerns
- show git status
```

Do not claim a fix is verified unless it was actually verified.

Do not push commits unless explicitly requested or the project's current workflow requires it.

## 26. First Codex Action After Handoff

Do not immediately modify the project.

First:

```text
1. Read AGENTS.md.
2. Inspect the actual repository.
3. Check git status and branch.
4. Compare this document with the code/schema/git history.
5. Run available validation/build/lint/test commands.
6. Report discrepancies or inaccuracies.
7. Report the next logical task.
8. Wait for the user's implementation instruction.
```

The immediate milestone is **security/negative testing**, not a broad rewrite.

## 27. Handoff Philosophy

ChatGPT may be used for:

```text
architecture
product decisions
workflow design
security reasoning
backend planning
feature decomposition
```

Codex may be used for:

```text
repository inspection
implementation
testing
debugging
refactoring
Git changes
```

Keep both workflows consistent.

When sources disagree, use:

```text
actual repository/code/schema/git history
        >
AGENTS.md
        >
AI assumption
```

If the project intentionally changes, update AGENTS.md to reflect the new architecture/state.

## 28. Final Milestone View

```text
                 PRISM BACKEND
                      │
          ┌───────────┴───────────┐
          │                       │
      FOUNDATION               SECURITY
          │                       │
       COMPLETE               NEXT
          │                       │
  ┌───────┴────────┐       ┌──────┴───────┐
  │                │       │              │
 Auth       Administration Scope tests  Automation
  │                │       │              │
  │                ├ Roles └ Complaint    API coverage
  │                ├ Scope
  │                ├ Users
  │                └ Hierarchy
  │
  └ Complaint authorization
```

The successful positive hierarchy is:

```text
SUPER_ADMIN
    ↓
STATE_ADMIN
    ↓
DISTRICT_ADMIN
    ↓
MUNICIPAL_ADMIN
    ↓
DEPARTMENT_HEAD
    ↓
OFFICER
```

The next priority is:

```text
1. Security / negative testing
2. Automated testing
3. Complaint lifecycle hardening
4. Administration expansion
5. Notifications / audit logging
6. Production hardening
7. Frontend
```
