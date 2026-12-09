import { readFileSync } from 'node:fs';
import { join } from 'node:path';

// Minimalne pokrycie dla plików, w których błąd oznacza obejście zabezpieczeń.
// Globalny próg w vitest jest wspólny; ten gate pilnuje, żeby jeden krytyczny
// plik nie został „utopiony” przez resztę projektu.
/** @typedef {'statements'|'branches'|'functions'|'lines'} Metric */
/** @type {Array<{ file: string, statements: number, branches: number, functions: number, lines: number }>} */
const CRITICAL = [
  {
    file: 'src/main/ipc/subtitle-handlers.ts',
    statements: 98,
    branches: 90,
    functions: 100,
    lines: 100
  },
  {
    file: 'src/main/ipc/opensubtitles.ts',
    statements: 100,
    branches: 100,
    functions: 100,
    lines: 100
  },
  {
    file: 'src/main/ipc/napiprojekt.ts',
    statements: 98,
    branches: 90,
    functions: 100,
    lines: 100
  },
  {
    file: 'src/main/ipc/providers/provider-login.ts',
    statements: 98,
    branches: 90,
    functions: 100,
    lines: 99
  },
  {
    file: 'src/main/ipc/network-target.ts',
    statements: 100,
    branches: 100,
    functions: 100,
    lines: 100
  },
  {
    file: 'src/main/ipc/pinned-proxy.ts',
    statements: 90,
    branches: 65,
    functions: 100,
    lines: 90
  },
  {
    file: 'src/main/ipc/store-crypto.ts',
    statements: 95,
    branches: 100,
    functions: 100,
    lines: 95
  },
  {
    file: 'src/main/ipc/settings/settings-crypto.ts',
    statements: 100,
    branches: 100,
    functions: 100,
    lines: 100
  },
  {
    file: 'src/main/media/read-access.ts',
    statements: 100,
    branches: 85,
    functions: 100,
    lines: 100
  },
  {
    file: 'src/main/utils/exec.ts',
    statements: 100,
    branches: 100,
    functions: 100,
    lines: 100
  },
  {
    file: 'src/main/downloads/download-args.ts',
    statements: 100,
    branches: 95,
    functions: 100,
    lines: 100
  },
  {
    file: 'src/main/downloads/download-runner.ts',
    statements: 95,
    branches: 90,
    functions: 100,
    lines: 100
  }
];

const summaryPath = join(process.cwd(), 'coverage', 'coverage-summary.json');
const summary = JSON.parse(readFileSync(summaryPath, 'utf8'));
const entries = Object.entries(summary).map(([key, value]) => [key.replace(/\\/g, '/'), value]);

let failed = false;
for (const item of CRITICAL) {
  const entry = entries.find(([key]) => key.endsWith(`/${item.file}`));
  if (!entry) {
    console.error(`critical coverage: missing entry for ${item.file}`);
    failed = true;
    continue;
  }
  const row = entry[1];
  for (const metric of /** @type {Metric[]} */ (['statements', 'branches', 'functions', 'lines'])) {
    const actual = row[metric]?.pct;
    const minimum = item[metric];
    if (typeof actual !== 'number' || actual < minimum) {
      console.error(`critical coverage: ${item.file} ${metric}=${actual ?? 'n/a'}% < ${minimum}%`);
      failed = true;
    }
  }
}

if (failed) process.exit(1);
console.log(`critical coverage: ok (${CRITICAL.length} files)`);
