//api/tests/enrollmentValidator.test.ts
import { validateEnrollment } from "../src/schemas/enrollmentSchema";

describe("Member Enrollment Edge Validator", () => {
  // Baseline valid enrollment payload that satisfies every business rule.
  // Individual tests override specific fields using spread syntax (...validBasePayload) to isolate one failure rule at a time.
  const validBasePayload = {
    idempotencyKey: "req-2026-88412", // Unique client request token to prevent duplicate processing
    employerGroupId: "GRP-902100", // Valid employer policy group format (GRP-XXXXXX)
    employeeId: "MBR-44102",
    employeeStatus: "ACTIVE" as const,
    terminationDate: null,
    annualSalary: 80000,
    requestedCoverageAmount: 200000, // Within the 3x salary cap ($240,000 max)
    employerContributionPercent: 70, // 70% + 30% = 100% total split
    employeeContributionPercent: 30,
    enrollmentReason: "MARRIAGE" as const, // Qualifying life event requiring proof
    eventDate: "2026-12-01", // Life event date
    submittedAt: "2026-12-05", // Submitted 4 days after event (within 30-day window)
    effectiveDate: "2027-01-01", // 1st of the month and after submittedAt
    supportingDocumentId: "DOC-MAR-99182", // Required proof document ID
    dependents: [
      {
        name: "Jane Doe",
        relationship: "SPOUSE" as const,
        dateOfBirth: "1995-04-12",
      },
    ],
  };

  describe("Life Event & Supporting Proof Rules", () => {
    /**
     * TEST 1: Happy Path (MARRIAGE & BIRTH)
     * Verifies that valid qualifying life events pass validation when:
     * - Submitted within 30 days of the eventDate
     * - Accompanied by a non-empty supportingDocumentId
     * - Employee status is ACTIVE and all dates/amounts follow rules
     */
    test("accepts a valid MARRIAGE or BIRTH enrollment within 30 days with proof and active status", () => {
      const marriageResult = validateEnrollment(validBasePayload);
      expect(marriageResult.success).toBe(true);

      const birthResult = validateEnrollment({
        ...validBasePayload,
        enrollmentReason: "BIRTH",
        supportingDocumentId: "DOC-BIRTH-77410",
        dependents: [
          {
            name: "Baby Doe",
            relationship: "CHILD",
            dateOfBirth: "2026-12-01",
          },
        ],
      });
      expect(birthResult.success).toBe(true);
    });

    /**
     * TEST 2: Missing Proof Document on Qualifying Life Events
     * Verifies that MARRIAGE or BIRTH enrollments are rejected if
     * supportingDocumentId is an empty string ("") or undefined.
     */
    test("rejects MARRIAGE or BIRTH enrollment when supportingDocumentId is missing or empty", () => {
      const missingDoc = validateEnrollment({
        ...validBasePayload,
        enrollmentReason: "MARRIAGE",
        supportingDocumentId: "", // Invalid: empty proof ID
      });
      expect(missingDoc.success).toBe(false);

      const undefinedDoc = validateEnrollment({
        ...validBasePayload,
        enrollmentReason: "BIRTH",
        supportingDocumentId: undefined, // Invalid: omitted proof ID
      });
      expect(undefinedDoc.success).toBe(false);
    });
  });

  describe("Enrollment Window & Timing Rules", () => {
    /**
     * TEST 3: 30-Day Special Enrollment Window
     * Verifies that submissions made more than 30 days after eventDate are rejected.
     * Here: Oct 1 to Nov 5 is 35 days (> 30-day limit).
     */
    test("rejects when submittedAt is more than 30 days after eventDate", () => {
      const lateSubmission = validateEnrollment({
        ...validBasePayload,
        eventDate: "2026-10-01",
        submittedAt: "2026-11-05", // 35 days elapsed -> exceeds 30-day window
      });
      expect(lateSubmission.success).toBe(false);
    });

    /**
     * TEST 4: Coverage Effective Date Alignment
     * Verifies two timing constraints:
     * 1. effectiveDate must fall on the 1st day of a calendar month (rejects Jan 15)
     * 2. effectiveDate cannot be earlier than submittedAt (rejects retroactive Dec 1 when submitted Dec 5)
     */
    test("rejects when effectiveDate is not the 1st of a month or is prior to submittedAt", () => {
      const midMonthEffective = validateEnrollment({
        ...validBasePayload,
        effectiveDate: "2027-01-15", // Invalid: not the 1st of the month
      });
      expect(midMonthEffective.success).toBe(false);

      const retroactiveEffective = validateEnrollment({
        ...validBasePayload,
        submittedAt: "2026-12-05",
        effectiveDate: "2026-12-01", // Invalid: predates submittedAt
      });
      expect(retroactiveEffective.success).toBe(false);
    });
  });

  describe("Eligibility & Coverage Caps", () => {
    /**
     * TEST 5: Underwriting Salary Cap (3x Annual Salary)
     * Verifies that requestedCoverageAmount cannot exceed 3 * annualSalary.
     * Here: 3 * $80,000 = $240,000 max allowed, so $250,000 must fail.
     */
    test("rejects when requestedCoverageAmount exceeds 3x annualSalary", () => {
      const overCap = validateEnrollment({
        ...validBasePayload,
        annualSalary: 80000,
        requestedCoverageAmount: 250000, // Exceeds $240,000 (3x) cap
      });
      expect(overCap.success).toBe(false);
    });

    /**
     * TEST 6: Dependent Child Age Limit (< 26 Years Old)
     * Verifies that any dependent with relationship "CHILD" must be under age 26
     * on the coverage effectiveDate.
     * Here: Born June 15, 2000 -> age 26 on Jan 1, 2027 -> must fail.
     */
    test("rejects a CHILD dependent who is 26 or older on the effectiveDate", () => {
      const overageChild = validateEnrollment({
        ...validBasePayload,
        effectiveDate: "2027-01-01",
        dependents: [
          {
            name: "Alex Doe",
            relationship: "CHILD",
            dateOfBirth: "2000-06-15", // Turns 26 in June 2026 -> ineligible on 2027-01-01
          },
        ],
      });
      expect(overageChild.success).toBe(false);
    });
  });

  describe("Payroll, Billing & Termination Guardrails", () => {
    /**
     * TEST 7: Employee Termination Guardrails
     * Verifies two termination rules:
     * 1. Employees with employeeStatus === "TERMINATED" cannot enroll
     * 2. Active employees scheduled to terminate on/before effectiveDate cannot enroll
     */
    test("rejects when employeeStatus is TERMINATED or effectiveDate is on/after terminationDate", () => {
      const terminatedStatus = validateEnrollment({
        ...validBasePayload,
        employeeStatus: "TERMINATED", // Invalid: already terminated
      });
      expect(terminatedStatus.success).toBe(false);

      const futureTerminationConflict = validateEnrollment({
        ...validBasePayload,
        employeeStatus: "ACTIVE",
        terminationDate: "2026-12-31", // Terminates Dec 31, 2026
        effectiveDate: "2027-01-01", // Invalid: coverage starts after termination
      });
      expect(futureTerminationConflict.success).toBe(false);
    });

    /**
     * TEST 8: Payroll Premium Contribution Split (Must Equal 100%)
     * Verifies that employerContributionPercent + employeeContributionPercent === 100.
     * Here: 60% + 25% = 85% -> leaves 15% unallocated -> must fail.
     */
    test("rejects when employer and employee contribution percentages do not sum to 100%", () => {
      const badSplit = validateEnrollment({
        ...validBasePayload,
        employerContributionPercent: 60,
        employeeContributionPercent: 25, // Sum is 85%, not 100%
      });
      expect(badSplit.success).toBe(false);
    });

    /**
     * TEST 9: Tenant Group Format & Idempotency Key Presence
     * Verifies two API contract requirements:
     * 1. employerGroupId must match the expected group pattern (e.g., /^GRP-\d{6}$/)
     * 2. idempotencyKey must be a non-empty string for safe retry deduplication
     */
    test("rejects invalid employerGroupId format or missing idempotencyKey", () => {
      const badGroup = validateEnrollment({
        ...validBasePayload,
        employerGroupId: "INVALID-123", // Fails GRP-XXXXXX format check
      });
      expect(badGroup.success).toBe(false);

      const missingKey = validateEnrollment({
        ...validBasePayload,
        idempotencyKey: "", // Fails non-empty idempotency token check
      });
      expect(missingKey.success).toBe(false);
    });
  });
});
