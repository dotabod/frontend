import { createWebhookHandler } from '@/lib/stripe/webhook'

export const POST = createWebhookHandler()
