// Starts the Electron app from a plain Node process (the `ai-team-daemon-ui` bin, and the daemon's `buffalo ui`).
import { spawn } from 'node:child_process';
import path from 'node:path';

// Compiled to dist/bin/; the app root (package.json, whose `main` Electron opens) is two levels up.
const projectRoot = path.resolve(__dirname, '..', '..');

// Outside Electron, require('electron') returns the path of the Electron binary, not the API.
function findElectron(): string | null {
  try {
    return require('electron') as unknown as string;
  } catch {
    return null; // electron not installed in local node_modules
  }
}

const env = { ...process.env };
delete env.ELECTRON_RUN_AS_NODE;

const electronBin = findElectron();
const [command, args] = electronBin
  ? [electronBin, [projectRoot, ...process.argv.slice(2)]]
  : ['npx', ['electron', projectRoot, ...process.argv.slice(2)]];

const child = spawn(command, args, { stdio: 'inherit', env });
child.on('exit', (code) => process.exit(code || 0));
