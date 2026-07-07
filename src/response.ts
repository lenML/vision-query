const THINK_RE = /<think>[\s\S]*?<\/think>/g;

/** 去掉 <think>...</think> 块。 */
export function strip_thinking(text: string): string {
  return text.replace(THINK_RE, '').trim();
}

/** 按 dot path 从 parsed JSON 取值。 */
function dig(obj: unknown, path: string): unknown {
  const keys = path.split('.');
  let cur: unknown = obj;

  for (const key of keys) {
    if (cur == null || typeof cur !== 'object') { return undefined; }
    // array index
    if (Array.isArray(cur)) {
      const idx = parseInt(key, 10);
      if (isNaN(idx)) { return undefined; }
      cur = cur[idx];
    } else {
      cur = (cur as Record<string, unknown>)[key];
    }
  }

  return cur;
}

/** 后处理：去 think → 可选 json_extract。 */
export function format_output(raw: string, json_extract?: string): string {
  const cleaned = strip_thinking(raw);

  if (json_extract == null) { return cleaned; }

  try {
    const parsed = JSON.parse(cleaned);
    const extracted = dig(parsed, json_extract);
    return extracted != null ? String(extracted) : cleaned;
  } catch {
    return cleaned;
  }
}
