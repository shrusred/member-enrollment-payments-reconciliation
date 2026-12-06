import request from "supertest";
import { Express } from "express";
import { createApp } from "../src/app";

describe("Policy HTTP Routes", () => {
  let app: Express;

  const validEnrollment = {
    memberId: "mem_1",
    planCode: "GOLD_HEALTH",
    monthlyPremiumCents: 15000,
  };

  beforeEach(() => {
    app = createApp();
  });

  describe("POST /policies/enroll", () => {
    it("returns 201 and creates a policy for a valid payload", async () => {
      const res = await request(app)
        .post("/policies/enroll")
        .send(validEnrollment)
        .expect(201);

      expect(res.body.id).toBeDefined();
      expect(res.body.status).toBe("PENDING_PAYMENT");
      expect(res.body.paidThroughDate).toBeNull();
    });

    it("returns 400 with validation issues for an invalid payload", async () => {
      const res = await request(app)
        .post("/policies/enroll")
        .send({
          memberId: "",
          planCode: "GOLD_HEALTH",
          monthlyPremiumCents: -100,
        })
        .expect(400);

      expect(res.body.error).toBe("Validation failed");
      expect(Array.isArray(res.body.issues)).toBe(true);
    });

    it("returns 409 when enrolling a duplicate active or pending plan", async () => {
      await request(app)
        .post("/policies/enroll")
        .send(validEnrollment)
        .expect(201);

      const res = await request(app)
        .post("/policies/enroll")
        .send(validEnrollment)
        .expect(409);

      expect(res.body.error).toContain("already has an active or pending");
    });
  });

  describe("POST /policies/:id/payments", () => {
    it("returns 200 and activates the policy when paid the exact premium", async () => {
      const enrollRes = await request(app)
        .post("/policies/enroll")
        .send(validEnrollment)
        .expect(201);

      const policyId = enrollRes.body.id;

      const payRes = await request(app)
        .post(`/policies/${policyId}/payments`)
        .send({ amountCents: 15000 })
        .expect(200);

      expect(payRes.body.status).toBe("ACTIVE");
      expect(payRes.body.paidThroughDate).not.toBeNull();
    });

    it("returns 404 when the policy ID does not exist", async () => {
      const res = await request(app)
        .post("/policies/non_existent_id/payments")
        .send({ amountCents: 15000 })
        .expect(404);

      expect(res.body.error).toContain("not found");
    });

    it("returns 422 when the payment amount does not match the monthly premium", async () => {
      const enrollRes = await request(app)
        .post("/policies/enroll")
        .send(validEnrollment)
        .expect(201);

      const res = await request(app)
        .post(`/policies/${enrollRes.body.id}/payments`)
        .send({ amountCents: 10000 })
        .expect(422);

      expect(res.body.error).toContain("does not match");
    });
  });

  describe("POST /policies/:id/delinquent", () => {
    it("returns 200 and marks an ACTIVE policy as DELINQUENT", async () => {
      const enrollRes = await request(app)
        .post("/policies/enroll")
        .send(validEnrollment)
        .expect(201);

      const policyId = enrollRes.body.id;

      await request(app)
        .post(`/policies/${policyId}/payments`)
        .send({ amountCents: 15000 })
        .expect(200);

      const delinquentRes = await request(app)
        .post(`/policies/${policyId}/delinquent`)
        .expect(200);

      expect(delinquentRes.body.status).toBe("DELINQUENT");
    });

    it("returns 422 when attempting to mark a PENDING_PAYMENT policy delinquent", async () => {
      const enrollRes = await request(app)
        .post("/policies/enroll")
        .send(validEnrollment)
        .expect(201);

      const res = await request(app)
        .post(`/policies/${enrollRes.body.id}/delinquent`)
        .expect(422);

      expect(res.body.error).toContain("Only ACTIVE");
    });
  });
});
