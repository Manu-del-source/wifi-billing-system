import { Router } from "express";
import { z } from "zod";
import { asyncHandler } from "../../utils/apiError";
import { authLimiter } from "../../middleware/rateLimiter";
import { requireAuth } from "../../middleware/auth";
import { recordAudit } from "../../middleware/auditLog";
import * as authService from "./auth.service";

export const authRouter = Router();

const loginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(6),
  otpToken: z.string().optional(),
});

/**
 * @openapi
 * /api/auth/login:
 *   post:
 *     summary: Authenticate and receive an access/refresh token pair
 *     tags: [Auth]
 */
authRouter.post(
  "/login",
  authLimiter,
  asyncHandler(async (req, res) => {
    const body = loginSchema.parse(req.body);
    const { user, accessToken, refreshToken } = await authService.login(
      body.email,
      body.password,
      body.otpToken
    );

    res.cookie("refreshToken", refreshToken, {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "strict",
      maxAge: 30 * 24 * 60 * 60 * 1000,
    });

    res.json({
      accessToken,
      user: {
        id: user.id,
        fullName: user.fullName,
        email: user.email,
        role: user.role,
        tenantId: user.tenantId,
      },
    });
  })
);

authRouter.post(
  "/refresh",
  asyncHandler(async (req, res) => {
    const refreshToken = req.cookies?.refreshToken ?? req.body.refreshToken;
    if (!refreshToken) return res.status(401).json({ error: "Missing refresh token" });
    const tokens = await authService.refreshSession(refreshToken);
    res.cookie("refreshToken", tokens.refreshToken, {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "strict",
    });
    res.json({ accessToken: tokens.accessToken });
  })
);

authRouter.post(
  "/logout",
  requireAuth,
  asyncHandler(async (req, res) => {
    const refreshToken = req.cookies?.refreshToken ?? req.body.refreshToken;
    if (refreshToken) await authService.logout(refreshToken);
    await recordAudit(req, { action: "auth.logout" });
    res.clearCookie("refreshToken");
    res.json({ success: true });
  })
);

authRouter.get(
  "/me",
  requireAuth,
  asyncHandler(async (req, res) => {
    res.json({ auth: req.auth });
  })
);
