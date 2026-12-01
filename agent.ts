import { readFileSync , writeFileSync } from "node:fs";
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
  matchedSkills: z.array(z.string()).describe("Required skills that also appear in my CV"),
  missingSkills: z.array(z.string()).describe("Required skills that do not appear in my CV"),
});

const checkSchema = z.object({
  unsupportedClaims: z.array(z.object({
    claim: z.string().describe("Text from the draft that the CV does not support"),
    reason: z.string().describe("Why the claim is not supported by the CV"),
  })).describe("Every unsupported claim in the draft. Empty if there are none."),
  looksFaithful: z.boolean().describe("True only if every claim in the draft is supported by the CV"),
});


const jobUrl = "https://twodayfinland.teamtailor.com/jobs/8788724-junior-developer";
const cv = readFileSync("./workspace/cv.txt", "utf-8");

async function main() {
  const client = await createMCPClient({
    transport: new StdioClientTransport({
      command: "npx",
      args: ["-y", "@modelcontextprotocol/server-filesystem", "./workspace"],
    }),
  });
  const tools = await client.tools();

  const result = await generateText({
    model: google("gemini-3.8-flash"),
    tools: { url_context: google.tools.urlContext({}), ...tools },
    output: Output.object({ schema: jobSchema }),
    stopWhen: stepCountIs(15),
    system: `You help with job applications.
    Write all values in English.
    Use only information found in the posting and in my CV.
    Never invent skills or experience.`,
    prompt: `Read this job posting: ${jobUrl}
    Extract the details, then compare it with my CV below and fill in matchedSkills and missingSkills.
    MY CV:
      ${cv}`,
  });
  await client.close();
  writeFileSync("./workspace/job.json", JSON.stringify(result.output, null, 2));
  console.log("Saved to workspace/job.json");

  const draft = await generateText({
    model: google("gemini-3.6-flash"),
    system: `You rewrite CVs for specific job postings.
    Use ONLY facts that appear in the CV provided.
    You may reword and reorder existing content, and use the posting's terminology when it clearly describes something already in the CV.
    Never add skills, tools, employers, dates, or achievements that are not in the CV.
    Never present a skill from missingSkills as if the person has it.`,
    prompt: `JOB ANALYSIS (JSON):
${JSON.stringify(result.output, null, 2)}

MY CV:
${cv}

Write a tailored version of my CV in Markdown.`,
  });

  writeFileSync("./workspace/cv-draft.md", draft.text);
  console.log("Saved to workspace/cv-draft.md");


  const check = await generateText({
    model: google("gemini-3.5-flash-lite"),
    output: Output.object({ schema: checkSchema }),
    system: `You are a strict fact checker for CVs.
Compare a CV draft against the original CV.
Flag any skill, tool, employer, job title, date, number or achievement in the draft that is not in the original CV.
Rewording is allowed. New facts are not.
When unsure, flag it.`,
    prompt: `ORIGINAL CV:
${cv}

SKILLS THE PERSON LACKS (the draft must not present these as theirs):
${JSON.stringify(result.output.missingSkills)}

DRAFT:
${draft.text}`,
  });

  writeFileSync("./workspace/check.json", JSON.stringify(check.output, null, 2));
  console.log("Saved to workspace/check.json");
}

main();