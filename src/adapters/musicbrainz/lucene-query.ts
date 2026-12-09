/** Characters with a meaning in Lucene query syntax (`-M-` would read as "NOT M"). */
const LUCENE_SYNTAX = /[+\-&|!(){}[\]^"~*?:\\/]/g;
/** Upper-case boolean keywords Lucene treats as operators ("I'm NOT Okay"). */
const LUCENE_OPERATORS = /\b(AND|OR|NOT)\b/g;

/**
 * Turns what the user typed into a MusicBrainz search query that matches those words, so syntax
 * characters in names and titles (-M-, Hey!, AC/DC, "Re: Stacks") are searched instead of parsed.
 * MusicBrainz search ignores case, so lowering the operators keeps them as plain words.
 */
export function escapeLuceneQuery(text: string): string {
  return text
    .replace(LUCENE_SYNTAX, "\\$&")
    .replace(LUCENE_OPERATORS, (operator) => operator.toLowerCase());
}
