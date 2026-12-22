import type { Instrumentation } from "next";

/** Every server error during a request is written to the Vercel log with its route and digest. */
export const onRequestError: Instrumentation.onRequestError = async (err, request, context) => {
  const e = err as Error & { digest?: string };
  console.error(
    "[mercury] server",
    JSON.stringify({
      message: e.message,
      digest: e.digest,
      path: request.path,
      method: request.method,
      route: context.routePath,
      kind: context.routeType,
      stack: e.stack?.slice(0, 2000),
    }),
  );
};
