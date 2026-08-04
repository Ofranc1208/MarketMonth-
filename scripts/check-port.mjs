/**
 * Exit 0 if the port is free; exit 1 if it is already in use.
 * Does not terminate any existing process.
 *
 * Usage: node scripts/check-port.mjs [port]
 */
import net from "node:net";

const port = Number(process.argv[2] || "3500");
if (!Number.isInteger(port) || port < 1 || port > 65535) {
  console.error(`Invalid port: ${process.argv[2] ?? ""}`);
  process.exit(1);
}

const host = "0.0.0.0";
const server = net.createServer();

server.once("error", (err) => {
  const code = err && typeof err === "object" && "code" in err ? err.code : "";
  if (code === "EADDRINUSE") {
    console.error(
      `Port ${port} is already in use. Refusing to start (no process was terminated).`
    );
    process.exit(1);
  }
  console.error(`Port ${port} check failed:`, err?.message ?? err);
  process.exit(1);
});

server.once("listening", () => {
  server.close(() => {
    console.log(`Port ${port} is available.`);
    process.exit(0);
  });
});

server.listen(port, host);
