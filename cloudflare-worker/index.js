/**
 * Drive Flow Ultra-Fast Cloudflare Worker Edge Proxy, Load Balancer & Caching Engine
 * - Distributes light APIs to Render Primary and heavy file streaming/uploads to Render Heavy
 * - Automatic cross-server failover on 502/503/504 or network errors
 * - Handles CORS preflights in 0ms and caches read-only stats/ping endpoints
 */

export default {
  async fetch(request, env, ctx) {
    const PRIMARY_BACKEND_URL = env.RENDER_BACKEND_URL || "https://drive-flow-rebase.onrender.com";
    const HEAVY_BACKEND_URL = env.RENDER_HEAVY_URL || "https://drive-flow-yqs9.onrender.com";
    const CACHE_TTL_SECONDS = parseInt(env.CACHE_TTL_SECONDS || "300", 10);
    const url = new URL(request.url);

    // Standard CORS Headers for edge responses
    const corsHeaders = {
      "Access-Control-Allow-Origin": request.headers.get("Origin") || "*",
      "Access-Control-Allow-Methods": "GET, HEAD, POST, PUT, PATCH, DELETE, OPTIONS",
      "Access-Control-Allow-Headers": request.headers.get("Access-Control-Request-Headers") || "Content-Type, Authorization, X-Requested-With, Range",
      "Access-Control-Allow-Credentials": "true",
      "Access-Control-Expose-Headers": "Content-Range, Content-Length, Accept-Ranges, X-Served-By",
    };

    // 1. Answer CORS Preflight OPTIONS requests in 0ms directly at Edge (0 Render CPU load)
    if (request.method === "OPTIONS") {
      return new Response(null, {
        status: 204,
        headers: {
          ...corsHeaders,
          "Access-Control-Max-Age": "86400",
        },
      });
    }

    // 2. Cacheable GET Endpoints (Stats & Ping only; bypass edge cache for file previews)
    const isRangeRequest = !!request.headers.get("Range");
    const isBulkDownload = url.pathname.includes("/bulk-download");

    const isCacheableGet =
      request.method === "GET" &&
      !isRangeRequest &&
      !isBulkDownload &&
      !request.headers.get("Authorization") &&
      (url.pathname.startsWith("/api/files/stats") ||
        url.pathname.startsWith("/api/auth/ping"));

    const cache = caches.default;

    if (isCacheableGet) {
      const cacheKey = new Request(url.toString(), { method: "GET" });
      const cachedResponse = await cache.match(cacheKey);
      if (cachedResponse) {
        const responseHeaders = new Headers(cachedResponse.headers);
        responseHeaders.set("X-Cache-Status", "HIT-Cloudflare-PreviewEdge");
        for (const [key, value] of Object.entries(corsHeaders)) {
          responseHeaders.set(key, value);
        }
        return new Response(cachedResponse.body, {
          status: cachedResponse.status,
          headers: responseHeaders,
        });
      }
    }

    // 3. Balanced Load Distribution:
    //    - Heavy streaming/uploads (/download, /bulk-download, /upload) prefer Render Heavy (with Primary failover)
    //    - All other APIs (Auth, Files, AI Chat, Notifications, Users) are 50/50 load-balanced across both backends
    const isHeavyRoute =
      url.pathname.includes("/download") ||
      url.pathname.includes("/bulk-download") ||
      url.pathname.includes("/upload-proxy") ||
      url.pathname.endsWith("/upload");

    const usePrimaryFirst = !isHeavyRoute && Math.random() < 0.5;
    const targets = isHeavyRoute || !usePrimaryFirst
      ? [
          { baseUrl: HEAVY_BACKEND_URL, label: isHeavyRoute ? "Render-Heavy" : "Render-Heavy-LB" },
          { baseUrl: PRIMARY_BACKEND_URL, label: "Render-Primary-Failover" },
        ]
      : [
          { baseUrl: PRIMARY_BACKEND_URL, label: "Render-Primary-LB" },
          { baseUrl: HEAVY_BACKEND_URL, label: "Render-Heavy-Failover" },
        ];

    const hasBody = !["GET", "HEAD"].includes(request.method);
    const retryRequest = hasBody ? request.clone() : null;

    // 4. Proxy request with automatic cross-server failover
    let backendResponse;
    let servedBy = targets[0].label;

    for (let i = 0; i < targets.length; i++) {
      const target = targets[i];
      const backendUrl = new URL(url.pathname + url.search, target.baseUrl);
      const newHeaders = new Headers(request.headers);
      newHeaders.set("Host", backendUrl.host);
      newHeaders.set("X-Forwarded-Host", url.host);
      newHeaders.set("X-Via-Worker", "Cloudflare-DriveFlow-UltraEdge");

      try {
        const reqBody = hasBody ? (i === 0 ? request.body : retryRequest.body) : null;
        backendResponse = await fetch(backendUrl.toString(), {
          method: request.method,
          headers: newHeaders,
          body: reqBody,
          redirect: "follow",
        });

        servedBy = target.label;

        // If response is healthy (not a 502/503/504 gateway/cold-start error), return immediately
        if (![502, 503, 504].includes(backendResponse.status)) {
          break;
        }
      } catch (error) {
        if (i === targets.length - 1) {
          return new Response(
            JSON.stringify({
              error: "Cloudflare Edge Proxy Error",
              message: error.message || "Failed to reach both Render backends",
            }),
            {
              status: 502,
              headers: {
                "Content-Type": "application/json",
                ...corsHeaders,
              },
            }
          );
        }
      }
    }

    // Prepare response headers
    const responseHeaders = new Headers(backendResponse.headers);
    for (const [key, value] of Object.entries(corsHeaders)) {
      responseHeaders.set(key, value);
    }
    responseHeaders.set("X-Cache-Status", "MISS-Passed-To-Render");
    responseHeaders.set("X-Served-By", servedBy);

    // Build Edge Response
    const response = new Response(backendResponse.body, {
      status: backendResponse.status,
      statusText: backendResponse.statusText,
      headers: responseHeaders,
    });

    // If GET & Cacheable, store in Cloudflare Edge Cache
    if (isCacheableGet && backendResponse.status === 200) {
      responseHeaders.set(
        "Cache-Control",
        `public, max-age=${CACHE_TTL_SECONDS}, s-maxage=${CACHE_TTL_SECONDS}, stale-while-revalidate=1800`
      );
      const responseToCache = new Response(response.clone().body, {
        status: response.status,
        headers: responseHeaders,
      });
      ctx.waitUntil(cache.put(new Request(url.toString(), { method: "GET" }), responseToCache));
    }

    return response;
  },

  // 5. Built-in Cloudflare Cron Trigger: Keeps BOTH Render backends warm every 10 minutes
  async scheduled(event, env, ctx) {
    const PRIMARY_BACKEND_URL = env.RENDER_BACKEND_URL || "https://drive-flow-rebase.onrender.com";
    const HEAVY_BACKEND_URL = env.RENDER_HEAVY_URL || "https://drive-flow-yqs9.onrender.com";

    const pingTarget = async (url) => {
      try {
        const res = await fetch(`${url}/api/auth/ping`, {
          method: "GET",
          headers: { "User-Agent": "Cloudflare-DriveFlow-KeepAlive" },
        });
        console.log(`[Cron] ${url} -> ${res.status}`);
      } catch (err) {
        console.error(`[Cron] ${url} failed:`, err.message);
      }
    };

    ctx.waitUntil(
      Promise.allSettled([
        pingTarget(PRIMARY_BACKEND_URL),
        pingTarget(HEAVY_BACKEND_URL),
      ])
    );
  },
};
