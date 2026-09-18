export type OpenAskMikeOpts = { predict?: boolean; saved?: boolean; prepContext?: unknown };

export function openAskMike(question: string, opts?: OpenAskMikeOpts) {
  if (typeof window === "undefined") return;
  window.dispatchEvent(
    new CustomEvent("mcubed:ask-mike", {
      detail: {
        question: question,
        predict: !!(opts && opts.predict),
        saved: !!(opts && opts.saved),
        prepContext: opts && opts.prepContext ? opts.prepContext : null,
      },
    })
  );
}
