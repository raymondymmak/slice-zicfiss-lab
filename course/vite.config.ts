import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';

// Local `npm run dev` and default builds stay at `/`.
// GitHub Pages builds set VITE_BASE=/slice-zicfiss-lab/.
declare const process: { env: { VITE_BASE?: string } };
const base = process.env.VITE_BASE || '/';

export default defineConfig({
  base,
  plugins: [react()],
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts', 'src/**/*.test.tsx'],
  },
});
