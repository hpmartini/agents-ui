// @ts-check
import js from '@eslint/js';
import reactHooks from 'eslint-plugin-react-hooks';
import globals from 'globals';
import tseslint from 'typescript-eslint';

export default tseslint.config(
  { ignores: ['dist', 'demo/dist', 'node_modules', '.claude'] },
  js.configs.recommended,
  tseslint.configs.recommended,
  {
    files: ['**/*.{ts,tsx}'],
    languageOptions: { globals: { ...globals.browser, ...globals.node } },
    plugins: { 'react-hooks': reactHooks },
    rules: {
      'react-hooks/rules-of-hooks': 'error',
      // Warnung statt Fehler: die Bestandsbefunde zu beheben hieße Effekt-Verhalten ändern
      'react-hooks/exhaustive-deps': 'warn',
      // Hauskonvention: `_name` markiert bewusst ungenutzte Parameter, Destrukturierungs-Reste
      // (`{ revision: _revision, ...rest }`) und Platzhalter in Render-Overrides
      '@typescript-eslint/no-unused-vars': [
        'error',
        {
          argsIgnorePattern: '^_',
          varsIgnorePattern: '^_',
          caughtErrorsIgnorePattern: '^_',
          destructuredArrayIgnorePattern: '^_',
          ignoreRestSiblings: true,
        },
      ],
      // `cond && call()` als Kurzform für Tastatur-Navigation (RepoTree)
      '@typescript-eslint/no-unused-expressions': ['error', { allowShortCircuit: true }],
      // Terminal-Ausgabe wird absichtlich per Regex von Steuerzeichen (\x00-\x1f) bereinigt
      'no-control-regex': 'off',
    },
  }
);
