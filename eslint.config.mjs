import antfu from "@antfu/eslint-config";

// @ts-check
import withNuxt from "./.nuxt/eslint.config.mjs";

export default withNuxt(
  antfu({
    type: "app",
    vue: true,
    typescript: true,
    formatters: true,
    stylistic: {
      indent: 2,
      semi: true,
      quotes: "double",
    },
    ignores: [
      ".pnpm-store/**",
      "**/migrations/*",
      "**/components/ui/*",
      "**/database.types.ts", // Auto-generated Supabase types
      "**/*.md",
    ],
  }),
  {
    files: ["tests/**/*.ts", "tests/**/*.spec.ts", "**/*.test.ts"],
    rules: {
      // Allow 'any' in test files for mocking complex types
      "ts/no-explicit-any": "off",
      // Relax unused variable rules (test fixtures may have unused props)
      "ts/no-unused-vars": ["warn", { argsIgnorePattern: "^_", varsIgnorePattern: "^_" }],
      "unused-imports/no-unused-imports": "warn",
    },
  },
  {
    rules: {
      "vue/max-attributes-per-line": ["error", {
        singleline: {
          max: 2,
        },
        multiline: {
          max: 1,
        },
      }],
      "ts/no-redeclare": "off",
      "ts/consistent-type-definitions": ["error", "type"],
      "no-console": ["warn"],
      "no-alert": "off",
      "antfu/no-top-level-await": ["off"],
      "node/prefer-global/process": ["off"],
      "node/no-process-env": ["off"],
      "perfectionist/sort-imports": ["error", {
        tsconfig: { rootDir: "." },
      }],
      "unicorn/filename-case": ["error", {
        cases: {
          camelCase: true,
          pascalCase: true,
          kebabCase: true,
        },
        ignore: ["README.md", "CLAUDE.md"],
      }],
    },
  },
);
