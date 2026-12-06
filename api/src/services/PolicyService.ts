import { randomUUID } from "crypto";
import { Policy, PolicyRepository } from "../repositories/PolicyRepository";

export interface EnrollMemberInput {
  memberId: string;
  planCode: string;
  monthlyPremiumCents: number;
}

export class PolicyService {
  constructor(private readonly policyRepo: PolicyRepository) {}

  async enrollMember(input: EnrollMemberInput): Promise<Policy> {
    if (input.monthlyPremiumCents <= 0) {
      throw new Error("Monthly premium must be greater than zero");
    }

    const existingPolicies = await this.policyRepo.findByMemberId(
      input.memberId,
    );
    const hasActiveOrPendingPlan = existingPolicies.some(
      (policy) =>
        policy.planCode === input.planCode &&
        (policy.status === "PENDING_PAYMENT" || policy.status === "ACTIVE"),
    );

    if (hasActiveOrPendingPlan) {
      throw new Error(
        `Member already has an active or pending policy for plan ${input.planCode}`,
      );
    }

    const now = new Date();
    const nowIso = now.toISOString();
    const newPolicy: Policy = {
      id: randomUUID(),
      memberId: input.memberId,
      planCode: input.planCode,
      status: "PENDING_PAYMENT",
      monthlyPremiumCents: input.monthlyPremiumCents,
      paidThroughDate: null,
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    return this.policyRepo.save(newPolicy);
  }

  async reconcilePayment(
    policyId: string,
    amountCents: number,
  ): Promise<Policy> {
    const policy = await this.policyRepo.findById(policyId);

    if (!policy) {
      throw new Error(`Policy ${policyId} not found`);
    }

    if (policy.status === "CANCELLED") {
      throw new Error("Cannot apply payment to a cancelled policy");
    }

    if (amountCents !== policy.monthlyPremiumCents) {
      throw new Error(
        `Payment amount (${amountCents}) does not match monthly premium (${policy.monthlyPremiumCents})`,
      );
    }

    const now = new Date();
    const nowIso = now.toISOString();
    const baseDate =
      policy.paidThroughDate && new Date(policy.paidThroughDate) > now
        ? new Date(policy.paidThroughDate)
        : now;

    const updatedPolicy: Policy = {
      ...policy,
      status: "ACTIVE",
      paidThroughDate: this.addOneMonth(baseDate).toISOString().slice(0, 10),
      updatedAt: nowIso,
    };

    return this.policyRepo.save(updatedPolicy);
  }

  async markDelinquent(policyId: string): Promise<Policy> {
    const policy = await this.policyRepo.findById(policyId);

    if (!policy) {
      throw new Error(`Policy ${policyId} not found`);
    }

    if (policy.status !== "ACTIVE") {
      throw new Error(
        `Only ACTIVE policies can be marked delinquent (current: ${policy.status})`,
      );
    }

    return this.policyRepo.save({
      ...policy,
      status: "DELINQUENT",
      updatedAt: new Date().toISOString(),
    });
  }

  private addOneMonth(date: Date): Date {
    const next = new Date(date);
    next.setMonth(next.getMonth() + 1);
    return next;
  }
}
