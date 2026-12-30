import { Prisma } from '@prisma/client'
import type { Setting } from '@prisma/client'
import { captureException } from '@sentry/nextjs'
import type { NextRequest } from 'next/server'
import { z } from 'zod'

import { withAuthentication } from '@/lib/api-middlewares/with-authentication'
import { getServerSession } from '@/lib/api/get-server-session'
import { readBody, readQuery } from '@/lib/api/request'
import prisma from '@/lib/db'
import { Settings } from '@/lib/default-settings'
import { manualSettingUpdate } from '@/lib/manual-setting-update'
import { getSubscription } from '@/lib/server/get-subscription'
import { dynamicSettingSchema, settingKeySchema } from '@/lib/validations/setting'
import { whatsNew } from '@/lib/whats-new'

const handleGetRequest = async function handleGetRequest(
  request: NextRequest,
  userId: string,
  settingKey: string,
) {
  const session = await getServerSession(request)

  try {
    const setting = await prisma.setting.findFirst({
      where: {
        key: settingKey,
        userId,
      },
    })

    if (session?.user?.isImpersonating === true && setting?.key === Settings.obsServerPassword) {
      setting.value = ''
    }

    return Response.json(setting)
  } catch (error) {
    captureException(error)
    console.error('Error fetching setting:', error)
    return new Response(null, { status: 500 })
  }
}

const handlePatchRequest = async function handlePatchRequest(
  request: NextRequest,
  userId: string,
  settingKey: z.infer<typeof settingKeySchema>,
) {
  const session = await getServerSession(request)
  if (session?.user?.isImpersonating === true && settingKey === Settings.obsServerPassword) {
    return Response.json({ message: 'Forbidden' }, { status: 403 })
  }

  try {
    // Get user's subscription
    const subscription = await getSubscription(userId)

    const payload = await readBody(request)
    if (payload.error) {
      return payload.error
    }
    const { value } = z
      .object({ value: z.unknown().optional() })
      .parse(JSON.parse(String(payload.body)))

    // Pass subscription to schema validation
    const schema = dynamicSettingSchema(settingKey, subscription)
    const validatedBody = schema.parse({ key: settingKey, value })

    if (settingKey === Settings.mmr) {
      await prisma.user.update({
        data: {
          mmr: z.number().parse(validatedBody.value),
          updatedAt: new Date(),
        },
        where: {
          id: userId,
        },
      })

      return Response.json({ status: 'ok' })
    }

    const settingValue = validatedBody.value === null ? Prisma.JsonNull : validatedBody.value

    await prisma.setting.upsert({
      create: {
        key: validatedBody.key,
        updatedAt: new Date(),
        userId,
        value: settingValue,
      },
      update:
        settingValue === undefined
          ? { updatedAt: new Date() }
          : manualSettingUpdate(validatedBody.key, settingValue),
      where: {
        key_userId: {
          key: validatedBody.key,
          userId,
        },
      },
    })

    // Turning the master off shouldn't retroactively disable features the streamer already
    // had. Freeze every currently-registered follow-master feature to its enabled state,
    // unless the streamer already made an explicit choice for it. Anything added to the
    // registry after this point has no row yet, so it correctly falls through to the
    // (now-off) master.
    if (settingKey === Settings.autoOptInNewFeatures && validatedBody.value === false) {
      const followMasterKeys = whatsNew
        .filter(
          (entry): entry is typeof entry & { settingKey: string } =>
            entry.followsNewFeatureMaster === true && Boolean(entry.settingKey),
        )
        .map((entry) => entry.settingKey)

      const existing = await prisma.setting.findMany({
        select: { key: true },
        where: { key: { in: followMasterKeys }, userId },
      })
      const alreadySet = new Set(existing.map((row) => row.key))
      const toFreeze = followMasterKeys.filter((key) => !alreadySet.has(key))

      if (toFreeze.length > 0) {
        const creates: Prisma.PrismaPromise<Setting>[] = []
        for (const key of toFreeze) {
          creates.push(prisma.setting.create({ data: { key, userId, value: true } }))
        }
        await prisma.$transaction(creates)
      }
    }

    return Response.json({ status: 'ok' })
  } catch (error) {
    captureException(error)
    console.error('Error updating setting:', error)

    if (error instanceof z.ZodError) {
      return Response.json(error.issues, { status: 422 })
    }

    return new Response(null, { status: 500 })
  }
}

const withSettingKey = (
  handle: (
    request: NextRequest,
    userId: string,
    settingKey: z.infer<typeof settingKeySchema>,
  ) => Promise<Response>,
) =>
  withAuthentication(async (request, context) => {
    const session = await getServerSession(request)
    const query = readQuery(request, await context.params)
    const settingKeyParam = query['setting-key'] ?? query.settingKey
    const settingKey = Array.isArray(settingKeyParam) ? settingKeyParam[0] : settingKeyParam

    const keyValidation = settingKeySchema.safeParse(settingKey)
    if (!keyValidation.success) {
      return Response.json({ error: 'Invalid setting key' }, { status: 422 })
    }

    if (!session?.user || !session.user.id) {
      return new Response(null, { status: 500 })
    }

    return await handle(request, session.user.id, keyValidation.data)
  })

export const GET = withSettingKey(handleGetRequest)
export const PATCH = withSettingKey(handlePatchRequest)
