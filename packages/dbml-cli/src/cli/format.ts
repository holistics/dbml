import fs from 'fs';
import path from 'path';
import {
  Compiler, Filepath, applyTextEdits,
} from '@dbml/parse';
import chalk from 'chalk';
import type {
  Command,
} from 'commander';
import {
  NodeProjectLayout,
} from '../NodeProjectLayout';
import {
  consoleLogger, fileLogger,
} from '../helpers/logger';
import {
  formatCompileErrors,
  resolvePaths,
  validateInputFilePaths,
} from './utils';
import {
  validateFilePlugin,
} from './validatePlugins/validatePlugins';

export default function formatHandler (program: Command): void {
  const inputPaths = resolvePaths(program.args);
  validateInputFilePaths(inputPaths, validateFilePlugin);
  const opts = program.opts();

  const entrypoints = inputPaths.map((p: string) => new Filepath(p));
  const compiler = new Compiler(new NodeProjectLayout(entrypoints));

  entrypoints.forEach((filepath, i) => {
    const source = fs.readFileSync(inputPaths[i], 'utf-8');
    const result = compiler.formatEdit(filepath);
    const errors = result.getErrors();

    if (errors.length > 0) {
      process.exitCode = 1;
      const msg = formatCompileErrors(errors, entrypoints.length > 1);
      consoleLogger.error(msg);
      fileLogger.error(msg);
      return;
    }

    const edits = result.getValue();
    const name = path.relative(process.cwd(), inputPaths[i]);

    if (opts.check) {
      if (edits.length === 0) return;
      process.exitCode = 1;
      console.log(`  ${chalk.yellow(name)} is not formatted`);
      return;
    }

    const formatted = applyTextEdits(source, edits);
    if (!opts.write) {
      process.stdout.write(formatted);
    } else if (edits.length > 0) {
      fs.writeFileSync(inputPaths[i], formatted);
      console.log(`  Formatted ${name}`);
    }
  });
}
