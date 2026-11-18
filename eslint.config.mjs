import next from "eslint-config-next";
import nextTs from "eslint-config-next/typescript";

// Raw colours and px sizes live only in src/app/globals.css (issue 07). In class names, that means
// no arbitrary values like `bg-[#fff]` or `w-[12px]`.
const RAW_VALUE = "\\[(#|rgb|hsl|\\d+(\\.\\d+)?px)";

const config = [
  ...next,
  ...nextTs,
  {
    files: ["src/**/*.tsx"],
    rules: {
      "react/forbid-dom-props": ["error", { forbid: [{ propName: "style", message: "Use tokens and shared components (src/ui/components), not inline styles." }] }],
      "no-restricted-syntax": [
        "error",
        { selector: `Literal[value=/${RAW_VALUE}/]`, message: "Use a design token, not a raw colour or px value." },
        { selector: `TemplateElement[value.raw=/${RAW_VALUE}/]`, message: "Use a design token, not a raw colour or px value." },
      ],
    },
  },
  { ignores: [".next/**", ".next-dogfood/**", "node_modules/**", "drizzle/**", "next-env.d.ts"] },
];

export default config;
