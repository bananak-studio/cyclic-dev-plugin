# NOTICE

This dashboard is based on **agent-mission-control** by glglak
(https://github.com/glglak/agent-mission-control, commit 39e2e3b, MIT License).

Changes in this copy:
- Security: the telemetry bridge binds to `127.0.0.1` only (env `HOST` to change) and CORS is limited to the local dashboard origin (env `AMC_ALLOWED_ORIGINS`).
- New "team" views for the cyclic-dev workflow: one card per working agent with finished agents grouped, office view with pixel-art characters, attention bell (tab title / desktop notification), time forecast (ETA, approval wait, rework estimate, stall warning), "who talked to whom" graph built from SendMessage / Agent spawns / completion reports, editable dashboard title (`NEXT_PUBLIC_TEAM_TITLE` or click to edit).
- Events arrive from the plugin's `amc-forward.mjs` command hook (only while a cyclic workflow is active, large values truncated) instead of the upstream `http` hooks.
- Character sprites under `apps/web/public/office/` were generated for this project with PixelLab.
