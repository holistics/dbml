import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import Compiler from '@/compiler/index';
import { MemoryProjectLayout } from '@/compiler/projectLayout/layout';
import { applyTextEdits } from '@/compiler/queries/transform';
import { DEFAULT_ENTRY } from '@/constants';

function createCompiler (dbml: string) {
  const layout = new MemoryProjectLayout();
  layout.setSource(DEFAULT_ENTRY, dbml);
  return new Compiler(layout);
}

function format (dbml: string) {
  const report = createCompiler(dbml).formatEdit(DEFAULT_ENTRY);
  expect(report.getErrors()).toEqual([]);
  return applyTextEdits(dbml, report.getValue());
}

describe('formatEdit - indentation', () => {
  it('indents nested blocks with two spaces', () => {
    const dbml = `Table users {
id int [pk]
\tname varchar
      Indexes {
  (id, name) [unique]
      }
  }
`;
    expect(format(dbml)).toBe(`Table users {
  id int [pk]
  name varchar
  Indexes {
    (id, name) [unique]
  }
}
`);
  });

  it('indents setting lists that span several lines', () => {
    const dbml = `Table users [
headercolor: #fff,
      note: 'people'
  ] {
  id int [
  pk,
  note: 'key'
  ]
}
`;
    expect(format(dbml)).toBe(`Table users [
  headercolor: #fff,
  note: 'people'
] {
  id int [
    pk,
    note: 'key'
  ]
}
`);
  });

  it('indents the rest of an element that continues on the next line', () => {
    const dbml = `Ref: posts.user_id
> users.id
`;
    expect(format(dbml)).toBe(`Ref: posts.user_id
  > users.id
`);
  });

  it('keeps an opening brace on its own line', () => {
    expect(format('Table users\n  {\nid int\n  }\n')).toBe('Table users\n{\n  id int\n}\n');
  });
});

describe('formatEdit - spacing', () => {
  it('normalizes the space around punctuation', () => {
    const dbml = `Table users   [ headercolor :#fff ]{
  id   int  [ pk ,note:'key' ]
}
`;
    expect(format(dbml)).toBe(`Table users [headercolor: #fff] {
  id int [pk, note: 'key']
}
`);
  });

  it('keeps one-line blocks on one line', () => {
    expect(format('TableGroup g {users}\nTable empty {}\n')).toBe('TableGroup g { users }\nTable empty {}\n');
  });

  it('does not add or drop a space that can carry meaning', () => {
    const dbml = `Table t {
  a int[]
  b varchar(255)
  c "double precision" [default: -1]
}
`;
    expect(format(dbml)).toBe(dbml);
  });
});

describe('formatEdit - array brackets and setting lists', () => {
  it('does not turn an array into a setting list', () => {
    const dbml = `Table t {
  a int/* array */[]
}
`;
    expect(format(dbml)).toBe(dbml);
  });

  it('does not turn a setting list on the next line into an array', () => {
    const dbml = `Table t \n[note: 'x']\n{
  id int
}
`;
    const formatted = format(dbml);
    expect(formatted).toBe(`Table t \n  [note: 'x']\n{
  id int
}
`);
    expect(createCompiler(formatted).interpretFile(DEFAULT_ENTRY).getErrors()).toEqual([]);
  });
});

describe('formatEdit - blank lines', () => {
  it('collapses runs of blank lines and drops them at the edges of a block', () => {
    const dbml = `

Table a {

  id int


  name varchar

}



Table b {
  id int
}

`;
    expect(format(dbml)).toBe(`Table a {
  id int

  name varchar
}

Table b {
  id int
}
`);
  });

  it('ends the file with a line break', () => {
    expect(format('Table a {\n  id int\n}')).toBe('Table a {\n  id int\n}\n');
  });

  it('leaves nothing in a file with only whitespace', () => {
    expect(format(' \n\n')).toBe('');
  });
});

describe('formatEdit - kept as written', () => {
  it('keeps comments in place', () => {
    const dbml = `// header${'  '}
Table a {   // trailing
    /* a block
         comment */
  id int  /* inline */   [pk]
      // last
}
// footer`;
    expect(format(dbml)).toBe(`// header
Table a { // trailing
  /* a block
         comment */
  id int /* inline */ [pk]
  // last
}
// footer
`);
  });

  it('keeps the content of multi-line strings', () => {
    const dbml = `Table a {
id int
Note: '''
      # Title

        text${'  '}
'''
}
`;
    expect(format(dbml)).toBe(`Table a {
  id int
  Note: '''
      # Title

        text${'  '}
'''
}
`);
  });

  it('keeps Windows line endings', () => {
    expect(format('// note\r\nTable a {\r\nid int\r\n}')).toBe('// note\r\nTable a {\r\n  id int\r\n}\r\n');
  });
});

describe('formatEdit - syntax errors', () => {
  it('reports the errors and returns no edits', () => {
    const report = createCompiler('Table a {\nid int [pk\n}').formatEdit(DEFAULT_ENTRY);
    expect(report.getErrors()).not.toHaveLength(0);
    expect(report.getValue()).toEqual([]);
  });
});

describe('formatEdit - snapshot inputs', () => {
  const snapshots = path.resolve(__dirname, '../../snapshots');
  const inputs = ['parser', 'validator', 'binder', 'interpreter']
    .flatMap((stage) => readdirSync(path.join(snapshots, stage, 'input')).map((name) => `${stage}/input/${name}`))
    .filter((name) => name.endsWith('.dbml'));

  it.each(inputs)('%s keeps its tokens and is stable', (name) => {
    const source = readFileSync(path.join(snapshots, name), 'utf-8');
    const compiler = createCompiler(source);
    const report = compiler.formatEdit(DEFAULT_ENTRY);
    if (report.getErrors().length > 0) return;

    const formatted = applyTextEdits(source, report.getValue());
    const tokens = (c: Compiler) => c.parseFile(DEFAULT_ENTRY).getValue().tokens.map(({ kind, value }) => ({ kind, value }));
    const reparsed = createCompiler(formatted);

    expect(tokens(reparsed)).toEqual(tokens(compiler));
    expect(reparsed.formatEdit(DEFAULT_ENTRY).getValue()).toEqual([]);
  });
});
