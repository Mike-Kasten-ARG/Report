"use client";

import { useState } from "react";
import { generatePassword } from "../../lib/auth/generatePassword";

async function copyText(value: string) {
  if (!value) return false;
  try {
    await navigator.clipboard.writeText(value);
    return true;
  } catch {
    return false;
  }
}

export default function UserPasswordField(props: {
  id: string;
  value: string;
  onChange: (value: string) => void;
  disabled?: boolean;
}) {
  const [copied, setCopied] = useState(false);

  async function onGenerate() {
    props.onChange(generatePassword());
    setCopied(false);
  }

  async function onCopy() {
    const ok = await copyText(props.value);
    if (ok) {
      setCopied(true);
      window.setTimeout(function () {
        setCopied(false);
      }, 1500);
    }
  }

  return (
    <div className="flex flex-wrap gap-2">
      <input
        id={props.id}
        type="text"
        autoComplete="new-password"
        value={props.value}
        onChange={function (e) {
          props.onChange(e.target.value);
          setCopied(false);
        }}
        disabled={props.disabled}
        className="flex-1 min-w-[12rem] bg-m-dark border border-m-border rounded px-3 py-2 text-sm text-white focus:outline-none focus:border-m-accent disabled:opacity-50"
      />
      <button
        type="button"
        onClick={onGenerate}
        disabled={props.disabled}
        className="shrink-0 px-3 py-2 rounded border border-m-border text-xs text-white hover:border-m-accent disabled:opacity-50"
      >
        Generate password
      </button>
      <button
        type="button"
        onClick={onCopy}
        disabled={props.disabled || !props.value}
        className="shrink-0 px-3 py-2 rounded border border-m-border text-xs text-white hover:border-m-accent disabled:opacity-50"
      >
        {copied ? "Copied" : "Copy"}
      </button>
    </div>
  );
}
