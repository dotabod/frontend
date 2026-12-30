import { promises as fs } from 'node:fs'
import path from 'node:path'

import type { NextRequest } from 'next/server'

import { createInstallResponse } from '@/lib/install-script'
import { reportError } from '@/lib/report-error'

export const GET = async (request: NextRequest): Promise<Response> => {
  try {
    // Read the PowerShell script from private directory
    const scriptPath = path.join(process.cwd(), 'src', 'lib', 'private', 'install.ps1')
    const scriptContent = await fs.readFile(scriptPath, 'utf-8')
    return createInstallResponse(request, scriptContent)
  } catch (error) {
    reportError('Error serving install.ps1', error)
    return Response.json({ error: 'Failed to serve installation script' }, { status: 500 })
  }
}
