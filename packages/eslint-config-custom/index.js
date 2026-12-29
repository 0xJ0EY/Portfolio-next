import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTypescript from "eslint-config-next/typescript";
import turbo from "eslint-config-turbo/flat";
import stylistic from "@stylistic/eslint-plugin";
import tseslint from "typescript-eslint";

// Severity:
// - error: conventions the code base already follows, and things that are (nearly) always a bug.
// - warn:  smells that require some thought or refactoring to resolve.

const commaDelimited = { delimiter: "comma", requireLast: false };

function namingConvention(propertyFormats) {
  return ["error",
    { selector: "default", format: ["camelCase"], leadingUnderscore: "allow" },
    // PascalCase is used for components, constants and constructor-like functions, such as Ok() and Err()
    { selector: "variable", format: ["camelCase", "PascalCase", "UPPER_CASE"], leadingUnderscore: "allow" },
    { selector: ["function", "parameter"], format: ["camelCase", "PascalCase"], leadingUnderscore: "allow" },
    // PascalCase is used for component props, css vendor prefixes and key codes
    { selector: ["objectLiteralProperty", "typeProperty"], format: propertyFormats },
    { selector: "typeLike", format: ["PascalCase"] },
    { selector: "enumMember", format: ["PascalCase"] },
    // Names that are decided by someone else, e.g. libraries and http headers
    { selector: "import", format: null },
    { selector: "variable", modifiers: ["destructured"], format: null },
    { selector: ["objectLiteralProperty", "typeProperty"], modifiers: ["requiresQuotes"], format: null }
  ];
}

export default defineConfig([
  globalIgnores([
    "**/.next/**",
    "**/.turbo/**",
    "**/.stryker-tmp/**",
    "**/reports/**",
    "**/next-env.d.ts",
    // Static files and vendored libraries (e.g. js-dos)
    "**/public/**"
  ]),

  nextVitals,
  nextTypescript,
  turbo,

  {
    name: "custom/style",
    plugins: { "@stylistic": stylistic },
    // Quotes, trailing commas and arrow function parentheses are deliberately not enforced,
    // as the code base doesn't have a clear preference for either style.
    rules: {
      "@stylistic/semi": "error",
      "@stylistic/no-extra-semi": "error",
      "@stylistic/member-delimiter-style": ["error", {
        multiline: commaDelimited,
        singleline: commaDelimited
      }],
      "@stylistic/indent": ["error", 2, { SwitchCase: 1 }],
      "@stylistic/no-tabs": "error",
      "@stylistic/no-trailing-spaces": "error",
      "@stylistic/no-multiple-empty-lines": ["error", { max: 2, maxBOF: 0, maxEOF: 0 }],
      "@stylistic/eol-last": "error",
      "@stylistic/brace-style": ["error", "1tbs", { allowSingleLine: true }],
      "@stylistic/arrow-spacing": "error",
      "@stylistic/comma-spacing": "error",
      "@stylistic/keyword-spacing": "error",
      // Spacing and line breaks within curly braces: either everything on one line, or every item on its own line
      "@stylistic/list-style": ["error", {
        overrides: { "[]": "off", "()": "off", "<>": "off" }
      }],
      "@stylistic/space-before-blocks": "error",
      "@stylistic/space-infix-ops": "error",
      "@stylistic/type-annotation-spacing": "error"
    }
  },

  {
    name: "custom/smells",
    rules: {
      "curly": "error",
      "eqeqeq": ["error", "always", { null: "ignore" }],
      "no-var": "error",
      "prefer-const": "error",
      "object-shorthand": "error",
      "no-else-return": "error",
      "no-useless-return": "error",
      "no-self-compare": "error",
      "no-template-curly-in-string": "error",
      "array-callback-return": "error",
      "default-case-last": "error",
      "no-restricted-syntax": ["error", {
        selector: "CallExpression[callee.property.name='splice'][arguments.length=1]",
        message: "splice(index) removes every element from the index onwards. Use splice(index, 1) to remove a single element."
      }],

      "no-console": ["warn", { allow: ["warn", "error"] }],
      "no-duplicate-imports": "warn",

      // The apps use a single page each, so there are no pages to link to
      "@next/next/no-html-link-for-pages": "off",

      // The images are very low resolution, and <Image> makes them noticeably blurry
      "@next/next/no-img-element": "off",

      // Checks that came with the React Compiler, which isn't used (yet)
      "react-hooks/immutability": "warn",
      "react-hooks/purity": "warn",
      "react-hooks/refs": "warn",
      "react-hooks/set-state-in-effect": "warn",
      "react/no-unescaped-entities": "warn"
    }
  },

  {
    name: "custom/typescript",
    files: ["**/*.{ts,tsx}"],
    plugins: { "@typescript-eslint": tseslint.plugin },
    languageOptions: {
      // Required for the rules that use type information, such as no-floating-promises
      parserOptions: { projectService: true }
    },
    rules: {
      "@typescript-eslint/naming-convention": namingConvention(["camelCase", "PascalCase"]),

      "@typescript-eslint/await-thenable": "error",
      "@typescript-eslint/no-array-delete": "error",
      "@typescript-eslint/no-misused-promises": "error",
      "@typescript-eslint/no-unnecessary-type-assertion": "error",
      "@typescript-eslint/only-throw-error": "error",
      "@typescript-eslint/prefer-optional-chain": "error",
      "@typescript-eslint/restrict-plus-operands": "error",
      "@typescript-eslint/no-unused-expressions": ["error", { allowTernary: true, allowShortCircuit: true }],

      "@typescript-eslint/no-explicit-any": "warn",
      "@typescript-eslint/no-floating-promises": "warn",
      "@typescript-eslint/no-non-null-assertion": "warn",
      "@typescript-eslint/no-unused-vars": ["warn", {
        argsIgnorePattern: "^_",
        varsIgnorePattern: "^_",
        caughtErrorsIgnorePattern: "^_",
        destructuredArrayIgnorePattern: "^_"
      }]
    }
  },

  {
    name: "custom/rpc",
    files: ["packages/rpc/**/*.ts"],
    rules: {
      // The properties of the rpc messages represent JSON, which is styled in snake_case
      "@typescript-eslint/naming-convention": namingConvention(["camelCase", "PascalCase", "snake_case"])
    }
  },

  {
    name: "custom/commonjs",
    files: ["**/*.js"],
    ignores: ["packages/eslint-config-custom/**"],
    rules: {
      "@typescript-eslint/no-require-imports": "off"
    }
  }
]);
