import fs from 'fs';
import path from 'path';
import {
  CompilerDiagnostics,
  type CompilerDiagnostic,
  type ExportFormat,
} from '@dbml/core';
import type {
  CompileError,
} from '@dbml/parse';
import chalk from 'chalk';
import {
  reduce,
} from 'lodash-es';

interface OutputPlugin {
  write(content: string): void;
}

interface ConnectionOpt {
  connection: string;
  databaseType: string;
}

function resolvePaths (paths: string): string;
function resolvePaths (paths: string[]): string[];
function resolvePaths (paths: string | string[]): string | string[] {
  if (!Array.isArray(paths)) {
    return path.resolve(process.cwd(), paths);
  }
  return paths.map((_path) => path.resolve(process.cwd(), _path));
}

function validateInputFilePaths (paths: string[], validatePlugin: (_path: string) => void) {
  return paths.every((_path) => validatePlugin(_path));
}

function getFormatOpt (opts: Record<string, unknown>): ExportFormat {
  const formatOpts = Object.keys(opts).filter((opt) => {
    return ['postgres', 'mysql', 'mssql', 'postgresLegacy', 'mysqlLegacy', 'mssqlLegacy', 'oracle', 'snowflake'].includes(opt);
  });

  let format: ExportFormat = 'postgres';
  let cnt = 0;

  formatOpts.forEach((opt) => {
    if (opts[opt]) {
      cnt += 1;
      if (cnt > 1) throw new Error('Too many format options');
      format = opt as ExportFormat;
    }
  });

  return format as ExportFormat;
}

function getConnectionOpt (args: string[]): ConnectionOpt {
  const supportedDatabases = ['postgres', 'mysql', 'mssql', 'snowflake', 'bigquery', 'oracle'];
  const defaultConnectionOpt: ConnectionOpt = {
    connection: args[0],
    databaseType: 'unknown',
  };

  return reduce(args, (connectionOpt, arg) => {
    if (supportedDatabases.includes(arg)) connectionOpt.databaseType = arg;
    // Check if the arg is a connection string using regex
    const connectionStringRegex = /^.*[:;]/;
    if (connectionStringRegex.test(arg)) {
      // Example: jdbc:mysql://localhost:3306/mydatabase
      // Example: odbc:Driver={SQL Server};Server=myServerAddress;Database=myDataBase;Uid=myUsername;Pwd=myPassword;
      connectionOpt.connection = arg;
    }

    const windowFilepathRegex = /^[a-zA-Z]:[\\/](?:[^<>:"/\\|?*\n\r]+[\\/])*[^<>:"/\\|?*\n\r]*$/;
    const unixFilepathRegex = /^(\/|\.\/|~\/|\.\.\/)([^<>:"|?*\n\r]*\/?)*[^<>:"|?*\n\r]*$/;

    if (windowFilepathRegex.test(arg) || unixFilepathRegex.test(arg)) {
      connectionOpt.connection = arg;
    }

    return connectionOpt;
  }, defaultConnectionOpt);
}

function formatCompileErrors (errors: readonly CompileError[], showPath: boolean): string {
  return `\n    ${errors
    .map((e) => {
      const pos = e.nodeOrToken.startPos;
      const line = pos.line + 1;
      const col = pos.column + 1;
      const location = chalk.cyan(showPath ? e.filepath.relativeTo(process.cwd()) : e.filepath.basename);
      const position = chalk.yellow(`(${line},${col})`);
      return `${location}${position}: ${e.message}`;
    })
    .join('\n    ')}`;
}

function generate (
  inputPaths: string[],
  transform: (source: string) => string,
  outputPlugin: OutputPlugin,
): void {
  inputPaths.forEach((_path) => {
    const source = fs.readFileSync(_path, 'utf-8');
    try {
      const content = transform(source);
      outputPlugin.write(content);
    } catch (e) {
      if (e instanceof CompilerDiagnostics) {
        throw e.map((diag: CompilerDiagnostic) => ({
          ...diag,
          message: diag.message,
          filepath: path.basename(_path),
          stack: diag.stack,
        }));
      }
      throw e;
    }
  });
}

export {
  resolvePaths,
  validateInputFilePaths,
  getFormatOpt,
  getConnectionOpt,
  formatCompileErrors,
  generate,
};
