# Agent instructions

This repo is the Git-tracked lab notebook for RISC-V `zicfiss` / shadow-stack work. Each phase lives in its own numbered folder. The working trees live in Docker, not in this folder. The interactive course lives in `course/`.

## Paths

| Location | What it is |
| --- | --- |
| Mac `slice-zicfiss-lab` | This Git repo. Also mounted in the container at `/host`. |
| Container `/work` | Docker volume `zicfiss-work`. Clone and build here. |
| Container `/host` | Same files as the Mac repo. Put docs, logs, and proofs in the matching phase folder. |

Enter the running lab with:

```bash
docker exec -it zicfiss-dev bash
```

Mount the repo root at `/host`. Keep Linux, OpenSBI, BusyBox, Spike, and build products in `/work`. The Mac volume is case-insensitive; kernel trees need the case-sensitive `/work` volume.

## What belongs in Git

Commit only files written under `/host` / this repo: root `README.md`, `AGENTS.md`, `Dockerfile`, `.gitignore`, `.dockerignore`, `.github/`, the numbered phase folders, and `course/`. Later phases get their own folder, README, agent notes, and logs. The root `Dockerfile` is the shared lab image (Ubuntu 26.04 + GCC 15 RISC-V cross tools) for both 01a and 01b; build it from the repo root with `docker build -t zicfiss-lab .`.

## Phases

- `01a-spike-bringup/` — Project 1A: Spike + Linux `zicfiss` bring-up (complete). Human write-up: `01a-spike-bringup/README.md`. Durable commands and status: `01a-spike-bringup/AGENTS.md`.
- `01b-baremetal-spike/` — Project 1B: bare-metal M-mode `zicfiss` on a forked Spike (scaffolded / next). Scope: `01b-baremetal-spike/README.md`. Agent notes: `01b-baremetal-spike/AGENTS.md`.
- `02-shadow-unwinder/` — C99 offline shadow-stack unwinder. Paused until after 01b. Put that phase's notes in its own folder when the work starts.
- Later planned folders: `03-perf-integration/`, `04-chipyard-rtl/`, `05-firesim-eval/`.

## Course

`course/` is the Shadow-Stack Profiler Interactive Lab. Install, test, build, and run it on the host; see `course/README.md`. The lab Docker image has no Node.js. Do not put course files in the reserved phase folders `02`–`05`.

## Logging

Append every real command to the active phase log, including failures. Keep gotchas. Do not replace a failed first attempt with only the cleaned-up rerun. Project 1A commands go in `01a-spike-bringup/logs/commands.sh`; Project 1B commands go in `01b-baremetal-spike/logs/commands.sh`. Until `02-shadow-unwinder/` has its own log, no Project 2 commands run yet (02 is paused until after 01b).
