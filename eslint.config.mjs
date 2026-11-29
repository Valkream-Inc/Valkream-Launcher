import js from "@eslint/js";
import { defineConfig, globalIgnores } from "eslint/config";
import globals from "globals";
import tseslint from "typescript-eslint";

export default defineConfig([
  globalIgnores([
    "**/node_modules/**",
    "**/build/**",
    "**/dist/**",
    "**/.tsbuild/**",
    "**/.yarn/**",
    "backend/public/**",
    // Exemples de config copiés tels quels dans un dépôt de jeu : pas du code du launcher
    "doc/**",
  ]),
  {
    files: ["**/*.{ts,tsx,js,mjs}"],
    extends: [js.configs.recommended, tseslint.configs.recommended],
    languageOptions: {
      globals: { ...globals.node, ...globals.browser },
    },
    rules: {
      // `const { champ: _ignoré, ...reste } = objet` est l'idiome pour retirer une clé
      "@typescript-eslint/no-unused-vars": ["error", { ignoreRestSiblings: true }],
    },
  },
  {
    // Les tests simulent des dépendances partielles : `any` y est volontaire
    files: ["**/*.test.{ts,tsx}"],
    rules: { "@typescript-eslint/no-explicit-any": "off" },
  },
]);
