/** One-off real-data check across tools (channel by handle & id, comments, trending). */
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";

const transport = new StdioClientTransport({
  command: process.execPath,
  args: ["dist/index.js"],
});
const client = new Client({ name: "devcheck", version: "0.0.0" });
await client.connect(transport);

async function call(name, args) {
  const r = await client.callTool({ name, arguments: args });
  return JSON.parse(r.content[0].text);
}

const results = {
  video: await call("youtube_video_get", { video_id: "dQw4w9WgXcQ" }),
  channelByHandle: await call("youtube_channel_get", { channel_id: "@MrBeast" }),
  channelById: await call("youtube_channel_get", { channel_id: "UCX6OQ3DkcsbYNE6H8uQQuVA" }),
  channelVideos: await call("youtube_channel_videos", { channel_id: "UCX6OQ3DkcsbYNE6H8uQQuVA", max_results: 5 }),
  comments: await call("youtube_comments_list", { video_id: "dQw4w9WgXcQ", max_results: 3 }),
  trending: await call("youtube_trending", { region: "TW", max_results: 5 }),
};

console.log(JSON.stringify(results, null, 2));
await client.close();
