/**
 * Client-side utility to record user authentication events (Signup, Login, Logout).
 * Strictly records access events only (no general application event telemetry).
 */

export interface AuthLogPayload {
  userId: string;
  email: string;
  fullName?: string | null;
  action: 'signup' | 'login' | 'logout';
  method?: 'password' | 'google' | 'admin' | 'system';
  metadata?: Record<string, any>;
}

export async function recordAuthLog(payload: AuthLogPayload): Promise<void> {
  try {
    if (!payload.userId && !payload.email) {
      console.warn("[AuthLogger] Skipping log: missing userId and email");
      return;
    }

    const body = JSON.stringify({
      ...payload,
      timestamp: new Date().toISOString(),
      userAgent: typeof navigator !== "undefined" ? navigator.userAgent : "unknown",
    });

    // Use sendBeacon if available during logout/page unload, otherwise fetch with keepalive
    if (payload.action === 'logout' && typeof navigator !== "undefined" && navigator.sendBeacon) {
      const blob = new Blob([body], { type: "application/json" });
      navigator.sendBeacon("/api/auth/log", blob);
      return;
    }

    fetch("/api/auth/log", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body,
      keepalive: true,
    }).catch((err) => {
      console.warn("[AuthLogger] Failed to dispatch auth log:", err);
    });
  } catch (error) {
    console.warn("[AuthLogger] Error recording auth log:", error);
  }
}
