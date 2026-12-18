import { useEffect } from "react";

export function useLongTaskMonitor() {
  useEffect(() => {
    if (import.meta.env.PROD) return;
    if (typeof window === "undefined" || !PerformanceObserver) return;

    try {
      const observer = new PerformanceObserver((list) => {
        for (const entry of list.getEntries()) {
          if (entry.duration > 50) {
            console.warn(`[Perf] Long task: ${entry.duration.toFixed(1)}ms`, entry.name || "");
          }
        }
      });

      observer.observe({ entryTypes: ["longtask"] });
      return () => observer.disconnect();
    } catch {
      // PerformanceObserver not supported or blocked
    }
  }, []);
}
