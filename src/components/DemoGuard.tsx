"use client";

import { useEffect } from "react";
import { toast } from "react-toastify";
import { DEMO_BLOCKED_MESSAGE } from "@/lib/demo";

/**
 * src/components/DemoGuard.tsx
 *
 * Demo accounts get a 403 `{ error, code: "DEMO_BLOCKED" }` from proxy.ts
 * for the few actions that are switched off in the demo (see lib/demo.ts).
 * Some screens show that error themselves (e.g. the Change Password form);
 * many others (icon buttons, background calls) would fail silently.
 *
 * This component wraps window.fetch once, and whenever a response is a 403
 * carrying code DEMO_BLOCKED it shows a toast. The response itself is
 * handed back untouched, so every caller still sees exactly what it saw
 * before — only a toast is added on top.
 *
 * Only 403 responses are ever inspected (via a clone), so normal requests
 * pay nothing. Mounted once in app/layout.tsx, next to <ToastContainer />.
 */

// Same id every time → react-toastify shows ONE toast, not a stack, even
// if several blocked requests fire together.
const TOAST_ID = "demo-blocked";

// Marks our wrapper so a double mount (React Strict Mode in dev) can never
// wrap it twice.
const PATCHED = "__demoGuardPatched";

type PatchedFetch = typeof fetch & { [PATCHED]?: true };

export default function DemoGuard() {
  useEffect(() => {
    const current = window.fetch as PatchedFetch;
    if (current[PATCHED]) return;

    const original = window.fetch;

    const wrapped: PatchedFetch = async (...args: Parameters<typeof fetch>) => {
      const response = await original.apply(window, args);

      if (response.status === 403) {
        // Read a clone: the body of the original must stay unread for the caller.
        response
          .clone()
          .json()
          .then((body: unknown) => {
            const data = body as { code?: unknown; error?: unknown } | null;
            if (data && data.code === "DEMO_BLOCKED") {
              const message =
                typeof data.error === "string" && data.error
                  ? data.error
                  : DEMO_BLOCKED_MESSAGE;
              toast.warn(message, { toastId: TOAST_ID });
            }
          })
          .catch(() => {
            // Not JSON (some other 403) — not ours, ignore.
          });
      }

      return response;
    };
    wrapped[PATCHED] = true;

    window.fetch = wrapped;
    return () => {
      // Put things back only if nobody wrapped on top of us in the meantime.
      if (window.fetch === wrapped) window.fetch = original;
    };
  }, []);

  return null;
}