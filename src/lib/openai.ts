import { createOpenAI } from "@ai-sdk/openai";

export const openai = createOpenAI({ apiKey: process.env.OPENAI_TOKEN });

export const MODEL = "gpt-4.1" as const;

/** Zero Data Retention orgs reject Responses API item_reference; force full content each turn. */
export const OPENAI_PROVIDER_OPTIONS = { openai: { store: false } } as const;
