const base = String(process.env.WORKER_BASE_URL || "https://ukaz-co-vis-game.tomas-bohm98.workers.dev").replace(/\/+$/, "");
const origin = String(process.env.NETLIFY_ORIGIN || "https://ukazcovis.netlify.app");
let lastError;

for (let attempt = 1; attempt <= 12; attempt++) {
  try {
    const headers = { Origin: origin, Accept: "application/json" };
    const healthResponse = await fetch(`${base}/api/health`, {
      headers,
      signal: AbortSignal.timeout(10_000)
    });
    if (!healthResponse.ok) throw new Error(`Health HTTP ${healthResponse.status}`);
    if (!healthResponse.headers.get("content-type")?.includes("application/json")) {
      throw new Error(`Health endpoint did not return JSON: ${healthResponse.headers.get("content-type")}`);
    }
    if (healthResponse.headers.get("access-control-allow-origin") !== origin) {
      throw new Error("Health endpoint CORS does not allow the published Netlify origin");
    }
    const health = await healthResponse.json();
    if (health.ok !== true || health.service !== "ukaz-co-vis-game" || health.apiVersion !== "1.2.0" || health.engine !== "cloudflare-durable-objects") {
      throw new Error(`Unexpected health payload: ${JSON.stringify(health)}`);
    }

    const readyResponse = await fetch(`${base}/api/health/ready`, {
      headers,
      signal: AbortSignal.timeout(10_000)
    });
    if (!readyResponse.ok) throw new Error(`Readiness HTTP ${readyResponse.status}`);
    if (!readyResponse.headers.get("content-type")?.includes("application/json")) {
      throw new Error("Readiness endpoint did not return JSON");
    }
    if (readyResponse.headers.get("access-control-allow-origin") !== origin) {
      throw new Error("Readiness endpoint CORS does not allow the published Netlify origin");
    }
    const ready = await readyResponse.json();
    if (ready.ok !== true || ready.status !== "ready" || ready.checks?.d1?.status !== "ok" || ready.checks?.durableObjects?.status !== "ok") {
      throw new Error(`Worker dependencies are not ready: ${JSON.stringify(ready)}`);
    }

    const versionResponse = await fetch(`${base}/api/version`, {
      headers,
      signal: AbortSignal.timeout(10_000)
    });
    if (!versionResponse.ok) throw new Error(`Version HTTP ${versionResponse.status}`);
    if (!versionResponse.headers.get("content-type")?.includes("application/json")) {
      throw new Error("Version endpoint did not return JSON");
    }
    if (versionResponse.headers.get("access-control-allow-origin") !== origin) {
      throw new Error("Version endpoint CORS does not allow the published Netlify origin");
    }
    const version = await versionResponse.json();
    if (version.ok !== true || version.apiVersion !== "1.2.0") {
      throw new Error(`Unexpected version payload: ${JSON.stringify(version)}`);
    }

    const preflight = await fetch(`${base}/api/identity`, {
      method: "OPTIONS",
      headers: {
        Origin: origin,
        "Access-Control-Request-Method": "POST",
        "Access-Control-Request-Headers": "content-type,authorization"
      },
      signal: AbortSignal.timeout(10_000)
    });
    if (preflight.status !== 204) throw new Error(`CORS preflight HTTP ${preflight.status}`);
    if (preflight.headers.get("access-control-allow-origin") !== origin) {
      throw new Error("CORS preflight does not allow the published Netlify origin");
    }
    const allowedMethods = (preflight.headers.get("access-control-allow-methods") || "").toUpperCase();
    if (!allowedMethods.split(",").map(value => value.trim()).includes("POST")) {
      throw new Error("CORS preflight does not allow POST");
    }
    const allowedHeaders = (preflight.headers.get("access-control-allow-headers") || "").toLowerCase();
    if (!allowedHeaders.includes("content-type") || !allowedHeaders.includes("authorization")) {
      throw new Error("CORS preflight does not allow Content-Type and Authorization");
    }

    console.log(`Worker healthy: API ${version.apiVersion}; D1 and Durable Objects ready; Netlify CORS preflight passed`);
    process.exit(0);
  } catch (error) {
    lastError = error;
    console.log(`Health check attempt ${attempt}/12 failed: ${error.message}`);
    if (attempt < 12) await new Promise(resolve => setTimeout(resolve, 5_000));
  }
}

throw new Error(`Production Worker health check failed: ${lastError?.message || "unknown error"}`);
