import { z } from "zod";

export const enrollmentSchema = z.object({
  memberId: z.string().trim().min(1, "memberId is required"),
  planCode: z.string().trim().min(1, "planCode is required"),
  monthlyPremiumCents: z
    .number({ invalid_type_error: "monthlyPremiumCents must be a number" })
    .int("monthlyPremiumCents must be an integer")
    .positive("monthlyPremiumCents must be greater than zero"),
});

export type EnrollmentInput = z.infer<typeof enrollmentSchema>;

interface EnrollmentPayload {
  idempotencyKey?: unknown;
  employerGroupId?: unknown;
  employeeStatus?: unknown;
  terminationDate?: unknown;
  annualSalary?: unknown;
  requestedCoverageAmount?: unknown;
  employerContributionPercent?: unknown;
  employeeContributionPercent?: unknown;
  enrollmentReason?: unknown;
  eventDate?: unknown;
  submittedAt?: unknown;
  effectiveDate?: unknown;
  supportingDocumentId?: unknown;
  dependents?: unknown;
}

interface Dependent {
  relationship?: unknown;
  dateOfBirth?: unknown;
}

export function validateEnrollment(input: unknown) {
  const errors: string[] = [];

  if (!input || typeof input !== "object") {
    return { success: false, error: "Enrollment payload must be an object" };
  }

  const payload = input as EnrollmentPayload;

  if (
    typeof payload.idempotencyKey !== "string" ||
    payload.idempotencyKey.trim() === ""
  ) {
    errors.push("idempotencyKey is required");
  }

  if (
    typeof payload.employerGroupId !== "string" ||
    !/^GRP-\d{6}$/.test(payload.employerGroupId)
  ) {
    errors.push("employerGroupId must match GRP-XXXXXX");
  }

  if (payload.employeeStatus !== "ACTIVE") {
    errors.push("employeeStatus must be ACTIVE");
  }

  const annualSalary = finiteNumber(payload.annualSalary);
  const requestedCoverageAmount = finiteNumber(payload.requestedCoverageAmount);
  if (
    annualSalary === undefined ||
    requestedCoverageAmount === undefined ||
    requestedCoverageAmount > annualSalary * 3
  ) {
    errors.push("requestedCoverageAmount cannot exceed 3x annualSalary");
  }

  const employerContributionPercent = finiteNumber(
    payload.employerContributionPercent,
  );
  const employeeContributionPercent = finiteNumber(
    payload.employeeContributionPercent,
  );
  if (
    employerContributionPercent === undefined ||
    employeeContributionPercent === undefined ||
    employerContributionPercent + employeeContributionPercent !== 100
  ) {
    errors.push("contribution percentages must sum to 100%");
  }

  if (
    (payload.enrollmentReason === "MARRIAGE" ||
      payload.enrollmentReason === "BIRTH") &&
    (typeof payload.supportingDocumentId !== "string" ||
      payload.supportingDocumentId.trim() === "")
  ) {
    errors.push("supportingDocumentId is required for MARRIAGE or BIRTH");
  }

  const eventDate = parseDate(payload.eventDate);
  const submittedAt = parseDate(payload.submittedAt);
  const effectiveDate = parseDate(payload.effectiveDate);

  if (!eventDate || !submittedAt || !effectiveDate) {
    errors.push("eventDate, submittedAt, and effectiveDate must be valid dates");
  } else {
    const daysSinceEvent = daysBetween(eventDate, submittedAt);
    if (daysSinceEvent < 0 || daysSinceEvent > 30) {
      errors.push("submittedAt must be within 30 days of eventDate");
    }

    if (effectiveDate.getUTCDate() !== 1 || effectiveDate < submittedAt) {
      errors.push(
        "effectiveDate must be the first of the month and not prior to submittedAt",
      );
    }

    const terminationDate = parseDate(payload.terminationDate);
    if (
      payload.employeeStatus === "ACTIVE" &&
      terminationDate &&
      effectiveDate >= terminationDate
    ) {
      errors.push("effectiveDate cannot be on or after terminationDate");
    }

    if (Array.isArray(payload.dependents)) {
      for (const dependent of payload.dependents as Dependent[]) {
        const dateOfBirth = parseDate(dependent.dateOfBirth);
        if (
          dependent.relationship === "CHILD" &&
          dateOfBirth &&
          ageOnDate(dateOfBirth, effectiveDate) >= 26
        ) {
          errors.push("CHILD dependents must be under 26 on effectiveDate");
        }
      }
    }
  }

  return errors.length === 0
    ? { success: true, data: input }
    : { success: false, error: errors.join("; ") };
}

function finiteNumber(value: unknown): number | undefined {
  return typeof value === "number" && Number.isFinite(value) ? value : undefined;
}

function parseDate(value: unknown): Date | undefined {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return undefined;
  }

  const date = new Date(`${value}T00:00:00.000Z`);
  return Number.isNaN(date.getTime()) ? undefined : date;
}

function daysBetween(start: Date, end: Date): number {
  return Math.floor((end.getTime() - start.getTime()) / 86_400_000);
}

function ageOnDate(dateOfBirth: Date, date: Date): number {
  let age = date.getUTCFullYear() - dateOfBirth.getUTCFullYear();
  const birthdayHasPassed =
    date.getUTCMonth() > dateOfBirth.getUTCMonth() ||
    (date.getUTCMonth() === dateOfBirth.getUTCMonth() &&
      date.getUTCDate() >= dateOfBirth.getUTCDate());
  if (!birthdayHasPassed) age -= 1;
  return age;
}
