import axios from "axios";
import { NotificationChannel } from "@prisma/client";
import { prisma } from "../../config/prisma";
import { env } from "../../config/env";
import { logger } from "../../utils/logger";

interface QueueNotificationParams {
  tenantId: string;
  customerId?: string;
  channel: NotificationChannel;
  recipient: string;
  message: string;
  subject?: string;
  templateKey?: string;
}

/**
 * Creates a notification record and attempts immediate delivery. Kept
 * deliberately simple (no external queue) for this scaffold — swap the
 * body of `dispatch()` for a BullMQ/Redis job if volume grows.
 */
export async function queueNotification(params: QueueNotificationParams) {
  const notification = await prisma.notification.create({
    data: {
      tenantId: params.tenantId,
      customerId: params.customerId,
      channel: params.channel,
      recipient: params.recipient,
      subject: params.subject,
      message: params.message,
      templateKey: params.templateKey,
      status: "QUEUED",
    },
  });

  try {
    await dispatch(params.channel, params.recipient, params.message, params.subject);
    await prisma.notification.update({
      where: { id: notification.id },
      data: { status: "SENT", sentAt: new Date() },
    });
  } catch (err) {
    logger.error("Notification dispatch failed", { error: (err as Error).message, notificationId: notification.id });
    await prisma.notification.update({ where: { id: notification.id }, data: { status: "FAILED" } });
  }

  return notification;
}

async function dispatch(channel: NotificationChannel, recipient: string, message: string, subject?: string) {
  switch (channel) {
    case "SMS":
      return sendSms(recipient, message);
    case "WHATSAPP":
      return sendWhatsapp(recipient, message);
    case "EMAIL":
      return sendEmail(recipient, subject ?? "Notification", message);
    case "PUSH":
      // Reserved for a future mobile push integration (FCM/APNs).
      return;
  }
}

/** Sends an SMS via Africa's Talking (default) — swap for any Kenyan SMS gateway. */
async function sendSms(recipient: string, message: string) {
  if (!env.sms.apiKey) {
    logger.warn("SMS gateway not configured — skipping send", { recipient });
    return;
  }
  await axios.post(
    "https://api.africastalking.com/version1/messaging",
    new URLSearchParams({ username: env.sms.username, to: recipient, message, from: env.sms.senderId }),
    { headers: { apiKey: env.sms.apiKey, "Content-Type": "application/x-www-form-urlencoded" } }
  );
}

/** Placeholder for a WhatsApp Business API integration (e.g. Twilio, Meta Cloud API). */
async function sendWhatsapp(recipient: string, message: string) {
  logger.info("WhatsApp send (stub) — wire up a provider (Twilio/Meta Cloud API)", { recipient, message });
}

/** Placeholder — wire up nodemailer with the tenant's SMTP settings. */
async function sendEmail(recipient: string, subject: string, message: string) {
  logger.info("Email send (stub) — wire up nodemailer with tenant SMTP settings", { recipient, subject, message });
}
