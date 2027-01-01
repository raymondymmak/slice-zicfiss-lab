# slice-zicfiss-lab

Lab notebook for RISC-V `zicfiss` hardware shadow stacks and shadow-stack call-stack profiling.

Working trees live in the Docker volume at `/work`. This Git repo is mounted in the container at `/host`.

## Phases

| Folder | Work | Status |
| --- | --- | --- |
| [`01-spike-bringup/`](01-spike-bringup/) | Spike + Linux 7.4.0 (`CONFIG_RISCV_USER_CFI=y`) `zicfiss` bring-up | Complete |
| `02-shadow-unwinder/` | C99 offline shadow-stack unwinder | In progress |
| `03-perf-integration/` | Planned | Planned |
| `04-chipyard-rtl/` | Planned | Planned |
| `05-firesim-eval/` | Planned | Planned |
| [`course/`](course/) | Shadow-Stack Profiler Interactive Lab (Vite + React) | Present |

Project 1 details, reproduce steps, and proofs are in [`01-spike-bringup/README.md`](01-spike-bringup/README.md). The course install, test, build, and run commands are in [`course/README.md`](course/README.md). After this branch is merged to `main`, GitHub Pages publishes the course at https://raymondymmak.github.io/slice-zicfiss-lab/.
