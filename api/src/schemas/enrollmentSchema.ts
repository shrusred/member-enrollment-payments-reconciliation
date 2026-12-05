//stub given for the red test
export interface ValidationResult {
  success: boolean;
  data?: unknown;
  errors?: string[];
}

export function validateEnrollment(payload: unknown): ValidationResult {
  throw new Error("Not implemented");
}
