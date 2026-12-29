import crypto from "node:crypto";
import type { Request, Response, NextFunction } from "express";

function safeEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

export function bearerAuth(expectedToken: string) {
  return (req: Request, res: Response, next: NextFunction): void => {
    if (!expectedToken) {
      next();
      return;
    }
    const header = req.headers.authorization ?? "";
    const provided = header.startsWith("Bearer ") ? header.slice(7).trim() : "";
    if (!provided || !safeEqual(provided, expectedToken)) {
      res.status(401).json({ error: "Unauthorized: invalid or missing Bearer token" });
      return;
    }
    next();
  };
}

export function verifyQueryToken(expectedToken: string, provided: string | null | undefined): boolean {
  if (!expectedToken) return true;
  if (!provided) return false;
  return safeEqual(provided.trim(), expectedToken);
}
