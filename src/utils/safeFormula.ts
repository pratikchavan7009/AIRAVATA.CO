export interface FormulaVars {
  A?: number;
  B?: number;
  C?: number;
  D?: number;
  E?: number;
  F?: number;
  H?: number;
  N?: number;
  d?: number;
}

type TokenType = 'NUMBER' | 'IDENT' | 'OP' | 'LPAREN' | 'RPAREN' | 'EOF';

interface Token {
  type: TokenType;
  value: string;
}

const ALLOWED_VARS = new Set(['A', 'B', 'C', 'D', 'E', 'F', 'H', 'N', 'd']);

function tokenize(expression: string): Token[] {
  const tokens: Token[] = [];
  let i = 0;
  const len = expression.length;

  while (i < len) {
    const ch = expression[i];
    if (ch === ' ' || ch === '\t' || ch === '\n' || ch === '\r') {
      i++;
      continue;
    }

    if ((ch >= '0' && ch <= '9') || ch === '.') {
      let numStr = '';
      let dotCount = 0;
      while (
        i < len &&
        ((expression[i] >= '0' && expression[i] <= '9') || expression[i] === '.')
      ) {
        if (expression[i] === '.') dotCount++;
        if (dotCount > 1) {
          throw new Error(`Invalid number literal near "${numStr}."`);
        }
        numStr += expression[i];
        i++;
      }
      tokens.push({ type: 'NUMBER', value: numStr });
      continue;
    }

    if ((ch >= 'A' && ch <= 'Z') || (ch >= 'a' && ch <= 'z')) {
      let ident = '';
      while (
        i < len &&
        ((expression[i] >= 'A' && expression[i] <= 'Z') ||
          (expression[i] >= 'a' && expression[i] <= 'z'))
      ) {
        ident += expression[i];
        i++;
      }
      if (!ALLOWED_VARS.has(ident)) {
        throw new Error(
          `Unknown variable "${ident}". Allowed variables: A, B, C, D, E, F, H, N, d`
        );
      }
      tokens.push({ type: 'IDENT', value: ident });
      continue;
    }

    if (ch === '+' || ch === '-' || ch === '*' || ch === '/') {
      tokens.push({ type: 'OP', value: ch });
      i++;
      continue;
    }

    if (ch === '(') {
      tokens.push({ type: 'LPAREN', value: '(' });
      i++;
      continue;
    }

    if (ch === ')') {
      tokens.push({ type: 'RPAREN', value: ')' });
      i++;
      continue;
    }

    throw new Error(`Unsupported character "${ch}" in formula`);
  }

  tokens.push({ type: 'EOF', value: '' });
  return tokens;
}

class RecursiveDescentParser {
  private tokens: Token[];
  private pos = 0;
  private vars: FormulaVars;

  constructor(tokens: Token[], vars: FormulaVars) {
    this.tokens = tokens;
    this.vars = vars;
  }

  private peek(): Token {
    return this.tokens[this.pos] || { type: 'EOF', value: '' };
  }

  private consume(): Token {
    const tok = this.peek();
    this.pos++;
    return tok;
  }

  parse(): number {
    if (this.peek().type === 'EOF') return 0;
    const val = this.parseExpression();
    if (this.peek().type !== 'EOF') {
      throw new Error(`Unexpected token "${this.peek().value}"`);
    }
    return Number.isFinite(val) ? val : 0;
  }

  // Expression := Term ( ('+' | '-') Term )*
  private parseExpression(): number {
    let left = this.parseTerm();
    while (
      this.peek().type === 'OP' &&
      (this.peek().value === '+' || this.peek().value === '-')
    ) {
      const op = this.consume().value;
      const right = this.parseTerm();
      left = op === '+' ? left + right : left - right;
    }
    return left;
  }

  // Term := Unary ( ('*' | '/') Unary )*
  private parseTerm(): number {
    let left = this.parseUnary();
    while (
      this.peek().type === 'OP' &&
      (this.peek().value === '*' || this.peek().value === '/')
    ) {
      const op = this.consume().value;
      const right = this.parseUnary();
      if (op === '*') {
        left = left * right;
      } else {
        left = right === 0 ? 0 : left / right;
      }
    }
    return left;
  }

  // Unary := ('+' | '-') Unary | Primary
  private parseUnary(): number {
    if (
      this.peek().type === 'OP' &&
      (this.peek().value === '+' || this.peek().value === '-')
    ) {
      const op = this.consume().value;
      const val = this.parseUnary();
      return op === '-' ? -val : val;
    }
    return this.parsePrimary();
  }

  // Primary := NUMBER | IDENT | '(' Expression ')'
  private parsePrimary(): number {
    const tok = this.peek();
    if (tok.type === 'NUMBER') {
      this.consume();
      const parsed = Number(tok.value);
      if (!Number.isFinite(parsed)) {
        throw new Error(`Invalid number "${tok.value}"`);
      }
      return parsed;
    }

    if (tok.type === 'IDENT') {
      this.consume();
      const key = tok.value as keyof FormulaVars;
      const rawVal = this.vars[key];
      return typeof rawVal === 'number' && Number.isFinite(rawVal) ? rawVal : 0;
    }

    if (tok.type === 'LPAREN') {
      this.consume();
      const inner = this.parseExpression();
      if (this.peek().type !== 'RPAREN') {
        throw new Error('Missing closing parenthesis ")"');
      }
      this.consume();
      return inner;
    }

    throw new Error(
      tok.type === 'EOF'
        ? 'Unexpected end of formula'
        : `Unexpected token "${tok.value}"`
    );
  }
}

export function evaluateSafeFormula(
  expression: string,
  vars: FormulaVars
): number {
  const trimmed = (expression || '').trim();
  if (!trimmed) return 0;
  try {
    const tokens = tokenize(trimmed);
    const parser = new RecursiveDescentParser(tokens, vars);
    return parser.parse();
  } catch {
    return 0;
  }
}

export function validateSafeFormula(expression: string): {
  valid: boolean;
  error?: string;
} {
  const trimmed = (expression || '').trim();
  if (!trimmed) {
    return { valid: false, error: 'Formula cannot be empty.' };
  }
  try {
    const tokens = tokenize(trimmed);
    const parser = new RecursiveDescentParser(tokens, {
      A: 1000,
      B: 500,
      C: 300,
      D: 400,
      E: 200,
      F: 200,
      H: 100,
      N: 2,
      d: 12,
    });
    parser.parse();
    return { valid: true };
  } catch (err) {
    return {
      valid: false,
      error: err instanceof Error ? err.message : 'Invalid formula syntax.',
    };
  }
}

/**
 * Translates a validated math formula (e.g. "2*(A+B) + 2*H") into an Excel formula
 * referencing cell addresses (e.g. "2*(K10+L10)+2*Q10") without eval or regex pitfalls.
 */
export function compileFormulaToExcel(
  expression: string,
  varCellMap: Partial<Record<keyof FormulaVars, string>>
): string {
  const trimmed = (expression || '').trim();
  if (!trimmed) return '0';
  try {
    const tokens = tokenize(trimmed);
    // Validate AST first
    new RecursiveDescentParser(tokens, {
      A: 1,
      B: 1,
      C: 1,
      D: 1,
      E: 1,
      F: 1,
      H: 1,
      N: 1,
      d: 1,
    }).parse();

    return tokens
      .filter((t) => t.type !== 'EOF')
      .map((t) => {
        if (t.type === 'IDENT') {
          const key = t.value as keyof FormulaVars;
          return varCellMap[key] || '0';
        }
        return t.value;
      })
      .join('');
  } catch {
    return '0';
  }
}
