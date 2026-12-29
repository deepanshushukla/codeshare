export type Token = { text: string; tag?: 'com' | 'str' | 'key' | 'num' | 'fn' };

const RX_JS = /(\/\/[^\n]*|\/\*[\s\S]*?(?:\*\/|$))|(`(?:\\[\s\S]|[^`\\])*`?|'(?:\\.|[^'\\\n])*'?|"(?:\\.|[^"\\\n])*"?)|\b(const|let|var|function|return|if|else|for|while|do|new|async|await|try|catch|finally|throw|class|extends|import|export|from|of|in|typeof|instanceof|true|false|null|undefined|this|switch|case|break|continue|default)\b|(\b\d+(?:\.\d+)?\b)|([A-Za-z_$][\w$]*)(?=\s*\()/g;

// Capture group index -> tag (group 0 is the whole match, so this array is
// indexed 1-5 for the regex's 5 capturing groups above, in order: comment,
// string, keyword, number, function-call-position identifier):
const MAP_JS = [0, 'com', 'str', 'key', 'num', 'fn'] as const;

// Same five groups for Python: # comments, strings (with an optional
// f/r/b prefix), keywords, numbers, and identifiers in call position.
const RX_PY = /(#[^\n]*)|((?:\b[fFrRbB]{1,2})?(?:'(?:\\.|[^'\\\n])*'?|"(?:\\.|[^"\\\n])*"?))|\b(def|return|if|elif|else|for|while|in|not|and|or|is|import|from|as|class|with|try|except|finally|raise|lambda|yield|async|await|pass|break|continue|global|nonlocal|True|False|None)\b|(\b\d+(?:\.\d+)?\b)|([A-Za-z_][\w]*)(?=\s*\()/g;

export function tokenizeJs(code: string): Token[] {
  return tokenize(code, RX_JS);
}

export function tokenizePython(code: string): Token[] {
  return tokenize(code, RX_PY);
}

function tokenize(code: string, re: RegExp): Token[] {
  // The regexes are module-level /g instances, so their `lastIndex` carries
  // over between calls -- resetting it here is what makes reusing one
  // instance equivalent to allocating a fresh RegExp on every call.
  // (OrbitVisual's typing loop calls this ~17x/sec.)
  re.lastIndex = 0;
  const out: Token[] = [];
  let last = 0;
  let m: RegExpExecArray | null;

  while ((m = re.exec(code))) {
    if (!m[0]) {
      re.lastIndex++;
      continue;
    }

    // untagged text before this match
    if (m.index > last) {
      out.push({ text: code.slice(last, m.index) });
    }

    // find which capturing group matched
    let g = 1;
    while (m[g] === undefined) {
      g++;
    }

    // the match itself, tagged
    const tag = MAP_JS[g as 1 | 2 | 3 | 4 | 5];
    out.push({ text: m[0], tag });

    last = m.index + m[0].length;
  }

  // trailing untagged text
  if (last < code.length) {
    out.push({ text: code.slice(last) });
  }

  return out;
}
