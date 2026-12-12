import { spawnSync } from 'node:child_process';
import { chmodSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';

// Runs the deploy step's own script against a stand-in `gh`. The step decides
// whether the rsync --delete after it keeps or removes the Android downloads.
const workflow = readFileSync(resolve(process.cwd(), '.github/workflows/deploy.yml'), 'utf8');

function stepScript(): string {
  const step = workflow.slice(workflow.indexOf('id: bundle_release_assets'));
  const body = step.slice(step.indexOf('run: |\n') + 'run: |\n'.length);
  const lines: string[] = [];
  for (const line of body.split('\n')) {
    if (line !== '' && !line.startsWith('          ')) break;
    lines.push(line.slice(10));
  }
  return lines.join('\n');
}

const dirs: string[] = [];
afterEach(() => { for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true }); });

function runStep(gh: string): { status: number | null; output: string } {
  const dir = mkdtempSync(join(tmpdir(), 'deploy-step-'));
  dirs.push(dir);
  writeFileSync(join(dir, 'gh'), `#!/bin/bash\n${gh}\n`);
  chmodSync(join(dir, 'gh'), 0o755);
  const outputFile = join(dir, 'output');
  const result = spawnSync('bash', ['-e', '-c', stepScript()], {
    cwd: dir,
    env: { PATH: `${dir}:${process.env.PATH}`, GITHUB_REPOSITORY: 'owner/repo', GITHUB_OUTPUT: outputFile },
  });
  return { status: result.status, output: existsSync(outputFile) ? readFileSync(outputFile, 'utf8') : '' };
}

describe('deploy: bundling the release downloads', () => {
  it('stops the deploy when the release lookup fails', () => {
    const { status, output } = runStep('exit 1');
    expect(status).not.toBe(0);
    expect(output).toBe('');
  });

  it('carries on when the lookup worked and there is no release yet', () => {
    const { status, output } = runStep('exit 0');
    expect(status).toBe(0);
    expect(output).toBe('has_release=false\n');
  });

  it('stops the deploy when the release has a manifest that does not download', () => {
    const { status, output } = runStep(`case "$*" in
      "release list"*) echo v1 ;;
      "release view"*) printf 'signet-app.apk\\nsignet-app.json\\n' ;;
      *signet-app.json*) exit 1 ;;
    esac`);
    expect(status).not.toBe(0);
    expect(output).toBe('');
  });

  it('tolerates an older release without a manifest', () => {
    const { status, output } = runStep(`case "$*" in
      "release list"*) echo v1 ;;
      "release view"*) echo signet-app.apk ;;
      *signet-app.json*) exit 1 ;;
    esac`);
    expect(status).toBe(0);
    expect(output).toBe('has_release=true\n');
  });
});
