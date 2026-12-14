import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import crypto from "crypto";
import speakeasy from "speakeasy";
import { prisma } from "../../config/prisma";
import { env } from "../../config/env";
import { ApiError } from "../../utils/apiError";
import { AuthTokenPayload } from "../../middleware/auth";

const REFRESH_TOKEN_DAYS = 30;

function signAccessToken(payload: AuthTokenPayload) {
  const options: jwt.SignOptions = { expiresIn: env.jwt.accessTtl as jwt.SignOptions["expiresIn"] };
  return jwt.sign(payload, env.jwt.accessSecret, options);
}

function hashToken(token: string) {
  return crypto.createHash("sha256").update(token).digest("hex");
}

export async function issueTokenPair(payload: AuthTokenPayload) {
  const accessToken = signAccessToken(payload);
  const refreshToken = crypto.randomBytes(48).toString("hex");

  await prisma.refreshToken.create({
    data: {
      userId: payload.userId,
      tokenHash: hashToken(refreshToken),
      expiresAt: new Date(Date.now() + REFRESH_TOKEN_DAYS * 24 * 60 * 60 * 1000),
    },
  });

  return { accessToken, refreshToken };
}

export async function login(email: string, password: string, otpToken?: string) {
  const user = await prisma.user.findUnique({ where: { email } });
  if (!user || !user.isActive) throw ApiError.unauthorized("Invalid credentials");

  const valid = await bcrypt.compare(password, user.passwordHash);
  if (!valid) throw ApiError.unauthorized("Invalid credentials");

  if (user.twoFactorEnabled) {
    if (!otpToken) throw new ApiError(428, "Two-factor code required");
    // twoFactorSecretEnc would be decrypted here via decryptSecret() before verify
    const verified = speakeasy.totp.verify({
      secret: user.twoFactorSecretEnc ?? "",
      encoding: "base32",
      token: otpToken,
      window: 1,
    });
    if (!verified) throw ApiError.unauthorized("Invalid two-factor code");
  }

  await prisma.user.update({
    where: { id: user.id },
    data: { lastLoginAt: new Date() },
  });

  const tokens = await issueTokenPair({ userId: user.id, tenantId: user.tenantId, role: user.role });
  return { user, ...tokens };
}

export async function refreshSession(refreshToken: string) {
  const tokenHash = hashToken(refreshToken);
  const stored = await prisma.refreshToken.findFirst({
    where: { tokenHash, revoked: false, expiresAt: { gt: new Date() } },
    include: { user: true },
  });
  if (!stored) throw ApiError.unauthorized("Invalid or expired refresh token");

  // Rotate: revoke the old token and issue a new pair.
  await prisma.refreshToken.update({ where: { id: stored.id }, data: { revoked: true } });

  const payload: AuthTokenPayload = {
    userId: stored.user.id,
    tenantId: stored.user.tenantId,
    role: stored.user.role,
  };
  return issueTokenPair(payload);
}

export async function logout(refreshToken: string) {
  const tokenHash = hashToken(refreshToken);
  await prisma.refreshToken.updateMany({ where: { tokenHash }, data: { revoked: true } });
}

export async function hashPassword(password: string) {
  return bcrypt.hash(password, 12);
}
