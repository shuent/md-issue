import { format } from "date-fns";
import { z } from "zod";

const IssueDateSchema = z
  .union([z.string(), z.date()])
  .transform((value) => (value instanceof Date ? format(value, "yyyy-MM-dd") : value))
  .pipe(z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Expected a YYYY-MM-DD date"));

export const IssueSchema = z
  .object({
    id: z.string().min(1, "Expected a non-empty string"),
    title: z.string().min(1, "Expected a non-empty string"),
    status: z.enum(["open", "in_progress", "closed"]),
    priority: z.number().int(),
    deps: z.array(z.string()),
    created_at: IssueDateSchema,
    updated_at: IssueDateSchema,
    assignee: z.string().min(1).optional(),
    labels: z.array(z.string()).optional(),
  })
  .strict();

export type IssueFrontmatter = z.infer<typeof IssueSchema>;

export type Issue = IssueFrontmatter & {
  path: string;
  body: string;
};
