import express, { Request, Response, NextFunction } from "express";
import { InMemoryPolicyRepository } from "./repositories/InMemoryPolicyRepository";
import { PolicyService } from "./services/PolicyService";
import { createPolicyRouter } from "./routes/policyRoutes";

export function createApp(policyService?: PolicyService) {
  const app = express();
  app.use(express.json());

  const service =
    policyService ?? new PolicyService(new InMemoryPolicyRepository());
  app.use("/policies", createPolicyRouter(service));

  app.use((err: Error, _req: Request, res: Response, _next: NextFunction) => {
    const message = err.message || "Internal server error";

    if (message.includes("not found")) {
      return res.status(404).json({ error: message });
    }
    if (
      message.includes("already has an active or pending") ||
      message.includes("cancelled")
    ) {
      return res.status(409).json({ error: message });
    }
    if (
      message.includes("does not match") ||
      message.includes("Only ACTIVE") ||
      message.includes("greater than zero")
    ) {
      return res.status(422).json({ error: message });
    }

    return res.status(500).json({ error: "Internal server error" });
  });

  return app;
}
