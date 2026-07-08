#!/usr/bin/env node
import 'dotenv/config';
import { create_program } from './cli.js';

const program = create_program();
await program.parseAsync();
