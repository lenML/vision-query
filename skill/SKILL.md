---
name: vision-query
description: Query images via vision models (Gemini, GLM, OpenAI-compatible). CLI tool for analyzing images with AI vision models, supporting multiple providers, proxy auto-discovery, rate limiting persistence, and configurable presets.
metadata:
  short-description: Query images via Gemini / GLM / OpenAI vision models
---

# vision-query

CLI tool for analyzing images with AI vision models. Supports multiple providers with automatic fallback, SOCKS5/HTTP proxy auto-discovery, persistent rate limiting, and preset modes.

## Quick Start

```bash
# install
npm install -g @lenml/vision-query
# or local
pnpm install && pnpm run build

# configure (creates vision-query.config.json)
vision-query config set models.0.name gemini-2.5-flash-lite
vision-query config set models.0.provider google
vision-query config set models.0.api_key "your-key"

# query an image
vision-query path/to/image.jpg -q "describe this image"
# specify mode
vision-query --mode high path/to/image.jpg
# pin a specific model (no fallback)
vision-query --model gemini-3.1-flash-lite image.jpg -q "hi"
# list available modes
vision-query modes
```

## Configuration

Config discovery: `./vision-query.config.json` > `~/.vision-query.config.json` > `VISION_QUERY_CONFIG_PATH` env.

```json
{
  "proxy": "socks5://127.0.0.1:10808",
  "models": [
    {
      "name": "gemini-3.1-flash-lite",
      "provider": "google",
      "api_key": "...",
      "rpm": 15,
      "tpm": 250000,
      "rpd": 500
    },
    {
      "name": "glm-4.6v-flash",
      "provider": "openai",
      "api_key": "...",
      "base_url": "https://open.bigmodel.cn/api/paas/v4",
      "never_proxy": true,
      "options": {
        "thinking": { "type": "enabled" }
      }
    }
  ]
}
```

### Provider Fields

| Field | Type | Description |
|---|---|---|
| `provider` | `openai` / `google` | Provider type |
| `api_key` | string | API key |
| `base_url` | string | OpenAI-compatible only, custom endpoint |
| `rpm` | number | Requests per minute limit |
| `rpd` | number | Requests per day limit |
| `tpm` | number | Tokens per minute limit |
| `need_proxy` | bool | Force proxy (auto-discover if unset) |
| `never_proxy` | bool | Direct connection only |
| `options` | object | Extra fields passed to API body (e.g. `thinking`) |

## Proxy Auto-Discovery

When `proxy` is not configured:

1. Env vars: `https_proxy` / `http_proxy` / `all_proxy`
2. TCP probe: `127.0.0.1:10808` (SOCKS5), `:7890`, `:7891`
3. Default mode: try direct first, on failure auto-discover and retry

## Caching

Results are cached by image content + query + mode hash in `~/.vision-query.cache.json` (7-day TTL). Use `--no-cache` to bypass.

## Rate Limiting

Request history persisted to `~/.vision-query.events.jsonl` (JSONL, 24h sliding window). Cross-process, auto-prunes stale entries.

## CLI

```
vision-query [options] <paths...>
vision-query config [--global] <get|set|list|path> [path] [value]
vision-query modes
```

| Option | Description |
|---|---|
| `-q, --query <text>` | Query text |
| `--mode <name>` | Mode preset (see `vision-query modes`) |
| `--model <name>` | Pin a specific model, skip fallback |
| `--no-compress` | Disable image compression |
| `--no-transcode` | Disable image transcoding |
| `--no-cache` | Ignore cached results |
