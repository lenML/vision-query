#!/usr/bin/env node
import 'dotenv/config';
import { create_program } from './cli.js';
import { exit } from 'node:process';

const program = create_program();
try {
  await program.parseAsync();
} catch (err) {
  console.error(err instanceof Error ? err.message : String(err));
  exit(1);
}
