// Erreurs de code seulement : la mise en forme est l'affaire de Prettier. Sans dépendance : « npm run lint » lit ESLint à la volée.
const names = (l) => Object.fromEntries(l.split(' ').map((k) => [k, 'readonly']));
const common = names('AbortController AbortSignal Blob DecompressionStream Headers Response TextDecoder TextEncoder URL URLSearchParams WebSocket clearTimeout console fetch performance queueMicrotask setTimeout structuredClone'); // prettier-ignore
const browser = names('CSS CustomEvent DOMParser DataTransfer Event File FileReader Image MouseEvent Path2D PointerEvent Worker addEventListener caches clients confirm document getComputedStyle history innerHeight innerWidth localStorage location matchMedia navigator print registration removeEventListener requestAnimationFrame self skipWaiting window'); // prettier-ignore
const errors = 'constructor-super for-direction getter-return no-async-promise-executor no-class-assign no-compare-neg-zero no-const-assign no-constant-binary-expression no-debugger no-delete-var no-dupe-args no-dupe-class-members no-dupe-else-if no-dupe-keys no-duplicate-case no-empty-pattern no-eval no-ex-assign no-fallthrough no-func-assign no-global-assign no-implied-eval no-import-assign no-invalid-regexp no-loss-of-precision no-misleading-character-class no-new-func no-obj-calls no-redeclare no-self-assign no-setter-return no-shadow-restricted-names no-sparse-arrays no-this-before-super no-undef no-unexpected-multiline no-unreachable no-unsafe-finally no-unsafe-negation no-unsafe-optional-chaining no-unused-labels no-useless-backreference require-yield use-isnan valid-typeof'; // prettier-ignore

export default [
  // Ce que le projet n'écrit pas, ou fabrique.
  { ignores: ['vendor/', 'data/', 'prix/', '_site/'] },
  {
    files: ['**/*.js', '**/*.mjs'],
    languageOptions: { ecmaVersion: 'latest', sourceType: 'module', globals: common },
    rules: {
      ...Object.fromEntries(errors.split(' ').map((k) => [k, 'error'])),
      'no-unused-vars': ['error', { caughtErrors: 'none', ignoreRestSiblings: true }],
    },
  },
  { files: ['js/*.js', 'sw.js'], languageOptions: { globals: browser } },
  // Du code de Node, dont une partie s'exécute dans la page.
  {
    files: ['scripts/*.mjs', 'serveur/*.mjs', 'test/*.mjs'],
    languageOptions: { globals: { ...browser, ...names('Buffer process setImmediate') } },
  },
];
