import type { NextApiRequest, NextApiResponse } from "next";
import { testGemini } from "@/lib/ai/gemini";

// This endpoint is public, so cap how often it can spend LLM quota.
// Results are cached per server instance for a short window.
const CACHE_MS = 60_000;
let cached: { at: number; status: number; body: { success: boolean; message: string } } | null =
  null;
let inFlight: Promise<void> | null = null;

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse
) {
  if (req.method !== "GET") {
    res.setHeader("Allow", "GET");
    return res.status(405).json({ success: false, message: "Method not allowed" });
  }

  if (!process.env.GEMINI_API_KEY) {
    return res.status(500).json({
      success: false,
      message: "GEMINI_API_KEY is not configured on the server.",
    });
  }

  if (!cached || Date.now() - cached.at > CACHE_MS) {
    if (!inFlight) {
      inFlight = (async () => {
        try {
          const message = await testGemini();
          cached = {
            at: Date.now(),
            status: 200,
            body: { success: true, message: message || "Gemini connection successful" },
          };
        } catch (error) {
          console.error("Gemini error:", error);
          cached = {
            at: Date.now(),
            status: 500,
            body: {
              success: false,
              message: "Gemini connection failed. Check your API key and model.",
            },
          };
        } finally {
          inFlight = null;
        }
      })();
    }
    await inFlight;
  }

  return res.status(cached!.status).json(cached!.body);
}
