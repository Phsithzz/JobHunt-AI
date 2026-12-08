#!/usr/bin/env node
import { serveStdio } from '@modelcontextprotocol/server/stdio';
import { ConfigError, readConfig, type Config } from './config';
import { JobHuntApi } from './jobhunt-api';
import { createServer } from './server';
import { errorText } from './tool-error';

// stdout carries the MCP protocol: everything for people goes to stderr.

function configOrExit(): Config {
  try {
    return readConfig(process.env);
  } catch (error) {
    if (!(error instanceof ConfigError)) throw error;
    console.error(error.message);
    process.exit(1);
  }
}

async function main(): Promise<void> {
  const config = configOrExit();
  const api = new JobHuntApi(config);
  try {
    await api.me();
    console.error(`JobHunt MCP server: connected to ${config.apiUrl}`);
  } catch (error) {
    // The tools still start, so Claude can tell the user what to fix.
    console.error(`JobHunt MCP server: ${errorText(error, config.apiUrl)}`);
  }
  serveStdio(() => createServer(api, config.apiUrl));
}

void main();
