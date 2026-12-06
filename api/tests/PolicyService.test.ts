import { InMemoryPolicyRepository } from "../src/repositories/InMemoryPolicyRepository";
import { PolicyService } from "../src/services/PolicyService";

describe("PolicyService", () => {
  let repo: InMemoryPolicyRepository;
  let service: PolicyService;

  beforeEach(() => {
    repo = new InMemoryPolicyRepository();
    service = new PolicyService(repo);
  });

  describe("enrollMember", () => {
    it("creates a policy in PENDING_PAYMENT status with null paidThroughDate", async () => {
      const policy = await service.enrollMember({
        memberId: "mem_1",
        planCode: "GOLD_HEALTH",
        monthlyPremiumCents: 15000,
      });

      expect(policy.id).toBeDefined();
      expect(policy.status).toBe("PENDING_PAYMENT");
      expect(policy.paidThroughDate).toBeNull();

      const saved = await repo.findById(policy.id);
      expect(saved).toEqual(policy);
    });

    it("rejects zero or negative monthly premiums", async () => {
      await expect(
        service.enrollMember({
          memberId: "mem_1",
          planCode: "GOLD_HEALTH",
          monthlyPremiumCents: 0,
        }),
      ).rejects.toThrow("Monthly premium must be greater than zero");

      await expect(
        service.enrollMember({
          memberId: "mem_1",
          planCode: "GOLD_HEALTH",
          monthlyPremiumCents: -500,
        }),
      ).rejects.toThrow("Monthly premium must be greater than zero");
    });

    it("blocks duplicate active or pending policies for the same plan but allows different plans", async () => {
      await service.enrollMember({
        memberId: "mem_1",
        planCode: "GOLD_HEALTH",
        monthlyPremiumCents: 15000,
      });

      // Same member + same plan -> blocked
      await expect(
        service.enrollMember({
          memberId: "mem_1",
          planCode: "GOLD_HEALTH",
          monthlyPremiumCents: 15000,
        }),
      ).rejects.toThrow(
        "Member already has an active or pending policy for plan GOLD_HEALTH",
      );

      // Same member + different plan -> allowed
      const dentalPolicy = await service.enrollMember({
        memberId: "mem_1",
        planCode: "DENTAL_BASIC",
        monthlyPremiumCents: 3500,
      });
      expect(dentalPolicy.planCode).toBe("DENTAL_BASIC");
    });
  });

  describe("reconcilePayment", () => {
    it("activates a PENDING_PAYMENT policy and sets paidThroughDate one month ahead", async () => {
      const created = await service.enrollMember({
        memberId: "mem_1",
        planCode: "GOLD_HEALTH",
        monthlyPremiumCents: 15000,
      });

      const updated = await service.reconcilePayment(created.id, 15000);

      expect(updated.status).toBe("ACTIVE");
      expect(updated.paidThroughDate).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      expect(new Date(updated.paidThroughDate!).getTime()).toBeGreaterThan(
        Date.now(),
      );
    });

    it("extends paidThroughDate from existing future date when paid early", async () => {
      const created = await service.enrollMember({
        memberId: "mem_1",
        planCode: "GOLD_HEALTH",
        monthlyPremiumCents: 15000,
      });

      const firstPayment = await service.reconcilePayment(created.id, 15000);
      const secondPayment = await service.reconcilePayment(created.id, 15000);

      expect(new Date(secondPayment.paidThroughDate!).getTime()).toBeGreaterThan(
        new Date(firstPayment.paidThroughDate!).getTime(),
      );
    });

    it("throws when policy does not exist or is CANCELLED", async () => {
      await expect(
        service.reconcilePayment("missing_id", 15000),
      ).rejects.toThrow("Policy missing_id not found");

      const created = await service.enrollMember({
        memberId: "mem_1",
        planCode: "GOLD_HEALTH",
        monthlyPremiumCents: 15000,
      });
      await repo.save({ ...created, status: "CANCELLED" });

      await expect(service.reconcilePayment(created.id, 15000)).rejects.toThrow(
        "Cannot apply payment to a cancelled policy",
      );
    });

    it("throws when payment amount does not match monthlyPremiumCents", async () => {
      const created = await service.enrollMember({
        memberId: "mem_1",
        planCode: "GOLD_HEALTH",
        monthlyPremiumCents: 15000,
      });

      await expect(service.reconcilePayment(created.id, 10000)).rejects.toThrow(
        "Payment amount (10000) does not match monthly premium (15000)",
      );
    });
  });

  describe("markDelinquent", () => {
    it("transitions an ACTIVE policy to DELINQUENT", async () => {
      const created = await service.enrollMember({
        memberId: "mem_1",
        planCode: "GOLD_HEALTH",
        monthlyPremiumCents: 15000,
      });
      await service.reconcilePayment(created.id, 15000);

      const delinquent = await service.markDelinquent(created.id);

      expect(delinquent.status).toBe("DELINQUENT");
      const saved = await repo.findById(created.id);
      expect(saved?.status).toBe("DELINQUENT");
    });

    it("throws when attempting to mark a non-ACTIVE policy delinquent", async () => {
      const created = await service.enrollMember({
        memberId: "mem_1",
        planCode: "GOLD_HEALTH",
        monthlyPremiumCents: 15000,
      });

      await expect(service.markDelinquent(created.id)).rejects.toThrow(
        "Only ACTIVE policies can be marked delinquent (current: PENDING_PAYMENT)",
      );
    });
  });
});
