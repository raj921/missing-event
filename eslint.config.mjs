import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

// Class names that break docs/DESIGN.md, each with the fix.
const designRules = [
  [
    "focus-visible:outline-offset-2",
    "Use focusRing from lib/utils so every control has the same focus ring.",
  ],
  [
    "(^|[\\s:])(bg|text|border|fill|stroke|outline|ring)-((red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose|slate|gray|zinc|neutral|stone)-\\d|\\[#)",
    "Use a color token from globals.css. Raw colors have no dark version.",
  ],
  [
    "(^|[\\s:])text-\\[\\d",
    "Use a type size from docs/DESIGN.md: text-xs, text-sm, text-base, text-xl, text-2xl or text-headline.",
  ],
  [
    "(^|[\\s:])(shadow-(sm|md|lg|xl|2xl)|bg-(gradient|linear|radial)-)",
    "The design has no shadows or gradients. Separate surfaces with bg-card or a 1 px border.",
  ],
];

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  {
    files: ["app/**/*.tsx", "components/**/*.tsx"],
    rules: {
      "no-restricted-syntax": [
        "error",
        ...designRules.flatMap(([pattern, message]) => [
          { selector: `Literal[value=/${pattern}/]`, message },
          { selector: `TemplateElement[value.raw=/${pattern}/]`, message },
        ]),
      ],
    },
  },
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
    ".agents/**",
    ".claude/**",
    ".cursor/**",
    ".devin/**",
    "src/prisma/contract.d.ts",
    "migrations/snapshots/**",
  ]),
]);

export default eslintConfig;
