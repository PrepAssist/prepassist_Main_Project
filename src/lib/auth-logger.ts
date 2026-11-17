/**
 * Client-side utility to record user authentication events (Signup, Login, Logout).
 * Strictly records access events only (no general application event telemetry).
 */

export interface AuthLogPayload {
  userId: string;
  email?: string | null;
  phoneNumber?: string | null;
  fullName?: string | null;
  action: 'signup' | 'login' | 'logout';
  method?: 'password' | 'google' | 'admin' | 'system' | 'phone' | 'otp' | 'email-otp';
  metadata?: Record<string, any>;
}

function sanitizeValue(v: any): any {
  if (v instanceof Date) {
    return v.toISOString();
  }
  if (Array.isArray(v)) {
    return v.map((item) => sanitizeValue(item));
  }
  if (v && typeof v === "object" && Object.prototype.toString.call(v) === "[object Object]") {
    const clean: Record<string, any> = {};
    const sensitiveKeys = /password|secret|token|otp|code|pin|credential|auth/i;
    for (const [k, val] of Object.entries(v)) {
      if (sensitiveKeys.test(k)) {
        clean[k] = "[REDACTED]";
      } else {
        clean[k] = sanitizeValue(val);
      }
    }
    return clean;
  }
  return v;
}

function sanitizeMetadata(data?: Record<string, any>): Record<string, any> | undefined {
  if (!data) return undefined;
  return sanitizeValue(data);
}

export async function recordAuthLog(payload: AuthLogPayload): Promise<void> {
  try {
    if (!payload.userId && !payload.email && !payload.phoneNumber) {
      console.warn("[AuthLogger] Skipping log: missing userId, email, and phoneNumber");
      return;
    }

    const sanitizedPayload = {
      ...payload,
      metadata: sanitizeMetadata(payload.metadata),
      timestamp: new Date().toISOString(),
      userAgent: typeof navigator !== "undefined" ? navigator.userAgent : "unknown",
    };

    const body = JSON.stringify(sanitizedPayload);

    // Use sendBeacon if available during logout/page unload, otherwise fetch with keepalive
    if (payload.action === 'logout' && typeof navigator !== "undefined" && navigator.sendBeacon) {
      const blob = new Blob([body], { type: "application/json" });
      navigator.sendBeacon("/api/auth/log", blob);
      return;
    }

    // Non-blocking asynchronous dispatch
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
