# Transaction Relay API — Test Plan and Test Design

## 1. Document control

| Item | Value |
|---|---|
| System under test | Transaction Relay API and its local observability stack |
| Version | Current workspace implementation; update for each release |
| Test owner | QA |
| Test style | Risk-based, API and integration focused |
| Status | Initial plan; confirm open product decisions in section 10 |

## 2. Objectives

Verify that the API accepts transaction requests, persists and lists transaction records, reports dependency health, and exposes useful Prometheus metrics. Verify the Docker Compose stack starts with its dependencies in the expected order and that deterministic failure/latency controls can be used safely for incident drills.

This is a test plan for the implementation as it exists today. It also identifies behavior that needs a product decision rather than silently treating missing validation or unspecified SLOs as requirements.

## 3. System-under-test summary

- Node.js/Express API, default port `5000`.
- `POST /tx` creates a transaction; `GET /tx` lists records.
- `GET /health` checks MySQL connectivity; `GET /metrics` exposes the Prometheus registry.
- MySQL stores transaction records. The API creates the `transactions` table during startup.
- Prometheus scrapes the API and Node Exporter every 15 seconds. Grafana reads Prometheus.
- API failure/latency controls: `?fail=true`, `?slow=true`, and `/tmp/fail_mode` and `/tmp/slow_mode` inside the API container. By default, transactions also have a 5% random simulated failure rate and a random 50–249 ms delay.
- Compose host ports: API `5000`, MySQL `13307` (loopback only), Node Exporter `9101`, Prometheus `9091`, Grafana `3010`.

## 4. Scope

### In scope

1. API routes, HTTP status codes, response shapes, request handling, and transaction persistence/listing.
2. Health behavior with MySQL available and unavailable.
3. Metrics presence and counter/histogram updates for success, simulated failure, and database failure.
4. Compose startup/dependency behavior, service reachability, Prometheus scrape targets, and basic Grafana access.
5. Controlled failure and slow-mode drills, recovery, and baseline resource/load observations.
6. Basic security and configuration checks relevant to the exposed service.

### Out of scope

- Production AWS resources or Terraform (not present in the provided workspace structure).
- A fully provisioned Grafana dashboard or alert rules (not supplied in the current stack).
- Payment settlement, account balance correctness, idempotency, authentication, or authorization; these capabilities are not implemented or specified.
- Certification against performance or availability targets until target values are agreed.

## 5. Test approach and levels

| Level | Focus | Suggested execution |
|---|---|---|
| Unit | Service branching, defaults, query flags, metric updates, DB error handling | Add a Node test framework and mock MySQL, filesystem flags, timers, and randomness. Keep random behavior deterministic. |
| API/component | Route wiring, JSON parsing, status/body contracts, malformed requests | Run API against an isolated test database; drive with an HTTP client. |
| Integration | Schema creation, writes, read ordering/limit, DB outage, health | Use a disposable MySQL instance and reset test data between runs. |
| System/E2E | Full Compose stack, Prometheus targets, Grafana reachability, chaos recovery | Start the stack with test-only credentials and verify each service through its exposed port. |
| Non-functional | Load/latency, recovery, resource use, basic security/configuration | Define thresholds with the product/SRE owner before pass/fail certification. |
| Exploratory | Boundary values, simultaneous requests, restart/recovery, edge cases | Record reproduction steps, observed behavior, severity, and evidence. |

The app currently has no configured automated test runner: `npm test` is a placeholder that exits with an error. Tests should be introduced before this plan is used as an automated regression suite.

## 6. Environment, setup, and test data

### Environment

- Use a disposable local/test Compose project and database. Never run destructive or load tests against production data.
- Supply all Compose-required values (`MYSQL_ROOT_PASSWORD`, `MYSQL_DATABASE`, `MYSQL_USER`, `MYSQL_PASSWORD`, `GF_ADMIN_USER`, and `GF_ADMIN_PASSWORD`) through an untracked local environment file or secret store. Use non-production credentials; do not commit them.
- Ensure Docker Compose is available and host ports listed in section 3 are free.
- The Compose file sets fixed `container_name` values. Run only one copy of this stack at a time, confirm no existing containers with those names are in use, and use a test-owned project/volume. Do not remove persistent volumes unless they belong to this test run.
- Compose forwards `RANDOM_ERROR_RATE` and `SLOW_DELAY_MS` from the local environment file to the API. For deterministic API tests, set `RANDOM_ERROR_RATE=0`; `?fail=true` forces a failure, not success. Restore `RANDOM_ERROR_RATE=0.05` to exercise the default random behavior after deterministic tests.
- Set `SLOW_DELAY_MS` in the local environment file to test a chosen slow-mode duration; the default remains 2500 ms.
- Allow for Prometheus's 15-second scrape interval before asserting scraped data. Direct `/metrics` assertions do not need to wait for a scrape.
- Reset the test database between test runs, or use unique sender/receiver values and isolate assertions to those values.

### Reusable data

Valid request: `{"from":"qa_sender_001","to":"qa_receiver_001","amount":42.50}`

Boundary candidates: amount `0`, negative amount, a value with more than two decimal places, a value exceeding `DECIMAL(12,2)`, missing/null fields, empty and over-64-character account strings, non-numeric/string amount, and malformed JSON. These are characterization/requirements tests until validation rules are agreed; current code has no explicit input validation.

## 7. Entry and exit criteria

### Entry

- Test build/dependencies are available and Compose configuration parses.
- Isolated test credentials and database are prepared.
- Requirements or an owner are available to resolve open decisions in section 10.
- Random failures are disabled for deterministic baseline runs, or tests explicitly control the fail query parameter.

### Exit

- All P0 and P1 test cases pass, or have an approved defect/waiver with owner and risk.
- No unresolved data-loss, wrong-status persistence, health, or recovery defect remains.
- Observability cases have evidence of API and exporter scrape status and expected transaction metric changes.
- Non-functional results are compared to agreed thresholds; if no thresholds exist, report measurements without claiming an SLO pass.
- Defects include reproducible steps, environment, expected/actual results, and relevant logs/metrics.

## 8. Test design and cases

Priorities: **P0** = release-blocking/core outage; **P1** = important functionality/operability; **P2** = edge, hardening, or characterization. Unless noted, start the API and MySQL, use a clean test database, and disable random failures.

### 8.0 End-to-end flow execution order

Run these flows in order after preflight passes. These are sequences of the atomic cases below, not extra case IDs. Use a disposable Compose project/database, unique transaction identifiers per run, and verify that `RANDOM_ERROR_RATE=0` is present inside the API container before expecting normal requests to succeed. Compose forwards this setting from the local environment file. Keep a timestamped record of HTTP status/body, transaction rows, relevant metric snapshots, container logs, and service state at each checkpoint.

| Flow | Case mapping | Ordered actions and checkpoints | Pass evidence / notes |
|---|---|---|---|
| A — Start and complete transaction | PRE-01, SYS-01, API-01, API-02, API-06, OBS-01, OBS-02, OBS-05 | Validate JS syntax; start MySQL and wait for its healthcheck; start API after DB is ready; check `/health`; snapshot `/metrics`; POST one valid unique transaction; GET `/tx`; inspect metrics and Prometheus targets. | API ready; one `COMPLETED` record; HTTP 201; completed counter and histogram count each increase once; targets become UP after scraping. |
| B — Forced transaction failure | API-03, API-06, OBS-01, OBS-03 | Snapshot DB and metrics; POST valid unique data with `?fail=true`; GET `/tx`; inspect the new row and metric deltas. | HTTP 500 with simulated failure body; one `FAILED` row persists; failed counter and histogram each increase once. This is the implementation contract, not a settled product decision on HTTP status. |
| C — Database outage and recovery | DEP-01–DEP-04, OBS-04 | Record baseline; stop/disconnect test MySQL before issuing the request; check `/health`; POST a unique request; GET `/tx`; restore MySQL; recheck health and submit another unique request. | Health degrades and recovers; failed write reports database error and failed counter/histogram increase. Confirm no matching row after recovery for an outage induced before write; do not infer rollback from an ambiguous connection loss during commit. Record recovery time rather than assuming an SLO. |
| D — Create, list, and limit | API-02, API-06–API-10, EXP-01 | Create at least 21 unique successful records; list without a limit; list with `limit=1`; characterize zero, negative, fractional, empty, and nonnumeric limits; try request validation boundary data. | Default list contains at most 20 newest IDs; `limit=1` returns newest; record actual behavior for unspecified limit/validation boundaries without inventing acceptance rules. |
| E — Metrics scrape and query | OBS-01–OBS-07 | Scrape `/metrics`; generate one controlled success and one forced simulated failure; wait at least one 15-second Prometheus scrape interval; inspect targets and query counter/histogram; open Grafana. | Direct metrics and scraped metrics show expected deltas; both targets UP. Grafana UI may work, but datasource/dashboard provisioning is not checked in. |
| F — Chaos mode and recovery | API-11, API-12, SYS-03, SYS-04 | With random failures disabled, enable fail mode (query flag or container flag), submit, disable it and submit again; repeat with slow mode; optionally toggle mode during a request. | Failure mode returns persisted FAILED; slow mode uses configured delay; requests started after cleanup return to baseline; in-flight request retains the mode value read at request start. Compare response time and `latency_ms` as distinct measures. |
| G — Restart and shutdown | SYS-02, SYS-05, SYS-08 | Persist a record; restart API and verify health/list; test SIGINT while idle and during slow request; stop container with default SIGTERM; interrupt DB initialization before listener assignment. | Persistence survives restart. Capture exit code, in-flight completion, and pool closure for both signals and startup interruption. |

**Execution gate:** Do not run the flows against production or a shared database. Startup now initializes the database before opening one listener; run Flow A's preflight/startup gate before proceeding to transaction flows. Because container names are fixed in Compose, ensure there is no competing stack and stop only the containers created for this test.

### 8.1 Preflight

| ID | Priority | Scenario and steps | Expected result |
|---|---|---|---|
| PRE-01 | P0 | Run `node --check` on each JavaScript source file under `app/src`. | Every source file parses successfully before attempting app/API tests. Record each file and any parser output. |

### 8.2 API and persistence

| ID | Priority | Scenario and steps | Expected result |
|---|---|---|---|
| API-01 | P0 | `GET /health` with MySQL available. | HTTP 200; JSON contains `status: UP` and `db: CONNECTED`. |
| API-02 | P0 | With `RANDOM_ERROR_RATE=0` actually set in the API process, submit a valid JSON transaction to `POST /tx`. | HTTP 201; JSON has `status: COMPLETED` and numeric `latency_ms`; exactly one matching row is stored with `COMPLETED`. Without the override, the default 5% failure rate makes a success expectation probabilistic. |
| API-03 | P0 | Submit with `?fail=true`. | HTTP 500; JSON has `status: FAILED` and `Simulated transaction failure`; one matching row is persisted as `FAILED`. This is simulated business failure, not a database rollback. |
| API-04 | P1 | Submit an explicit empty JSON object `{}` with JSON content type. | Current implementation defaults `from=acc_sender`, `to=acc_receiver`, `amount=100`; verify response and stored row. Confirm whether defaults are intended. An absent body may instead fail before these service defaults are applied. |
| API-05 | P1 | Submit an unknown query parameter alongside a valid body. | Request follows normal transaction path; unknown parameter has no documented effect. |
| API-06 | P0 | Submit valid transactions with unique sender identifiers, then `GET /tx`. | HTTP 200; JSON array includes stored records, newest IDs first; record fields include `id`, `sender`, `receiver`, `amount`, `status`, `latency_ms`, `created_at`. |
| API-07 | P1 | Call `GET /tx?limit=1` after at least two records exist. | At most one row is returned, the newest matching row. |
| API-08 | P1 | Call `GET /tx` with no limit. | Returns at most the default 20 newest records. |
| API-09 | P1 | Submit malformed JSON with JSON content type. | Request is rejected (Express parser should return HTTP 400); no transaction row is inserted. Capture actual response format for contract agreement. |
| API-10 | P1 | Submit each boundary candidate from section 6 and inspect response and database. | Record actual behavior. Raise defects or obtain explicit acceptance criteria; do not assume current code validates these cases. In particular, verify invalid amounts/lengths cannot create misleading or truncated records. |
| API-11 | P1 | With `RANDOM_ERROR_RATE=0`, submit `?slow=true` with test `SLOW_DELAY_MS` configured in the API process. | HTTP request takes at least the configured delay (allow timing tolerance); response is completed; stored `latency_ms` reflects the selected delay. The Prometheus histogram includes database time as well as the delay, while `latency_ms` does not. |
| API-12 | P1 | Repeat a valid request several times with `RANDOM_ERROR_RATE=0`. | Each request produces one persisted completed row and HTTP 201; no nondeterministic failure. |

### 8.3 Dependency failure and recovery

| ID | Priority | Scenario and steps | Expected result |
|---|---|---|---|
| DEP-01 | P0 | Stop/disconnect MySQL after API startup; call `GET /health`. | HTTP 500; JSON contains `status: DEGRADED` and `db: DISCONNECTED`. |
| DEP-02 | P0 | With MySQL unavailable, call `POST /tx`. | HTTP 500 with `status: FAILED` and `error: Database write error`; no transaction row is persisted; failed transaction metric increments once. |
| DEP-03 | P1 | With MySQL unavailable, call `GET /tx`. | HTTP 500 with `status: FAILED` and `error: Unable to retrieve transactions`. |
| DEP-04 | P0 | Restore MySQL; call health and submit a valid transaction. | Health returns to HTTP 200/UP; new write succeeds without restarting API, provided the pool reconnects as expected. Record any need for restart as a defect/limitation. |
| DEP-05 | P1 | Start Compose while MySQL is not yet ready. | API starts only after MySQL health check passes; no premature API startup failure. |

### 8.4 Metrics and monitoring

| ID | Priority | Scenario and steps | Expected result |
|---|---|---|---|
| OBS-01 | P0 | `GET /metrics` from API. | HTTP 200; Prometheus text exposition content type; includes default process/runtime metrics and transaction metrics. |
| OBS-02 | P1 | Capture `transactions_total` then submit one completed transaction. | `transactions_total{status="completed"}` increases by one. |
| OBS-03 | P1 | Capture metrics then submit with `?fail=true`. | `transactions_total{status="failed"}` increases by one; duration histogram count increases by one. |
| OBS-04 | P1 | Cause a DB write error and capture metrics before/after. | Failed counter increases by one; duration histogram is observed once. |
| OBS-05 | P1 | Open Prometheus targets page at host port 9091 after startup. | `tx-api` and `node-exporter` targets become `UP` after a scrape; no persistent scrape errors. |
| OBS-06 | P2 | Query Prometheus for transaction counter and duration histogram after traffic. | Samples become queryable after a scrape; histogram buckets/count/sum are present and can support latency analysis. |
| OBS-07 | P2 | Open Grafana on host port 3010 and check configured data sources/dashboards. | Grafana login/UI is reachable with configured credentials. A Prometheus data source/dashboard is not currently provisioned by the checked-in config; document manual setup or add provisioning separately. |

### 8.5 Compose, recovery, and security

| ID | Priority | Scenario and steps | Expected result |
|---|---|---|---|
| SYS-01 | P0 | Build and start the complete Compose stack. | Containers start without configuration errors; MySQL and API report healthy through their configured checks. Node Exporter, Prometheus, and Grafana have no Compose healthchecks; verify their endpoints/targets separately. |
| SYS-02 | P1 | Restart the API container after a successful write. | API returns to Compose `healthy` and `GET /health` returns HTTP 200; persisted transaction remains in MySQL. |
| SYS-03 | P1 | With `RANDOM_ERROR_RATE=0`, place `/tmp/fail_mode` inside the API container, submit a request, remove the flag, submit again. | While flag exists, request returns simulated failure and persists FAILED; after removal, request returns to deterministic success. A request-level `?fail=true` can test the same transaction branch without container file access. |
| SYS-04 | P1 | With `RANDOM_ERROR_RATE=0`, repeat SYS-03 using `/tmp/slow_mode` or request-level `?slow=true`. | Delay occurs while slow mode is active; after removal, latency returns to configured baseline. Compare HTTP elapsed time with tolerance and check `latency_ms` separately. Clean up the flag even if the test fails. |
| SYS-05 | P1 | Send SIGINT directly to the API process while idle, then while a slow request is in flight. Separately stop the container (which sends SIGTERM by default). | Capture exit code, whether in-flight work finished, and pool closure. The API now registers both SIGINT and SIGTERM handlers; verify both paths and the 10-second force-exit limit. |
| SYS-06 | P1 | Inspect environment/config, container logs, and image runtime user. | Credentials are not committed or logged; the app container runs as non-root as intended by its Dockerfile; errors do not expose secrets. |
| SYS-07 | P1 | Scan/review exposed host ports and access controls for the intended test network. | Only intended ports are exposed to the test host. Confirm whether unauthenticated transaction and metrics endpoints are acceptable before any non-local deployment. |
| SYS-08 | P1 | Interrupt initialization before the server is assigned and send SIGINT or SIGTERM. | Shutdown waits for database initialization to settle, avoids opening the listener, closes the DB pool, and exits cleanly; verify logs and exit code. |

### 8.6 Non-functional / exploratory

| ID | Priority | Scenario | Measurement / expected result |
|---|---|---|---|
| NFR-01 | P1 | Run a representative steady request rate, then a short burst, while collecting latency, errors, CPU/memory, and DB behavior. | Report throughput, latency percentiles, error rate, saturation, and recovery. Pass/fail limits must be agreed in advance; default simulated failures must be disabled or separated from infrastructure errors. |
| NFR-02 | P1 | Sustain traffic for an agreed soak period and inspect DB pool and process resource trends. | No unexplained resource growth, stuck requests, or persistent connection errors. Duration and thresholds are TBD. |
| EXP-01 | P2 | Concurrently create and list transactions; restart Prometheus/API; test zero, negative, nonnumeric, and excessively large list limits. | Verify ordering, no lost persisted records, stable service behavior; record unexpected HTTP 500s and agree desired bounds for `limit`. |

## 9. Defect severity guidance

- **Critical:** service cannot start or broad data loss/corruption; severe security exposure.
- **High:** core transaction create/list or dependency recovery fails; records/statuses are incorrect; monitoring cannot detect an outage.
- **Medium:** edge-case request handling, metric accuracy, or operational workflow is incorrect without broad data loss.
- **Low:** documentation, cosmetic response details, or minor diagnostics issue.

Attach request/response, timestamps, relevant container logs, database query evidence, `/metrics` snapshots, and Prometheus target state where applicable. Redact credentials and sensitive data.

## 10. Open decisions / known gaps

1. **Request validation:** Which fields are mandatory? Are defaults intentional? What are valid account formats/lengths and amount rules (positive only, maximum, decimal precision)? Define a consistent 4xx contract for invalid input.
2. **Failure semantics:** A simulated `FAILED` transaction is persisted and returns HTTP 500. Confirm whether that is the intended business/API contract and whether API failures should use 5xx or a successful HTTP response with a failed business status.
3. **Idempotency and retries:** No idempotency key or duplicate protection is specified. Decide expected behavior for client retries/timeouts.
4. **List endpoint:** Define maximum `limit`, behavior for zero/negative/non-numeric values, pagination, and whether exposing all transaction fields is acceptable.
5. **Security:** Authentication/authorization, rate limiting, CORS, TLS, and sensitive-data requirements are not defined. Current routes appear unauthenticated; restrict the lab to trusted networks until reviewed.
6. **Observability:** Define SLI/SLO thresholds, alert rules, dashboard expectations, and whether DB failures should be distinguished from simulated business failures in metrics.
7. **Shutdown:** Graceful shutdown logic needs verification when the server has not started; define expected behavior for startup failure and in-flight transaction termination.
8. **Automation:** Add a test runner, automated unit/integration tests, and CI execution. The current npm test command is only a placeholder.
9. **Startup/shutdown verification:** The entry point has been repaired to initialize MySQL before opening one listener and to handle SIGINT/SIGTERM. Validate startup failure, initialization interruption, in-flight shutdown, and recovery in SYS-05/SYS-08 against the running stack.
10. **Runtime test settings:** Compose now forwards `RANDOM_ERROR_RATE` and `SLOW_DELAY_MS`; confirm the running API container received the intended values before asserting deterministic flows.

## 11. Deliverables

- Execution log with case ID, build/commit, environment, timestamp, result, and evidence link.
- Defect report for every failure, including severity and reproduction details.
- Final QA summary: pass/fail/blocked counts by priority, known risks, non-functional measurements, and release recommendation.
