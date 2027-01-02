import childProcess from 'child_process';
import fs from 'fs';
import os from 'os';
import path from 'path';
import stripAnsi from 'strip-ansi';

const BIN = path.join(__dirname, '../bin/dbmlfmt.js');
const UNFORMATTED = 'Table users {\nid int\n}\n';
const FORMATTED = 'Table users {\n  id int\n}\n';

describe('dbmlfmt', () => {
  let dir: string;

  beforeEach(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dbmlfmt-'));
  });

  afterEach(() => {
    fs.rmSync(dir, {
      recursive: true,
    });
  });

  const write = (name: string, content: string) => fs.writeFileSync(path.join(dir, name), content);
  const read = (name: string) => fs.readFileSync(path.join(dir, name), 'utf-8');
  const run = (...args: string[]) => {
    const {
      status, stdout,
    } = childProcess.spawnSync('node', [BIN, ...args], {
      cwd: dir,
      encoding: 'utf-8',
    });
    return {
      status,
      stdout: stripAnsi(stdout),
    };
  };

  test('--check lists only the unformatted files and leaves them alone', () => {
    write('a.dbml', UNFORMATTED);
    write('b.dbml', FORMATTED);

    expect(run('--check', 'a.dbml', 'b.dbml')).toEqual({
      status: 1,
      stdout: '  a.dbml is not formatted\n',
    });
    expect(read('a.dbml')).toBe(UNFORMATTED);
    expect(run('--check', 'b.dbml')).toEqual({
      status: 0,
      stdout: '',
    });
  });

  test('--check fails when one of the files does not exist', () => {
    write('b.dbml', FORMATTED);

    expect(run('--check', 'b.dbml', 'missing.dbml').status).toBe(1);
  });

  test('--write updates the files that need it', () => {
    write('a.dbml', UNFORMATTED);
    write('b.dbml', FORMATTED);

    expect(run('--write', 'a.dbml', 'b.dbml')).toEqual({
      status: 0,
      stdout: '  Formatted a.dbml\n',
    });
    expect(read('a.dbml')).toBe(FORMATTED);
    expect(read('b.dbml')).toBe(FORMATTED);
  });

  test('a file with syntax errors is reported and left alone', () => {
    const broken = 'Table users {\nid int [pk\n}\n';
    write('broken.dbml', broken);
    write('a.dbml', UNFORMATTED);

    const {
      status, stdout,
    } = run('--write', 'broken.dbml', 'a.dbml');
    expect(status).toBe(1);
    expect(stdout).toContain('broken.dbml(');
    expect(read('broken.dbml')).toBe(broken);
    expect(read('a.dbml')).toBe(FORMATTED);
  });
});
