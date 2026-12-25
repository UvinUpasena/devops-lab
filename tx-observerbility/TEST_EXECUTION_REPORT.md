# QA Test Execution Report

## Execution record

| Field | Value |
|---|---|
| Execution date | 2026-12-25 |
| System under test | Transaction Relay API and local observability stack |
| Test plan | [TEST_PLAN_AND_DESIGN.md](TEST_PLAN_AND_DESIGN.md) |
| Environment | Windows workspace; Node.js v23.6.0; Docker Engine 27.5.1 |
| Scope actually executed | Syntax/Compose preflight; full Compose build/start; API transaction smoke flows; Prometheus, Node Exporter, and Grafana smoke checks |
| Automated test assets | No test/spec files found; npm test remains a placeholder |
| Docker / database | All five Compose services started; MySQL and API healthy |
| Overall result | **Full stack is running; core transaction and observability smoke checks passed, with broader regression coverage remaining** |

## Summary

| Result | Count | Details |
|---|---:|---|
| Passed | 10 | PRE-01; API-01, API-02, API-03, API-06, API-11; OBS-01, OBS-05, OBS-06; SYS-01. |
| Partial | 3 | OBS-02/OBS-03 series and expected totals were observed but not asserted as before/after deltas; OBS-07 Grafana health/UI passed but data-source/dashboard setup was not checked. |
| Failed | 0 | No application test failure observed in executed smoke checks. Initial Compose start hit a host port conflict on 3307; changing to loopback-only 13307 resolved it. |
| Not run | Remaining | DB outage/recovery, restart/shutdown, chaos flag files, edge cases, load, soak, security, and remaining API cases are outstanding. |
| Test suite implemented | No | `npm test` is still a placeholder (`Error: no test specified`); smoke checks were manual. |

This is a limited manual smoke run, not a full QA pass or release recommendation.

## Detailed results

### PRE-01 — JavaScript syntax preflight — **PASS**

Final `node --check` validation passed for all eight JavaScript files under `app/src` after the startup fix.

| File | Result |
|---|---|
| [app.js](app/src/app.js) | Pass |
| [config/env.js](app/src/config/env.js) | Pass |
| [db/pool.js](app/src/db/pool.js) | Pass |
| [observability/metrics.js](app/src/observability/metrics.js) | Pass |
| [routes/health.routes.js](app/src/routes/health.routes.js) | Pass |
| [routes/tx.routes.js](app/src/routes/tx.routes.js) | Pass |
| [services/tx.services.js](app/src/services/tx.services.js) | Pass |
| [server.js](app/src/server.js) | Pass after removing the invalid placeholder and consolidating startup to one listener after DB initialization. |

**Earlier blocker resolved:** the original source had an invalid `...` callback and duplicate/early listener. The repaired source now parses and the API passed health and transaction smoke checks.

### npm test — **NOT IMPLEMENTED**

The configured script is still `Error: no test specified` in [app/package.json](app/package.json). This is missing test automation, not a failed product test.

### Manual API smoke run — **PASS for listed cases**

Using the local QA environment with `RANDOM_ERROR_RATE=0`, test suffix `9d4ca20e`, and the API on port 5000:

- `GET /health` returned `UP` / `CONNECTED`.
- A normal `POST /tx` returned `COMPLETED` with HTTP 201 and `latency_ms=170`; the matching record appeared in `GET /tx?limit=20`.
- `POST /tx?fail=true` returned HTTP 500 and persisted the matching row as `FAILED`.
- `POST /tx?slow=true` returned `COMPLETED` with configured `latency_ms=2500`; measured HTTP elapsed time was 2559 ms.
- Direct `GET /metrics` included completed/failed transaction counter series and a duration histogram count of 3. Exact counter deltas versus the pre-run snapshot were not asserted.

The full `docker compose up --wait` completed. All five containers are running; Compose reports MySQL and API healthy. Prometheus targets both report `up`; Grafana API health is `ok`, and the login page returns HTTP 200.

## Case status by plan ID

| Plan cases | Status | Reason |
|---|---|---|
| PRE-01 | Pass | Entry-point syntax passed; the other source files passed the earlier source-wide check. |
| API-01 | Pass | `/health` returned `UP` and `CONNECTED`. |
| API-02 | Pass | POST returned HTTP 201 and one matching `COMPLETED` record appeared in `GET /tx`. |
| API-03 | Pass | `?fail=true` returned HTTP 500 and persisted a matching `FAILED` record. |
| API-06 | Pass | `GET /tx?limit=20` returned the newly created transaction. |
| API-11 | Pass | `?slow=true` returned `latency_ms=2500`; observed HTTP elapsed time was 2559 ms. |
| API-04–API-05, API-07–API-10, API-12 | Not run | Defaults, invalid inputs, limit boundaries, and repeated requests were not included in this smoke run. |
| DEP-01–DEP-05 | Not run | No database outage/recovery drill was performed. |
| OBS-01 | Pass | Direct `/metrics` scrape returned transaction metrics. |
| OBS-02–OBS-03 | Partial | Prometheus returned `completed=2`, `failed=1` after the smoke run; before/after counter deltas were not separately asserted. |
| OBS-04 | Not run | No DB write failure was induced. |
| OBS-05 | Pass | Prometheus `tx-api` and `node-exporter` targets both reported `up`. |
| OBS-06 | Pass | Prometheus returned transaction counter series and `transaction_duration_seconds_count=3`. |
| OBS-07 | Partial | Grafana `/api/health` returned `ok` and `/login` returned HTTP 200; data source/dashboard provisioning was not checked. |
| SYS-01 | Pass | Full Compose startup completed; MySQL and API reported healthy, remaining services were running. |
| SYS-02–SYS-08 | Not run | Restart, shutdown, chaos-file, security, and remaining system checks were not executed. |
| NFR-01–NFR-02, EXP-01 | Blocked / not run | Requires a working isolated stack and agreed workload/acceptance thresholds. |

## End-to-end flow execution status

The revised test design groups atomic cases into user/operator flows A–G. The sequences below are not additional cases and are not counted again in the summary.

| Flow | Status | Reason |
|---|---|---|
| A — Start and complete transaction | Pass | Full stack started; API health, successful write/list, direct metrics, and Prometheus targets passed. |
| B — Forced transaction failure | Pass | Forced simulated failure returned HTTP 500 and persisted `FAILED`. |
| C — Database outage and recovery | Not run | No controlled outage was attempted. |
| D — Create, list, and limit | Partial pass | One created record was retrieved; pagination/limit and input boundaries remain untested. |
| E — Metrics scrape and query | Partial pass | Direct scrape, Prometheus targets/counter/histogram queries, and Grafana health/UI passed; data-source/dashboard setup remains unverified. |
| F — Chaos mode and recovery | Partial pass | Request-level `?slow=true` passed; flag-file and recovery paths not run. |
| G — Restart and shutdown | Not run | Restart and signal paths were not executed. |

Refer to section 8.0 in the [test plan](TEST_PLAN_AND_DESIGN.md) for ordered steps and checkpoint evidence for each flow.

## Reanalysis notes and test-plan adjustments

The project and test design were rechecked before execution. The plan was updated to address these implementation-specific points:

- API-04 now uses an explicit empty JSON object to exercise service defaults; an absent body may fail before those defaults apply.
- Compose now has MySQL and API healthchecks, a 15-second API stop grace period, and passes `RANDOM_ERROR_RATE`/`SLOW_DELAY_MS` to the API. A local `.env` is ignored by git and configured for deterministic QA (`RANDOM_ERROR_RATE=0`).
- Startup was corrected to initialize MySQL before opening one listener. SIGINT and SIGTERM handlers now stop the listener before closing the DB pool.
- Host port 3307 could not be bound in this environment. MySQL is now published loopback-only on 13307; the application continues to use the internal `mysql:3306` network endpoint.
- Confirmed all five containers started; validated API health, transaction create/list/failure/slow flows, direct metrics, Node Exporter metrics, Prometheus target/query results, and Grafana health/login UI.
- Added PRE-01 so JavaScript parse validation is a defined preflight gate.
- Added ordered end-to-end flows A–G covering startup/happy path, forced failure, DB outage/recovery, listing, metrics, chaos/recovery, and restart/shutdown. These map to existing atomic cases and do not change the atomic case count.
- Distinguished reported `latency_ms` (selected artificial delay) from the Prometheus duration histogram (service processing duration including the database operation); clarified that random failures make uncontrolled "success" expectations nondeterministic.
- Shutdown behavior and full system recovery still need runtime coverage, including startup interruption and in-flight requests.

## Defects and risks

1. **No automated tests:** The npm test command remains a placeholder; no automated test/spec files are present.
2. **Grafana configuration:** Grafana health and login work; datasource/dashboard provisioning is not checked into this project and was not validated in this run.
3. **Coverage gaps:** Database outage/recovery, flag-file chaos controls, shutdown/restart, input validation, limits, security, and performance were not tested.
4. **Container/data isolation:** Compose uses fixed container names and a persistent MySQL volume. Only stop this stack and do not delete its volume unless intentionally resetting test data.
5. **Open product requirements:** Failure HTTP contract, input validation, list limits/pagination, authentication, and SLO thresholds remain unresolved as documented in the plan.

## Recommended next execution

1. Configure/provision a Prometheus datasource and dashboards in Grafana if required by the acceptance criteria.
2. Assert exact metric deltas from before/after snapshots and run API-04–API-10 and API-12.
3. Run dependency outage/recovery and restart/shutdown flows against this disposable stack.
4. Add an automated test runner and replace the placeholder npm test script; no regression suite currently exists.
5. Keep load/soak tests gated on approved thresholds and update this report with remaining case outcomes. Do not mark unrun cases as passed.
