import { z } from "zod";
export const emailSchema = z.string().trim().toLowerCase().email().max(254);
export const loginSchema = z
  .object({
    email: emailSchema,
    password: z.string().min(1, "Enter your password.").max(128),
  })
  .strict();
export const signupSchema = loginSchema
  .extend({
    name: z.string().trim().min(2, "Enter at least 2 characters.").max(80),
    password: z.string().min(12, "Use at least 12 characters.").max(128),
  })
  .strict();
export interface User {
  _id: string;
  name: string;
  email: string;
  passwordHash: string;
  createdAt: string;
}
export type PublicUser = Pick<User, "_id" | "name" | "email">;
export const SESSION_COOKIE = "lf_session";
