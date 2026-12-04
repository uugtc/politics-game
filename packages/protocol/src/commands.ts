import { z } from "zod";
import { mayorCommandSchemas } from "./mayor.js";
const id = z
  .string()
  .min(1)
  .max(80)
  .regex(/^[a-zA-Z0-9_.-]+$/);
const issue = z.enum(["development", "transit", "service"]);
export const policiesSchema = z
  .object({ development: id, transit: id, service: id })
  .strict();
const slot = z.enum(["candidate", "staff1", "staff2", "advertising"]);
export const actionSchema = z
  .object({
    kind: z.enum([
      "speech",
      "fundraise",
      "outreach",
      "advertise",
      "poll",
      "investigate",
      "recover",
    ]),
    districtId: id.optional(),
    issue: issue.optional(),
    targetId: id.optional(),
    repeat: z.boolean().optional(),
    intensity: z.enum(["standard", "focused"]).optional(),
  })
  .strict();
export const commandSchema = z.discriminatedUnion("type", [
  ...mayorCommandSchemas,
  z
    .object({
      type: z.literal("selectPolicies"),
      policies: policiesSchema,
      focus: issue,
    })
    .strict(),
  z.object({ type: z.literal("ready") }).strict(),
  z
    .object({ type: z.literal("startAction"), slot, action: actionSchema })
    .strict(),
  z
    .object({ type: z.literal("queueAction"), slot, action: actionSchema })
    .strict(),
  z.object({ type: z.literal("cancelQueue"), slot }).strict(),
  z.object({ type: z.literal("stopAction"), slot }).strict(),
  z
    .object({ type: z.literal("changePolicies"), policies: policiesSchema })
    .strict(),
  z.object({ type: z.literal("acceptFunding"), organizationId: id }).strict(),
  z.object({ type: z.literal("publish"), evidenceId: id }).strict(),
  z.object({ type: z.literal("surrender") }).strict(),
]);
export const envelopeSchema = z
  .object({
    protocolVersion: z.literal(1),
    matchId: id,
    commandId: id,
    connectionEpoch: z
      .number()
      .int()
      .nonnegative()
      .max(Number.MAX_SAFE_INTEGER),
    expectedSlotRevision: z
      .number()
      .int()
      .nonnegative()
      .max(Number.MAX_SAFE_INTEGER)
      .optional(),
    command: commandSchema,
  })
  .strict();
export type GameCommand = z.infer<typeof commandSchema>;
export type CommandEnvelope = z.infer<typeof envelopeSchema>;
export function parseEnvelope(input: unknown) {
  try {
    if (new TextEncoder().encode(JSON.stringify(input)).length > 8192)
      return { success: false as const };
  } catch {
    return { success: false as const };
  }
  return envelopeSchema.safeParse(input);
}
