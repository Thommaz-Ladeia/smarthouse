import fs from 'fs';
import os from 'os';
import path from 'path';

export function tmpDir(): string {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'smartfrank-test-'));
}
