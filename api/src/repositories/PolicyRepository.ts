export type PolicyStatus =
  | "PENDING_PAYMENT"
  | "ACTIVE"
  | "DELINQUENT"
  | "LAPSED"
  | "CANCELLED";

export interface Policy {
  id: string;
  memberId: string;
  planCode: string;
  status: PolicyStatus;
  monthlyPremiumCents: number;
  paidThroughDate: string | null; // ISO date string (YYYY-MM-DD), null until first payment
  createdAt: string;
  updatedAt: string;
}

export interface PolicyRepository {
  findById(id: string): Promise<Policy | null>;
  findByMemberId(memberId: string): Promise<Policy[]>;
  findByStatus(status: PolicyStatus): Promise<Policy[]>;
  save(policy: Policy): Promise<Policy>;
}
