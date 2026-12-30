import { LiteralNode, PrefixExpressionNode, PrimaryExpressionNode } from '@/core/types/nodes';

export function getNumberTextFromExpression (node: PrimaryExpressionNode | PrefixExpressionNode): string {
  if (node instanceof PrefixExpressionNode) {
    return `${node.op?.value}${getNumberTextFromExpression(node.expression!)}`;
  }
  return (node.expression as LiteralNode).literal!.value;
}

// The digits of a number without its sign, point, exponent and outer zeros
function getSignificantDigits (text: string): string {
  return text.toLowerCase().split('e')[0].replace(/[^\d]/g, '').replace(/^0+|0+$/g, '');
}

// Returns the number as text if a JS number would round it, e.g. 9223372036854775807
export function extractNumber (node: PrefixExpressionNode | PrimaryExpressionNode): number | string {
  if (node instanceof PrefixExpressionNode) {
    const value = extractNumber(node.expression!);
    if (node.op?.value !== '-') return value;
    if (typeof value === 'number') return -value;
    return value.startsWith('-') ? value.slice(1) : `-${value}`;
  }
  const text = (node.expression as LiteralNode).literal!.value;
  const value = Number.parseFloat(text);
  return getSignificantDigits(String(value)) === getSignificantDigits(text) ? value : text;
}
