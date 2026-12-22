import { GoogleGenAI } from "@google/genai";
import { env } from "../../config/env.js";
import { AppError } from "../../utils/app-error.js";
import { DepartmentModel, DoctorProfileModel } from "../../models/index.js";
import type { AiChatInput } from "./ai.schema.js";

export const AI_DISCLAIMER =
  "This AI guidance is for general information only. It is not a medical diagnosis, does not prescribe medication, and does not replace advice from a qualified healthcare professional. If symptoms are severe or worsening, seek urgent medical care.";

type Urgency = "routine" | "soon" | "emergency";

type AiServiceResult = {
  reply: string;
  urgency: Urgency;
  recommendedDepartments: Array<{ name: string; slug: string; reason: string }>;
  suggestedSpecialists: Array<{
    id: string;
    name: string;
    department: string;
    departmentSlug: string | null;
    location: string;
    consultationFee: number;
    profileUrl: string;
  }>;
  disclaimer: string;
};

type GeminiPayload = {
  reply?: unknown;
  urgency?: unknown;
  recommendedDepartmentSlugs?: unknown;
  reason?: unknown;
};

let geminiClient: GoogleGenAI | null = null;

function getGeminiClient(): GoogleGenAI {
  if (!env.GEMINI_API_KEY) {
    throw new AppError(503, "AI assistant is not configured. Please contact support.");
  }
  geminiClient ??= new GoogleGenAI({ apiKey: env.GEMINI_API_KEY });
  return geminiClient;
}

function normalizeUrgency(value: unknown): Urgency {
  return value === "emergency" || value === "soon" || value === "routine" ? value : "routine";
}

function safeText(value: unknown, fallback: string): string {
  return typeof value === "string" && value.trim() ? value.trim().slice(0, 2500) : fallback;
}

function extractJson(text: string): GeminiPayload | null {
  const trimmed = text.trim();
  if (!trimmed) return null;
  try {
    return JSON.parse(trimmed) as GeminiPayload;
  } catch {
    const start = trimmed.indexOf("{");
    const end = trimmed.lastIndexOf("}");
    if (start >= 0 && end > start) {
      try {
        return JSON.parse(trimmed.slice(start, end + 1)) as GeminiPayload;
      } catch {
        return null;
      }
    }
    return null;
  }
}

function hasEmergencyKeyword(message: string): boolean {
  return /(chest pain|pressure in chest|trouble breathing|can't breathe|cannot breathe|shortness of breath|stroke|face drooping|slurred speech|unconscious|passed out|seizure|severe bleeding|suicidal|suicide|self-harm|overdose|anaphylaxis|severe allergic)/i.test(
    message,
  );
}

function systemInstruction(): string {
  return [
    "You are CareSync AI Health Assistant.",
    "Your role: provide preliminary, general health triage guidance and help users choose an appropriate medical department/specialist on CareSync.",
    "Safety rules (must follow):",
    "- Never diagnose diseases or claim certainty.",
    "- Never prescribe medication, dosages, or treatment plans.",
    "- Never replace professional medical advice.",
    "- If symptoms may indicate emergency, clearly advise immediate emergency/local emergency services.",
    "- Be calm, plain-language, and concise.",
    "- Use ONLY the provided CareSync department/specialist context for platform recommendations. Do not invent specialists.",
    "Output STRICT JSON only with this shape:",
    '{"reply":"string","urgency":"routine|soon|emergency","recommendedDepartmentSlugs":["slug"],"reason":"string"}',
    "The reply must include a short safety note and should suggest booking a verified specialist when appropriate.",
  ].join("\n");
}

function buildFallbackReply(message: string): AiServiceResult {
  const emergency = hasEmergencyKeyword(message);
  return {
    reply: emergency
      ? "Your symptoms may need urgent medical attention. Please contact local emergency services or go to the nearest emergency department now. If you can, have someone stay with you. After urgent concerns are addressed, a CareSync specialist can help with follow-up care."
      : "I can share general guidance, but I can’t diagnose conditions or prescribe medication. Based on what you described, consider consulting a relevant verified specialist for a proper assessment. If your symptoms worsen, become severe, or feel unusual for you, seek in-person medical care promptly.",
    urgency: emergency ? "emergency" : "soon",
    recommendedDepartments: [],
    suggestedSpecialists: [],
    disclaimer: AI_DISCLAIMER,
  };
}

export async function generateAiHealthReply(input: AiChatInput): Promise<AiServiceResult> {
  const [departments, doctors] = await Promise.all([
    DepartmentModel.find({ isActive: true }).select("name slug").sort({ name: 1 }).limit(30).lean(),
    DoctorProfileModel.find({ verificationStatus: "APPROVED", isActive: true, isVerifiedBadge: true })
      .populate("departmentId", "name slug")
      .select("name departmentId specialties location consultationFee")
      .sort({ ratingAverage: -1, ratingCount: -1, updatedAt: -1 })
      .limit(40)
      .lean(),
  ]);

  const context = {
    departments: departments.map((d) => ({ name: d.name, slug: d.slug })),
    specialists: doctors.map((d) => {
      const dep = d.departmentId as { _id?: unknown; name?: string; slug?: string } | null;
      return {
        id: String(d._id),
        name: d.name,
        department: dep?.name ?? "General",
        departmentSlug: dep?.slug ?? null,
        specialties: (d.specialties ?? []).slice(0, 5),
        location: d.location,
        consultationFee: d.consultationFee,
      };
    }),
  };

  const safeHistory = (input.history ?? []).slice(-8);
  const historyText = safeHistory
    .map((m) => `${m.role === "user" ? "User" : "Assistant"}: ${m.text}`)
    .join("\n");
  const prompt = [
    "CareSync platform context (JSON):",
    JSON.stringify(context),
    "",
    "Conversation so far:",
    historyText || "(none)",
    "",
    "Latest user message:",
    input.message,
    "",
    "Return JSON only.",
  ].join("\n");

  const fallback = buildFallbackReply(input.message);

  try {
    const ai = getGeminiClient();
    const result = await ai.models.generateContent({
      model: env.GEMINI_MODEL,
      contents: prompt,
      config: {
        systemInstruction: systemInstruction(),
        temperature: 0.2,
        responseMimeType: "application/json",
      },
    });

    const text = result.text ?? "";
    const parsed = extractJson(text);
    const reply = safeText(parsed?.reply, fallback.reply);
    const urgency = hasEmergencyKeyword(input.message) ? "emergency" : normalizeUrgency(parsed?.urgency);
    const reason = safeText(parsed?.reason, "Recommended based on the symptoms you described.");
    const slugs = Array.isArray(parsed?.recommendedDepartmentSlugs)
      ? parsed!.recommendedDepartmentSlugs.filter((s): s is string => typeof s === "string").slice(0, 3)
      : [];

    const matchedDepartments = departments
      .filter((d) => slugs.includes(d.slug))
      .slice(0, 3)
      .map((d) => ({ name: d.name, slug: d.slug, reason }));

    // Fallback: if model gave no valid slugs, suggest General Medicine/first department when available.
    const recommendedDepartments =
      matchedDepartments.length > 0
        ? matchedDepartments
        : departments.slice(0, 1).map((d) => ({ name: d.name, slug: d.slug, reason }));

    const deptSlugSet = new Set(recommendedDepartments.map((d) => d.slug));
    const suggestedSpecialists = doctors
      .filter((d) => {
        const dep = d.departmentId as { slug?: string } | null;
        return dep?.slug ? deptSlugSet.has(dep.slug) : false;
      })
      .slice(0, 3)
      .map((d) => {
        const dep = d.departmentId as { name?: string; slug?: string } | null;
        const id = String(d._id);
        return {
          id,
          name: d.name,
          department: dep?.name ?? "Specialist",
          departmentSlug: dep?.slug ?? null,
          location: d.location,
          consultationFee: d.consultationFee,
          profileUrl: `/doctors/${id}`,
        };
      });

    return {
      reply,
      urgency,
      recommendedDepartments,
      suggestedSpecialists,
      disclaimer: AI_DISCLAIMER,
    };
  } catch (error) {
    const status = (error as { status?: number } | null)?.status;
    if (status === 429) {
      throw new AppError(429, "The AI assistant is receiving too many requests right now. Please try again shortly.");
    }
    if (status === 401 || status === 403) {
      throw new AppError(503, "AI assistant is temporarily unavailable. Please try again later.");
    }
    if (error instanceof AppError) throw error;
    // Do not log user message or model payload.
    console.error("AI assistant error:", error instanceof Error ? error.message : "unknown error");
    return fallback;
  }
}
