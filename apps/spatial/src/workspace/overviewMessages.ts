export function overviewMessages<T extends { role: string; text: string }>(messages: readonly T[]) {
  const recent: T[] = [];
  for (let i = messages.length - 1; i >= 0 && recent.length < 4; i--) {
    const message = messages[i]!;
    if ((message.role === "user" || message.role === "assistant") && message.text.trim())
      recent.push(message);
  }
  return recent.reverse();
}
