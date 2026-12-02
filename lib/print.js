import { WAMessageStubType } from '@pontalabs/baileys'
import chalk from 'chalk'
import config from '../config.js'

/// ─────────── [ Helper Log ] ────────── ///
const subjectCache = new Map()

const formatBytes = (bytes = 0) => {
  if (!bytes || isNaN(bytes)) return '0 B'
  const k = 1024
  const sizes = ['B', 'KB', 'MB', 'GB', 'TB']
  const i = Math.floor(Math.log(bytes) / Math.log(k))
  return `${(bytes / Math.pow(k, i)).toFixed(2)} ${sizes[i]}`
}

const getTime = (timestamp) => {
  const sec = typeof timestamp === 'object' && timestamp
    ? Number(timestamp.toNumber?.() ?? timestamp.low ?? 0)
    : Number(timestamp || 0)
  return new Date(sec ? sec * 1000 : Date.now()).toLocaleString('id-ID', { timeZone: 'Asia/Jakarta' })
}

const normJid = (jid) => (typeof jid === 'string' ? jid.replace(/:\d+@/, '@') : '')
const toNumber = (jid) => '+' + String(jid || '').split('@')[0].split(':')[0]

const nameOf = (conn, m, jid) => {
  const id = normJid(jid)
  if (id && id === normJid(m.sender)) return m.pushName || ''
  if ([conn.user?.id, conn.user?.lid].some(v => v && normJid(v) === id)) return conn.user?.name || ''
  return ''
}

const groupSubject = async (conn, jid) => {
  if (subjectCache.has(jid)) return subjectCache.get(jid)
  const meta = await conn.groupMetadata(jid).catch(() => null)
  const subject = meta?.subject || jid
  subjectCache.set(jid, subject)
  return subject
}

/// ─────────── [ Print Log Pesan ] ────────── ///
export default async function print(m, conn = { user: {} }) {
  try {
    const name = nameOf(conn, m, m.sender)
    const sender = toNumber(m.sender) + (name ? ` ~ ${name}` : '')

    const chatName = m.isGroup ? await groupSubject(conn, m.chat) : (m.pushName || '')
    const botNumber = toNumber(conn.user?.id || conn.user?.jid)
    const botName = conn.user?.name || 'BOT'

    const filesize =
      m.msg?.fileLength?.low ||
      m.msg?.fileLength ||
      m.msg?.vcard?.length ||
      m.msg?.axolotlSenderKeyDistributionMessage?.length ||
      m.text?.length ||
      0

    const time = getTime(m.messageTimestamp)
    const role = m.isCreator ? 'Creator' : m.isOwner ? 'Owner' : m.isPremium ? 'Premium' : 'User'

    const type = m.mtype
      ? m.mtype
          .replace(/message$/i, '')
          .replace('audio', m.msg?.ptt ? '🎙️ PTT' : '🎵 Audio')
          .replace(/^./, v => v.toUpperCase())
      : '-'

    const stub = m.messageStubType ? WAMessageStubType[m.messageStubType] : '-'

    console.log(
      chalk.hex('#ffb6ff')('╭───────────── [ LOG MESSAGE ] ─────────────'),
      '\n' + chalk.yellowBright('│ 🍌 Waktu: ') + chalk.white(time),
      '\n' + chalk.cyanBright('│ 💬 Room Chat: ') + chalk.white(`${chatName || m.chat}`),
      '\n' + chalk.greenBright('│ 🧑‍🎤 From: ') + chalk.white(sender),
      '\n' + chalk.blueBright('│ 🎴 Type Msg: ') + chalk.white(type),
      '\n' + chalk.redBright('│ 🪄 Event: ') + chalk.white(stub),
      '\n' + chalk.magentaBright('│ 🎒 Size: ') + chalk.white(formatBytes(filesize)),
      '\n' + chalk.hex('#ffb6ff')('╰────────────────────────────────────────')
    )

    if (typeof m.text === 'string' && m.text) {
      let log = m.text.replace(/\u200e+/g, '')

      const mentioned = m.msg?.contextInfo?.mentionedJid || []
      for (const jid of mentioned) {
        const tag = '@' + jid.split('@')[0]
        log = log.replace(tag, chalk.cyanBright('@' + (nameOf(conn, m, jid) || jid.split('@')[0])))
      }

      const prefixes = Array.isArray(config.prefix) ? config.prefix : [config.prefix || '.']
      const isCommand = prefixes.some(p => m.text.startsWith(p))
      if (m.error) console.log(chalk.redBright('💥 Error-sama: ' + log))
      else if (isCommand) console.log(chalk.greenBright('⚡ Command: ' + log))
      else console.log(chalk.white('🚩 Chat: ' + log))
    }

    if (/document/i.test(m.mtype)) {
      console.log(chalk.blue('📘 Manga File:'), m.msg?.fileName || m.msg?.displayName || '-')
    } else if (/contact/i.test(m.mtype)) {
      console.log(chalk.blue('👤 Character:'), m.msg?.displayName || '-')
    } else if (/audio/i.test(m.mtype)) {
      const duration = m.msg?.seconds || 0
      console.log(
        chalk.magenta(
          `🎧 OST Time: ${String(Math.floor(duration / 60)).padStart(2, '0')}:${String(duration % 60).padStart(2, '0')}`
        )
      )
    }

    console.log()
  } catch (e) {
    console.error(chalk.red('💀 Logger-sama Crash:'), e)
  }
}
