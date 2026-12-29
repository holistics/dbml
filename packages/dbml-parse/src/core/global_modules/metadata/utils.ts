import type Compiler from '@/compiler/index';
import {
  ElementKind, Filepath, FilepathId, SettingName, UNHANDLED,
} from '@/core/types';
import type {
  Column, CustomMetadata, CustomMetadataValue, CustomMetadataValueType, ArchGroup, ArchNode, Dep, Note, Ref, Table, TableGroup, TokenPosition,
} from '@/core/types/schemaJson';
import { ElementDeclarationNode, type SyntaxNode } from '@/core/types/nodes';
import { NodeSymbol, MetadataElementMetadata, NodeMetadata } from '@/core/types/symbol';
import { isElementNode, isExpressionAVariableNode } from '@/core/utils/validate';
import { getOwnedProp } from '@/core/utils/object';
import { getProgramSymbol } from '../utils';

/**
  * The targets named by `node` when it is (part of) the header name of a `Metadata <kind> <name>` block, [] otherwise.
  * 0 = not found or not a header name, 2+ = ambiguous.
  */
export function metadataHeaderTargets (compiler: Compiler, node: SyntaxNode): (NodeSymbol | NodeMetadata)[] {
  if (!isExpressionAVariableNode(node)) return [];

  const metadataNode = node.parentOfKind(ElementDeclarationNode);
  if (!metadataNode || !isElementNode(metadataNode, ElementKind.Metadata)) return [];

  // Only the header target name, not anything inside the body
  if (!metadataNode.name?.containsEq(node)) return [];

  const block = compiler.nodeMetadata(metadataNode).getFiltered(UNHANDLED);
  if (!(block instanceof MetadataElementMetadata)) return [];

  return block.targets(compiler);
}

export type MetadataTarget = Table | TableGroup | Note | Column | Ref | Dep | ArchNode | ArchGroup;

/**
  * Spec for one builtin metadata field (table's note, tablegroup's color, .etc) of an element kind.
  * Used for both the inline settings list and Metadata blocks:
  * - `parse`: Read the field's own value from a source node, `undefined` means the value is invalid
  * - `assign`: Write the parsed value to the element builtin props (e.g. write `table.note` instead of `table.metadata`)
  */
export type MetadataField<T, V> = {
  /** Type of the parsed value, reported when the field is read as a metadata entry */
  type: CustomMetadataValueType;
  /** Parse the source node into the field's value, `undefined` if the node is not a valid value for this field */
  parse (node?: SyntaxNode): V | undefined;
  message: string;

  /** Write the parsed value to the element builtin props (e.g. write to `table.note`) */
  assign (element: Partial<T>, value: V, token: TokenPosition): void;
};

// A per-kind registry: exactly the promotable settings for that kind, each carrying its own parse + assign. K is tightened per kind.
export type MetadataFieldRegistry<T extends MetadataTarget, R extends { [K in SettingName]?: CustomMetadataValue['value'] }> = { [K in keyof R]: MetadataField<T, R[K]> };

/** Get precedence score of files in import tree, lower score means lower precedence */
export function metadataFilePrecedence (compiler: Compiler, root: Filepath): Map<FilepathId, number> {
  const sequence: Filepath[] = [];
  const visited = new Set<FilepathId>();

  const visit = (filepath: Filepath) => {
    const id = filepath.intern();
    if (visited.has(id)) return;
    visited.add(id);
    for (const dep of compiler.fileDependencies(filepath)) visit(dep);
    sequence.push(filepath);
  };

  visit(root);

  const ranks = new Map<FilepathId, number>();
  sequence.forEach((filepath, index) => ranks.set(filepath.intern(), index));
  return ranks;
}

/**
  * Merge every custom-metadata block applying to the target in the current program (in precedence order) to its `metadata` and other builtin (note/headercolor/...) fields
  * NOTE: Only run during interpret phase
  */
export function attachCustomMetadata<T extends MetadataTarget> (
  compiler: Compiler,
  targetElement: Partial<T>,
  targetSymbol: NodeSymbol | NodeMetadata,
  fieldsRegistry: MetadataFieldRegistry<T, any>,
  filepath: Filepath,
) {
  const programSymbol = getProgramSymbol(compiler, filepath);
  if (!programSymbol) return;

  if (!targetSymbol.isVisibleFrom(compiler, programSymbol)) return;

  // symbolMetadata also returns the blocks aimed at the target's members
  const metas = compiler
    .symbolMetadata(targetSymbol)
    .filter((m): m is MetadataElementMetadata => m instanceof MetadataElementMetadata)
    .filter((m) => m.targets(compiler).some((node) => node.intern() === targetSymbol.intern()))
    .filter((m) => m.isVisibleFrom(compiler, programSymbol));

  if (!metas.length) return;

  const precedence = metadataFilePrecedence(compiler, filepath);
  const orderedMetas = [...metas].sort((a, b) => {
    const rankA = precedence.get(a.declaration.filepath.intern()) ?? -1;
    const rankB = precedence.get(b.declaration.filepath.intern()) ?? -1;
    if (rankA !== rankB) return rankA - rankB;
    return a.declaration.start - b.declaration.start;
  });

  const blocks = orderedMetas
    .map((m) => compiler.interpretMetadata(m, filepath).getFiltered(UNHANDLED))
    .filter((v) => !!v) as CustomMetadata[];
  if (!blocks.length) return;

  // Blocks are already parsed against their target kind's fields, so a later block's (valid) entry simply overrides an earlier one
  // This map and `mergedMetadata` are null-prototype: keys are user-written (see `@/core/utils/object`)
  const lowerKeyMap: Record<string, { originalKey: string; entry: CustomMetadataValue }> = Object.create(null);
  for (const block of blocks) {
    for (const [originalKey, entry] of Object.entries(block)) {
      lowerKeyMap[originalKey.toLowerCase()] = { originalKey, entry };
    }
  }

  // Start value is inline metadata (interpreted at element interpreter), then metadata in custom block override keys with same lowercase value
  const mergedMetadata: Record<string, { originalKey: string; entry: CustomMetadataValue }> = Object.create(null);
  for (const [originalKey, entry] of Object.entries<CustomMetadataValue>(targetElement.metadata ?? {})) {
    mergedMetadata[originalKey.toLowerCase()] = { originalKey, entry };
  }

  Object.entries(lowerKeyMap).forEach(([lowerCaseKey, { originalKey, entry }]) => {
    const field = getOwnedProp(fieldsRegistry, lowerCaseKey);
    if (field) field.assign(targetElement, entry.value, entry.token);
    else mergedMetadata[lowerCaseKey] = { originalKey, entry };
  });

  targetElement.metadata = Object.fromEntries(Object.values(mergedMetadata).map((v) => [v.originalKey, v.entry]));
}
