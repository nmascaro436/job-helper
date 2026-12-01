import { writeFileSync } from "node:fs";
import { generateText, stepCountIs, Output } from "ai";
import { google } from "@ai-sdk/google";
import { createMCPClient } from "@ai-sdk/mcp";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { z } from "zod";


const jobSchema = z.object({
  title: z.string(),
  company: z.string(),
  location: z.string(),
  description: z.string(),
  salary: z.string().optional(),  
  requiredSkills: z.array(z.string()),
  niceToHaveSkills: z.array(z.string()),
});


async function main() {
  const client = await createMCPClient({
    transport: new StdioClientTransport({
      command: "npx",
      args: ["-y", "@modelcontextprotocol/server-filesystem", "./workspace"],
    }),
  });
  const tools = await client.tools();

  const result = await generateText({
    model: google("gemini-3.6-flash"),
    tools: { url_context: google.tools.urlContext({}), ...tools },
    output: Output.object({ schema: jobSchema }),
    stopWhen: stepCountIs(10),
    prompt: "Read this job posting: https://twodayfinland.teamtailor.com/jobs/8788724-junior-developer . Extract the details and write the values in English.",
  });
  writeFileSync("./workspace/job.json", JSON.stringify(result.output, null, 2));
  console.log("Saved to workspace/job.json");
  await client.close();
}

main();