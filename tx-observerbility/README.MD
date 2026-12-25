# Cloud-Native Transaction Relay & Observability Platform

![Docker](https://img.shields.io/badge/Runtime-Docker%20%26%20Compose-2496ED?logo=docker&logoColor=white)
![Observability](https://img.shields.io/badge/Observability-Prometheus%20%26%20Grafana-E6522C?logo=prometheus&logoColor=white)
![Cloud](https://img.shields.io/badge/AWS%20Target-EC2%20%7C%20RDS%20%7C%20Lambda%20%7C%20S3%20%7C%20CloudWatch-232F3E?logo=amazonaws&logoColor=white)
![IaC](https://img.shields.io/badge/IaC-Terraform-7B42BC?logo=terraform&logoColor=white)

## Overview & Operational Intent

This repository implements a **Transaction Relay Service** paired with a **Prometheus**, **Grafana**, and **Node Exporter** observability stack, alongside an **AWS (`EC2`, `Lambda`, `S3`, `CloudWatch`, `Terraform`)** cloud architecture and incident-response model.

It bridges hands-on **L2 Production Support / TechOps** practices—triaging transaction failures, tracking third-party provider latency, managing escalations, and maintaining service reliability—with **SRE and Cloud Engineering** workflows: **SLI/SLO tracking**, **RED metrics**, **controlled chaos testing**, and **Infrastructure as Code**.

---

## Today's Completion Plan (End-to-End Execution Checklist)

- [ ] **Phase 1 — Stack Bring-Up & Health Verification:** Start `mysql`, `tx-api`, `node-exporter`, `prometheus`, and `grafana` via `docker compose up -d`; verify `mysql` healthcheck (`service_healthy`), `GET /health`, and Prometheus `UP` targets.
- [ ] **Phase 2 — Traffic Generation & Grafana Dashboards:** Stream `POST /tx` requests, connect Prometheus (`http://prometheus:9090`) in Grafana, and configure panels for **RPS**, **Error Rate (%)**, **P95 Latency**, and **Host Memory/CPU**.
- [ ] **Phase 3 — Chaos & Incident Triage Drills:** Trigger `/tmp/fail_mode` and `/tmp/slow_mode` inside `tx-relay-api`, observe SLO/latency impact in Grafana, execute triage steps, and clear flags to verify recovery.
- [ ] **Phase 4 — Cloud & IaC Blueprint Check:** Add/review starter `infra/terraform/` definitions (`EC2`, `S3`, `CloudWatch` alarm) and document `AWS Lambda` synthetic checks + `EC2`/`RDS` deployment mapping.
- [ ] **Phase 5 — Git Hygiene & Push:** Verify `.gitignore`, confirm consistent folder/file naming, commit cleanly, and push to GitHub.

---

## Architecture: Local Observability Lab + AWS Cloud Mapping

### 1. Local Containerized Stack (`Docker Compose` on `tx-net`)

```text
                        ┌───────────────────────┐
                        │        Grafana        │
                        │     (:3000 -> :3000)  │
                        └───────────┬───────────┘
                                    │ PromQL (RPS, Error %, P95, Host)
                                    ▼
                        ┌───────────────────────┐
                        │      Prometheus       │
                        │     (:9090 -> :9090)  │
                        └─────┬───────────┬─────┘
             /metrics (15s)   │           │   /metrics (15s)
                              ▼           ▼
┌───────────────┐       ┌─────┴───────┐   ┌───────────────┐
│ Traffic / Chaos│ ────► │   tx-api    │   │ node-exporter │
│    Script     │       │(:5000->5000)│   │(:9100->:9100) │
└───────────────┘       └─────┬───────┘   └───────────────┘
                              │ mysql2 pool (:3306)
                              ▼
                        ┌─────────────┐
                        │    mysql    │
                        │(:13307->3306)│
                        └─────────────┘

Folder structure

├── compose.yaml                  # Multi-service orchestration (mysql, tx-api, node-exporter, prometheus, grafana)
├── README.md                     # Architecture, SLO/incident guide, and execution plan
├── monitoring/
│   └── prometheus.yml            # Scrape targets and intervals
├── infra/
│   └── terraform/                # Starter IaC definitions (EC2, S3, CloudWatch alarm)
└── app/
    ├── dockerfile                # Node 22 Alpine image build (non-root `node` user)
    ├── .dockerignore
    ├── package.json
    ├── package-lock.json
    └── src/
        ├── server.js             # Entry point, DB init, HTTP server, SIGTERM/SIGINT graceful shutdown
        ├── app.js                # Express app, middleware, and route mounting
        ├── config/env.js         # Environment config and defaults
        ├── db/pool.js            # MySQL connection pool, schema bootstrap, health check
        ├── observability/metrics.js# prom-client registry, default metrics, counters & histogram
        ├── routes/
        │   ├── health.routes.js  # GET /health and GET /metrics
        │   └── tx.routes.js      # POST /tx and GET /tx
        └── services/
            └── tx.service.js     # Transaction logic, chaos/latency flags, DB writes, metrics