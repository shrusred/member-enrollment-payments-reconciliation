import { Router, Request, Response, NextFunction } from "express";
import { z } from "zod";
import { PolicyService } from "../services/PolicyService";
import { enrollmentSchema } from "../schemas/enrollmentSchema";

const reconcilePaymentSchema = z.object({
  amountCents: z
    .number()
    .int()
    .positive("amountCents must be greater than zero"),
});

export function createPolicyRouter(policyService: PolicyService): Router {
  const router = Router();

  // POST /policies/enroll
  router.post(
    "/enroll",
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const validation = enrollmentSchema.safeParse(req.body);
        if (!validation.success) {
          return res.status(400).json({
            error: "Validation failed",
            issues: validation.error.issues,
          });
        }

        const policy = await policyService.enrollMember(validation.data);
        return res.status(201).json(policy);
      } catch (err) {
        return next(err);
      }
    },
  );

  // POST /policies/:id/payments
  router.post(
    "/:id/payments",
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const validation = reconcilePaymentSchema.safeParse(req.body);
        if (!validation.success) {
          return res.status(400).json({
            error: "Validation failed",
            issues: validation.error.issues,
          });
        }

        const policyId = req.params.id;
        if (!policyId) {
          return res.status(400).json({ error: "Policy id is required" });
        }

        const updatedPolicy = await policyService.reconcilePayment(
          policyId,
          validation.data.amountCents,
        );
        return res.status(200).json(updatedPolicy);
      } catch (err) {
        return next(err);
      }
    },
  );

  // POST /policies/:id/delinquent
  router.post(
    "/:id/delinquent",
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const policyId = req.params.id;
        if (!policyId) {
          return res.status(400).json({ error: "Policy id is required" });
        }

        const updatedPolicy = await policyService.markDelinquent(policyId);
        return res.status(200).json(updatedPolicy);
      } catch (err) {
        return next(err);
      }
    },
  );

  return router;
}
