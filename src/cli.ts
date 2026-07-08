import { Command } from "commander";
import { exit } from "node:process";
import { process_image } from "./image.js";
import { load_config, resolve_mode, list_modes } from "./config.js";
import { create_providers, try_providers } from "./providers/registry.js";
import { run_config_cmd } from "./config_cmd.js";
import { cache_key, cache_get, cache_set } from "./cache.js";

export function create_program(): Command {
  const program = new Command();

  program
    .exitOverride()
    .name('vision-query')
    .description('Query images via vision models')
    .showHelpAfterError(true);

  // config subcommand
  program
    .command('config')
    .description('Manage configuration')
    .option('--global', 'Use global config at ~/.vision-query.config.json')
    .argument('[action]', 'Action: get, set, list (default: list)')
    .argument('[path]', 'Config key path (e.g. proxy, models.0.name)')
    .argument('[value]', 'Value to set')
    .action(async (action, path, value, options, cmd) => {
      const args: string[] = [];
      if (action) args.push(action);
      if (path) args.push(path);
      if (value) args.push(value);
      if (options.global) args.push('--global');
      try {
        await run_config_cmd(args);
      } catch (err) {
        console.error(err instanceof Error ? err.message : String(err));
        exit(1);
      }
    });

  // modes subcommand
  program
    .command('modes')
    .description('List available mode presets')
    .action(() => {
      const modes = list_modes();
      const max_len = Math.max(...modes.map((m) => m.name.length));
      for (const m of modes) {
        console.log(`  ${m.name.padEnd(max_len)}  ${m.desc}`);
      }
    });

  // main command
  program
    .argument('<paths...>', 'Image paths or URLs')
    .option('-q, --query <text>', 'Query text')
    .option('--mode <name>', 'Mode preset (see `vision-query modes`)')
    .option('--model <name>', 'Use a specific model only, skip fallback')
    .option('--no-compress', 'Disable image compression')
    .option('--no-transcode', 'Disable image transcoding')
    .option('--no-cache', 'Ignore cached results')
    .action(async (paths: string[], options: Record<string, unknown>) => {
      try {
        const cfg = load_config();

        const model_name = options['model'] as string | undefined;
        let models = cfg.models;
        if (model_name) {
          models = cfg.models.filter((m) => m.name === model_name);
          if (models.length === 0) {
            throw new Error(`Model "${model_name}" not found in config`);
          }
        }

        const do_resize = options['compress'] === false ? false : (cfg.image?.resize ?? true);
        const do_transcode = options['transcode'] === false ? false : (cfg.image?.transcode ?? true);

        const images = await Promise.all(
          paths.map((p) =>
            process_image(p, {
              resize: do_resize,
              max_size: cfg.image?.max_size,
              max_reduction: cfg.image?.max_reduction,
              transcode: do_transcode,
              format: cfg.image?.format,
            }),
          ),
        );

        const model_mode_name = models[0]?.default_mode;
        const effective_mode_name = (options['mode'] as string | undefined) ?? model_mode_name;
        const mode_cfg = resolve_mode(effective_mode_name, cfg.modes);
        const query = (options['query'] as string | undefined) || mode_cfg.query || '请详细描述这张图片的内容。';

        // cache lookup
        const use_cache = options['cache'] !== false;
        if (use_cache) {
          const ck = cache_key(images, query, effective_mode_name ?? 'default');
          const cached = cache_get(ck);
          if (cached != null) {
            console.log(cached);
            return;
          }
        }

        const providers = create_providers(models, cfg);
        const system_prompt = mode_cfg.system_prompt;
        const response_format = mode_cfg.response_format;
        const json_extract = mode_cfg.json_extract;

        const result = await try_providers(providers, {
          images, query, system_prompt, response_format, json_extract,
        }, model_name != null);

        // cache result
        if (use_cache) {
          const ck = cache_key(images, query, effective_mode_name ?? 'default');
          cache_set(ck, result);
        }

        console.log(result);
      } catch (err) {
        console.error(err instanceof Error ? err.message : String(err));
        exit(1);
      }
    });

  return program;
}
