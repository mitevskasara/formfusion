import js from '@eslint/js';
import globals from 'globals';
import react from 'eslint-plugin-react';
import reactHooks from 'eslint-plugin-react-hooks';
import formfusion from './scripts/eslint-plugin.mjs';

const es2019Plus = (property, object) => ({
  ...(object && { object }),
  property,
  message:
    'Newer than ES2018: esbuild does not polyfill it (AGENTS.md → Code conventions).',
});

export default [
  {
    linterOptions: { reportUnusedDisableDirectives: 'error' },
  },
  {
    ignores: [
      '.history/**',
      'coverage/**',
      'index.js',
      'index.mjs',
      'node_modules/**',
      'style.css',
    ],
  },
  js.configs.recommended,
  {
    files: ['**/*.{js,jsx,mjs}'],
    languageOptions: {
      ecmaVersion: 'latest',
      sourceType: 'module',
      globals: {
        ...globals.browser,
        ...globals.jest,
        ...globals.node,
      },
      parserOptions: {
        ecmaFeatures: { jsx: true },
      },
    },
    plugins: {
      react,
      'react-hooks': reactHooks,
    },
    settings: {
      react: { version: 'detect' },
    },
    rules: {
      ...react.configs.recommended.rules,
      ...reactHooks.configs.recommended.rules,
      'no-unused-vars': [
        'warn',
        { argsIgnorePattern: '^_', caughtErrorsIgnorePattern: '^_' },
      ],
      'react/prop-types': 'off',
      'react/react-in-jsx-scope': 'off',
    },
  },
  {
    files: ['src/**/*.{js,jsx}'],
    ignores: ['src/__tests__/**'],
    linterOptions: { noInlineConfig: true },
    plugins: { formfusion },
    rules: {
      'formfusion/comments': 'error',
      'formfusion/native-validation': 'error',
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              regex: '^(?!\\.|react$)',
              message:
                'Library code imports only react and relative modules (zero dependencies).',
            },
          ],
        },
      ],
      'no-restricted-properties': [
        'error',
        ...[
          'replaceAll',
          'at',
          'flat',
          'flatMap',
          'matchAll',
          'trimStart',
          'trimEnd',
          'findLast',
          'findLastIndex',
          'toSorted',
          'toReversed',
          'toSpliced',
        ].map((property) => es2019Plus(property)),
        es2019Plus('hasOwn', 'Object'),
        es2019Plus('fromEntries', 'Object'),
        es2019Plus('groupBy', 'Object'),
        es2019Plus('allSettled', 'Promise'),
        es2019Plus('any', 'Promise'),
      ],
      'no-restricted-globals': [
        'error',
        { name: 'globalThis', message: es2019Plus('globalThis').message },
        {
          name: 'structuredClone',
          message: es2019Plus('structuredClone').message,
        },
      ],
      'no-restricted-syntax': [
        'error',
        {
          selector:
            'CallExpression[callee.property.name=/^(setAttribute|removeAttribute|toggleAttribute)$/][arguments.0.value=/^aria-/]',
          message:
            'Render aria-* in JSX from state; never set it on the DOM (AGENTS.md → Accessibility).',
        },
      ],
    },
  },
];
