import { spawn } from "child_process";
import path from "path";
import { fileURLToPath } from "url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const psScript = path.join(__dirname, "deploy-client.ps1");

// Forward all command line arguments to PowerShell deployment script
const args = process.argv.slice(2);
const psArgs = [
  "-ExecutionPolicy",
  "Bypass",
  "-File",
  psScript,
  ...args,
];

console.log("Executing Client Deployment Tooling...");
const child = spawn("powershell.exe", psArgs, { stdio: "inherit" });

child.on("exit", (code) => {
  process.exit(code || 0);
});
