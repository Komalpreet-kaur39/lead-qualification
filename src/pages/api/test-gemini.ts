
import type { NextApiRequest, NextApiResponse } from "next";
import { testGemini } from "@/lib/ai/gemini";

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse
) {
  if (req.method !== "GET") {
    return res.status(405).json({ message: "Method not allowed" });
  }

  try {
    const message = await testGemini();

    return res.status(200).json({
      success: true,
      message,
    });
  } catch (error) {
    console.error("Gemini error:", error);

    return res.status(500).json({
      success: false,
      message: "Gemini connection failed. Check your API key and model.",
    });
  }
}
