import { Policy, PolicyRepository, PolicyStatus } from "./PolicyRepository";

export class InMemoryPolicyRepository implements PolicyRepository {
  private readonly store = new Map<string, Policy>(); // In-memory storage for policies. Map is a builtin javascript object that stores key value pairs

  async findById(id: string): Promise<Policy | null> {
    const policy = this.store.get(id);
    return policy ? { ...policy } : null;
  }

  async findByMemberId(memberId: string): Promise<Policy[]> {
    return Array.from(this.store.values())
      .filter((policy) => policy.memberId === memberId)
      .map((policy) => ({ ...policy }));
  }

  async findByStatus(status: PolicyStatus): Promise<Policy[]> {
    return Array.from(this.store.values())
      .filter((policy) => policy.status === status)
      .map((policy) => ({ ...policy }));
  }

  async save(policy: Policy): Promise<Policy> {
    const record = { ...policy };
    this.store.set(record.id, record);
    return { ...record };
  }
}
