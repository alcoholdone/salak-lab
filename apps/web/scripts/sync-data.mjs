import { cpSync, existsSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const webRoot = path.resolve(here, "..");
const repoData = path.resolve(webRoot, "../../data");
const publicDir = path.join(webRoot, "public");
const targetData = path.join(publicDir, "data");

mkdirSync(publicDir, { recursive: true });
if (existsSync(targetData)) {
  rmSync(targetData, { recursive: true, force: true });
}
if (!existsSync(repoData)) {
  console.error(`Source data directory not found: ${repoData}`);
  process.exit(1);
}
cpSync(repoData, targetData, { recursive: true });
writeFileSync(path.join(publicDir, ".nojekyll"), "", "utf8");
console.log(`Synced data/ -> apps/web/public/data/`);
