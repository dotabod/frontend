import { Prisma } from '@prisma/client'
import type { Setting } from '@prisma/client'
import { captureException } from '@sentry/nextjs'
import type { NextApiRequest, NextApiResponse } from 'next'
import { z } from 'zod'

import { withAuthentication } from '@/lib/api-middlewares/with-authentication'
import { withMethods } from '@/lib/api-middlewares/with-methods'
import { getServerSession } from '@/lib/api/get-server-session'
import { authOptions } from '@/lib/auth'
import prisma from '@/lib/db'
import { Settings } from '@/lib/default-settings'
import { manualSettingUpdate } from '@/lib/manual-setting-update'
import { getSubscription } from '@/lib/server/get-subscription'
import { dynamicSettingSchema, settingKeySchema } from '@/lib/validations/setting'
import { whatsNew } from '@/lib/whats-new'

const handleGetRequest = async function handleGetRequest(
  req: NextApiRequest,
  res: NextApiResponse,
  userId: string,
  settingKey: string,
) {
  const session = await getServerSession(req, res, authOptions)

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

    res.status(200).json(setting)
  } catch (error) {
    captureException(error)
    console.error('Error fetching setting:', error)
    res.status(500).end()
  }
}

const handlePatchRequest = async function handlePatchRequest(
  req: NextApiRequest,
  res: NextApiResponse,
  userId: string,
  settingKey: z.infer<typeof settingKeySchema>,
) {
  const session = await getServerSession(req, res, authOptions)
  if (session?.user?.isImpersonating === true && settingKey === Settings.obsServerPassword) {
    res.status(403).json({ message: 'Forbidden' })
    return
  }

  try {
    // Get user's subscription
    const subscription = await getSubscription(userId)

    const { value } = z
      .object({ value: z.unknown().optional() })
      .parse(JSON.parse(String(req.body)))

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

      res.status(200).json({ status: 'ok' })
      return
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

    res.status(200).json({ status: 'ok' })
  } catch (error) {
    captureException(error)
    console.error('Error updating setting:', error)

    if (error instanceof z.ZodError) {
      res.status(422).json(error.issues)
      return
    }

    res.status(500).end()
  }
}

const handler = async function handler(req: NextApiRequest, res: NextApiResponse) {
  const session = await getServerSession(req, res, authOptions)
  const settingKeyParam = req.query['setting-key'] ?? req.query.settingKey
  const settingKey = Array.isArray(settingKeyParam) ? settingKeyParam[0] : settingKeyParam

  const keyValidation = settingKeySchema.safeParse(settingKey)
  if (!keyValidation.success) {
    res.status(422).json({ error: 'Invalid setting key' })
    return
  }

  const validKey = keyValidation.data

  if (!session?.user || !session.user.id) {
    res.status(500).end()
    return
  }

  if (req.method === 'GET') {
    await handleGetRequest(req, res, session.user.id, validKey)
    return
  }

  if (req.method === 'PATCH') {
    await handlePatchRequest(req, res, session.user.id, validKey)
    return
  }

  // Method Not Allowed
  res.status(405).end()
}

export default withMethods(['GET', 'PATCH'], withAuthentication(handler))
