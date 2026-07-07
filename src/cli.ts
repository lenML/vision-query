import { Command } from 'commander';

export interface CliOptions {
  image_paths: string[];
  query: string;
  no_compress: boolean;
  no_transcode: boolean;
  mode: string | undefined;
}

export class CliError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'CliError';
  }
}

export function parse_args(argv: string[]): CliOptions {
  const program = new Command();

  let result: CliOptions = {
    image_paths: [],
    query: '',
    no_compress: false,
    no_transcode: false,
    mode: undefined,
  };

  program
    .exitOverride()
    .name('vision-query')
    .description('Query images via vision models')
    .argument('<paths...>', 'Image paths or URLs')
    .option('-q, --query <text>', 'Query text')
    .option('--mode <name>', 'Mode preset (lite / default / high / high_json, or custom)')
    .option('--no-compress', 'Disable image compression')
    .option('--no-transcode', 'Disable image transcoding')
    .showHelpAfterError(true)
    .action((paths: string[], options: Record<string, unknown>) => {
      result = {
        image_paths: paths,
        query: options['query'] as string ?? '',
        no_compress: options['compress'] === false,
        no_transcode: options['transcode'] === false,
        mode: options['mode'] as string | undefined,
      };
    });

  try {
    program.parse(argv, { from: 'user' });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err);
    throw new CliError(msg);
  }

  if (result.image_paths.length === 0) {
    throw new CliError('No image paths provided');
  }

  return result;
}
