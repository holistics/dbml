import {
  groupBy, isEmpty, partition, reduce,
} from 'lodash-es';
import {
  addDoubleQuoteIfNeeded, escapeString, formatTypedValue, getRelationshipOp, isValidIdentifier, normalizeQualifiedName, parseCardinality,
} from '@dbml/parse';
import type { CustomMetadata, CustomMetadataValue } from '@dbml/parse';
import { shouldPrintSchema } from './utils';
import { DEFAULT_SCHEMA_NAME } from '../model_structure/config';
import type { NormalizedModel, RecordValue } from '../../types/model_structure/database';
import type { NormalizedNote } from '../../types/model_structure/stickyNote';
import type { NormalizedTable } from '../../types/model_structure/table';
import type { NormalizedTableGroup } from '../../types/model_structure/tableGroup';

export interface DbmlExporterOptions {
  /** When false, Records blocks are omitted from the output. Defaults to true. */
  includeRecords: boolean;
}

class DbmlExporter {
  static quote (str: string): string {
    return `"${escapeString(str, { quote: '"' })}"`;
  }

  static formatTypeName (typeName: string): string {
    // `numeric(10,2)` and `public.citext` are valid without quotes too
    const names = typeName.replace(/\([^\s[\]]*\)$/, '').split('.');
    return names.every(isValidIdentifier) ? typeName : DbmlExporter.quote(typeName);
  }

  static isExpression (str: string): boolean {
    return /\s*(\*|\+|-|\([A-Za-z0-9_]+\)|\(\))/g.test(str);
  }

  static escapeNote (str: string | null): string {
    if (str === null) {
      return '';
    }
    if (!str.match(/[\n\r']/)) {
      return `'${escapeString(str, { quote: "'" })}'`;
    }
    let newStr = escapeString(str, { quote: "'''" });
    newStr = newStr.replaceAll('\r\n', '\n');
    return `'''${newStr}'''`;
  }

  static exportEnums (enumIds: number[], model: NormalizedModel): string {
    const enumStrs = enumIds.map((enumId) => {
      const _enum = model.enums[enumId];
      const schema = model.schemas[_enum.schemaId];

      return `Enum ${shouldPrintSchema(schema, model)
        ? `${DbmlExporter.quote(schema.name)}.`
        : ''}${DbmlExporter.quote(_enum.name)} {\n${
        _enum.valueIds.map((valueId) => `  ${DbmlExporter.quote(model.enumValues[valueId].name)}${model.enumValues[valueId].note
          ? ` [note: ${DbmlExporter.escapeNote(model.enumValues[valueId].note)}]`
          : ''}`).join('\n')}\n}\n`;
    });

    return enumStrs.length ? enumStrs.join('\n') : '';
  }

  static getFieldLines (tableId: number, model: NormalizedModel): string[] {
    const table = model.tables[tableId];

    const lines = table.fieldIds.map((fieldId) => {
      const field = model.fields[fieldId];

      let schemaName = '';
      if (field.type.schemaName && field.type.schemaName !== DEFAULT_SCHEMA_NAME) {
        schemaName = `${addDoubleQuoteIfNeeded(field.type.schemaName)}.`;
      }

      let line = `${DbmlExporter.quote(field.name)} ${schemaName}${DbmlExporter.formatTypeName(field.type.type_name)}`;

      const constraints: string[] = [];
      if (field.unique) {
        constraints.push('unique');
      }
      if (field.pk) {
        constraints.push('pk');
      }
      if (field.not_null) {
        constraints.push('not null');
      }
      if (field.increment) {
        constraints.push('increment');
      }
      if (field.checkIds) {
        constraints.push(...field.checkIds.map((id: number) => `check: \`${model.checks[id].expression}\``));
      }
      if (field.dbdefault) {
        // Skip DEFAULT NULL as it's redundant (columns are nullable by default)
        const isNullDefault = field.dbdefault.type === 'boolean' && (
          field.dbdefault.value === null
          || (typeof field.dbdefault.value === 'string' && field.dbdefault.value.toLowerCase() === 'null')
        );

        if (!isNullDefault) {
          let value = 'default: ';
          switch (field.dbdefault.type) {
            case 'boolean':
              value += `${field.dbdefault.value}`;
              break;

            case 'number': {
              const number = `${field.dbdefault.value}`;
              // DBML has no hexadecimal numbers, so 0x1F and x'1F' are written as expressions
              value += /^(0x|x')/i.test(number) ? `\`${number}\`` : number;
              break;
            }

            case 'string': {
              const raw = String(field.dbdefault.value);
              if (raw.includes('\n')) {
                value += `'''${escapeString(raw, { quote: "'''" })}'''`;
              } else {
                value += `'${escapeString(raw, { quote: "'" })}'`;
              }
              break;
            }

            case 'expression':
              value += `\`${field.dbdefault.value}\``;
              break;

            default:
              value += `\`${field.dbdefault.value}\``;
              break;
          }
          constraints.push(value);
        }
      }
      if (field.note) {
        constraints.push(`note: ${DbmlExporter.escapeNote(field.note)}`);
      }

      if (constraints.length > 0) {
        line += ` [${constraints.join(', ')}]`;
      }
      return line;
    });

    return lines;
  }

  static getIndexLines (tableId: number, model: NormalizedModel): string[] {
    const table = model.tables[tableId];

    const lines = table.indexIds.map((indexId) => {
      let line = '';
      const index = model.indexes[indexId];

      const columnLines = index.columnIds.map((columnId) => {
        const column = model.indexColumns[columnId];
        const name = column.type === 'expression'
          ? `\`${column.value}\``
          : addDoubleQuoteIfNeeded(column.value);
        return column.sortOrder === 'desc' ? `${name} [desc]` : name;
      });
      // A single `name [desc]` outside parentheses would be read as the index's own settings
      const hasSortOrder = index.columnIds.some((columnId) => model.indexColumns[columnId].sortOrder === 'desc');
      if (columnLines.length > 1 || hasSortOrder) {
        line = `(${columnLines.join(', ')})`;
      } else if (columnLines.length === 1) {
        line = columnLines[0];
      }

      const indexSettings: string[] = [];
      if (index.pk) {
        indexSettings.push('pk');
      }
      if (index.type) {
        indexSettings.push(`type: ${index.type.toLowerCase()}`);
      }
      if (index.unique) {
        indexSettings.push('unique');
      }
      if (index.name) {
        indexSettings.push(`name: ${DbmlExporter.quote(index.name)}`);
      }

      if (indexSettings.length > 1) {
        line += ` [${indexSettings.join(', ')}]`;
      } else if (indexSettings.length === 1) {
        line += ` [${indexSettings[0]}]`;
      }
      return line;
    });

    return lines;
  }

  static getCheckLines (tableId: number, model: NormalizedModel): string[] {
    const table = model.tables[tableId];

    const lines = table.checkIds.map((checkId) => {
      let line = '';
      const { expression, name } = model.checks[checkId];
      line += `\`${expression}\``;
      if (name) {
        line += ` [name: '${escapeString(name, { quote: "'" })}']`;
      }
      return line;
    });

    return lines;
  }

  static getTableContentArr (tableIds: number[], model: NormalizedModel): {
    tableId: number;
    fieldContents: string[];
    checkContents: string[];
    indexContents: string[];
  }[] {
    const tableContentArr = tableIds.map((tableId) => {
      const fieldContents = DbmlExporter.getFieldLines(tableId, model);
      const checkContents = DbmlExporter.getCheckLines(tableId, model);
      const indexContents = DbmlExporter.getIndexLines(tableId, model);

      return {
        tableId,
        fieldContents,
        checkContents,
        indexContents,
      };
    });

    return tableContentArr;
  }

  static getTableSettings (table: NormalizedTable): string {
    let settingStr = '';
    const settingSep = ', ';
    if (table.headerColor) {
      settingStr += `headerColor: ${table.headerColor}${settingSep}`;
    }
    if (settingStr.endsWith(', ')) {
      settingStr = settingStr.replace(/,\s$/, '');
    }
    return settingStr ? ` [${settingStr}]` : '';
  }

  static exportTables (tableIds: number[], model: NormalizedModel): string {
    const tableContentArr = DbmlExporter.getTableContentArr(tableIds, model);

    const tableStrs = tableContentArr.map((tableContent) => {
      const table = model.tables[tableContent.tableId];
      const schema = model.schemas[table.schemaId];
      const tableSettingStr = DbmlExporter.getTableSettings(table);
      // Include schema name if needed
      let tableName = DbmlExporter.quote(table.name);
      if (shouldPrintSchema(schema, model)) tableName = `${DbmlExporter.quote(schema.name)}.${DbmlExporter.quote(table.name)}`;

      // Include alias if present
      const aliasStr = table.alias ? ` as ${addDoubleQuoteIfNeeded(table.alias)}` : '';

      const fieldStr = tableContent.fieldContents.map((field) => `  ${field}\n`).join('');

      let checkStr = '';
      if (!isEmpty(tableContent.checkContents)) {
        const checkBody = tableContent.checkContents.map((checkLine) => `    ${checkLine}\n`).join('');
        checkStr = `\n  Checks {\n${checkBody}  }\n`;
      }

      let indexStr = '';
      if (!isEmpty(tableContent.indexContents)) {
        const indexBody = tableContent.indexContents.map((indexLine) => `    ${indexLine}\n`).join('');
        indexStr = `\n  Indexes {\n${indexBody}  }\n`;
      }

      const noteStr = table.note ? `  Note: ${DbmlExporter.escapeNote(table.note)}\n` : '';

      return `Table ${tableName}${aliasStr}${tableSettingStr} {\n${fieldStr}${checkStr}${indexStr}${noteStr}}\n`;
    });

    return tableStrs.length ? tableStrs.join('\n') : '';
  }

  static buildFieldName (fieldIds: number[], model: NormalizedModel): string {
    const fieldNames = fieldIds.map((fieldId) => DbmlExporter.quote(model.fields[fieldId].name)).join(', ');
    return fieldIds.length === 1 ? fieldNames : `(${fieldNames})`;
  }

  static exportRefs (refIds: number[], model: NormalizedModel): string {
    const strArr = refIds.map((refId) => {
      const ref = model.refs[refId];
      // Find the "one" side (max=1) to place on the left, ensuring canonical DBML form:
      // left = REFERENCES target (PK/unique), right = FK source (many side).
      const oneIndex = ref.endpointIds.findIndex((id) => parseCardinality(model.endpoints[id].relation).max === 1);
      // For one-to-one (both max=1), keeps index 0 on left (SQL exporter convention).
      // For many-to-many (no max=1), also keeps index 0 on left.
      const leftIndex = oneIndex === -1 ? 0 : oneIndex;

      const leftEndpoint = model.endpoints[ref.endpointIds[leftIndex]];
      const rightEndpoint = model.endpoints[ref.endpointIds[1 - leftIndex]];
      const op = getRelationshipOp(leftEndpoint.relation, rightEndpoint.relation);

      const leftField = model.fields[leftEndpoint.fieldIds[0]];
      const leftTable = model.tables[leftField.tableId];
      const leftSchema = model.schemas[leftTable.schemaId];
      const leftFieldName = DbmlExporter.buildFieldName(leftEndpoint.fieldIds, model);

      let line = 'Ref';

      if (ref.name) {
        line += ` ${shouldPrintSchema(model.schemas[ref.schemaId], model)
          ? `${DbmlExporter.quote(model.schemas[ref.schemaId].name)}.`
          : ''}${DbmlExporter.quote(ref.name)}`;
      }
      line += ':';
      line += `${shouldPrintSchema(leftSchema, model)
        ? `${DbmlExporter.quote(leftSchema.name)}.`
        : ''}${DbmlExporter.quote(leftTable.name)}.${leftFieldName} `;

      const rightField = model.fields[rightEndpoint.fieldIds[0]];
      const rightTable = model.tables[rightField.tableId];
      const rightSchema = model.schemas[rightTable.schemaId];
      const rightFieldName = DbmlExporter.buildFieldName(rightEndpoint.fieldIds, model);

      line += `${op} `;
      line += `${shouldPrintSchema(rightSchema, model)
        ? `${DbmlExporter.quote(rightSchema.name)}.`
        : ''}${DbmlExporter.quote(rightTable.name)}.${rightFieldName}`;

      const refActions: string[] = [];
      if (ref.onUpdate) {
        refActions.push(`update: ${ref.onUpdate.toLowerCase()}`);
      }
      if (ref.onDelete) {
        refActions.push(`delete: ${ref.onDelete.toLowerCase()}`);
      }
      if (ref.color) {
        refActions.push(`color: ${ref.color}`);
      }
      if (ref.inactive) {
        refActions.push('inactive');
      }
      if (ref.note) {
        refActions.push(`note: ${DbmlExporter.escapeNote(ref.note)}`);
      }
      // Custom metadata is written inline (like Dep), as an unnamed ref cannot be targeted by a Metadata block
      Object.entries(ref.metadata ?? {}).forEach(([key, value]) => {
        refActions.push(`${key}: ${DbmlExporter.formatMetadataValue(value)}`);
      });
      if (refActions.length > 0) {
        line += ` [${refActions.join(', ')}]`;
      }
      line += '\n';

      return line;
    });

    return strArr.length ? strArr.join('\n') : '';
  }

  static getTableGroupSettings (tableGroup: NormalizedTableGroup): string {
    const settings: string[] = [];

    if (tableGroup.color) settings.push(`color: ${tableGroup.color}`);

    return settings.length ? ` [${settings.join(', ')}]` : '';
  }

  static formatDepEndpoint (ep: { schemaName: string | null; tableName: string; fieldNames: string[] }): string {
    const schemaPart = ep.schemaName ? `${DbmlExporter.quote(ep.schemaName)}.` : '';
    const tablePart = DbmlExporter.quote(ep.tableName);
    if (!ep.fieldNames || ep.fieldNames.length === 0) return `${schemaPart}${tablePart}`;
    const fieldsPart = ep.fieldNames.length === 1
      ? DbmlExporter.quote(ep.fieldNames[0])
      : `(${ep.fieldNames.map((f) => DbmlExporter.quote(f)).join(', ')})`;
    return `${schemaPart}${tablePart}.${fieldsPart}`;
  }

  static exportDeps (depIds: number[], model: NormalizedModel): string {
    const strArr = depIds.map((depId) => {
      const dep = model.deps[depId];
      const edges = dep.edgeIds.map((eid) => model.depEdges[eid]);

      const depName = dep.name
        ? ` ${shouldPrintSchema(model.schemas[dep.schemaId], model)
          ? `${DbmlExporter.quote(model.schemas[dep.schemaId].name)}.`
          : ''}${DbmlExporter.quote(dep.name)}`
        : '';

      const hasNote = !!dep.note;
      const hasColor = !!dep.color;
      // A multi-word key (only possible from a settings list) can't be written as a `key: value` body field,
      // so it goes back into the header settings list
      const [headerEntries, customEntries] = partition(Object.entries(dep.metadata ?? {}), ([key]) => /\s/.test(key));
      const hasAttrs = hasNote || hasColor || customEntries.length > 0;
      const headerSettings = headerEntries.length > 0
        ? ` [${headerEntries.map(([key, value]) => `${key}: ${DbmlExporter.formatMetadataValue(value)}`).join(', ')}]`
        : '';

      if (edges.length === 1 && !hasAttrs && !headerSettings) {
        return `Dep${depName}: ${DbmlExporter.formatDepEndpoint(edges[0].upstream)} -> ${DbmlExporter.formatDepEndpoint(edges[0].downstream)}\n`;
      }

      let str = `Dep${depName}${headerSettings} {\n`;
      edges.forEach((edge) => {
        str += `  ${DbmlExporter.formatDepEndpoint(edge.upstream)} -> ${DbmlExporter.formatDepEndpoint(edge.downstream)}\n`;
      });

      if (hasAttrs) {
        str += '\n';
        if (hasNote) str += `  note: ${DbmlExporter.escapeNote(dep.note)}\n`;
        if (hasColor) str += `  color: ${dep.color}\n`;
        customEntries.forEach(([key, value]) => {
          str += `  ${key}: ${DbmlExporter.formatMetadataValue(value)}\n`;
        });
      }

      str += '}\n';
      return str;
    });

    return strArr.length ? strArr.join('\n') : '';
  }

  static exportTableGroups (tableGroupIds: number[], model: NormalizedModel): string {
    const tableGroupStrs = tableGroupIds.map((groupId) => {
      const group = model.tableGroups[groupId];
      const groupSettingStr = DbmlExporter.getTableGroupSettings(group);

      const groupNote = group.note ? `  Note: ${DbmlExporter.escapeNote(group.note)}\n` : '';
      const groupName = DbmlExporter.quote(group.name);

      const tableNames = group.tableIds
        .reduce((result, tableId) => {
          const table = model.tables[tableId];
          const tableSchema = model.schemas[table.schemaId];
          const tableName = `  ${shouldPrintSchema(tableSchema, model) ? `${DbmlExporter.quote(tableSchema.name)}.` : ''}${DbmlExporter.quote(table.name)}`;
          return `${result}${tableName}\n`;
        }, '');

      return `TableGroup ${groupName}${groupSettingStr} {\n${tableNames}${groupNote}}\n`;
    });

    return tableGroupStrs.length ? tableGroupStrs.join('\n') : '';
  }

  static getStickyNoteSettings (note: NormalizedNote): string {
    let settingStr = '';
    if (note.color) {
      settingStr += `color: ${note.color}`;
    }
    return settingStr ? ` [${settingStr}]` : '';
  }

  static exportStickyNotes (model: NormalizedModel): string {
    return reduce(model.notes, (result, note) => {
      const escapedContent = `  ${DbmlExporter.escapeNote(note.content)}`;
      const settingStr = DbmlExporter.getStickyNoteSettings(note);
      const stickyNote = `Note ${addDoubleQuoteIfNeeded(note.name)}${settingStr} {\n${escapedContent}\n}\n`;

      // Add a blank line between note elements
      return result ? `${result}\n${stickyNote}` : stickyNote;
    }, '');
  }

  static exportRecords (model: NormalizedModel): string {
    const { records } = model;
    if (!records || isEmpty(records)) {
      return '';
    }

    // Group records by schemaName and tableName
    const recordGroups = groupBy(Object.values(records), (record) => `${record.schemaName || ''}.${record.tableName}`);

    // Process each group
    const recordStrs = Object.values(recordGroups).map((groupRecords) => {
      const { schemaName, tableName } = groupRecords[0];

      // Build table reference
      const tableRef = schemaName
        ? normalizeQualifiedName(schemaName, tableName)
        : addDoubleQuoteIfNeeded(tableName);

      // Collect all unique columns in order
      const allColumns = [...new Set(groupRecords.flatMap((r) => r.columns))];
      const columnList = allColumns.map(addDoubleQuoteIfNeeded).join(', ');

      // Merge all rows
      const allRows = groupRecords.flatMap((record) => {
        const allColumnIndexes = allColumns.map((col) => record.columns.indexOf(col));
        return record.values.map((row: RecordValue[]) => allColumnIndexes.map((colIdx) => colIdx === -1
          ? { value: null, type: 'expression' }
          : row[colIdx]));
      });

      // Build data rows
      const rowStrs = allRows.map((row) => `  ${row.map(formatTypedValue).join(', ')}`,
      );

      const exampleFlag = groupRecords.some((r) => r.example) ? ' [example]' : '';
      return `Records ${tableRef}(${columnList})${exampleFlag} {\n${rowStrs.join('\n')}\n}\n`;
    });

    return recordStrs.join('\n');
  }

  static formatMetadataValue (entry: CustomMetadataValue): string {
    // A color is a string value too, so switch on the type to write it back unquoted
    if (entry.type === 'string') return DbmlExporter.escapeNote(String(entry.value));
    return String(entry.value);
  }

  static exportMetadata (model: NormalizedModel): string {
    const blocks: string[] = [];
    const database = model.database['1'];

    const buildMetadataBlock = (header: string, metadata: CustomMetadata) => {
      const bodyLines = Object.entries(metadata)
        .map(([key, value]) => `  ${key}: ${DbmlExporter.formatMetadataValue(value)}`)
        .join('\n');
      return `Metadata ${header} {\n${bodyLines}\n}\n`;
    };

    database.schemaIds.forEach((schemaId) => {
      const { tableIds, tableGroupIds } = model.schemas[schemaId];

      tableIds.forEach((tableId) => {
        const table = model.tables[tableId];
        const schema = model.schemas[table.schemaId];
        const schemaPrefix = shouldPrintSchema(schema, model) ? `${DbmlExporter.quote(schema.name)}.` : '';

        if (!isEmpty(table.metadata)) blocks.push(buildMetadataBlock(`Table ${schemaPrefix}${DbmlExporter.quote(table.name)}`, table.metadata));

        table.fieldIds
          .map((fieldId) => model.fields[fieldId])
          .filter((field) => !isEmpty(field.metadata))
          .forEach((field) => blocks.push(buildMetadataBlock(`Column ${schemaPrefix}${DbmlExporter.quote(table.name)}.${DbmlExporter.quote(field.name)}`, field.metadata)));
      });

      tableGroupIds
        .map((tableGroupId) => model.tableGroups[tableGroupId])
        .filter((tableGroup) => !isEmpty(tableGroup.metadata))
        .forEach((tableGroup) => blocks.push(buildMetadataBlock(`TableGroup ${DbmlExporter.quote(tableGroup.name)}`, tableGroup.metadata)));
    });

    Object
      .values(model.notes)
      .filter((note) => !isEmpty(note.metadata))
      .forEach((note) => blocks.push(buildMetadataBlock(`Note ${addDoubleQuoteIfNeeded(note.name)}`, note.metadata)));

    return blocks.join('\n');
  }

  static exportProject (model: NormalizedModel): string {
    const { name, databaseType, note } = model.database['1'];
    if (!name && !databaseType && !note) return '';

    const projectName = name ? ` ${DbmlExporter.quote(name)}` : '';
    const databaseTypeStr = databaseType ? `  database_type: ${DbmlExporter.escapeNote(databaseType)}\n` : '';
    const noteStr = note ? `  Note: ${DbmlExporter.escapeNote(note)}\n` : '';

    return `Project${projectName} {\n${databaseTypeStr}${noteStr}}\n`;
  }

  static export (model: NormalizedModel, options: DbmlExporterOptions): string {
    const elementStrs: string[] = [];
    const database = model.database['1'];
    const { includeRecords } = options;

    const projectStr = DbmlExporter.exportProject(model);
    if (projectStr) elementStrs.push(projectStr);

    database.schemaIds.forEach((schemaId) => {
      const {
        enumIds, tableIds, tableGroupIds, refIds, depIds,
      } = model.schemas[schemaId];

      if (!isEmpty(enumIds)) elementStrs.push(DbmlExporter.exportEnums(enumIds, model));
      if (!isEmpty(tableIds)) elementStrs.push(DbmlExporter.exportTables(tableIds, model));
      if (!isEmpty(tableGroupIds)) elementStrs.push(DbmlExporter.exportTableGroups(tableGroupIds, model));
      if (!isEmpty(refIds)) elementStrs.push(DbmlExporter.exportRefs(refIds, model));
      if (!isEmpty(depIds)) elementStrs.push(DbmlExporter.exportDeps(depIds, model));
    });

    if (!isEmpty(model.notes)) elementStrs.push(DbmlExporter.exportStickyNotes(model));
    if (includeRecords && !isEmpty(model.records)) elementStrs.push(DbmlExporter.exportRecords(model));

    const metadataStr = DbmlExporter.exportMetadata(model);
    if (metadataStr) elementStrs.push(metadataStr);

    // all elements already end with 1 '\n', so join('\n') to separate them with 1 blank line
    return elementStrs.join('\n');
  }
}

export default DbmlExporter;
