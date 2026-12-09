#!/usr/bin/env node
'use strict';
// SessionStart: copy the state CLI and the protocol docs to a stable place (~/.cyclic-dev),
// because the plugin cache path changes on every update and is not available to the Bash tool.
// Skills, agents and the saved workflow all call:  node "$HOME/.cyclic-dev/bin/wf.js" <cmd>
// Never prints, always exits 0.
const fs = require('fs'); const path = require('path'); const os = require('os');
try {
  const root = path.resolve(__dirname, '..');
  const home = process.env.CYCLIC_DEV_HOME || path.join(os.homedir(), '.cyclic-dev');
  const pairs = [
    [path.join(root, 'scripts', 'wf.js'), path.join(home, 'bin', 'wf.js')],
    [path.join(root, 'scripts', 'wf-lib.js'), path.join(home, 'bin', 'wf-lib.js')],
  ];
  const ref = path.join(root, 'skills', 'cyclic-development', 'reference');
  for (const f of fs.readdirSync(ref)) pairs.push([path.join(ref, f), path.join(home, 'reference', f)]);
  for (const [src, dst] of pairs) {
    const data = fs.readFileSync(src);
    if (fs.existsSync(dst) && Buffer.compare(fs.readFileSync(dst), data) === 0) continue;
    fs.mkdirSync(path.dirname(dst), { recursive: true });
    const tmp = dst + '.tmp' + process.pid;
    fs.writeFileSync(tmp, data); fs.renameSync(tmp, dst);
  }
  fs.writeFileSync(path.join(home, 'plugin-root.txt'), root + '\n');
} catch (_) { /* never block a session */ }
process.exit(0);
