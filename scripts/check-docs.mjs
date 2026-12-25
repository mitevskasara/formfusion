import { execFileSync } from 'node:child_process';

const DOCS_REPO = 'mitevskasara/formfusion-docs';

const PUBLIC_SURFACE = [
  /^index\.d\.ts$/,
  /^src\/index\.js$/,
  /^README\.md$/,
  /^src\/constants\/(regex|types|patterns|validity|nativeTypes|hidden)\.js$/,
];

const DOCS_PAGES = [
  [/^src\/components\/Form\.jsx$/, 'src/data/form.json'],
  [
    /^src\/components\/Input\.jsx$|^src\/utils\/validationProps\.js$/,
    'src/data/input.json',
  ],
  [/^src\/components\/Textarea\.jsx$/, 'src/data/textarea.json'],
  [
    /^src\/components\/Select\.jsx$/,
    'no page yet: add src/data/select.json, a route and a navigation entry',
  ],
  [
    /^src\/hooks\/useForm\.js$/,
    'src/data/useform.json (options), src/data/config.json (returned object)',
  ],
  [
    /^src\/hooks\/useFormState\.js$/,
    'no page yet: add it to the useForm page or a new page',
  ],
  [/^src\/utils\/useConnect\.js$/, 'src/data/connect.json'],
  [
    /^src\/constants\/(regex|types|nativeTypes|hidden)\.js$/,
    'src/constants/types.ts, src/pages/docs/api/validation.tsx',
  ],
  [
    /^src\/constants\/patterns\.js$|^src\/utils\/combine\.js$/,
    'src/constants/patterns.ts, src/pages/docs/api/validation.tsx',
  ],
  [/^src\/constants\/validity\.js$/, 'src/pages/docs/api/validation.tsx'],
  [/^src\/utils\/mask\.js$/, 'src/pages/docs/api/masking.tsx'],
  [
    /^src\/index\.js$/,
    'src/constants/navigation.ts and src/constants/routes.ts for a new export',
  ],
  [/^index\.d\.ts$|^README\.md$/, 'the page of each changed API'],
];

const FEATURE_OR_BREAKING = /^(feat(\([^)]*\))?!?|\w+(\([^)]*\))?!):/;
const DOCS_LINE = new RegExp(
  `^Docs:\\s*(?:https://github\\.com/${DOCS_REPO.replace('/', '\\/')}/pull/(\\d+)|not needed\\b[\\s,:;.-]*(\\S.{9,}))`,
  'mi'
);

const git = (...args) => execFileSync('git', args, { encoding: 'utf8' }).trim();

const docsImpact = (base, head) => {
  const files = git('diff', '--name-only', `${base}...${head}`)
    .split('\n')
    .filter(Boolean);
  const messages = git(
    'log',
    '--no-merges',
    '--format=%B%x00',
    `${base}..${head}`
  )
    .split('\0')
    .map((message) => message.trim())
    .filter(Boolean);

  const reasons = [
    ...messages
      .filter(
        (message) =>
          FEATURE_OR_BREAKING.test(message) ||
          /^BREAKING CHANGE:/m.test(message)
      )
      .map((message) => `commit "${message.split('\n')[0]}"`),
    ...files
      .filter((file) => PUBLIC_SURFACE.some((pattern) => pattern.test(file)))
      .map((file) => `public surface changed: ${file}`),
  ];
  const pages = [
    ...new Set(
      files.flatMap((file) =>
        DOCS_PAGES.filter(([pattern]) => pattern.test(file)).map(
          ([, page]) => `${file} → ${page}`
        )
      )
    ),
  ];
  return { reasons, pages };
};

const printImpact = ({ reasons, pages }) => {
  if (reasons.length === 0) {
    console.log('No docs update required by this change.');
  } else {
    console.log(
      `This change needs a docs decision (${DOCS_REPO}):\n${reasons.map((reason) => `  - ${reason}`).join('\n')}`
    );
  }
  if (pages.length > 0) {
    console.log(
      `\nDocs pages this change may affect:\n${pages.map((page) => `  - ${page}`).join('\n')}`
    );
  }
};

const fetchDocsPull = async (number) => {
  const headers = { Accept: 'application/vnd.github+json' };
  if (process.env.GITHUB_TOKEN) {
    headers.Authorization = `Bearer ${process.env.GITHUB_TOKEN}`;
  }
  const response = await fetch(
    `https://api.github.com/repos/${DOCS_REPO}/pulls/${number}`,
    { headers }
  );
  return response.ok ? response.json() : null;
};

const checkPullRequest = async () => {
  const { BASE_SHA, HEAD_SHA, PR_BODY = '' } = process.env;
  const impact = docsImpact(BASE_SHA, HEAD_SHA);
  printImpact(impact);
  if (impact.reasons.length === 0) return [];

  const body = PR_BODY.replace(/<!--[\s\S]*?-->/g, '');
  const match = body.match(DOCS_LINE);
  if (!match) {
    return [
      `Add a "Docs:" line to the PR description: "Docs: https://github.com/${DOCS_REPO}/pull/<number>", or "Docs: not needed, <why>" (at least 10 characters).`,
    ];
  }
  if (!match[1]) return [];

  const pull = await fetchDocsPull(match[1]);
  if (!pull) return [`${DOCS_REPO}#${match[1]} does not exist.`];
  if (pull.state === 'closed' && !pull.merged_at) {
    return [`${DOCS_REPO}#${match[1]} was closed without merging.`];
  }
  console.log(
    `\nDocs: ${pull.html_url} (${pull.merged_at ? 'merged' : 'open'})`
  );
  return [];
};

const [command, base = 'origin/main', head = 'HEAD'] = process.argv.slice(2);

if (command === 'impact') {
  printImpact(docsImpact(base, head));
} else if (command === 'pr') {
  const problems = await checkPullRequest();
  if (problems.length > 0) {
    console.error(`\n${problems.map((problem) => `✖ ${problem}`).join('\n')}`);
    console.error('See AGENTS.md → Documentation.');
    process.exit(1);
  }
} else {
  console.error('Usage: node scripts/check-docs.mjs <impact [base] [head]|pr>');
  process.exit(1);
}
