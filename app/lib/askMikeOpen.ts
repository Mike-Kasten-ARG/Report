export function openAskMike(question: string) {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new CustomEvent("mcubed:ask-mike", { detail: { question: question } }));
}
