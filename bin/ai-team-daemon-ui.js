#!/usr/bin/env node
// Kept at this path because the daemon (buffalo `ui`) and the npm bin start it here; the launcher is TypeScript (src/bin), built to dist/.
require('../dist/bin/ai-team-daemon-ui.js');
