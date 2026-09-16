export function openAskMike(question: string, opts?: { predict?: boolean }) {
  if (typeof window === "undefined") return;
  window.dispatchEvent(
    new CustomEvent("mcubed:ask-mike", {
      detail: { question: question, predict: !!(opts && opts.predict) },
    })
  );
}
