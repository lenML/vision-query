import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'node:fs';
import { homedir } from 'node:os';
import { join, dirname } from 'node:path';
import { cwd, exit } from 'node:process';

function find_config_path(use_global: boolean): string {
  const env_path = process.env['VISION_QUERY_CONFIG_PATH'];
  if (env_path != null) { return env_path; }

  if (use_global) {
    return join(homedir(), '.vision-query.config.json');
  }

  // local: pwd
  return join(cwd(), 'vision-query.config.json');
}

function load_raw_config(config_path: string): Record<string, unknown> {
  try {
    return JSON.parse(readFileSync(config_path, 'utf-8'));
  } catch {
    return {};
  }
}

function parse_cli_value(value: string): unknown {
  if (value === 'true') { return true; }
  if (value === 'false') { return false; }
  if (value === 'null') { return null; }
  if (/^-?\d+$/.test(value)) { return parseInt(value, 10); }
  if (/^-?\d+\.\d+$/.test(value)) { return parseFloat(value); }
  if (value.startsWith('{') || value.startsWith('[')) {
    try { return JSON.parse(value); }
    catch { return value; }
  }
  return value;
}

function set_at_path(obj: Record<string, unknown>, path: string, value: unknown): void {
  const keys = path.split('.');
  let cur: Record<string, unknown> = obj;

  for (let i = 0; i < keys.length - 1; i++) {
    const key = keys[i]!;
    const next_key = keys[i + 1]!;
    const next_is_index = /^\d+$/.test(next_key);
    const val = cur[key];

    if (val == null) {
      const new_val = next_is_index ? [] : {};
      cur[key] = new_val;
      cur = new_val as Record<string, unknown>;
    } else {
      cur = val as Record<string, unknown>;
    }
  }

  const last_key = keys[keys.length - 1]!;

  if (/^\d+$/.test(last_key)) {
    cur[last_key] = value;
  } else {
    cur[last_key] = value;
  }
}

function get_at_path(obj: Record<string, unknown>, path: string): unknown {
  const keys = path.split('.');
  let cur: unknown = obj;

  for (const key of keys) {
    if (cur == null || typeof cur !== 'object') { return undefined; }
    if (/^\d+$/.test(key)) {
      const arr = cur as unknown[];
      cur = arr[parseInt(key, 10)];
    } else {
      cur = (cur as Record<string, unknown>)[key];
    }
  }

  return cur;
}

function format_value(v: unknown): string {
  if (v === null) { return 'null'; }
  if (v === undefined) { return 'undefined'; }
  if (typeof v === 'string') { return v; }
  return JSON.stringify(v, null, 2);
}

export async function run_config_cmd(args: string[]): Promise<void> {
  // parse --global flag from args
  const global_idx = args.indexOf('--global');
  const use_global = global_idx !== -1;
  const filtered = global_idx !== -1
    ? [...args.slice(0, global_idx), ...args.slice(global_idx + 1)]
    : args;

  const action = filtered[0];
  const config_path = find_config_path(use_global);

  if (action == null || action === 'list' || action === 'ls') {
    const cfg = existsSync(config_path) ? load_raw_config(config_path) : {};
    const label = use_global ? '~/.vision-query.config.json' : './vision-query.config.json';
    console.log(`# ${label}`);
    console.log(JSON.stringify(cfg, null, 2));
    return;
  }

  if (action === 'get') {
    const path = filtered[1];
    if (path == null) {
      console.error('Usage: vision-query config [--global] get <path>');
      exit(1);
    }
    const cfg = load_raw_config(config_path);
    const val = get_at_path(cfg, path);
    console.log(format_value(val));
    return;
  }

  if (action === 'path') {
    console.log(config_path);
    return;
  }

  if (action === 'set') {
    const path = filtered[1];
    const raw_value = filtered.slice(2).join(' ');

    if (path == null || raw_value === '') {
      console.error('Usage: vision-query config [--global] set <path> <value>');
      exit(1);
    }

    const value = parse_cli_value(raw_value);
    const parent_dir = dirname(config_path);

    if (!existsSync(parent_dir)) {
      mkdirSync(parent_dir, { recursive: true });
    }

    const cfg = load_raw_config(config_path);
    set_at_path(cfg, path, value);
    writeFileSync(config_path, JSON.stringify(cfg, null, 2) + '\n');
    const label = use_global ? '~/.vision-query.config.json' : './vision-query.config.json';
    console.log(`[${label}] Set ${path} = ${format_value(value)}`);
    return;
  }

  console.error('Usage: vision-query config [--global] <get|set|list> [path] [value]');
  exit(1);
}
