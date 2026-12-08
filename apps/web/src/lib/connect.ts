/**
 * Where the built MCP server lives. The web app cannot know the folder JobHunt AI was cloned
 * into, so the user replaces the placeholder (README: "Connect Claude").
 */
export const MCP_ENTRY = '<path-to-JobHunt-AI>/packages/mcp-server/dist/index.js';

/** One command that adds the JobHunt MCP server to Claude Code for every project of this user. */
export function claudeCodeCommand(token: string, origin: string): string {
  return (
    `claude mcp add --scope user jobhunt -e JOBHUNT_TOKEN=${token} ` +
    `-e JOBHUNT_API_URL=${origin} -- node "${MCP_ENTRY}"`
  );
}

/** The same server for Claude Desktop's claude_desktop_config.json. */
export function claudeDesktopConfig(token: string, origin: string): string {
  const config = {
    mcpServers: {
      jobhunt: {
        command: 'node',
        args: [MCP_ENTRY],
        env: { JOBHUNT_TOKEN: token, JOBHUNT_API_URL: origin },
      },
    },
  };
  return JSON.stringify(config, null, 2);
}
