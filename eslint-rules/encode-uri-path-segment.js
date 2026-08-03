// Package-LOCAL ESLint rule (WEB-SEC-015 / WEB-SEC-023 / WEB-QUAL-015).
//
// Flags a variable interpolated into a URL-shaped template literal that is
// NOT wrapped in `encodeURIComponent(...)`. An unencoded path segment
// containing `/`, `?`, `#`, or `%` can corrupt the intended route or (in the
// worst case) redirect the request to an unintended path — the axios
// `params:` option encodes query-string values on its own, but a value
// interpolated directly into the URL string bypasses that entirely.
//
// Scope: intentionally narrow (src/api/**/*.{ts,tsx} — see eslint.config.js)
// because that's the ONLY layer allowed to build request URLs at all (the
// data-access-class convention: "Routes/components consume the data-access
// class — they never call fetch directly").
//
// Heuristic: a TemplateLiteral whose first quasi starts with `/` is treated
// as a URL. This intentionally does NOT try to distinguish "safe" (UUID)
// identifiers from "unsafe" (free-text slug) ones — see the W10.5 session
// report for why: the codebase already has ~170 unencoded `${orgId}` sites
// that are low-risk-but-inconsistent, which is why this rule ships at `warn`
// rather than `error` (see eslint.config.js comment at the registration
// site) — it flags the whole class rather than trying to be clever about
// which variables "probably" don't need it.
const URL_LIKE = /^\s*\//;

/** @type {import('eslint').Rule.RuleModule} */
const encodeUriPathSegment = {
  meta: {
    type: 'problem',
    docs: {
      description:
        'Require encodeURIComponent(...) around variables interpolated into a URL template literal.',
    },
    schema: [],
    messages: {
      unencoded:
        'Wrap this in encodeURIComponent(...) — an unencoded value interpolated into a URL can contain "/", "?", "#", or "%" and corrupt the intended route.',
    },
  },
  create(context) {
    return {
      TemplateLiteral(node) {
        if (node.expressions.length === 0) return;
        const firstQuasi = node.quasis[0]?.value.raw ?? '';
        if (!URL_LIKE.test(firstQuasi)) return;

        for (const expr of node.expressions) {
          if (isAlreadyEncoded(expr)) continue;
          context.report({ node: expr, messageId: 'unencoded' });
        }
      },
    };
  },
};

function isAlreadyEncoded(expr) {
  return (
    expr.type === 'CallExpression' &&
    expr.callee.type === 'Identifier' &&
    expr.callee.name === 'encodeURIComponent'
  );
}

export default encodeUriPathSegment;
