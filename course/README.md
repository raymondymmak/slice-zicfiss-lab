# Shadow-Stack Lab

Interactive Vite, React, and TypeScript course for RISC-V `zicfiss` shadow stacks and shadow-stack profiling.

Build and run this folder on the host. The lab Docker image has no Node.js.

```bash
npm install
npm test
npm run build
npm run dev
```

`npm test` runs Vitest. `npm run build` type-checks with `tsc` and writes `dist/`. `npm run dev` starts the Vite dev server at http://localhost:5173/. Serve a production build with `npm run preview`.

GitHub Pages serves the course at https://raymondymmak.github.io/slice-zicfiss-lab/. That build needs the project base path:

```bash
VITE_BASE=/slice-zicfiss-lab/ npm run build
```

Learner marks stay in this browser’s `localStorage` for the site origin. Marks saved on another address, including the previous apps.grok.bot host, do not carry over.
