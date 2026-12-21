// Sky Courier entry point: hand the static game and its screenshots to the grader.
// The game itself lives under game/ and runs offline in a desktop browser;
// this program only copies game/ and screenshots/ into the output directory
// (MAKEFUN_OUTPUT_DIR outside the grader, /output inside it) and writes the
// dossier the judge reads, using the kit's vendored library unchanged.
import { cpSync, existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier, type DossierCaps } from './vendor/makefun-game.ts';

const here = fileURLToPath(new URL('.', import.meta.url));
const out = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

mkdirSync(out, { recursive: true });
cpSync(join(here, 'game'), join(out, 'game'), { recursive: true });
mkdirSync(join(out, 'screenshots'), { recursive: true });
if (existsSync(join(here, 'screenshots'))) {
  cpSync(join(here, 'screenshots'), join(out, 'screenshots'), { recursive: true });
}

const caps: DossierCaps = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

try {
  writeFileSync(join(out, 'dossier.json'), buildDossier(out, caps));
} catch (err) {
  // A local run is where a refusal can still be read and fixed, so say
  // plainly what was refused instead of dying with a bare stack.
  console.error('Sky Courier: dossier refused —', err instanceof Error ? err.message : err);
  console.error('Check screenshots/ holds 3-4 images under 256 KiB and game/ is complete.');
  process.exitCode = 1;
}
if (!process.exitCode) {
  console.log('Sky Courier: game, screenshots and dossier written to', out);
}
