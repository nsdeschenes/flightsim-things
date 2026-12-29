import {execFileSync} from 'node:child_process';
import {mkdirSync} from 'node:fs';
import {join} from 'node:path';

const cwd = 'native/scanner';
const binary = process.platform === 'win32' ? 'scanner.exe' : 'scanner';
mkdirSync(join(cwd, 'dist'), {recursive: true});
execFileSync('blood', ['--frozen', 'build', '--release', '-o', join('dist', binary)], {
  cwd,
  stdio: 'inherit',
});
