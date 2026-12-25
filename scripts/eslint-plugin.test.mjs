import { describe, it } from 'node:test';
import { RuleTester } from 'eslint';
import plugin from './eslint-plugin.mjs';

RuleTester.describe = describe;
RuleTester.it = it;

const ruleTester = new RuleTester({
  languageOptions: { ecmaVersion: 'latest', sourceType: 'module' },
});

ruleTester.run('formfusion/comments', plugin.rules.comments, {
  valid: [
    `/**
      * Subscribes the calling component to one field's error, so typing in
      * other fields never re-renders it.
      *
      * @param {string} name - The field's name attribute, e.g. 'billing.email'.
      */
     export function useFieldError(name) {}`,
    `/** Splits on the first separator only. */
     const split = (value) => value;`,
    `try { run(); } catch (_error) {
       // intentionally empty
     }`,
    `// Safari reports the caret before the inserted character
     const caret = input.selectionStart - 1;`,
    `const offset = height * 2 - gap; // the label overlaps the border by one gap`,
  ],
  invalid: [
    {
      code: `// checks validation
             const checkValidation = () => {};`,
      errors: [{ messageId: 'useJSDoc' }],
    },
    {
      code: `/* the form */ const form = {};`,
      errors: [{ messageId: 'blockComment' }],
    },
    {
      code: `// reset the count
             resetCount();`,
      errors: [{ messageId: 'restatesCode' }],
    },
    {
      code: `// Safari reports the caret
             // before the inserted character
             const caret = input.selectionStart - 1;`,
      errors: [{ messageId: 'multiLine' }, { messageId: 'multiLine' }],
    },
    {
      code: `// the caret is off by one in Safari

             const caret = input.selectionStart - 1;`,
      errors: [{ messageId: 'floatingLine' }],
    },
    {
      code: `// const legacy = parse(value);
             const parsed = value;`,
      errors: [{ messageId: 'commentedOutCode' }],
    },
    {
      code: `// TODO handle paste
             const value = input.value;`,
      errors: [{ messageId: 'taskMarker' }],
    },
    {
      code: `// eslint-disable-next-line no-undef
             run();`,
      errors: [{ messageId: 'lintDirective' }],
    },
    {
      code: `/** Checks the validation. */ const checkValidity = () => {};`,
      errors: [{ messageId: 'restatesName' }],
    },
    {
      code: `/**
              * Merges user messages over the type's defaults.
              *
              * @param type
              * @param validation - the validation
              */
             const resolveValidation = (type, validation) => {};`,
      errors: [
        { messageId: 'paramWithoutDescription' },
        { messageId: 'paramRestatesName' },
      ],
    },
    {
      code: `/** Resets every field to its initial value. */

             const resetForm = () => {};`,
      errors: [{ messageId: 'floatingJSDoc' }],
    },
    {
      code: `/** */ const a = 1;`,
      errors: [{ messageId: 'emptyJSDoc' }],
    },
  ],
});

const jsxRuleTester = new RuleTester({
  languageOptions: {
    ecmaVersion: 'latest',
    sourceType: 'module',
    parserOptions: { ecmaFeatures: { jsx: true } },
  },
});

jsxRuleTester.run(
  'formfusion/native-validation',
  plugin.rules['native-validation'],
  {
    valid: [
      {
        filename: 'src/utils/validate.js',
        code: `target.setCustomValidity(message);
               new RegExp(pattern).test(value);
               dispatch({ type: ACTIONS.SET_ERRORS, payload });`,
      },
      {
        filename: 'src/utils/mask.js',
        code: `const literals = mask.match(/[^#]/g);`,
      },
      {
        filename: 'src/state/reducer/index.js',
        code: `switch (action.type) { case actions.SET_ERRORS: break; }`,
      },
      {
        filename: 'src/components/Form.jsx',
        code: `if (!form.checkValidity()) focusFirstInvalid(form);`,
      },
    ],
    invalid: [
      {
        filename: 'src/components/Input.jsx',
        code: `e.target.setCustomValidity('Too short');`,
        errors: [{ messageId: 'customValidity' }],
      },
      {
        filename: 'src/hooks/useForm.js',
        code: `dispatch({ type: ACTIONS.SET_ERRORS, payload: { email: 'Invalid' } });`,
        errors: [{ messageId: 'errorState' }],
      },
      {
        filename: 'src/components/Input.jsx',
        code: `const valid = /^\\d+$/.test(value);`,
        errors: [{ messageId: 'regexCheck' }],
      },
      {
        filename: 'src/utils/helpers.js',
        code: `const ok = value.match(new RegExp(EMAIL));`,
        errors: [{ messageId: 'regexCheck' }],
      },
      {
        filename: 'src/components/Form.jsx',
        code: `const form = <form noValidate onSubmit={onSubmit} />;`,
        errors: [{ messageId: 'noValidate' }],
      },
    ],
  }
);
