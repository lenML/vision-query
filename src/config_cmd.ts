import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'node:fs';
import { homedir } from 'node:os';
import { join, dirname } from 'node:path';
import { cwd, exit } from 'node:process';

function find_config_path(): string {
  const env_path = process.env['VISION_QUERY_CONFIG_PATH'];
  if (env_path != null) { return env_path; }

  const local = join(cwd(), 'vision-query.config.json');
  if (existsSync(local)) { return local; }

  const home = join(homedir(), '.vision-query.config.json');
  if (existsSync(home)) { return home; }

  // default: write to pwd
  return local;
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
      // auto-create intermediate node
      const new_val = next_is_index ? [] : {};
      cur[key] = new_val;
      cur = new_val as Record<string, unknown>;
    } else {
      cur = val as Record<string, unknown>;
    }
  }

  const last_key = keys[keys.length - 1]!;

  if (/^\d+$/.test(last_key)) {
    // shouldn't happen for valid config paths, but handle gracefully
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
  const action = args[0];

  if (action == null || action === 'list' || action === 'ls') {
    const config_path = find_config_path();
    const cfg = existsSync(config_path) ? load_raw_config(config_path) : {};
    console.log(JSON.stringify(cfg, null, 2));
    return;
  }

  if (action === 'get') {
    const path = args[1];
    if (path == null) {
      console.error('Usage: vision-query config get <path>');
      exit(1);
    }
    const config_path = find_config_path();
    const cfg = load_raw_config(config_path);
    const val = get_at_path(cfg, path);
    console.log(format_value(val));
    return;
  }

  if (action === 'set') {
    const path = args[1];
    const raw_value = args.slice(2).join(' ');

    if (path == null || raw_value === '') {
      console.error('Usage: vision-query config set <path> <value>');
      exit(1);
    }

    const value = parse_cli_value(raw_value);
    const config_path = find_config_path();

    // ensure parent dir exists
    const parent_dir = dirname(config_path);
    if (!existsSync(parent_dir)) {
      mkdirSync(parent_dir, { recursive: true });
    }

    const cfg = load_raw_config(config_path);
    set_at_path(cfg, path, value);
    writeFileSync(config_path, JSON.stringify(cfg, null, 2) + '\n');
    console.log(`Set ${path} = ${format_value(value)}`);
    return;
  }

  console.error('Usage: vision-query config <get|set|list> [path] [value]');
  exit(1);
}
