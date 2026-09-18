"use client";

import { useCallback, useState } from "react";
import type { GeoPoint } from "./geo";

export type NearMeStatus = "idle" | "asking" | "ready" | "denied" | "unavailable" | "error";

export function useNearMe(): {
  status: NearMeStatus;
  origin: GeoPoint | null;
  message: string;
  request: () => void;
  clear: () => void;
} {
  const [status, setStatus] = useState<NearMeStatus>("idle");
  const [origin, setOrigin] = useState<GeoPoint | null>(null);
  const [message, setMessage] = useState("");

  const clear = useCallback(function () {
    setStatus("idle");
    setOrigin(null);
    setMessage("");
  }, []);

  const request = useCallback(function () {
    if (typeof navigator === "undefined" || !navigator.geolocation) {
      setStatus("unavailable");
      setOrigin(null);
      setMessage("Location is not available in this browser. Keeping the current sort.");
      return;
    }
    setStatus("asking");
    setMessage("Asking for location…");
    navigator.geolocation.getCurrentPosition(
      function (pos) {
        setOrigin({ lat: pos.coords.latitude, lng: pos.coords.longitude });
        setStatus("ready");
        setMessage("Closest first");
      },
      function (err) {
        setOrigin(null);
        if (err && err.code === 1) {
          setStatus("denied");
          setMessage("Location denied — keeping the current sort.");
          return;
        }
        setStatus("error");
        setMessage("Could not read location — keeping the current sort.");
      },
      { enableHighAccuracy: false, timeout: 8000, maximumAge: 300000 }
    );
  }, []);

  return { status: status, origin: origin, message: message, request: request, clear: clear };
}
