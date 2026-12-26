import type { NextConfig } from "next";
import path from "node:path";
// Pin Turbopack root to this project (a stray package-lock.json in $HOME otherwise hijacks root detection).
const config: NextConfig = { turbopack: { root: path.resolve(__dirname) } };
export default config;
