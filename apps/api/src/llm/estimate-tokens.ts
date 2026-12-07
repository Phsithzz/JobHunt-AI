/**
 * A cautious guess at how many tokens a text costs the model. Thai often costs about one token
 * per two characters, so this over-counts English: the prompt never overflows the context.
 */
export function estimateTokens(text: string): number {
  return Math.ceil(text.length / 2);
}
