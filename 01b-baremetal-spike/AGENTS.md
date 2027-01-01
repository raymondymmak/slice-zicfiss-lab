# Project 1B agent notes

Bare-metal M-mode `zicfiss` on a forked Spike. Scaffold only — no 1B work
has started beyond this folder's creation in the 2026-12-31 01a/01b
restructure. Scope is in `README.md` in this folder; repo-wide paths and Git
rules are in `../AGENTS.md`. Project 1A (Linux on Spike, complete) is in
`../01a-spike-bringup/`.

## Docker

Same shared image as 1A. The `Dockerfile` lives at the repo root. Rebuild
from the repo root, then replace the container while keeping the
`zicfiss-work` volume:

```bash
docker build -t zicfiss-lab .
docker exec -it zicfiss-dev bash
```

## Planned work (not yet done)

- Fork `riscv-isa-sim` under `/work` (separate tree from the 1A Spike) so
  M-mode `zicfiss` accesses can reach a physical shadow-stack buffer
  without paging, while preserving normal Linux behavior.
- Write the bare-metal test program `fib_baremetal.elf`:
  `start.S` (entry, `mtvec`, `ssp` setup), `link.ld` (load address and
  shadow-stack buffer region), an `mtvec` trap handler, and
  `fib_baremetal.c` (fib plus a smashed-return-address case).
- Record the exact fork, configure, build, and run commands below as they
  are run. Do not record expected output as if it were observed output.

## Current status

Scaffolded / next. No fork, source files, builds, or runs yet. Do not add
provenance files (captured output, configs) until real runs produce them.

## Logging

Append every real Project 1B command to `logs/commands.sh` in this folder,
including failures.
