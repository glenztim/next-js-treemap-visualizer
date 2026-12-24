import typescriptEslint from "typescript-eslint";

// Covers packages/shared, packages/core and packages/extension.
// packages/webview has its own config (React rules).
export default [{
    ignores: ["**/dist/**", "**/out/**", "fixtures/**", "packages/webview/**"],
}, {
    files: ["**/*.ts"],
    plugins: {
        "@typescript-eslint": typescriptEslint.plugin,
    },
    languageOptions: {
        parser: typescriptEslint.parser,
        ecmaVersion: 2022,
        sourceType: "module",
    },
    rules: {
        "@typescript-eslint/naming-convention": ["warn", {
            selector: "import",
            format: ["camelCase", "PascalCase"],
        }],
        curly: "warn",
        eqeqeq: "warn",
        "no-throw-literal": "warn",
        semi: "warn",
    },
}];
