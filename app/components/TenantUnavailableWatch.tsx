"use client";

import { useEffect, useRef } from "react";
import { usePathname, useRouter } from "next/navigation";
import {
  readSelectTenantError,
  SELECT_TENANT_UNAVAILABLE_PATH,
  shouldRedirectToTenantPicker,
} from "../lib/auth/selectTenantRedirect";

/**
 * One-shot AppShell hook: a same-origin /api/* 403 "Select a tenant"
 * sends the user to the tenant picker. Excludes /api/auth/* and /api/admin/*.
 */
export default function TenantUnavailableWatch() {
  const router = useRouter();
  const pathname = usePathname() || "";
  const redirected = useRef(false);

  useEffect(
    function () {
      if (typeof window === "undefined") return;
      if (pathname.indexOf("/login") === 0) return;
      const original = window.fetch.bind(window);
      window.fetch = function (input: RequestInfo | URL, init?: RequestInit) {
        return original(input, init).then(function (res) {
          if (redirected.current || res.status !== 403) return res;
          const url = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
          return readSelectTenantError(res).then(function (error) {
            if (
              !redirected.current &&
              shouldRedirectToTenantPicker({ url: url, status: res.status, error: error })
            ) {
              redirected.current = true;
              router.replace(SELECT_TENANT_UNAVAILABLE_PATH);
            }
            return res;
          });
        });
      };
      return function () {
        window.fetch = original;
      };
    },
    [router, pathname]
  );

  return null;
}
