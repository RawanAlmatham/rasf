import type { FormatModule } from './format.ts';
import { json } from './json.ts';
import { markdown } from './markdown.ts';
import { text } from './text.ts';
import { xml } from './xml.ts';
import { yaml } from './yaml.ts';

/** Name of the package. */
export const packageName = '@rasf/formats';

export type {
  ContentRule,
  FieldRule,
  FormatId,
  FormatModule,
  NodeRule,
  NodeTable,
  SyntaxRule,
  TextLike,
} from './format.ts';
// The region model lives in @rasf/core; it is passed on here because every
// user of findRegions needs it.
export type { Block, DirectionMode, Flag, FlagCode, Region, RegionKind } from '@rasf/core';
export { DIRECTION_SCAN_LIMIT, findBlocks, findRegions } from './regions.ts';
export { findFields } from './fields.ts';
export type { Field } from './fields.ts';
export { markdownPreview } from './preview.ts';
export type {
  PreviewElement,
  PreviewNode,
  PreviewOptions,
  PreviewTag,
  PreviewText,
} from './preview.ts';
export { json, markdown, text, xml, yaml };

/** Every format, in the order shown to the user. */
export const formats: readonly FormatModule[] = [json, xml, yaml, markdown, text];

/** The format for a file name, by its ending. Unknown endings are plain text. */
export function formatForFileName(fileName: string): FormatModule {
  const lower = fileName.toLowerCase();
  return formats.find((f) => f.extensions.some((ext) => lower.endsWith(ext))) ?? text;
}
