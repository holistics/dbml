import Compiler from '@/compiler/index';
import {
  CompileError, CompileErrorCode, CompileWarning, type CompileInfo,
} from '@/core/types/errors';
import type { Filepath } from '@/core/types/filepath';
import { UNHANDLED } from '@/core/types/module';
import { ProgramNode, type SyntaxNode } from '@/core/types/nodes';
import Report from '@/core/types/report';
import type {
  Alias, Database, Dep, DiagramView, Enum,
  ArchGroup, ArchLink, ArchNode, Note, Project, Ref,
  RefEndpoint, SchemaElement, Table,
  TableGroup, TablePartial, TableRecord,
} from '@/core/types/schemaJson';
import { AliasKind } from '@/core/types/schemaJson';
import {
  AliasSymbol, DepMetadata, InjectedColumnSymbol, MetadataKind,
  PartialRefMetadata, ProgramSymbol, RecordsMetadata, RefMetadata, SchemaSymbol,
  SymbolKind, TablePartialSymbol, TableSymbol, UseSymbol,
} from '@/core/types/symbol';
import type { InternedNodeSymbol, NodeMetadata, NodeSymbol } from '@/core/types/symbol';
import { pushExternal, validateDepBlocks } from './utils';
import { archSort } from '@/core/arch';
import type { ElementRef } from '@/core/types/schemaJson';
import { getTokenPosition } from '@/core/utils/interpret';
import { getMultiplicities } from '@/core/types/relation';
import { validatePartialRef } from '../ref/constraint_fixes';
import { validateForeignKeys, validatePrimaryKey, validateUnique } from '../records/utils/constraints';
import type { TableInfo } from '../records/utils/constraints/fk';

export default class ProgramInterpreter {
  private compiler: Compiler;
  private programSymbol: ProgramSymbol;
  private programNode: ProgramNode;
  private filepath: Filepath;
  private errors: CompileError[] = [];
  private warnings: CompileWarning[] = [];
  private infos: CompileInfo[] = [];
  private db: Database;
  // Refs, Deps and Records of the program with their interpreted value, in declaration order
  private interpretedMetadata: { metadata: NodeMetadata; value: SchemaElement | SchemaElement[] }[] = [];

  constructor (compiler: Compiler, symbol: ProgramSymbol, filepath: Filepath) {
    this.compiler = compiler;
    this.programSymbol = symbol;
    this.programNode = symbol.declaration;
    this.filepath = filepath;
    this.db = {
      schemas: [],
      tables: [],
      notes: [],
      refs: [],
      deps: [],
      enums: [],
      tableGroups: [],
      aliases: [],
      tablePartials: [],
      records: [],
      diagramViews: [],
      token: getTokenPosition(this.programNode),
      externals: {
        tables: [],
        enums: [],
        tableGroups: [],
        tablePartials: [],
        notes: [],
      },
    };
  }

  interpret (): Report<SchemaElement | SchemaElement[] | undefined> {
    this.interpretAllSymbols();
    this.interpretMetadata();
    this.interpretAllAliases();
    this.validatePartialRefs();
    this.infos.push(...this.validateRecords());
    this.finishArch();
    return new Report(this.db, this.errors, this.warnings, this.infos);
  }

  // Architecture entries, filled while interpreting and written to `db` at the end
  private arch = {
    nodes: [] as ArchNode[],
    groups: [] as ArchGroup[],
    links: [] as {
      link: ArchLink;
      declaration: SyntaxNode;
    }[],
  };

  private finishArch () {
    const isArch = this.compiler.fileKind(this.filepath) === 'arch';

    // A handle can repeat across roles, so an element is keyed by both
    const keyOf = (handle: string, role: string) => `${role}\u0000${handle}`;
    // The first group to list an element owns it
    const elements = new Set([
      ...this.arch.nodes.map((node) => keyOf(node.alias ?? node.name, node.role)),
      ...this.arch.groups.map((group) => keyOf(group.alias ?? group.name, 'Group')),
      ...this.db.notes.map((note) => keyOf(note.name, 'Note')),
    ]);
    const parent = new Map<string, string>();
    for (const group of this.arch.groups) {
      const key = keyOf(group.alias ?? group.name, 'Group');
      for (const child of group.children) {
        const childKey = keyOf(child.handle, child.role);
        if (elements.has(childKey) && !parent.has(childKey)) parent.set(childKey, key);
      }
    }
    for (const group of this.arch.groups) {
      const key = keyOf(group.alias ?? group.name, 'Group');
      group.children = group.children.filter((child) => parent.get(keyOf(child.handle, child.role)) === key);
    }

    // A repeated link, or a link into its own container, still draws, with a warning
    const seen = new Set<string>();
    for (const { link, declaration } of this.arch.links) {
      const from = keyOf(link.from, link.fromRole);
      const to = keyOf(link.to, link.toRole);
      const key = [
        from,
        to,
      ].sort().join('\u0001');
      if (seen.has(key)) {
        this.warnings.push(new CompileWarning(CompileErrorCode.ARCH_DUPLICATE_LINK, `${link.from} and ${link.to} are already connected`, declaration));
      }
      seen.add(key);
      if (parent.get(from) === to || parent.get(to) === from) {
        this.warnings.push(new CompileWarning(CompileErrorCode.ARCH_NESTED_ENDPOINTS, `${link.from} is already inside ${link.to}`, declaration));
      }
    }

    const entries = {
      nodes: this.arch.nodes,
      groups: this.arch.groups,
      links: this.arch.links.map(({ link }) => link),
    };
    for (const [key, value] of Object.entries(entries) as [keyof typeof entries, never[]][]) {
      if (isArch || value.length) this.db[key] = value;
    }

    const fm = this.compiler.frontMatter(this.filepath);
    if (Object.keys(fm).length) this.db.frontMatter = fm;
    if (isArch) this.db.diagramType = 'arch';
  }

  private interpretAllSymbols () {
    // 1a. Local declarations in source order
    for (const node of this.programSymbol.declaration.declarations) {
      const symbol = this.compiler.nodeSymbol(node).getFiltered(UNHANDLED);
      if (!symbol) continue;
      if (symbol instanceof UseSymbol) continue; // handled below
      const result = this.compiler.interpretSymbol(symbol, this.filepath);
      if (result.hasValue(UNHANDLED)) continue;
      this.errors.push(...result.getErrors());
      this.warnings.push(...result.getWarnings());
      this.infos.push(...result.getInfos());
      const value = result.getValue();
      if (value) this.pushElement(symbol, value);
    }

    // 1b UseSymbols (imports) from schema members
    // The same original symbol may appear in multiple schemas, only interpret each original once
    const interpretedOriginals = new Set<string>();
    const schemas = this.compiler.symbolMembers(this.programSymbol).getFiltered(UNHANDLED) ?? [];

    // Keep track of all encountered schemas while interpreting
    const schemaQueue = schemas.filter((s): s is SchemaSymbol => s instanceof SchemaSymbol);
    while (schemaQueue.length > 0) {
      const schema = schemaQueue.shift()!;
      const members = this.compiler.symbolMembers(schema).getFiltered(UNHANDLED) ?? [];
      for (const member of members) {
        if (member instanceof SchemaSymbol) {
          schemaQueue.push(member);
          continue;
        }
        if (!(member instanceof UseSymbol)) continue;

        // Check if we've already interpreted this
        const originalKey = member.originalSymbol.intern();
        if (interpretedOriginals.has(originalKey)) continue;
        interpretedOriginals.add(originalKey);

        this.interpretUseSymbol(member);
      }
    }
  }

  private interpretUseSymbol (use: UseSymbol) {
    const original = use.originalSymbol;
    const result = this.compiler.interpretSymbol(original, this.filepath);
    if (!result.hasValue(UNHANDLED)) {
      this.errors.push(...result.getErrors());
      this.warnings.push(...result.getWarnings());
      this.infos.push(...result.getInfos());
      const value = result.getValue();
      if (value) this.pushElement(use, importedUnder(value, use));
    }

    const sourceName = original instanceof TableSymbol
      ? original.interpretedName(this.compiler, original.filepath)
      : {
          name: original.name ?? '',
          schema: null,
        };
    const visibleName = original instanceof TableSymbol
      ? original.interpretedName(this.compiler, this.filepath)
      : {
          name: use.name ?? original.name ?? '',
          schema: null,
        };

    const ref: ElementRef = {
      name: sourceName.name,
      schemaName: sourceName.schema,
      filepath: original.filepath,
      visibleNames: [
        {
          schemaName: visibleName.schema,
          name: visibleName.name,
        },
      ],
    };
    pushExternal(this.db, use, ref);
  }

  // Interpret the Refs, Deps, Records and architecture Links applying in the program in declaration order, then run the Program-wide checks and push them
  private interpretMetadata () {
    const metas = this.compiler.symbolMetadata(this.programSymbol)
      .filter((m) => m.isVisibleFrom(this.compiler, this.programSymbol))
      .filter((m) => m.kind === MetadataKind.Ref || m.kind === MetadataKind.Dep || m.kind === MetadataKind.Records || m.kind === MetadataKind.Link);

    // A Table can only have one Records block
    const recordsByTable = new Map<InternedNodeSymbol, RecordsMetadata[]>();
    for (const meta of metas) {
      if (!(meta instanceof RecordsMetadata)) continue;
      const table = meta.table(this.compiler);
      if (!table) continue;
      const key = table.originalSymbol.intern();
      recordsByTable.set(key, [...(recordsByTable.get(key) ?? []), meta]);
    }

    for (const meta of metas) {
      const result = this.compiler.interpretMetadata(meta, this.filepath);
      if (result.hasValue(UNHANDLED)) continue;
      this.errors.push(...result.getErrors());
      this.warnings.push(...result.getWarnings());
      this.infos.push(...result.getInfos());
      const value = result.getValue();

      if (meta instanceof RecordsMetadata) {
        const table = meta.table(this.compiler);
        if (table && (recordsByTable.get(table.originalSymbol.intern())?.length ?? 0) > 1) {
          this.errors.push(new CompileError(
            CompileErrorCode.DUPLICATE_RECORDS_FOR_TABLE,
            `Duplicate Records blocks for the same Table '${table.name ?? ''}' - A Table can only have one Records block`,
            meta.declaration,
          ));
          continue;
        }
      }
      if (value !== undefined) this.interpretedMetadata.push({ metadata: meta, value });
    }

    const seenRefEndpoints = new Set<string>();
    const seenDepEndpoints = new Set<string>();

    for (const { metadata: meta, value } of this.interpretedMetadata) {
      switch (meta.kind) {
        case MetadataKind.Ref: {
          const ref = value as Ref;
          const [
            ep1,
            ep2,
          ] = ref.endpoints ?? [];
          if (ep1 && ep2) {
            const key = [
              ep1.schemaName,
              ep1.tableName,
              ep1.fieldNames.join(','),
              ep2.schemaName,
              ep2.tableName,
              ep2.fieldNames.join(','),
            ].join('|');
            const keyRev = [
              ep2.schemaName,
              ep2.tableName,
              ep2.fieldNames.join(','),
              ep1.schemaName,
              ep1.tableName,
              ep1.fieldNames.join(','),
            ].join('|');
            if (seenRefEndpoints.has(key) || seenRefEndpoints.has(keyRev)) {
              this.errors.push(new CompileError(CompileErrorCode.SAME_ENDPOINT, 'Ref with same endpoints already exists', meta.declaration));
              break;
            }
            seenRefEndpoints.add(key);
          }
          // A Ref with a TablePartial endpoint belongs to the TablePartial, and is applied to every Table injecting it
          const endpointPartials = meta instanceof RefMetadata ? meta.endpointTablePartials(this.compiler) : [];
          if (endpointPartials.length > 1) {
            this.errors.push(new CompileError(CompileErrorCode.UNSUPPORTED, 'A Ref cannot connect two different TablePartials', meta.declaration));
            break;
          }
          if (endpointPartials.length > 0) break;
          this.db.refs.push(ref);
          break;
        }
        case MetadataKind.Dep: {
          const dep = value as Dep;
          // Per-edge nodes aligned with dep.edges, for precise error location
          const edgeNodes = meta instanceof DepMetadata ? meta.edgeExpressions() : [];
          // a -> b and b -> a are distinct (directed), so no reverse key
          let duplicateEdgeIndex = -1;
          (dep.edges ?? []).some((edge, i) => {
            const { upstream: up, downstream: down } = edge;
            const key = [
              up.schemaName,
              up.tableName,
              up.fieldNames.join(','),
              down.schemaName,
              down.tableName,
              down.fieldNames.join(','),
            ].join('|');
            if (seenDepEndpoints.has(key)) {
              duplicateEdgeIndex = i;
              return true;
            }
            seenDepEndpoints.add(key);
            return false;
          });
          if (duplicateEdgeIndex >= 0) {
            // Point at the duplicate edge node, fall back to the whole declaration for inline form
            const errorNode = edgeNodes[duplicateEdgeIndex] ?? meta.declaration;
            this.errors.push(new CompileError(CompileErrorCode.SAME_ENDPOINT, 'Dep with same endpoints already exists', errorNode));
            break;
          }
          const depErrors = validateDepBlocks(dep, meta);
          if (depErrors.length > 0) {
            this.errors.push(...depErrors);
            break;
          }
          this.db.deps.push(dep);
          break;
        }
        case MetadataKind.Records:
          this.db.records.push(value as TableRecord);
          break;
        case MetadataKind.Link:
          this.arch.links.push({
            link: value as ArchLink,
            declaration: meta.declaration,
          });
          break;
        default:
          break;
      }
    }

    // The Program owns its Project
    for (const meta of this.compiler.symbolMetadata(this.programSymbol)) {
      if (meta.kind !== MetadataKind.Project) continue;
      const result = this.compiler.interpretMetadata(meta, this.filepath);
      if (result.hasValue(UNHANDLED)) continue;
      this.errors.push(...result.getErrors());
      this.warnings.push(...result.getWarnings());
      this.infos.push(...result.getInfos());
      const value = result.getValue();
      if (value !== undefined) this.db.project = value as Project;
    }
  }

  private interpretAllAliases () {
    const members = this.compiler.symbolMembers(this.programSymbol).getFiltered(UNHANDLED) ?? [];
    for (const member of members) {
      if (!(member instanceof AliasSymbol) || !member.isKind(SymbolKind.Table)) continue;
      const original = member.originalSymbol;
      const {
        name: tableName, schema: schemaName,
      } = original.interpretedName(this.compiler, this.filepath);
      const alias: Alias = {
        name: member.name,
        kind: AliasKind.Table,
        value: {
          tableName,
          schemaName,
        },
      };
      this.db.aliases.push(alias);
    }
  }

  private validateRecords (): CompileInfo[] {
    const infos: CompileInfo[] = [];
    const fkTableMap = new Map<InternedNodeSymbol, TableInfo>();

    // Seed fkTableMap with ALL visible table symbols (record = undefined)
    const tableSymbols = (this.compiler.symbolMembers(this.programSymbol).getFiltered(UNHANDLED) ?? [])
      .filter((s) => s.isKind(SymbolKind.Table))
      .map((s) => s.originalSymbol);
    for (const original of tableSymbols) {
      const key = original.intern();
      if (!fkTableMap.has(key)) {
        fkTableMap.set(key, {
          tableSymbol: (original as TableSymbol),
          record: undefined,
          recordBlock: original.declaration,
        });
      }
    }

    // Fill in records (already interpreted by their owner tables) and run PK/unique validation
    for (const { metadata: meta, value } of this.interpretedMetadata) {
      if (!(meta instanceof RecordsMetadata)) continue;
      const tableSymbol = meta.table(this.compiler);
      if (!(tableSymbol instanceof TableSymbol)) continue;

      const record = value as TableRecord;

      infos.push(...validatePrimaryKey(this.compiler, tableSymbol, meta.declaration, record));
      infos.push(...validateUnique(this.compiler, tableSymbol, record));

      const key = tableSymbol.originalSymbol.intern();
      const entry = fkTableMap.get(key);
      if (entry) entry.record = record;
      else fkTableMap.set(key, {
        tableSymbol,
        record,
        recordBlock: meta.declaration,
      });
    }

    const partialRefs = this.collectPartialRefs(fkTableMap);
    infos.push(...validateForeignKeys(this.compiler, [
      ...this.db.refs,
      ...partialRefs,
    ], fkTableMap, this.filepath));
    return infos;
  }

  private validatePartialRefs () {
    const partialMetas = this.compiler.symbolMetadata(this.programSymbol)
      .filter((m) => m.isVisibleFrom(this.compiler, this.programSymbol))
      .filter((m): m is PartialRefMetadata => m instanceof PartialRefMetadata);
    for (const meta of partialMetas) {
      this.infos.push(...validatePartialRef(this.compiler, meta));
    }
  }

  private collectPartialRefs (fkTableMap: Map<InternedNodeSymbol, TableInfo>): Ref[] {
    const partialMetas = this.compiler.symbolMetadata(this.programSymbol)
      .filter((m) => m.isVisibleFrom(this.compiler, this.programSymbol))
      .filter((m): m is PartialRefMetadata => m instanceof PartialRefMetadata);

    const refs: Ref[] = [];
    for (const {
      tableSymbol,
    } of fkTableMap.values()) {
      for (const partialSymbol of tableSymbol.resolvedPartials(this.compiler)) {
        for (const meta of partialMetas) {
          const container = meta.leftTablePartial(this.compiler);
          if (container?.originalSymbol !== partialSymbol.originalSymbol) continue;

          const leftColumns = meta.leftColumns(this.compiler);
          const rightTableOrPartial = meta.rightTable(this.compiler);
          const rightColumns = meta.rightColumns(this.compiler);
          const op = meta.op(this.compiler);
          if (!rightTableOrPartial || !op || leftColumns.length === 0 || rightColumns.length === 0) continue;

          // Skip if the column from the partial was not actually injected into this table
          // (e.g., overridden by a column defined earlier in the table)
          const mergedCols = tableSymbol.mergedColumns(this.compiler);
          const anyInjected = leftColumns.some((leftColumn) =>
            mergedCols.some((mergedColumns) => mergedColumns instanceof InjectedColumnSymbol && mergedColumns.declaration === leftColumn.declaration),
          );
          if (!anyInjected) continue;

          const multiplicities = getMultiplicities(op);
          if (!multiplicities) continue;

          // When rightTable is the partial itself (inline self-reference with bare column and no table prefix),
          // resolve it to the concrete table being expanded
          const rightTable = rightTableOrPartial instanceof TablePartialSymbol
            && rightTableOrPartial.originalSymbol === partialSymbol.originalSymbol
            ? tableSymbol
            : rightTableOrPartial;

          const leftName = tableSymbol.interpretedName(this.compiler, this.filepath);
          const rightName = rightTable.interpretedName(this.compiler, this.filepath);

          const ep1: RefEndpoint = {
            schemaName: leftName.schema,
            tableName: leftName.name,
            fieldNames: leftColumns.map((c) => c.name ?? ''),
            relation: multiplicities[0],
            token: getTokenPosition(meta.leftToken()),
          };
          const ep2: RefEndpoint = {
            schemaName: rightName.schema,
            tableName: rightName.name,
            fieldNames: rightColumns.map((c) => c.name ?? ''),
            relation: multiplicities[1],
            token: getTokenPosition(meta.rightToken()),
          };
          refs.push({
            token: getTokenPosition(meta.declaration),
            endpoints: [
              ep1,
              ep2,
            ],
          } as Ref);
        }
      }
    }
    return refs;
  }

  private pushElement (symbol: NodeSymbol, value: SchemaElement | SchemaElement[]) {
    if (Array.isArray(value)) return;
    switch (symbol.kind) {
      case SymbolKind.Element: {
        const sort = archSort(symbol.originalSymbol.declaration!);
        if (sort === 'group') this.arch.groups.push(value as ArchGroup);
        else this.arch.nodes.push(value as ArchNode);
        break;
      }
      case SymbolKind.Table:
        this.db.tables.push(value as Table);
        break;
      case SymbolKind.Enum:
        this.db.enums.push(value as Enum);
        break;
      case SymbolKind.TableGroup:
        this.db.tableGroups.push(value as TableGroup);
        break;
      case SymbolKind.TablePartial:
        this.db.tablePartials.push(value as TablePartial);
        break;
      case SymbolKind.StickyNote:
        this.db.notes.push(value as Note);
        break;
      case SymbolKind.DiagramView:
        this.db.diagramViews.push(value as DiagramView);
        break;
      default: break;
    }
  }
}

// `use { Server api as api2 }`: in this file the element is `api2`, and it still shows the name its own file gave it
function importedUnder (value: SchemaElement | SchemaElement[], use: UseSymbol): SchemaElement | SchemaElement[] {
  if (!use.isKind(SymbolKind.Element) || Array.isArray(value) || use.name === undefined) return value;
  const element = value as ArchNode | ArchGroup;
  return (element.alias ?? element.name) === use.name ? value : { ...element, alias: use.name };
}
