import { claudeCodeCommand, claudeDesktopConfig, MCP_ENTRY } from './connect';

describe('connecting Claude', () => {
  it('the Claude Code command adds the server for this user with the token and the url', () => {
    expect(claudeCodeCommand('jh_abc', 'http://localhost:3000')).toBe(
      'claude mcp add --scope user jobhunt -e JOBHUNT_TOKEN=jh_abc -e JOBHUNT_API_URL=http://localhost:3000 -- node "<path-to-JobHunt-AI>/packages/mcp-server/dist/index.js"',
    );
  });

  it('the Claude Desktop config is JSON with the same values', () => {
    const json = claudeDesktopConfig('jh_abc', 'http://localhost:3000');
    expect(JSON.parse(json)).toEqual({
      mcpServers: {
        jobhunt: {
          command: 'node',
          args: [MCP_ENTRY],
          env: { JOBHUNT_TOKEN: 'jh_abc', JOBHUNT_API_URL: 'http://localhost:3000' },
        },
      },
    });
    expect(json).toContain('\n  "mcpServers"'); // indented by two spaces, ready to paste
  });
});
