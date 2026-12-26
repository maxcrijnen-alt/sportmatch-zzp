// Lokale vervanger van de Resend-API. Verstuurt niets; bewaart alleen in geheugen.
import { createServer } from "node:http";

const port = Number(process.argv[2]);
const messages = [];
const attempts = [];
let failure = null;

createServer(async (request, response) => {
  const url = new URL(request.url, `http://127.0.0.1:${port}`);
  const chunks = [];
  for await (const chunk of request) chunks.push(chunk);
  const body = chunks.length ? JSON.parse(Buffer.concat(chunks).toString()) : null;
  const reply = (status, value) => {
    response.writeHead(status, { "Content-Type": "application/json" });
    response.end(JSON.stringify(value));
  };

  if (request.method === "POST" && url.pathname === "/emails") {
    const key = request.headers["idempotency-key"];
    attempts.push({ to: body.to, key });
    if (request.headers.authorization !== "Bearer test-resend-key") return reply(401, {});
    if (failure) {
      const { status, name, times } = failure;
      if (times) failure = times > 1 ? { ...failure, times: times - 1 } : null;
      return reply(status, { name });
    }
    // Net als Resend: dezelfde sleutel levert geen tweede mail op.
    if (!messages.some((message) => message.key === key)) messages.push({ ...body, key });
    return reply(200, { id: key });
  }
  if (request.method === "PUT" && url.pathname === "/fail-with") {
    failure = body.status ? body : null;
    return reply(200, {});
  }
  if (url.pathname === "/test/messages") {
    const to = url.searchParams.get("to");
    return reply(200, {
      messages: messages.filter((message) => message.to === to),
      attempts: attempts.filter((attempt) => attempt.to === to),
    });
  }
  return reply(200, { ok: true });
}).listen(port, "127.0.0.1");
