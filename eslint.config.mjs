import next from "eslint-config-next";
import nextTs from "eslint-config-next/typescript";

const config = [
  ...next,
  ...nextTs,
  { ignores: [".next/**", ".next-dogfood/**", "node_modules/**", "drizzle/**", "next-env.d.ts"] },
];

export default config;
