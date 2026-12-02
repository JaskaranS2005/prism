import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";

const projectRoot = fileURLToPath(new URL("..", import.meta.url));
const npmCommand = process.platform === "win32" ? "npm.cmd" : "npm";
const services = ["@prism/backend", "@prism/frontend"].map((workspace) =>
  spawn(npmCommand, ["run", "dev", "--workspace", workspace], {
    cwd: projectRoot,
    env: process.env,
    stdio: "inherit",
    shell: process.platform === "win32",
  })
);

let stopping = false;

function stop(signal = "SIGTERM") {
  if (stopping) return;
  stopping = true;
  for (const service of services) {
    if (!service.killed) service.kill(signal);
  }
}

for (const service of services) {
  service.on("error", (error) => {
    console.error("Unable to start a development server:", error.message);
    process.exitCode = 1;
    stop();
  });
  service.on("exit", (code) => {
    if (!stopping) {
      process.exitCode = code ?? 1;
      stop();
    }
  });
}

process.on("SIGINT", () => stop("SIGINT"));
process.on("SIGTERM", () => stop("SIGTERM"));
