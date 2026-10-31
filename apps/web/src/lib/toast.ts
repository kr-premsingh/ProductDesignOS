export function showToast(message: string, kind: "success" | "error" = "success") {
  if (typeof window !== "undefined") window.dispatchEvent(new CustomEvent("dooniq:toast", { detail: { message, kind } }));
}