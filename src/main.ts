import 'dotenv/config';
import { argv, exit } from 'node:process';
import { parse_args, CliError } from './cli.js';
import { process_image } from './image.js';
import { load_config, resolve_mode } from './config.js';
import { create_providers, try_providers } from './providers/registry.js';
import { run_config_cmd } from './config_cmd.js';

async function main(): Promise<void> {
  const args = argv.slice(2);

  // config 子命令
  if (args[0] === 'config') {
    await run_config_cmd(args.slice(1));
    return;
  }

  const opts = parse_args(args);
  const cfg = load_config();

  const do_resize = opts.no_compress ? false : (cfg.image?.resize ?? true);
  const do_transcode = opts.no_transcode ? false : (cfg.image?.transcode ?? true);

  const images = await Promise.all(
    opts.image_paths.map((p) =>
      process_image(p, {
        resize: do_resize,
        max_size: cfg.image?.max_size,
        max_reduction: cfg.image?.max_reduction,
        transcode: do_transcode,
        format: cfg.image?.format,
      }),
    ),
  );

  const providers = create_providers(cfg.models, cfg);

  const model_mode_name = cfg.models[0]?.default_mode;
  const effective_mode_name = opts.mode ?? model_mode_name;
  const mode_cfg = resolve_mode(effective_mode_name, cfg.modes);
  const query = opts.query || mode_cfg.query || '请详细描述这张图片的内容。';
  const system_prompt = mode_cfg.system_prompt;
  const response_format = mode_cfg.response_format;
  const json_extract = mode_cfg.json_extract;

  const result = await try_providers(providers, {
    images,
    query,
    system_prompt,
    response_format,
    json_extract,
  });

  console.log(result);
}

main().catch((error: unknown) => {
  if (error instanceof CliError) {
    console.error(error.message);
    exit(1);
  }
  console.error('Error:', error instanceof Error ? error.message : String(error));
  exit(1);
});
