import rateLimit from "express-rate-limit";

/** General API traffic. */
export const apiLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 600,
  skip: req => /^\/hotspot\/[^/]+\/status$/.test(req.path) || req.path === "/payments/mpesa/callback",
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: "Too many requests, please try again later." },
});

/** Tighter limit for authentication endpoints to slow brute-force attempts. */
export const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 20,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: "Too many login attempts, please try again later." },
});

/** STK Push / payment initiation limiter to prevent M-Pesa API abuse. */
export const paymentLimiter = rateLimit({
  windowMs: 5 * 60 * 1000,
  max: 10,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: "Too many payment requests, please slow down." },
});

export const hotspotStatusLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 600,
  standardHeaders: true,
  legacyHeaders: false,
  message: {error: "Too many hotspot status requests"},
});
export const callbackLimiter = rateLimit({windowMs: 60_000,max: 120,standardHeaders:true,legacyHeaders:false});
