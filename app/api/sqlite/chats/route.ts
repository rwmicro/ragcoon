import { NextRequest, NextResponse } from 'next/server'
import { getDb } from '@/lib/db'
import { requireLocalRequest } from '@/lib/local-only'
import { logger } from '@/lib/logger'

export async function POST(req: NextRequest) {
  const denied = requireLocalRequest(req)
  if (denied) return denied

  try {
    const body = await req.json()
    const { action, id, data } = body

    const db = await getDb()

    switch (action) {
      case 'get': {
        const chats = await db.all(
          'SELECT * FROM chats ORDER BY created_at DESC'
        )
        return NextResponse.json({ success: true, data: chats })
      }

      case 'create': {
        if (!data || typeof data.title !== 'string') {
          return NextResponse.json({ success: false, error: 'Missing required field: title' }, { status: 400 })
        }
        const chatId = crypto.randomUUID()
        await db.run(
          `INSERT INTO chats (id, user_id, title, model, system_prompt, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?)`,
          [
            chatId,
            'local-user',
            data.title,
            data.model,
            data.system_prompt || null,
            data.created_at || new Date().toISOString(),
            new Date().toISOString(),
          ]
        )
        return NextResponse.json({ success: true, data: { id: chatId } })
      }

      case 'import': {
        if (!data || typeof data.title !== 'string') {
          return NextResponse.json({ success: false, error: 'Missing required field: title' }, { status: 400 })
        }
        // Allow importing with a provided id; generate one if missing or already exists
        let chatId: string = typeof data.id === 'string' && data.id ? data.id : crypto.randomUUID()
        const existing = await db.get('SELECT id FROM chats WHERE id = ?', [chatId])
        if (existing) {
          chatId = crypto.randomUUID()
        }
        await db.run(
          `INSERT INTO chats (id, user_id, title, model, system_prompt, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?)`,
          [
            chatId,
            'local-user',
            data.title,
            data.model || null,
            data.system_prompt || null,
            data.created_at || new Date().toISOString(),
            new Date().toISOString(),
          ]
        )
        return NextResponse.json({ success: true, data: { id: chatId } })
      }

      case 'update': {
        if (!id || !data || typeof data.title !== 'string') {
          return NextResponse.json({ success: false, error: 'Missing required fields: id or title' }, { status: 400 })
        }
        await db.run(
          'UPDATE chats SET title = ?, updated_at = ? WHERE id = ?',
          [data.title, new Date().toISOString(), id]
        )
        return NextResponse.json({ success: true })
      }

      case 'delete': {
        if (!id) {
          return NextResponse.json({ success: false, error: 'Missing required field: id' }, { status: 400 })
        }
        await db.run('DELETE FROM chats WHERE id = ?', [id])
        return NextResponse.json({ success: true })
      }

      default:
        return NextResponse.json(
          { success: false, error: 'Invalid action' },
          { status: 400 }
        )
    }
  } catch (error) {
    logger.error({ err: error }, 'SQLite chats API error')
    return NextResponse.json(
      { success: false, error: 'Internal server error' },
      { status: 500 }
    )
  }
}
