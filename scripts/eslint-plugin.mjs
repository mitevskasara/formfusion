import { relative, resolve } from 'node:path';

const DOCUMENTABLE = new Set([
  'FunctionDeclaration',
  'VariableDeclaration',
  'ClassDeclaration',
  'ExportNamedDeclaration',
  'ExportDefaultDeclaration',
  'MethodDefinition',
  'PropertyDefinition',
  'Property',
]);

const FILLER_WORDS = new Set(
  'a an the this that these those it its is are be to of for in on by with and or as from given new value values function hook component helper util utility method returns return get gets set sets'.split(
    ' '
  )
);

const stem = (word) => word.replace(/(ies|es|s|ed|ing)$/, '');

const words = (text) =>
  text
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter(Boolean)
    .map(stem);

const SAME_ROOT_LENGTH = 5;

const sameRoot = (a, b) =>
  a === b ||
  (a.length >= SAME_ROOT_LENGTH &&
    b.length >= SAME_ROOT_LENGTH &&
    a.slice(0, SAME_ROOT_LENGTH) === b.slice(0, SAME_ROOT_LENGTH));

const restates = (description, name) => {
  const nameWords = words(name);
  return words(description)
    .filter((word) => !FILLER_WORDS.has(word) && !FILLER_WORDS.has(`${word}s`))
    .every((word) => nameWords.some((nameWord) => sameRoot(word, nameWord)));
};

const isEmptyCatchBody = (node) =>
  node &&
  node.type === 'BlockStatement' &&
  node.body.length === 0 &&
  node.parent &&
  node.parent.type === 'CatchClause';

const documentedNode = (sourceCode, comment) => {
  const next = sourceCode.getTokenAfter(comment, { includeComments: true });
  if (
    !next ||
    next.type === 'Block' ||
    next.type === 'Line' ||
    next.loc.start.line - comment.loc.end.line > 1
  ) {
    return null;
  }
  let node = sourceCode.getNodeByRangeIndex(next.range[0]);
  while (node && node.range[0] === next.range[0]) {
    if (DOCUMENTABLE.has(node.type)) return node;
    node = node.parent;
  }
  return null;
};

const nameOf = (node) => {
  if (!node) return '';
  switch (node.type) {
    case 'ExportNamedDeclaration':
    case 'ExportDefaultDeclaration':
      return nameOf(node.declaration);
    case 'VariableDeclaration':
      return nameOf(node.declarations[0]);
    case 'VariableDeclarator':
    case 'FunctionDeclaration':
    case 'ClassDeclaration':
    case 'FunctionExpression':
      return node.id ? node.id.name : '';
    case 'MethodDefinition':
    case 'PropertyDefinition':
    case 'Property':
      return node.key.name || String(node.key.value || '');
    default:
      return '';
  }
};

const parseJSDoc = (value) => {
  const lines = value
    .split('\n')
    .map((line) => line.replace(/^\s*\*?\s?/, '').trimEnd());
  const text = lines.join('\n');
  const tagStart = text.search(/^@/m);
  const description = (tagStart === -1 ? text : text.slice(0, tagStart)).trim();
  const params = [];
  const paramPattern =
    /^@param\s+(?:\{[^}]*\}\s+)?\[?([\w$.]+)[^\]\s]*\]?\s*(?:-\s*)?([\s\S]*?)(?=^@|$(?![\s\S]))/gm;
  let match;
  while ((match = paramPattern.exec(text))) {
    params.push({ name: match[1], description: match[2].trim() });
  }
  return { description, params, hasTags: tagStart !== -1 };
};

const FUNCTION_TYPES = new Set([
  'FunctionDeclaration',
  'FunctionExpression',
  'ArrowFunctionExpression',
  'ClassDeclaration',
]);

const declaresFunction = (node) => {
  if (!node) return false;
  if (FUNCTION_TYPES.has(node.type)) return true;
  if (node.type === 'ExportNamedDeclaration') {
    return declaresFunction(node.declaration);
  }
  if (node.type === 'ExportDefaultDeclaration') {
    return declaresFunction(node.declaration);
  }
  if (node.type === 'VariableDeclaration') {
    return node.declarations.some((declarator) =>
      declaresFunction(declarator.init)
    );
  }
  return false;
};

const COMMENTED_OUT_CODE =
  /^(const|let|var|import|export|return|if|else|for|while|function|await|throw)\b|[;{}]$|=>|^[\w$.]+\(.*\);?$/;
const TASK_MARKER = /^(TODO|FIXME|XXX|HACK)\b/i;
const LINT_DIRECTIVE = /^(eslint|global)\b/;

const comments = {
  meta: {
    type: 'suggestion',
    docs: {
      description:
        'Allow JSDoc that adds information the names do not give, and rare one-line comments that explain why',
    },
    messages: {
      blockComment:
        'Use JSDoc (/** … */) on the declaration, or a one-line // comment that explains why. See AGENTS.md → Comments.',
      floatingJSDoc:
        'JSDoc must sit directly above the function, hook, component or constant it documents.',
      emptyJSDoc: 'Empty JSDoc: document behaviour and usage, or remove it.',
      restatesName:
        'This JSDoc only restates the name "{{name}}". Say what it does that the name does not (behaviour, usage, edge cases), or remove it.',
      paramWithoutDescription:
        '@param {{param}} needs a description: what values it accepts, with an example if not every value of its type works.',
      paramRestatesName:
        '@param {{param}} only restates its name. Describe the values it accepts, with an example.',
      useJSDoc:
        'Document a function, hook or component with JSDoc, not a // comment.',
      multiLine:
        'A // comment is one line. A longer explanation belongs in JSDoc on the declaration, AGENTS.md or the commit message.',
      floatingLine:
        'A // comment sits directly above, or at the end of, the line it explains.',
      commentedOutCode: 'Delete commented-out code; git keeps the history.',
      taskMarker: 'Track TODOs in an issue, not in the code.',
      lintDirective:
        'Inline ESLint config is disabled in src/: fix the problem instead of silencing the rule.',
      restatesCode:
        'This comment restates the code. Explain why the line is needed, or remove the comment and make the code clearer.',
    },
    schema: [],
  },
  create(context) {
    const sourceCode = context.sourceCode;
    const report = (comment, messageId, data) =>
      context.report({ loc: comment.loc, messageId, data });

    const checkJSDoc = (comment) => {
      const node = documentedNode(sourceCode, comment);
      if (!node) return report(comment, 'floatingJSDoc');
      const { description, params, hasTags } = parseJSDoc(
        comment.value.slice(1)
      );
      if (!description && !hasTags) return report(comment, 'emptyJSDoc');
      const name = nameOf(node);
      if (description && name && restates(description, name)) {
        report(comment, 'restatesName', { name });
      }
      for (const param of params) {
        if (!param.description) {
          report(comment, 'paramWithoutDescription', { param: param.name });
        } else if (restates(param.description, param.name)) {
          report(comment, 'paramRestatesName', { param: param.name });
        }
      }
    };

    const isLineCommentOn = (token, line) =>
      token && token.type === 'Line' && token.loc.start.line === line;

    const checkLineComment = (comment) => {
      const text = comment.value.trim();
      if (LINT_DIRECTIVE.test(text)) return report(comment, 'lintDirective');
      if (TASK_MARKER.test(text)) return report(comment, 'taskMarker');
      if (COMMENTED_OUT_CODE.test(text)) {
        return report(comment, 'commentedOutCode');
      }
      const before = sourceCode.getTokenBefore(comment, {
        includeComments: true,
      });
      const after = sourceCode.getTokenAfter(comment, {
        includeComments: true,
      });
      const line = comment.loc.start.line;
      if (
        isLineCommentOn(before, line - 1) ||
        isLineCommentOn(after, line + 1)
      ) {
        return report(comment, 'multiLine');
      }
      const trailing = before && before.loc.end.line === line;
      if (!trailing && (!after || after.loc.start.line !== line + 1)) {
        return report(comment, 'floatingLine');
      }
      if (!trailing) {
        const node = documentedNode(sourceCode, comment);
        if (declaresFunction(node)) return report(comment, 'useJSDoc');
      }
      const explainedLine = sourceCode.lines[(trailing ? line : line + 1) - 1];
      if (restates(text, explainedLine.replace(/\/\/.*$/, ''))) {
        report(comment, 'restatesCode');
      }
    };

    const check = (comment) => {
      if (isEmptyCatchBody(sourceCode.getNodeByRangeIndex(comment.range[0]))) {
        return;
      }
      if (comment.type === 'Line') return checkLineComment(comment);
      if (comment.value.startsWith('*')) return checkJSDoc(comment);
      report(comment, 'blockComment');
    };

    return {
      Program() {
        sourceCode.getAllComments().forEach(check);
      },
    };
  },
};

const VALIDATION_MODULE = 'src/utils/validate.js';
const VALUE_FORMATTING_MODULES = new Set([
  VALIDATION_MODULE,
  'src/utils/mask.js',
]);
const STATE_MODULES = /^src\/state\//;
const REGEX_CHECKS = new Set(['test', 'exec', 'match', 'matchAll', 'search']);

const projectPath = (context) =>
  relative(context.cwd, resolve(context.cwd, context.filename)).replace(
    /\\/g,
    '/'
  );

const isRegexLike = (node) =>
  node &&
  ((node.type === 'Literal' && node.regex) ||
    (node.type === 'NewExpression' &&
      node.callee.type === 'Identifier' &&
      node.callee.name === 'RegExp'));

const nativeValidation = {
  meta: {
    type: 'problem',
    docs: {
      description:
        'Keep validation on HTML constraint validation: patterns, validity and setCustomValidity in validate.js',
    },
    messages: {
      customValidity:
        'Set custom validity only in src/utils/validate.js (updateValidity / validateField). See AGENTS.md → Native validation.',
      errorState:
        'Errors reach state only through validateField, from the browser’s validationMessage. Don’t dispatch SET_ERRORS here.',
      regexCheck:
        'Don’t check values with a regex in JS. Add the pattern to src/constants/regex.js and let the browser validate it (pattern attribute, or combine()).',
      noValidate:
        'Never disable native validation: FormFusion is built on it (AGENTS.md → Goals 3).',
    },
    schema: [],
  },
  create(context) {
    const file = projectPath(context);
    const isValidationModule = file === VALIDATION_MODULE;
    const formatsValues = VALUE_FORMATTING_MODULES.has(file);
    return {
      CallExpression(node) {
        const { callee } = node;
        if (callee.type !== 'MemberExpression' || callee.computed) return;
        const method = callee.property.name;
        if (method === 'setCustomValidity' && !isValidationModule) {
          context.report({ node, messageId: 'customValidity' });
        }
        if (
          REGEX_CHECKS.has(method) &&
          !formatsValues &&
          (method === 'test' || method === 'exec'
            ? isRegexLike(callee.object) || callee.object.type === 'Identifier'
            : isRegexLike(node.arguments[0]))
        ) {
          context.report({ node, messageId: 'regexCheck' });
        }
      },
      MemberExpression(node) {
        if (
          !node.computed &&
          node.property.name === 'SET_ERRORS' &&
          !isValidationModule &&
          !STATE_MODULES.test(file)
        ) {
          context.report({ node, messageId: 'errorState' });
        }
      },
      JSXAttribute(node) {
        if (/^novalidate$/i.test(node.name.name)) {
          context.report({ node, messageId: 'noValidate' });
        }
      },
    };
  },
};

export default {
  meta: { name: 'formfusion' },
  rules: { comments, 'native-validation': nativeValidation },
};
